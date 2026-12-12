# TVA des situations d'avancement
Statut : livrée (sur `beta` à `5ece5a1`, relue, contrôles verts, NON déployée)

Sujet A de la demande d'Emmanuel du 2026-12-12 (« montants et statuts enregistrés différents de l'écran »), voie complète, zone critique « Montants et TVA ». Les sujets B (remise globale), C (statuts), D (lignes d'une situation existante) et E (document source d'une facture) ont chacun leur spec, dans cet ordre.

## Besoin
L'artisan ou l'entreprise du BTP qui facture un chantier par situations d'avancement (documents d'exécution `progress`, SA-AAAA-NNNN) a besoin que le HT, la TVA et le TTC enregistrés de chaque situation soient justes et identiques à ceux de la facture qui en sort.
Aujourd'hui une situation est enregistrée avec une TVA à 0 et un TTC égal au HT ; quiconque lit ces totaux (API, base, futur export) lit un montant faux.

## Constat avant correction, lu dans le code (beta, `3dd8085`)

Les numéros de ligne ci-dessous sont ceux de `3dd8085`. L'état après livraison est décrit par « Livré » plus bas et par la spec 18.

- **Défaut principal** : `backend/app/services/executions.py`, `_calc_document_totals` (lignes 103 à 119). Pour `exec_type == "progress"`, la boucle (lignes 107 à 109) ne somme que `line_invoice_amount` dans `subtotal_ht` ; `total_vat` reste à `Decimal("0")` ; `total_ttc = subtotal_ht + 0` (ligne 114). Appelée par `create_execution` (ligne 289) et `update_execution` (ligne 443), donc par tous les chemins de création : `POST /executions`, `from-quote`, `from-contract`, `duplicate`.
- **Défaut associé** : pour une ligne de situation, `create_execution` et `update_execution` n'appellent que `_calc_progress_line` (lignes 280 à 283 et 435 à 437), qui ne calcule ni `total_ht` ni `total_vat` de la ligne : les lignes `progress` sont enregistrées avec `total_ht = 0` et `total_vat = 0` (lignes 381, 382, 481, 482). Aucune ventilation par taux n'est donc lisible dans les données enregistrées.
- **Ce que fait la facture qui en sort** : `invoice_execution` (lignes 957 à 1061) crée une ligne de facture par ligne de situation : quantité 1, prix unitaire = `line_invoice_amount`, taux = `vat_rate` de la ligne, remise de ligne = `discount_percent` de la ligne ; puis `create_invoice` (`services/invoices.py`, `_calc_invoice_line` lignes 19 à 30, totaux lignes 168 à 174) calcule HT ligne = arrondi(1 × prix × (1 - remise / 100)), TVA ligne = arrondi(HT ligne × taux / 100), totaux = sommes des lignes. La facture porte donc bien la TVA.
- **Écran** : le front calcule déjà les totaux d'une situation selon cette règle de facture (`frontend/src/lib/money.ts`, `calcProgressTotals`, lignes 196 à 213, utilisée par `components/app/executions/ExecutionOverlay.tsx` lignes 132 à 136), sans remise de ligne ni remise globale.
- **Écart avec le constat de la demande** : la liste du Suivi n'affiche que le HT (`executionColumns.tsx`, colonne « Montant HT »), l'overlay recalcule les totaux depuis les lignes, et aucun export des documents d'exécution n'existe dans le code. Le TTC faux n'est donc visible aujourd'hui sur aucun écran : il l'est par l'API (`GET /executions`, `GET /executions/{id}`, `/chain`, `/links`, `GET /contracts/{id}/executions`) et en base. Le besoin reste entier : la donnée enregistrée est fausse.
- **Défaut bloquant pour vérifier le besoin (déduction, non exécutée)** : `invoice_execution` appelle `create_invoice(org_id, uuid.UUID(int=0), ...)` (ligne 1032), qui écrit cet identifiant nul dans `invoices.assigned_to` ; la migration `0027` y pose une clé étrangère vers `users`. Sauf utilisateur d'identifiant nul, « Facturer » un document d'exécution échouerait donc en erreur 500. Sans facture, la moitié du besoin (« identique à la facture ») n'est pas vérifiable : la correction de cet appel est incluse dans le sujet (décision P4).
- **Second défaut bloquant (relevé par l'architecte, vérifié)** : `create_invoice` rend `{"id", "proforma_number"}` (`invoices.py` ligne 288), sans clé `number` ; `invoice_execution` lit `inv["number"]` (`executions.py` ligne 1058) après le `commit` (ligne 1054). Même sans la clé étrangère, « Facturer » répondrait donc 500 (`KeyError`) alors que la facture est créée et la situation passée à `invoiced` en base. Corrigé dans le sujet : la réponse rend `invoice_number: null` (le numéro FA n'existe qu'à la validation de la facture ; le front l'accepte déjà, `useExecutions.ts` ligne 102, `ExecutionOverlay.tsx` ligne 109).
- **`invoice_quote`** (`services/quotes.py` ligne 531) appelle `invoice_execution` : le changement de signature de P4 le touche. Il lui passe explicitement l'identifiant nul, comportement inchangé (relevé R2).

## Comportement attendu

1. L'utilisateur crée une situation (depuis un contrat, un devis, par duplication ou par l'API) ou modifie les lignes d'une situation brouillon par l'API : le backend enregistre pour chaque ligne et pour le document les montants que la facture issue aura.
2. Règle unique, celle de la facture (`_calc_invoice_line`), en `Decimal`, ROUND_HALF_UP à 2 décimales :
   - montant à facturer de la ligne = `line_invoice_amount` (calcul actuel de `_calc_progress_line`, inchangé) ;
   - HT ligne = arrondi(`line_invoice_amount` × (1 - `discount_percent` / 100)) ;
   - TVA ligne = arrondi(HT ligne × `vat_rate` / 100) ;
   - HT, TVA, TTC du document = sommes des lignes, sans nouvel arrondi ; TTC = HT + TVA ;
   - par taux : base = somme des HT ligne du taux, TVA = somme des TVA ligne du taux.
3. La situation est validée puis facturée : la ou les factures créées ont exactement ces montants (en mode `by_origin`, la somme des factures). La facture enregistre comme utilisateur assigné celui qui a demandé la facturation. La réponse de `POST /executions/{id}/invoice` donne pour chaque facture `invoice_id` et `invoice_number: null` (facture brouillon, numéro FA attribué à sa validation).
4. À l'écran, rien ne change : l'overlay affichait déjà ces montants ; ils sont désormais aussi ceux de la base.

## Critères d'acceptation

### CA1. Totaux enregistrés d'une situation

Preuves : tests de `backend/tests/test_progress_vat.py` (26 tests, sur la base jetable par `main_client` et `db`), rouges sur `20f7b15` (exécution 49022307742 : 22 échecs) et verts sur `3811abe` (49022831515) et `5ece5a1` (49023294759).

- [x] **CA1.1** Quand on crée par `POST /executions` une situation (`exec_type = progress`) dont les lignes sont celles du cas « plusieurs taux » (tableau CA3), alors `execution_documents` enregistre `subtotal_ht = 1924.83`, `total_vat = 238.28`, `total_ttc = 2163.11`, et `GET /executions/{id}` comme `GET /executions` renvoient ces trois valeurs. Preuve : `test_situation_enregistre_les_montants_de_la_facture[plusieurs_taux]` (base) et `test_situation_plusieurs_taux_relue_par_l_api_et_ventilee_par_taux` (deux routes).
- [x] **CA1.2** Dans la même situation, chaque ligne enregistre `total_ht` et `total_vat` du tableau CA3 (règle du point 2 du comportement attendu) ; `cumulative_amount`, `previously_invoiced` et `line_invoice_amount` gardent les valeurs que donne `_calc_progress_line` aujourd'hui. Preuve : `test_situation_enregistre_les_montants_de_la_facture` (cumul, montant à facturer, HT, TVA de chaque ligne ; `previously_invoiced = 0`).
- [x] **CA1.3** Par taux, la somme des `total_ht` et des `total_vat` des lignes enregistrées vaut la ventilation du tableau CA3 (20 : 1000.00 / 200.00 ; 10 : 333.33 / 33.33 ; 5.5 : 89.00 / 4.90 ; 2.1 : 2.50 / 0.05 ; 0 : 500.00 / 0.00). Preuve : `test_situation_plusieurs_taux_relue_par_l_api_et_ventilee_par_taux`.
- [x] **CA1.4** Une situation créée par `POST /executions/from-contract/{id}` (contrat avec BPU, lignes à plusieurs taux) enregistre des totaux et des montants de ligne qui suivent la même règle (TVA non nulle dès qu'une ligne a un taux et un montant non nuls). Preuve : `test_situation_creee_depuis_un_contrat_suit_la_regle_de_la_facture` (BPU à 20, 10 et 5,5 % ; première situation passée à 50 % par `PATCH`, TVA non nulle exigée ; seconde situation pré-remplie : règle exigée, TVA non exigée, voir écart 3).
- [x] **CA1.5** Quand on envoie par `PATCH /executions/{id}` de nouvelles lignes à une situation brouillon, les totaux et les montants de ligne enregistrés sont recalculés par la même règle. Preuve : `test_modification_des_lignes_d_un_brouillon_recalcule_les_montants`.
- [x] **CA1.6** Les documents `order`, `delivery` et `work_report` gardent exactement leurs totaux actuels : `backend/tests/test_executions.py` est inchangé par le sujet et vert (classes `TestCalcLigneQuantite`, `TestCalcLigneAvancement`, `TestCalcTotauxDocument`, `TestNumerotation`, `TestReglesMetier` ; `TestWorkflowsIntegration` reste désactivée comme avant). Preuve : aucun commit du sujet ne touche ce fichier (périmètres de T1 à T3, revues acceptées) ; vert dans 49022831515 et 49023294759 (14 sautés, les mêmes qu'avant) ; la branche des autres types de `_calc_document_totals` est inchangée (lu à `5ece5a1`).

### CA2. Identique à la facture qui en sort

- [x] **CA2.1** Une situation du cas « plusieurs taux », validée puis facturée en mode `global`, donne une facture dont `subtotal_ht`, `total_vat` et `total_ttc` sont égaux à ceux de la situation, et dont les sommes par taux des lignes de facture sont égales à celles des lignes de la situation. Preuve : `test_facture_globale_ventilee_par_taux_comme_la_situation`.
- [x] **CA2.2** Une situation dont les lignes viennent de deux devis différents (`source_quote_id` distincts), facturée en mode `by_origin`, donne deux factures dont les sommes de HT, de TVA et de TTC, au total et par taux, sont égales à celles de la situation. Preuve : `test_factures_par_origine_somment_les_montants_de_la_situation`.
- [x] **CA2.3** Facturer une situation validée par `POST /executions/{id}/invoice` répond 200 et crée la facture ; la facture enregistre dans `assigned_to` l'utilisateur qui a demandé la facturation (jamais l'identifiant nul) ; la réponse contient `{"invoices": [{"invoice_id": <id>, "invoice_number": null}]}`. Preuve : `test_facture_issue_assignee_a_l_utilisateur_qui_facture` (et les 200 de tous les tests de facturation) ; rouge avant correction.
- [x] **CA2.5** `invoice_quote` (`services/quotes.py`) garde son comportement : il passe explicitement l'identifiant nul à `invoice_execution` (relevé R2, non corrigé ici). Preuve : lecture de `quotes.py` lignes 531 à 533 à `5ece5a1` ; aucun test (chemin toujours cassé, R2).
- [x] **CA2.4** Le calcul de la facture n'est pas modifié : `services/invoices.py` (`_calc_invoice_line`, `create_invoice`, `update_invoice`) est identique avant et après le sujet. Preuve : périmètre de `3811abe` (`executions.py`, route, `quotes.py`) cité dans la note de livraison et accepté en revue ; non recontrôlé par l'analyste par `git diff` (pas d'accès à `git`).

### CA3. Cas limites (tests backend et vitest sur les mêmes valeurs)

Chaque cas est une situation créée avec `previously_invoiced = 0` (création), `current_pct = 100` sauf mention, remise de ligne 0 sauf mention, sans remise globale.

| Cas | Ligne(s) : montant du marché, %, taux, remise de ligne | HT ligne | TVA ligne | Totaux HT / TVA / TTC |
|---|---|---|---|---|
| Plusieurs taux | 1000.00, 20 % ; 333.33, 10 % ; 89.00, 5,5 % ; 2.50, 2,1 % ; 500.00, 0 % | 1000.00 ; 333.33 ; 89.00 ; 2.50 ; 500.00 | 200.00 ; 33.33 ; 4.90 ; 0.05 ; 0.00 | 1924.83 / 238.28 / 2163.11 |
| Demi-centime sur la TVA | 0.05, 10 % | 0.05 | 0.01 (0,005 arrondi au-dessus) | 0.05 / 0.01 / 0.06 |
| Demi-centime sur le cumul | 10.01, 50 %, 20 % | 5.01 (5,005) | 1.00 (1,002) | 5.01 / 1.00 / 6.01 |
| Montant nul | 1000.00, 0 %, 20 % | 0.00 | 0.00 | 0.00 / 0.00 / 0.00 |
| TVA à 0 % | 1000.00, 0 % de TVA | 1000.00 | 0.00 | 1000.00 / 0.00 / 1000.00 |
| Remise de ligne de 100 % | 1000.00, 20 %, remise 100 | 0.00 | 0.00 | 0.00 / 0.00 / 0.00 |
| Remise de ligne et demi-centime | 0.10, 10 %, remise 50 | 0.05 | 0.01 | 0.05 / 0.01 / 0.06 |
| Montant négatif | -0.05, 10 % | -0.05 | -0.01 (arrondi en s'éloignant de zéro) | -0.05 / -0.01 / -0.06 |
| Sans ligne | aucune | - | - | 0.00 / 0.00 / 0.00 |

- [x] **CA3.1** Chaque cas du tableau est enregistré par le backend avec ces valeurs exactes (comparaison de `Decimal`, jamais de flottant). Preuve : `test_situation_enregistre_les_montants_de_la_facture`, paramétré sur les 9 cas (montants envoyés en chaînes, relus en `Decimal`).
- [x] **CA3.2** Pour chaque cas qui a au moins une ligne, la facture issue (validation puis facturation) a les mêmes totaux que la situation. Pour « Sans ligne », la facturation répond toujours 422 « Aucune ligne facturable » et aucune facture n'est créée. Preuve : `test_facture_issue_a_les_totaux_de_la_situation` (8 cas, mode `global`) et `test_situation_sans_ligne_n_est_pas_facturable`.
- [x] **CA3.3** Les remises de ligne ne sont pas saisissables à l'écran pour une situation (le front envoie 0) : les deux cas « remise de ligne » sont testés par le service ou l'API seulement. Preuve : `buildExecutionPayload` (`frontend/src/lib/executions.ts`) envoie `discount_percent: 0` pour une ligne de situation ; cas `remise_100` et `remise_et_demi_centime` testés par l'API seulement.

### CA4. Preuve du défaut

- [x] **CA4.1** Un commit qui ne contient que des tests (backend, sur la base jetable par la fixture `db` ou `main_client`) est poussé sur `beta` avant toute correction : l'exécution `Verification` de ce SHA est rouge, et les seuls tests en échec sont ceux de ce sujet, en échec sur les assertions de montants de CA1 à CA3, et sur la facturation de CA2 et CA3.2 (clé étrangère de `assigned_to` ou `KeyError: 'number'`, réponse 500). Rouges attendus : tout cas qui a au moins une ligne à montant à facturer non nul, y compris « TVA à 0 % » (ligne enregistrée avec `total_ht = 0` au lieu de 1000.00) et les cas de facturation. Peuvent être verts avant correction : « Montant nul » et « Sans ligne » (assertions de montants et 422 de facturation), et CA1.6, CA2.4, CA2.5, CA6. Preuve : `528389a` puis `20f7b15` (tests seuls, T1 en deux commits, voir écart 1) ; exécution 49022307742 sur `20f7b15`, SHA rouge de référence : 22 échecs, ceux attendus par le plan (7 cas de CA3.1, CA1.1/CA1.3, CA1.4, CA1.5, 8 cas de CA3.2, CA2.1, CA2.2, CA2.3, CA6.2 b) ; 4 verts attendus (CA3.1 « montant nul » et « sans ligne », CA3.2 « sans ligne », CA6.2 a) ; revue acceptée.
- [x] **CA4.2** Après la correction, l'exécution `Verification` du SHA final est verte, et `git diff <SHA rouge> <SHA final> -- <fichiers de test du sujet>` est vide. Preuve : 49022831515 verte sur `3811abe` (backend 249 passés, 14 sautés), 49023294759 verte sur `5ece5a1` ; `3811abe` et `5ece5a1` ne touchent pas `backend/tests/` (diff cité dans la note de livraison de T2, revue acceptée ; non recontrôlé par l'analyste, sans `git`).
- [x] **CA4.3** La note de livraison donne les deux numéros d'exécution GitHub (rouge, vert) et le nombre de tests en échec dans la rouge. Preuve : 49022307742 (22 échecs), 49022831515 (vert).

### CA5. Front

- [x] **CA5.1** Un test vitest calcule avec `calcProgressTotals` les cas du tableau CA3 sans remise de ligne (la ligne de situation à l'écran n'en a pas) et obtient les mêmes HT, TVA, TTC et ventilation par taux que le backend. Preuve : `frontend/src/lib/money.test.ts`, 7 tests `test_situation_plusieurs_taux` à `test_situation_sans_ligne` (`toEqual` sur l'objet complet), commit `5ece5a1`.
- [x] **CA5.2** Les commentaires qui décrivent l'écart comme existant sont mis à jour pour dire l'état présent (`lib/money.ts` lignes 196 à 201, `ExecutionOverlay.tsx` lignes 132 et 133). Aucun écran ne change de comportement. Preuve : commentaires lus à `5ece5a1` (« Le backend enregistre la situation avec ces memes totaux » ; « egaux a ceux que le backend enregistre et a ceux de la facture issue ») ; seul du commentaire et du test change dans `5ece5a1` (revue acceptée).
- [x] **CA5.3** Contrôle `frontend` vert sur le SHA final (vitest, `tsc`, build). Preuve : 49023294759 sur `5ece5a1`, vitest 312 tests (305 avant).

### CA6. Données et factures existantes

- [x] **CA6.1** Aucune migration, aucun script ni aucune requête qui modifie des lignes existantes : le diff ne contient ni fichier sous `backend/migrations/`, ni `UPDATE` touchant des documents autres que celui en cours de création, de modification brouillon ou de facturation. Preuve : dernière migration à `5ece5a1` toujours `0030` (lu) ; les `UPDATE` de `executions.py` sont ceux d'avant le sujet (aucune requête ajoutée par `3811abe`, revue acceptée).
- [x] **CA6.2** Une situation déjà `validated` ou `invoiced` n'est jamais recalculée : ni `validate_execution`, ni `invoice_execution`, ni `get_execution` ne réécrivent ses totaux ou ses lignes. Test : une situation enregistrée avec `total_vat = 0` (insérée telle quelle dans le test), validée puis lue, garde `total_vat = 0`. Preuve : `test_situation_existante_validee_garde_ses_totaux` (insérée en brouillon à TVA 0, validée par l'API, lue) et `test_situation_existante_facturee_garde_ses_totaux` (validée puis facturée : la situation garde TVA 0 et ses lignes à 0 ; la facture, elle, porte la TVA calculée par `create_invoice`).
- [x] **CA6.3** Une facture validée n'est ni recalculée ni modifiée : aucune requête du sujet n'écrit dans `invoices` ou `invoice_lines` hors de la création de la facture par `invoice_execution`. Preuve : `invoice_execution` n'écrit des factures que par `create_invoice` (lu à `5ece5a1`) ; aucune requête ajoutée (note de livraison de T2, revue acceptée).

### CA7. Fin

- [x] **CA7.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta`. Preuve : jobs `frontend` et `backend` verts sur `5ece5a1` (49023294759), condition exacte de `ci_status.py`. `usine.py verif` réussie sur `aa9d628` (exécution 49024178937), confirmé par l'orchestrateur.
- [x] **CA7.2** Specs de référence à jour à la clôture (liste ci-dessous). Rien n'est déployé : le sujet s'arrête à « relu, contrôles verts sur `beta`, non déployé ». Preuve : clôture du 2026-12-12 (spec 18, spec 19 §10, fiche, tableau) ; aucun déploiement demandé ni fait.

## Livré

Commits sur `beta` : `528389a` et `20f7b15` (T1, tests seuls), `3811abe` (T2, correction, dérogation à la barrière « zone critique » : `executions.py` et `quotes.py` sans test dans le même commit, motivée par CA4.2, les tests sont ceux de T1 inchangés), `5ece5a1` (T3, test vitest et commentaires). Chacun relu et accepté. Non déployé.

État du code à `5ece5a1` :
- `services/executions.py` : `_progress_invoice_amounts(line)` chiffre une ligne de situation comme la ligne de facture qu'elle deviendra (`_calc_line` sur quantité 1, prix = `line_invoice_amount`, taux et remise de la ligne) ; `_calc_progress_line` y ajoute `total_ht` et `total_vat` de la ligne ; la branche `progress` de `_calc_document_totals` somme ces HT et TVA, TTC = HT + TVA. `invoice_execution(org_id, exec_id, user_id, data, db)` passe `user_id` à `create_invoice` et rend `invoice_number: None`.
- `api/routes/executions.py` : `POST /executions/{id}/invoice` transmet `ctx.user_id`.
- `services/quotes.py` : `invoice_quote` passe `uuid.UUID(int=0)` explicitement (inchangé dans les faits, R2).
- `services/invoices.py`, migrations, schémas : inchangés.
- Front : `money.test.ts` (7 tests de croisement), commentaires de `money.ts` et `ExecutionOverlay.tsx` ; aucun comportement d'écran changé.

### Écarts entre prévu et livré

1. **T1 en deux commits** : `528389a` puis `20f7b15` (« Ne pas figer le défaut R1 dans le test de situation issue d'un contrat »). Prévu par le plan (un rouge pour une mauvaise raison se corrige par un nouveau commit de tests seul) ; le SHA rouge de référence est `20f7b15`. Le résultat de l'exécution de `528389a` seul n'a pas été transmis à l'analyste.
2. **Test de CA1.4 plus large que le plan** : il facture aussi la première situation avant de créer la seconde depuis le contrat (le plan disait validation puis second `from-contract`). Sans effet sur le périmètre ; il couvre en plus la facturation d'une situation issue d'un contrat.
3. **CA1.4, seconde situation** : seule la règle de calcul est exigée, pas une TVA non nulle, parce que son montant à facturer dépend du défaut R1 (sujet D). La première situation, elle, exige une TVA non nulle. Conforme à l'intention de CA1.4 et au risque noté par le plan.
4. **CA6.2** : la situation « ancienne » est insérée en brouillon puis validée par l'API (le critère disait « insérée telle quelle, validée puis lue ») ; c'est le même chemin. La variante « validée puis facturée » est testée en plus.
5. **CA2.4, CA4.2, CA6.1, CA6.3** : les `git diff` exigés sont cités par la note de livraison et la revue ; l'analyste, sans accès à `git`, ne les a pas relancés. Lu à `5ece5a1` : aucune migration après `0030`, `invoice_execution` n'écrit des factures que par `create_invoice`.
6. **CA7.1** : contrôles verts constatés sur `5ece5a1` ; `usine.py verif` réussie sur `aa9d628` (exécution 49024178937).

Aucun comportement non demandé trouvé dans le diff lu (`executions.py` lignes 68 à 133 et 971 à 1076, route, `quotes.py` lignes 527 à 533, tests, commentaires du front).

### Points relevés en revue (non corrigés, au tableau)

- `ExecutionLineIn.vat_rate` accepte toute valeur de 0 à 20 (`ge=0, le=20`), pas seulement les taux légaux 0, 2.1, 5.5, 10, 20 ; un taux de 7 % serait enregistré et facturé.
- `backend/tests/test_executions.py` ligne 161 : le commentaire « pas de TVA dans le mode progress » est devenu faux (la TVA vaut 0 dans ce test parce que ses lignes n'ont pas de taux). Le fichier est resté inchangé par décision (CA1.6, P7).
- Fixture `main_client` (`backend/tests/conftest.py`) : elle avale les exceptions de l'application et les rend en réponse 500 ; un test qui échoue ainsi ne montre que le code 500, pas la cause (relevé du relecteur, non mesuré par l'analyste).

## Hors périmètre

- **Remise globale d'une situation** (sujet B). Une situation peut en porter une : `create_from_quote` recopie `discount_type` et `discount_value` du devis (ligne 710), `duplicate_execution` aussi, et `POST`/`PATCH` les acceptent ; `from-contract` et l'écran n'en posent jamais. Aujourd'hui ni la situation, ni la facture issue (`create_invoice`) ne la déduisent de leurs totaux enregistrés : après ce sujet, les deux restent donc égales. Le sujet B doit couvrir les documents d'exécution (les quatre types : `invoice_execution` transmet la remise à chaque facture créée) et trancher le sens d'une remise en montant fixe répétée à chaque situation et à chaque facture du mode `by_origin`.
- **Montant à facturer juste** (`line_invoice_amount`) : ce sujet rend la TVA et le TTC cohérents avec le HT tel qu'il est calculé, il ne corrige pas le cumul précédent. Voir le relevé R1, qui élargit le sujet D.
- **Ventilation par taux renvoyée par l'API** : elle reste lisible par les lignes ; aucun champ nouveau.
- **Recalcul à la validation** : écarté, il corrigerait en douce des données existantes (décision P5).
- **Factur-X et PDF** : inchangés (la facture n'est pas modifiée).

## Contrats touchés

- `execution_documents.total_vat` et `total_ttc` d'une situation : non nuls dès qu'une ligne a un taux et un montant non nuls. Même colonnes, même schéma.
- `execution_lines.total_ht` et `total_vat` d'une ligne `progress` : remplis (0 avant le sujet). Déjà présents dans `ExecutionLineOut`.
- `invoices.assigned_to` d'une facture créée depuis un document d'exécution : l'utilisateur qui facture. La signature interne de `invoice_execution` reçoit l'utilisateur (requête de `POST /executions/{id}/invoice` inchangée côté client) ; son seul autre appelant, `invoice_quote` (`services/quotes.py`), passe l'identifiant nul comme aujourd'hui.
- Réponse de `POST /executions/{id}/invoice` : `invoice_number` vaut `null` (avant le sujet, la route répondait 500).
- `contracts.total_invoiced` (somme des `subtotal_ht` des situations facturées) : inchangé, sauf pour une situation créée par l'API avec une remise de ligne, dont le HT devient celui de la facture.

## Zones critiques concernées

Montants et TVA : `services/executions.py`, `services/quotes.py` (appel de `invoice_execution` seulement, comportement inchangé), et `frontend/src/lib/money.ts` si son commentaire change (test vitest dans le même commit). `services/invoices.py` n'est pas modifié (CA2.4). Hors zone critique : la route `api/routes/executions.py` (transmet l'utilisateur).

## Specs de référence concernées (clôture)

- `docs/Agent/18 - Documents d'Execution.md` : mise à jour (colonnes de totaux, `execution_lines.total_ht` et `total_vat` pour `progress`, section « Facturation d'un document d'exécution », règle métier 9 ; règle 3 signalée comme non appliquée, R3).
- `docs/Agent/19 - Refonte UI.md` §10 : mise à jour, l'écart « TVA des situations » est clos côté code.
- `docs/Agent/15 - Contrats & Situations.md` : non modifiée ; elle renvoie déjà à la spec 18 pour tout ce qui concerne les situations (en-tête), et ses schémas décrivent les anciennes tables `situations`.
- `docs/Agent/02 - Base de Données.md` : non modifiée ; elle ne détaille pas `execution_lines` (seulement les anciennes `situation_lines`, supprimées par 0030 : retard antérieur au sujet).
- `19b` point 107 : non modifié ; il porte sur la saisie des % d'une situation existante (sujet D), pas sur la TVA.
- `docs/Agent/00 - Contexte Implémenté.md` : non modifiée ; elle ne décrit pas les totaux des situations.
- `docs/Agent/06 - Facturation Électronique.md` : non concernée (Factur-X inchangé).
- Fiche du projet `.claude/usine/fiche.md` : sections 6 et 7 mises à jour.

## Documents déjà enregistrés (critère 4)

**Faux aujourd'hui, à coup sûr** : toute situation (`exec_type = 'progress'`), quel que soit son statut, qui a au moins une ligne à taux non nul et à montant à facturer non nul : `total_vat = 0` et `total_ttc = subtotal_ht` au lieu des montants de la règle. Toutes leurs lignes ont `total_ht = 0` et `total_vat = 0`.

**Justes** : les autres documents d'exécution ; les factures issues de situations, s'il en existe (leur TVA est calculée par `create_invoice`) ; `contracts.total_invoiced` (calculé sur le HT, que ce sujet ne change pas).

**Après ce sujet, sans correction de données** : les situations créées avant restent fausses. Une situation brouillon ancienne ne se recalcule que si ses lignes sont renvoyées par `PATCH`, ce que l'écran ne fait pas (lignes en lecture seule, sujet D). Validées et facturées sont figées par la règle 1 de la spec 18.

**À lire sur le serveur, en lecture seule, pour trancher** (non lancé ; aucun nom de client affiché) :

```sql
-- 1. Situations, totaux enregistrés et TVA attendue par la règle de la facture
SELECT ed.organization_id, ed.number, ed.status, ed.situation_number,
       ed.subtotal_ht, ed.total_vat, ed.total_ttc,
       ed.discount_type, ed.discount_value, ed.invoice_id IS NOT NULL AS facturee,
       COUNT(el.id) AS lignes,
       COUNT(el.id) FILTER (WHERE COALESCE(el.discount_percent, 0) <> 0) AS lignes_avec_remise,
       COALESCE(SUM(ROUND(ROUND(el.line_invoice_amount * (1 - COALESCE(el.discount_percent, 0) / 100), 2)
                          * el.vat_rate / 100, 2)), 0) AS tva_attendue
FROM execution_documents ed
LEFT JOIN execution_lines el ON el.execution_document_id = ed.id
WHERE ed.exec_type = 'progress'
GROUP BY ed.id
ORDER BY ed.organization_id, ed.number;

-- 2. Factures issues de documents d'exécution (une facture a-t-elle déjà pu sortir ?)
SELECT ed.exec_type, inv.status, COUNT(*)
FROM invoices inv JOIN execution_documents ed ON ed.id = inv.execution_document_id
GROUP BY ed.exec_type, inv.status;

-- 3. La clé étrangère qui ferait échouer « Facturer », et l'utilisateur nul
SELECT conname FROM pg_constraint WHERE conname = 'fk_invoices_assigned_to';
SELECT COUNT(*) FROM users WHERE id = '00000000-0000-0000-0000-000000000000';
```

`ROUND(numeric, 2)` de PostgreSQL arrondit le demi en s'éloignant de zéro, comme ROUND_HALF_UP. Lecture : la requête 1 donne la liste et le nombre de situations fausses (`tva_attendue <> total_vat`) ; `lignes_avec_remise` et `discount_type` disent si l'hypothèse « aucune remise sur une situation » tient ; la requête 2 dit si une facture issue d'une situation existe ; la requête 3 confirme ou infirme le défaut de CA2.3.

## Décisions prises pour Emmanuel

- **P1. Règle de calcul** : celle de la facture, ligne par ligne (TVA arrondie par ligne puis sommée), remise de ligne comprise. Raison : le besoin est « identique à la facture » ; la facture, document légal, n'est pas touchée.
- **P2. Lignes** : les lignes de situation enregistrent leur HT et leur TVA, ce qui rend la ventilation par taux vérifiable en base sans changer le schéma.
- **P3. Remise globale** : non appliquée dans ce sujet (sujet B), comme aujourd'hui dans la facture issue ; égalité situation = facture préservée.
- **P4. Auteur de la facture issue** : l'utilisateur qui clique « Facturer », au lieu de l'identifiant nul. Raison : sans cela la facture ne peut probablement pas être créée et le besoin n'est pas vérifiable. Seul l'appel de `invoice_execution` est corrigé ; les autres appels à l'identifiant nul vont au tableau (R2).
- **P5. Données existantes** : aucune correction, aucun recalcul à la validation ou à la lecture. La correction éventuelle est une décision d'Emmanuel (question Q1, au tableau).
- **P6. Front** : comportement inchangé (il appliquait déjà la règle) ; un test vitest croise les valeurs du backend.
- **P7. Test existant** : `test_totaux_avancement` (`backend/tests/test_executions.py` ligne 153) reste inchangé ; ses lignes n'ont pas de taux, sa TVA attendue de 0 reste juste.

## Questions

Bloquantes : aucune. Le sujet ne change ni un montant légal (la facture et son calcul sont inchangés), ni le schéma, ni une donnée existante.

Non bloquantes, à porter au tableau pour Emmanuel :
- **Q1. Situations déjà enregistrées avec une TVA à 0** : les recalculer ? Réponse par défaut : ne rien corriger tant que les requêtes ci-dessus n'ont pas été lues ; si des situations existent, décider ensuite brouillons seuls ou toutes (une situation validée est figée par la spec 18).
- **Q2. Ordre avec le sujet D** : la correction P4 rend « Facturer » utilisable, alors qu'une situation n° 2 ou plus facture aujourd'hui tout le cumul (R1). Réponse par défaut : traiter D, élargi à la création, juste après A, et ne déployer ni A ni D séparément (le cadre interdit déjà tout déploiement).

## Relevés hors périmètre (pour le tableau)

- **R1. Situation n° 2 et suivantes : le déjà facturé est perdu dès la création, pas seulement à la modification (montant légal, prioritaire).** `ExecutionLineIn` n'a ni `previous_pct` ni `previously_invoiced` ; `create_execution` force `previous_pct = 0` (ligne 281) ; `create_from_contract` et `create_from_quote` pré-remplissent `current_pct` avec le pourcentage de la dernière situation validée mais ne transmettent jamais son cumul (`prev_lines` lu lignes 875 à 891 et 650 à 666, `cumulative_amount` jamais utilisé). Une nouvelle situation enregistre donc `previously_invoiced = 0` et `line_invoice_amount = cumul total`, et ses pourcentages ne sont pas modifiables à l'écran (19b, point 107) : la facturer refacturerait tout le cumul précédent. Le sujet D doit couvrir la création autant que la modification. Lu dans le code, non essayé.
- **R2. Utilisateur nul ailleurs** : `quotes.py` lignes 490, 528 (`validate_execution`, colonne `validated_by`), 531 (`invoice_quote` appelle `invoice_execution` : après ce sujet il lui passe explicitement l'identifiant nul, donc la facture d'un devis garde `assigned_to` nul) et 719 (`create_invoice`), `tasks/recurring_invoices.py` ligne 164. Même clé étrangère probable : facturer un devis échouerait aussi. Déduction, non essayée.
- **R3. Règle 3 de la spec 18 non appliquée** : une nouvelle situation n'exige pas que la précédente soit `invoiced` ; `create_from_contract` refuse seulement s'il existe un brouillon.
- **R4. Remise de ligne du BPU ignorée** : `create_from_contract` et `create_from_quote` (situations) calculent `total_contract = quantité × prix` sans la remise de ligne du devis (lignes 670 et 895) ; un BPU avec remise de ligne donne un marché surévalué.
- **R5. Pour le sujet B** : règle EN 16931 de TVA par taux (base du taux × taux, arrondie) contre somme des TVA de ligne arrondies : écart possible d'un centime par taux dans le Factur-X ; `update_execution` ne recalcule pas les totaux quand seule la remise globale change.
- **R6. Filtre `organization_id` absent** de requêtes de `executions.py` (`prev_lines` lignes 650 et 875, contrôle de brouillon ligne 831, `get_linked_documents` ligne 1114, `get_chain` lignes 1146 et 1188) : l'identifiant vient chaque fois d'un document déjà contrôlé, donc pas de fuite constatée, mais la règle « chaque requête filtre » n'est pas tenue.

## Journal
- 2026-12-12 : création (usine-analyste), d'après la demande d'Emmanuel du 2026-12-12 transmise par l'orchestrateur et le code de `beta` à `3dd8085`. Décisions P1 à P7 prises sans validation préalable, selon le cadre de la demande.
- 2026-12-12 : écarts relevés par l'architecte dans `plan.md`, vérifiés dans le code et reportés (usine-analyste). Constat : second défaut de facturation (`KeyError: 'number'`, réponse `invoice_number: null`) et appelant `invoice_quote`. Critères modifiés : CA2.3 (réponse 200 et forme de la réponse), CA2.5 (nouveau, `invoice_quote` inchangé), CA1.6 (vrais noms de classes, fichier inchangé et vert), CA4.1 (liste des rouges attendus, « TVA à 0 % » rouge). Contrats, zones critiques et R2 complétés.
- 2026-12-12 : clôture (usine-analyste), d'après le code lu à `5ece5a1` et les exécutions transmises par l'orchestrateur (49022307742 rouge, 22 échecs ; 49022831515 verte, backend 249 passés, 14 sautés ; 49023294759 verte, vitest 312). Statut « livrée », non déployée. Tous les critères cochés avec leur preuve ; écarts 1 à 6 et points de revue notés dans « Livré ». Specs de référence : 18 et 19 §10 ; fiche sections 6 et 7 ; tableau (carte A en « Fait », Q1 en attente du propriétaire, R1 à R6 et points de revue en « À faire »).
- 2026-12-12 : correction de clôture (usine-analyste, à la clôture du sujet C, sur information de l'orchestrateur) : `usine.py verif` confirmée sur `aa9d628` (exécution 49024178937), CA7.1 et écart 6 mis à jour ; spec 18 règle 9 complétée par le chemin `from-execution`.
