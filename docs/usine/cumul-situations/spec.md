# Cumul des situations d'avancement
Statut : livrée (sur `beta` à `4fefb41`, relue, contrôles verts, NON déployée)

Sujet D de la demande d'Emmanuel (transmise le 2026-12-13), prioritaire, voie complète, zone critique « Montants et TVA ». Avancé sans validation préalable de la spec, à la demande d'Emmanuel : les décisions qu'il ne veut pas trancher sont dans « Décisions prises pour Emmanuel ». Couvre le relevé R1 du sujet A (`docs/usine/tva-situations/spec.md`) et la ligne du tableau « Situations : un `PATCH` des lignes perdrait... ».

## Besoin
L'artisan ou l'entreprise du BTP qui facture un chantier par situations successives sur un même devis ou contrat a besoin que chaque situation ne facture que l'avancement nouveau.
Avant ce sujet, dès la deuxième situation, le « déjà facturé » vaut 0 : la situation refacture tout le cumul. Depuis le sujet A, « Facturer » fonctionne : le défaut devient atteignable.
Il doit aussi pouvoir corriger les lignes d'une situation non validée sans fausser ce cumul, ce que l'écran interdit aujourd'hui.

## Constat avant correction, lu dans le code (`beta`, `106716a`)

Non essayé sur le serveur. Numéros de ligne de `106716a`.

1. **Le « précédent » n'est jamais transmis.** `ExecutionLineIn` (`schemas/execution.py` lignes 16 à 31) n'a ni `previous_pct` ni `previously_invoiced`. `create_execution` (`services/executions.py` ligne 295) force `previous_pct = 0` ; `previously_invoiced` est absent de `model_dump()`, donc 0 dans `_calc_progress_line` (ligne 99). Tous les chemins de création passent par `create_execution` : `POST /executions`, `from-quote`, `from-contract`, `from-execution`, `duplicate`.
2. **`create_from_contract`** (lignes 886 à 927) lit le `current_pct` des situations validées ou facturées du contrat et le recopie dans `current_pct` de la nouvelle situation, mais jamais dans `previous_pct` ; `cumulative_amount`, lu, n'est pas utilisé. Résultat : une situation n° 2 pré-remplie au même pourcentage que la n° 1 a `previously_invoiced = 0` et `line_invoice_amount` = tout le cumul.
3. **`create_from_quote`** (lignes 657 à 699) : même défaut, et ne cherche le précédent que si le devis a un contrat. Une suite de situations sur un devis sans contrat n'a jamais de précédent.
4. **Ordre du « dernier »** : les deux requêtes trient par `situation_number DESC`. Seul `from-contract` pose `situation_number` (lignes 954 à 963) ; `POST /executions`, `from-quote` et `duplicate` le laissent `NULL`, que PostgreSQL place en tête d'un tri `DESC` : la « dernière » situation lue peut être la mauvaise (déduction).
5. **`update_execution`** (lignes 445 à 455) recrée les lignes depuis `ExecutionLineIn` : `previous_pct` et `previously_invoiced` repassent à 0 (défaut de la ligne du tableau).
6. **`duplicate_execution`** (lignes 564 à 577) ne recopie ni `source_line_id` ni `source_quote_id` des lignes : la copie perd le lien avec les lignes du marché.
7. **Aucun contrôle** du cumul : ni à la création, ni au `PATCH`, ni à `validate_execution` (lignes 524 à 539), ni à `invoice_execution` (lignes 971 à 1076), qui facture le `line_invoice_amount` enregistré.
8. **Base** : la migration `0030` (lignes 115 et 116) ne pose que `current_pct BETWEEN 0 AND 100` et `previous_pct BETWEEN 0 AND 100`. La contrainte `current_pct >= previous_pct` annoncée par la spec 18 (« Contraintes ») **n'existe pas**. Pydantic borne `current_pct` de 0 à 100 (`schemas/execution.py` ligne 29) avec un message anglais.
9. **Statuts** d'un document d'exécution : `draft`, `validated`, `invoiced` seulement (contrainte `check_exec_status`). Seul un brouillon se supprime (`delete_execution`) ; aucune annulation n'existe. Un avoir (`create_credit_note`, `services/invoices.py` lignes 634 à 747) passe la facture à `cancelled` mais laisse la situation `invoiced`.
10. **Facture brouillon issue d'une situation** : modifiable comme toute facture brouillon (`update_invoice`, lignes 342 à 379), lignes comprises.
11. **Écran** : `canEditProgressLines(creating)` (`frontend/src/lib/executions.ts` lignes 243 à 245) rend les lignes d'une situation existante en lecture seule et `buildExecutionPayload` ne les envoie pas (ligne 278) ; `ExecutionOverlay.tsx` (lignes 209 à 214) affiche l'avertissement « Pourcentages non modifiables ici ». `buildExecutionPayload` borne silencieusement le % entre 0 et 100 (ligne 264). L'écran crée une situation de deux façons : « Nouvelle situation » d'un contrat (`from-contract`, `useCreateFromContract`) et « Nouveau document » de type Situation (`POST /executions`, sans contrat ni devis, lignes saisies). `from-quote` et `from-execution` ne sont pas appelés par l'écran pour une situation.
12. **`contracts.total_invoiced`** = somme des `subtotal_ht` des situations `invoiced` du contrat (`services/contracts.py` lignes 258 à 275) : faux dès qu'une situation n° 2 refacture le cumul.

**Migration : aucune n'est nécessaire.** Toutes les colonnes existent sur `execution_lines` depuis `0030` : `source_line_id`, `total_contract`, `previous_pct`, `current_pct`, `cumulative_amount`, `previously_invoiced`, `line_invoice_amount`, `total_ht`, `total_vat` ; et sur `execution_documents` : `contract_id`, `source_quote_id`, `status`, `validated_at`. La règle ci-dessous se calcule depuis ces colonnes. La contrainte `current_pct >= previous_pct` absente de la base est appliquée par le service, sans migration (décision P6).

## Comportement attendu

### Vocabulaire

- **Engagement d'une situation** : son contrat (`contract_id`) s'il en a un, sinon son devis source (`source_quote_id`). Une situation sans l'un ni l'autre est **autonome**.
- **Ligne du marché** : une ligne de devis, de BPU ou d'avenant, identifiée par `source_line_id` sur la ligne de situation.
- **Situations précédentes de S** : les situations (`exec_type = progress`) de la même organisation et du même engagement que S, autres que S, au statut `validated` ou `invoiced`, validées avant S (`validated_at` antérieur) ; pour un brouillon, toutes les situations validées ou facturées de l'engagement. Une situation validée sans `validated_at` (impossible par l'API, possible pour une ligne insérée à la main) compte pour un brouillon mais pas pour une situation validée (contrôle à la facturation). Les brouillons ne comptent jamais. Un brouillon supprimé n'existe plus. Il n'existe pas de situation annulée.

### Règle de calcul d'une ligne, au centime

Pour chaque ligne de S qui a un `source_line_id`, si S a un engagement :
1. `previous_pct` = le plus grand `current_pct` des lignes de même `source_line_id` dans les situations précédentes (0 s'il n'y en a pas).
2. `previously_invoiced` = la somme des `line_invoice_amount` de ces mêmes lignes (0 s'il n'y en a pas).
3. `cumulative_amount` = arrondi(`total_contract` x `current_pct` / 100), ROUND_HALF_UP à 2 décimales.
4. `line_invoice_amount` = `cumulative_amount` - `previously_invoiced` (différence exacte de deux montants à 2 décimales, sans nouvel arrondi).
5. `total_ht`, `total_vat` de la ligne et totaux du document : règle du sujet A inchangée (spec 18, règle 9 : HT = arrondi(`line_invoice_amount` x (1 - remise / 100)), TVA = arrondi(HT x taux / 100), sommes sans nouvel arrondi).

Ligne sans `source_line_id`, ou situation autonome : `previous_pct = 0`, `previously_invoiced = 0` (comportement actuel).

Conséquence voulue : sur une suite de situations, les `line_invoice_amount` d'une ligne s'additionnent exactement en `cumulative_amount` de la dernière (le cumul est arrondi une fois, puis on retranche ce qui a déjà été facturé). La formule « (% actuel - % précédent) x montant » de la spec 15 n'a pas cette propriété : à 50 % puis 100 % d'une ligne de 1 234,57 €, elle facture 617,29 + 617,29 = 1 234,58 €. Elle est remplacée (voir « Contradictions »).

Le serveur est la seule source de `previous_pct` et `previously_invoiced` : il les calcule à chaque création (tous les chemins) et à chaque envoi des lignes d'un brouillon par `PATCH`. Des valeurs envoyées par le client pour ces champs sont ignorées.

### Refus (rien n'est écrit, aucun numéro consommé)

| Cas | Code | Message (`detail`) |
|---|---|---|
| `current_pct` > 100, sur une ligne de tout type de document d'exécution (pas seulement une situation) | 422 | contient « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. » |
| `current_pct` < 0 | 422 | réponse de validation actuelle (inchangée) |
| `current_pct` < `previous_pct` calculé | 422 | « Ligne n : le pourcentage cumulé (x %) ne peut pas être inférieur à celui des situations précédentes (y %). » |
| `line_invoice_amount` de signe contraire à `total_contract` (montant du marché baissé sous le déjà facturé) | 422 | « Ligne n : le montant cumulé (x €) est inférieur au déjà facturé (y €). » |
| Même `source_line_id` deux fois dans une situation qui a un engagement | 422 | « Ligne n : cette ligne du marché figure déjà dans la situation. » |
| `PATCH` ou `DELETE` d'une situation `validated` ou `invoiced` | 409 | messages actuels « Seuls les brouillons peuvent etre modifies » / « ... supprimes » (inchangés) |
| Valider un brouillon dont le précédent enregistré (`previous_pct` ou `previously_invoiced` d'une ligne) diffère du précédent recalculé | 409 | « Une situation précédente a été validée depuis le dernier enregistrement de celle-ci : enregistrez de nouveau ses lignes avant de la valider. » |
| Facturer une situation validée dont le précédent enregistré diffère du précédent recalculé (situations validées avant elle) | 409 | « Le déjà facturé de cette situation ne correspond pas aux situations précédentes : elle ne peut pas être facturée. » |

`n` = rang de la ligne dans la liste envoyée + 1 (et non `position` + 1), comme la numérotation « ligne n » de l'écran. `x` et `y` au format de l'écran (« 33,33 % », « 3 000,00 € ») ou au format décimal ; le test vérifie le code et le début du message jusqu'au premier nombre.

### À l'écran (overlay d'une situation)

1. Situation brouillon existante : les lignes sont modifiables comme à la création (désignation, total du contrat, % cumulé, TVA, ajout et suppression de ligne). L'avertissement « Pourcentages non modifiables ici » disparaît. « % précédent » reste en lecture seule et vient du serveur ; « À facturer » = cumulé - déjà facturé renvoyé par le serveur.
2. Sous le champ « % cumulé » : « Ne peut pas dépasser 100 % » si la valeur dépasse 100 ; « Ne peut pas être inférieur au % précédent (y %) » si elle est inférieure au % précédent. Tant qu'un message est affiché, « Enregistrer » et « Valider » sont désactivés. Plus de bornage silencieux de la valeur.
3. Une réponse 409 ou 422 du serveur s'affiche dans le message d'erreur actuel (`httpError`).
4. Situation validée ou facturée : lecture seule, inchangé.
5. Rendu par les blocs existants : `ProgressLineEditor` reçoit les erreurs par ligne comme `LineEditor` (`errors`, champ avec message sous le contrôle) ; aucun nouveau style, aucune valeur en dur.

## Critères d'acceptation

Les tests backend sont des tests HTTP sur la base jetable (fixtures `main_client` et `db`, comme `test_progress_vat.py`), dans un nouveau fichier de test du sujet. Montants envoyés en chaînes, relus en `Decimal`.

### CA1. Scénario principal : trois situations sur un marché à trois taux

Préparation : une organisation, un client, un BPU `accepted` de trois lignes à quantité 1, un contrat `progress_billing` qui le porte.

| Ligne | Montant du marché | TVA |
|---|---|---|
| L1 Gros œuvre | 10 000,00 | 20 % |
| L2 Menuiseries | 3 333,33 | 10 % |
| L3 Isolation | 1 234,57 | 5,5 % |
| Marché | 14 567,90 | |

Parcours, pour chaque situation : `POST /executions/from-contract/{id}`, `PATCH` des lignes avec les % du tableau (le corps ne contient ni `previous_pct` ni `previously_invoiced`), validation, `POST /executions/{id}/invoice` (mode `global`). La facture de S1 est validée (`POST /invoices/{id}/validate`) avant la création de S2.

Valeurs attendues des lignes enregistrées (% précédent, % cumulé, cumulé, déjà facturé, à facturer = HT, TVA) :

| | L1 | L2 | L3 |
|---|---|---|---|
| S1 | 0 ; 30 ; 3 000,00 ; 0,00 ; 3 000,00 ; 600,00 | 0 ; 33,33 ; 1 111,00 ; 0,00 ; 1 111,00 ; 111,10 | 0 ; 50 ; 617,29 (617,285) ; 0,00 ; 617,29 ; 33,95 |
| S2 | 30 ; 65 ; 6 500,00 ; 3 000,00 ; 3 500,00 ; 700,00 | 33,33 ; 66,67 ; 2 222,33 ; 1 111,00 ; 1 111,33 ; 111,13 | 50 ; 50 ; 617,29 ; 617,29 ; 0,00 ; 0,00 |
| S3 | 65 ; 100 ; 10 000,00 ; 6 500,00 ; 3 500,00 ; 700,00 | 66,67 ; 100 ; 3 333,33 ; 2 222,33 ; 1 111,00 ; 111,10 | 50 ; 100 ; 1 234,57 ; 617,29 ; 617,28 ; 33,95 |

Totaux attendus (HT / TVA / TTC), identiques pour la situation et pour sa facture :

| | HT | TVA | TTC |
|---|---|---|---|
| S1 | 4 728,29 | 745,05 | 5 473,34 |
| S2 | 4 611,33 | 811,13 | 5 422,46 |
| S3 | 5 228,28 | 845,05 | 6 073,33 |
| Somme des trois factures | 14 567,90 | 2 401,23 | 16 969,13 |

- [x] **CA1.1** Chaque ligne enregistrée de S1, S2 et S3 a exactement les valeurs du tableau des lignes.
- [x] **CA1.2** Chaque situation et sa facture ont les totaux du tableau ; par taux, les sommes HT et TVA des lignes de facture égalent celles des lignes de la situation.
- [x] **CA1.3** Somme des `subtotal_ht` des trois factures = 14 567,90 = somme des `cumulative_amount` de S3 = montant du marché ; par ligne : L1 10 000,00, L2 3 333,33, L3 1 234,57 (et non 1 234,58).
- [x] **CA1.4** Juste après sa création par `from-contract` et avant le `PATCH`, S2 a pour chaque ligne `previous_pct` et `current_pct` = % de S1, `previously_invoiced` = à facturer de S1, `line_invoice_amount` = 0,00, totaux 0,00 / 0,00 / 0,00. Même chose pour S3 avec les valeurs de S2 cumulées.
- [x] **CA1.5** `contracts.total_invoiced` vaut 4 728,29 après S1, 9 339,62 après S2, 14 567,90 après S3.
- [x] **CA1.6** La facture de S1, validée avant S2 : après S3, son numéro, son statut, ses totaux et ses lignes sont identiques à ceux relus juste après sa validation (critère 5 de la demande).

### CA2. Corriger un brouillon sans fausser le cumul

- [x] **CA2.1** S2 brouillon (après S1 facturée) reçoit deux `PATCH` successifs : d'abord 70 / 70 / 60, puis 65 / 66,67 / 50. Après le second, ses lignes et ses totaux sont ceux de S2 au CA1 ; `previous_pct` et `previously_invoiced` n'ont jamais changé entre les deux.
- [x] **CA2.2** Un `PATCH` dont les lignes portent `"previous_pct": "0"` et `"previously_invoiced": "0"` enregistre quand même les valeurs calculées par le serveur (CA1).
- [x] **CA2.3** Un `PATCH` sans `lines` (période seule) ne change ni les lignes ni les totaux.
- [x] **CA2.4** S1 `validated` puis S1 `invoiced` : `PATCH` des lignes répond 409, `DELETE` répond 409 ; lignes et totaux inchangés en base.

### CA3. Refus avec un message clair

Chaque refus est vérifié par le code HTTP, le message, et l'absence de changement en base (lignes, totaux, nombre de documents).

- [x] **CA3.1** S2 brouillon, `PATCH` avec L1 à 20 % (précédent 30 %) : 422, message « Ligne 1 : le pourcentage cumulé (... ) ne peut pas être inférieur à celui des situations précédentes ... ».
- [x] **CA3.2** `PATCH` avec L1 à 120 % : 422, message « Ligne 1 : le pourcentage cumulé ne peut pas dépasser 100 %. ». Même refus par `POST /executions`, y compris pour un document d'un autre type (commande) dont une ligne porte `current_pct` 120 (aujourd'hui 422 de Pydantic en anglais ; sans la borne du service, ce serait une erreur 500 sur la contrainte de base).
- [x] **CA3.3** `POST /executions` d'une situation avec `contract_id` du CA1 et des lignes portant les `source_line_id` du BPU, L1 à 20 % après S1 validée : 422, aucun document créé.
- [x] **CA3.4** S2 brouillon, `PATCH` avec L1 à `total_contract` 2 000,00 et 65 % (cumulé 1 300,00 < déjà facturé 3 000,00) : 422, message « Ligne 1 : le montant cumulé ... est inférieur au déjà facturé ... ».
- [x] **CA3.5** `PATCH` d'une situation avec deux lignes de même `source_line_id` : 422, message « Ligne 2 : cette ligne du marché figure déjà dans la situation. ».

### CA4. Cas limites

- [x] **CA4.1 Première situation** : S1 du CA1 (précédents à 0). Et une situation créée par `from-quote` sur un devis sans contrat : précédents à 0 ; une deuxième situation `from-quote` du même devis, après validation de la première, a pour précédent la première (engagement = devis).
- [x] **CA4.2 Situation à 100 % d'emblée** : S1 à 100 / 100 / 100 : à facturer 10 000,00 / 3 333,33 / 1 234,57, HT 14 567,90, TVA 2 401,23 (2 000,00 + 333,33 + 67,90), TTC 16 969,13. La situation suivante, pré-remplie à 100 %, a tout à 0,00 ; un `PATCH` à 100 % est accepté ; 100,01 % est refusé (CA3.2).
- [x] **CA4.3 Avancement nul** : la ligne L3 de S2 (CA1) vaut 0,00. Une situation enregistrée telle que pré-remplie (aucun avancement) a des totaux 0,00 / 0,00 / 0,00 ; sa validation et sa facturation se comportent comme aujourd'hui pour un montant nul (facture brouillon à 0,00, réponse 200, voir Q4).
- [x] **CA4.4 Ligne ajoutée au marché entre deux situations** : après S1 facturée (CA1), un avenant `accepted` du contrat ajoute L4 « Extension », 2 000,00 à 20 %. S2 `from-contract` contient L4 avec précédents à 0 et L1 à L3 avec les précédents du CA1. `PATCH` à 65 / 66,67 / 50 / 50 : L4 à facturer 1 000,00, TVA 200,00 ; S2 HT 5 611,33, TVA 1 011,13, TTC 6 622,46.
- [x] **CA4.5 Demi-centime sur un cumul** : L3 du CA1 (617,285 arrondi à 617,29 en S1, puis 617,28 en S3 et non 617,29).
- [x] **CA4.6 Situation supprimée au milieu** : S1 facturée ; S2 brouillon modifiée à 65 / 66,67 / 50 puis supprimée (`DELETE`, 200) ; S3 `from-contract` a pour précédent S1 seule ; à 100 / 100 / 100 : à facturer 7 000,00 / 2 222,33 / 617,28, HT 9 839,61, TVA 1 656,18 (1 400,00 + 222,23 + 33,95), TTC 11 495,79 ; S1 + S3 = 14 567,90. Situation annulée : le produit ne le permet pas (aucun statut d'annulation), rien à tester.
- [x] **CA4.7 Précédent changé entre deux brouillons** : S1 validée ; brouillon A (`from-contract`) et brouillon B (`POST /executions` avec `contract_id` et les `source_line_id`), tous deux à 65 / 66,67 / 50. A est validée. Valider B répond 409 avec le message de la table des refus, B inchangée. B reçoit ensuite un `PATCH` aux mêmes % : précédents = S1 + A, à facturer 0,00 partout ; sa validation répond 200.
- [x] **CA4.8 Ordre de facturation** : S1 validée non facturée ; S2 créée (précédent = S1), validée et facturée avant S1 ; puis S1 facturée sans 409. Somme des deux factures HT = cumul de S2.
- [x] **CA4.9 Duplication** : dupliquer S1 validée crée un brouillon qui garde `contract_id` et les `source_line_id` de ses lignes ; précédents = S1, à facturer 0,00 partout.
- [x] **CA4.10 Situation autonome** : deux situations `POST /executions` sans contrat ni devis, lignes sans `source_line_id` : chacune a ses précédents à 0 (inchangé). `backend/tests/test_progress_vat.py` reste inchangé et vert.
- [x] **CA4.11 Isolation** : une situation `validated` d'une autre organisation, insérée en base avec le même `contract_id` et les mêmes `source_line_id`, ne compte pas dans le précédent de S2.
- [x] **CA4.12 Situation déjà enregistrée avec un déjà facturé faux** : S1 facturée, puis une situation S2 insérée en base au statut `validated` (`validated_at` postérieur à celui de S1, mêmes `contract_id` et `source_line_id`) avec `previous_pct = 0`, `previously_invoiced = 0` et le cumul entier à facturer (comme le code actuel l'enregistre). La facturer répond 409 avec le message de la table des refus ; aucune facture créée ; S2 reste `validated`, lignes et totaux inchangés.

### CA5. Données et factures existantes

- [x] **CA5.1** Aucune migration (dernière migration toujours `0030`), aucun script, aucune requête qui modifie un document autre que celui en cours de création, de modification brouillon, de validation ou de facturation (plus `contracts.total_invoiced`, recalculé comme aujourd'hui).
- [x] **CA5.2** Une facture validée n'est ni recalculée ni modifiée (CA1.6) ; `services/invoices.py` est inchangé par le sujet (`git diff` vide, cité).
- [x] **CA5.3** Une situation `validated` ou `invoiced` n'est jamais recalculée : ni la validation, ni la facturation, ni une lecture ne réécrivent ses lignes ou ses totaux (CA2.4, CA4.12).

### CA6. Front

- [x] **CA6.1** Vitest : pour une situation brouillon existante, `buildExecutionPayload(form, false)` contient `lines`, sans `previous_pct` ni `previously_invoiced` ; le test `test_situation_existante_n_envoie_pas_ses_lignes` est remplacé par celui-ci.
- [x] **CA6.2** Vitest : une fonction pure de `src/lib/` rend, pour une ligne d'avancement, « Ne peut pas dépasser 100 % » au-dessus de 100, « Ne peut pas être inférieur au % précédent (y %) » sous le % précédent, rien sinon (bornes 100 et % précédent acceptées) ; le formulaire est bloqué tant qu'une ligne a un message. Le bornage silencieux disparaît (`test_situation_creation_avec_pourcentages_bornes` revu en conséquence).
- [x] **CA6.3** Vitest : `calcProgressLine` et `calcProgressTotals`, appliqués aux lignes de S2 et de S3 du CA1 telles que le serveur les renvoie (`previously_invoiced` compris), donnent les mêmes à facturer et les mêmes totaux HT / TVA / TTC que le backend.
- [x] **CA6.4** Écran : sur une situation brouillon existante, les lignes sont modifiables et l'avertissement « Pourcentages non modifiables ici » n'existe plus ; une situation validée ou facturée reste en lecture seule. Vérifié par lecture du code et, si les aperçus le permettent, sur `/kit` ; non vérifiable connecté sans déploiement (dit tel quel). Preuve : lecture à `4fefb41` (`ExecutionOverlay.tsx` : plus de `canEditProgressLines` ni d'avertissement, `readOnly` seul pour les lignes) ; **non vu à l'écran**.
- [x] **CA6.5** Les erreurs s'affichent par le mécanisme d'erreur de champ du kit (comme la remise de `LineEditor`) ; aucune classe de couleur en dur, aucun nouveau style. Les aperçus `/kit` restent cohérents (`pages/kit/preview.test.ts` vert).
- [x] **CA6.6** Contrôle `frontend` vert (vitest, `tsc`, build).

### CA7. Preuve du défaut

- [x] **CA7.1** Un commit qui ne contient que les tests backend du sujet est poussé sur `beta` avant toute correction ; l'exécution `Verification` de ce SHA est rouge. Rouges attendus : CA1 (S2 enregistre 6 500,00 / 2 222,33 / 617,29 à facturer au lieu de 3 500,00 / 1 111,33 / 0,00), CA1.4, CA1.5, CA2.1, CA2.2, CA3.1, CA3.3 à CA3.5, CA4.1 (seconde situation), CA4.2 (situation suivante), CA4.4, CA4.6 à CA4.9, CA4.11 (S2 sans précédent du tout), CA4.12 ; CA3.2 rouge sur le message (anglais aujourd'hui). Peuvent être verts avant correction : S1 seule si testée à part, CA1.6, CA2.3, CA2.4, CA4.1 (première situation), CA4.3 (situation seule), CA4.10 et CA5. Tout rouge pour une autre raison se corrige par un nouveau commit de tests seul ; le SHA rouge de référence est le dernier.
- [x] **CA7.2** Après correction, l'exécution du SHA final est verte et `git diff <SHA rouge> <SHA final> -- <fichier de test du sujet>` est vide.
- [x] **CA7.3** La note de livraison donne les numéros des deux exécutions (rouge, verte) et le nombre de tests en échec dans la rouge.

### CA8. Fin

- [x] **CA8.1** Contrôles `frontend` et `backend` verts sur le commit final de `beta` ; `usine.py verif` réussie. État : contrôles verts sur `4fefb41` (exécution 49085567492) ; `usine.py verif` réussie sur `4fefb41` et sur `64b8799` (clôture des specs, exécution 49086281039).
- [x] **CA8.2** Specs à jour à la clôture (liste ci-dessous) ; rien n'est déployé par le sujet (A et D ne se déploient qu'ensemble, Q2 du sujet A).

## Livré

Commits sur `beta` (base du sujet `94161ca`) : `c53c332` (T1, tests seuls, `backend/tests/test_progress_cumulative.py`, exécution 49083631643 rouge : 24 échecs), `f6a35a6` (T2, correction serveur, dérogation à la barrière « zone critique » motivée par CA7.2, exécution 49084453241 verte : 320 passés), `03533f6` (T3, règle de saisie du front), `4fefb41` (T4, écran, exécution 49085567492 verte : vitest 338). Chacun relu et accepté. **Non déployé.**

Preuves des critères backend (CA1 à CA5) : les 29 fonctions de test de `test_progress_cumulative.py` (dont une paramétrée par type de document pour CA3.2) (un par critère ou cas limite, noms en français : `test_lignes_des_trois_situations_au_centime` à `test_situation_enregistree_avec_un_deja_facture_faux_non_facturable`), rouges sur `c53c332` et verts sur `f6a35a6` sans modification (CA7.2, diff cité en note de livraison et accepté en revue, non relancé par l'analyste, sans accès à `git`) ; `test_progress_vat.py` et `test_executions.py` verts (CA4.10). Preuves front (CA6.1 à CA6.3, CA6.5) : `lib/validation.test.ts` (`progressPercentError`, `progressLineErrors`), `lib/executions.test.ts`, `lib/money.test.ts`, vitest 338 dans 49085567492.

État du code à `4fefb41` :
- `services/executions.py` : `_previous_by_line` (précédent par ligne du marché : `MAX(current_pct)`, `SUM(line_invoice_amount)` des situations validées ou facturées de l'engagement, filtre `organization_id` ; engagement devis = situations sans contrat de ce devis) ; `_line_dicts` (calcul et refus 422 avant toute écriture et tout numéro) ; `_assert_previous_unchanged` (409 à la validation d'un brouillon et à la facturation) ; `create_execution`, `update_execution`, `create_from_quote`, `create_from_contract` passent par eux ; `duplicate_execution` garde l'origine des lignes d'une situation.
- `schemas/execution.py` : `ExecutionLineIn.current_pct` = `Field(None, ge=0)` (borne `le=100` retirée, portée par le service pour tous les types).
- Front : `lib/validation.ts` (`progressPercent`, `progressPercentError`, `progressLineErrors`) ; `lib/executions.ts` (`canEditProgressLines` supprimé, lignes envoyées par `PATCH`, `progressPercent` partagé avec la règle de saisie) ; bloc `ProgressLineEditor` (prop `errors`, message par `Field` comme `LineEditor`) ; `ExecutionOverlay.tsx` (avertissement retiré, envoi bloqué par les erreurs).
- `services/invoices.py`, migrations : inchangés (dernière migration `0030`).

### Écarts entre prévu et livré

1. **Numéro de ligne des messages** = rang de la ligne dans la liste envoyée + 1, et non `position` + 1 (texte de la table des refus corrigé).
2. **Duplication d'une ancienne situation** : dupliquer une situation qui n'est plus la dernière de l'engagement (par exemple S1 après validation de S2) donne une copie dont le % est sous le précédent : 422 « ... ne peut pas être inférieur à celui des situations précédentes ... ». Conséquence de P4 et P8, voulue (aucune copie ne peut refacturer) ; CA4.9 ne testait que la duplication de la dernière.
3. **`progressPercent`** est exporté de `lib/validation.ts` et partagé avec `buildExecutionPayload` : la valeur envoyée et la valeur contrôlée sont lues de la même façon (vide ou illisible = 0).
4. **Valeur négative à l'écran** : bloquée par la règle « Ne peut pas être inférieur au % précédent (0 %) », pas par un message propre aux négatifs. Le serveur garde son 422 de validation (`ge=0`).
5. **Situation validée sans `validated_at`** (P12) : exclue du précédent d'une situation validée qui a une date ; si la situation facturée n'a elle-même pas de date, toutes les autres validées comptent.
6. **CA8.1** : `usine.py verif` non transmise à l'analyste à la clôture ; transmise ensuite (réussie sur `4fefb41` et sur `64b8799`, exécution 49086281039), critère coché le 2026-12-13.

Aucun comportement non demandé trouvé dans le code lu (`executions.py` lignes 136 à 260, 408 à 726, 753 à 1092 ; `schemas/execution.py` ; `validation.ts`, `executions.ts`, `ProgressLineEditor.tsx`, `ExecutionOverlay.tsx`).

### Relevés des revues (au tableau, non corrigés)

- Requêtes sans filtre `organization_id` restant dans `create_from_contract` : contrôle du brouillon existant, calcul de `situation_number`, lignes du BPU et des avenants (l'identifiant vient d'un contrat déjà contrôlé ; pas de fuite constatée).
- Validations simultanées sur un même engagement (voir « Relevés hors périmètre »).
- Précédents affichés périmés à l'écran jusqu'au rechargement si une autre situation est validée entre-temps (le serveur refuse ou recalcule, rien de faux n'est enregistré).
- Fonctions d'aide des tests (`test_progress_vat.py`, `test_progress_cumulative.py`) en double, à regrouper dans `conftest.py`.

## Hors périmètre

- **R3, situations séquentielles** (la précédente doit être `invoiced`) : non appliqué. La règle ci-dessus compte les situations validées non facturées, ce qui suffit à ne jamais refacturer (CA4.8). Reste au tableau.
- **R4, remise de ligne du BPU ignorée** dans `total_contract` : le « montant du marché » de Kerpta reste quantité x prix. Reste au tableau (montant légal).
- **Remise globale** (sujet B).
- **Avoir sur une facture de situation** : la situation reste `invoiced` et compte dans le précédent ; refaire une situation corrigée après avoir (spec 15, règle 1) n'existe pas. Voir Q3.
- **Facture brouillon issue d'une situation modifiée à la main** : possible aujourd'hui, elle casserait l'égalité « somme des factures = cumul ». Non bloqué par ce sujet. Voir Q5.
- **Situations autonomes** (« Nouveau document » de type Situation, sans contrat ni devis) : chaque situation repart de 0, comme aujourd'hui. Voir Q1.
- **`situation_number`** non posé par `POST /executions`, `from-quote` et `duplicate` : inchangé (la règle ci-dessus ne s'en sert plus).
- **`from-execution` vers une situation** (consolidation d'attachements) : non appelé par l'écran ; ses lignes gardent l'identifiant de la ligne d'exécution source, pas celui de la ligne du marché. Relevé.
- **Correction des données existantes** : aucune (critère 4 de la demande).
- Colonne « Déjà facturé » à l'écran, grisage d'une ligne déjà à 100 % (spec 15, règle 2) : non demandés.

## Contrats touchés

- `POST /executions`, `from-quote`, `from-contract`, `duplicate`, `PATCH /executions/{id}` (situations) : `previous_pct`, `previously_invoiced` et donc `line_invoice_amount`, `total_ht`, `total_vat` et les totaux du document changent pour toute ligne qui a un précédent. Nouveaux refus 422 (table des refus). Corps des requêtes inchangé. `ExecutionLineIn` : aucun champ ajouté (pas de champ de précédent en entrée), mais `current_pct` perd sa borne Pydantic `le=100` (la borne `ge=0` reste) ; le service refuse au-dessus de 100 % avec le message français numéroté, pour tous les types de documents d'exécution (`POST /executions`, `PATCH /executions/{id}`).
- `POST /executions/{id}/validate` et `POST /executions/{id}/invoice` d'une situation : nouveau refus 409 (précédent périmé).
- `POST /executions/{id}/duplicate` d'une situation : la copie garde `source_line_id` et `source_quote_id` de ses lignes.
- `contracts.total_invoiced` : juste pour les situations créées après le sujet.
- Front : `ProgressLineEditor` reçoit les erreurs par ligne (bloc du kit) ; `canEditProgressLines` est supprimé ; `buildExecutionPayload` envoie les lignes d'une situation brouillon existante et ne borne plus le %.
- Aucun schéma de base, aucune migration.

## Zones critiques concernées

- Montants et TVA : `services/executions.py` (calcul du précédent, refus, contrôles à la validation et à la facturation). `services/invoices.py` non modifié (CA5.2). Si le front touche `lib/money.ts` ou `lib/documentLines.ts`, test vitest dans le même commit.
- Isolation : toute requête nouvelle sur les situations précédentes filtre par `organization_id` (CA4.11) ; les deux requêtes de `prev_lines` actuelles (R6) sont remplacées.

## Specs de référence concernées (clôture)

- `docs/Agent/18 - Documents d'Execution.md` : contraintes de `execution_lines` (la contrainte `current_pct >= previous_pct` n'existe pas en base, elle est appliquée par le service), pré-remplissage « Contrat -> Situation », règles 3 (signalée), 4 et 9 (limite connue R1 à retirer), facturation (nouveau 409), duplication, borne de 100 % portée par le service pour tous les types (`ExecutionLineIn` sans `le=100`).
- `docs/Agent/15 - Contrats & Situations.md` : section « Situations d'avancement » (formule, déjà facturé, exemple chiffré), règles 1 à 3, gestion des erreurs, en renvoyant à la spec 18.
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : point 107 (modification des % d'une situation existante).
- `docs/Agent/19 - Refonte UI.md` §10 si l'écart des situations y figure ; `docs/Agent/00 - Contexte Implémenté.md` si elle décrit les situations.
- Tableau (`docs/usine/TABLEAU.md`) : ligne « Situations : un PATCH des lignes perdrait... » et R1 ; fiche, sections 6 et 7.

## Contradictions relevées

- **Spec 15 contre la demande** : la spec 15 calcule « montant période = (% actuel - % précédent) x montant » et « déjà facturé = % précédent x montant ». La demande exige que la somme des factures égale le cumul de la dernière au centime ; la formule de la spec 15 ne le garantit pas (CA4.5). La demande prime ; la spec 15 sera corrigée à la clôture.
- **Spec 18 contre la base** : la contrainte `CHECK current_pct >= previous_pct` annoncée n'existe pas (constat 8).
- **Spec 15, règle 3 et gestion des erreurs** : « une situation en brouillon existe déjà » (409) n'est appliqué que par `from-contract` ; `POST /executions` et `from-quote` créent un second brouillon. Le sujet ne l'interdit pas : le contrôle à la validation (CA4.7) rend le second brouillon sans danger.

## Documents déjà enregistrés (critère 4 de la demande)

Aucun n'est corrigé par le sujet. Le sujet A n'étant pas déployé, « Facturer » répondait 500 sur le serveur (clé étrangère de `assigned_to`) : il est probable qu'aucune facture issue d'une situation n'y existe ; les requêtes ci-dessous le confirment.

**Pourraient être faux** :
1. Toute situation qui a un engagement et une ligne dont la même ligne du marché figure dans une situation validée ou facturée antérieure : `previous_pct = 0`, `previously_invoiced = 0`, `line_invoice_amount` = tout le cumul, totaux surévalués. Brouillons, validées et facturées.
2. Les situations créées par `from-quote` (avec ou sans contrat) et par duplication (lignes sans `source_line_id`).
3. Les factures issues de ces situations, s'il en existe, et `contracts.total_invoiced` des contrats concernés.

**Après le sujet, sans correction** : un brouillon faux se corrige en renvoyant ses lignes (`PATCH`, ce que l'écran fait désormais à l'enregistrement). Une situation validée fausse est figée et sa facturation refusée (409, CA4.12) : elle reste bloquée jusqu'à une décision d'Emmanuel (Q2). Une facture validée fausse ne se corrige que par avoir.

**Requêtes en lecture seule, à lancer plus tard sur le serveur** (aucun nom de client affiché) :

```sql
-- 1. Lignes de situation dont le précédent enregistré diffère de celui que la règle calcule
--    (situations antérieures du même engagement, validées ou facturées, créées avant)
WITH sl AS (
  SELECT ed.organization_id, ed.id AS doc_id, ed.number, ed.status, ed.created_at,
         COALESCE('C:' || ed.contract_id::text, 'Q:' || ed.source_quote_id::text) AS engagement,
         el.source_line_id, el.previous_pct, el.current_pct,
         el.previously_invoiced, el.line_invoice_amount
  FROM execution_documents ed
  JOIN execution_lines el ON el.execution_document_id = ed.id
  WHERE ed.exec_type = 'progress'
    AND el.source_line_id IS NOT NULL
    AND (ed.contract_id IS NOT NULL OR ed.source_quote_id IS NOT NULL)
)
SELECT cur.organization_id, cur.number, cur.status, cur.source_line_id,
       cur.previous_pct, COALESCE(MAX(prev.current_pct), 0) AS pct_precedent_attendu,
       cur.previously_invoiced, COALESCE(SUM(prev.line_invoice_amount), 0) AS deja_facture_attendu,
       cur.line_invoice_amount
FROM sl cur
LEFT JOIN sl prev
  ON prev.organization_id = cur.organization_id
 AND prev.engagement = cur.engagement
 AND prev.source_line_id = cur.source_line_id
 AND prev.doc_id <> cur.doc_id
 AND prev.status IN ('validated', 'invoiced')
 AND prev.created_at < cur.created_at
GROUP BY cur.organization_id, cur.doc_id, cur.number, cur.status, cur.created_at, cur.source_line_id,
         cur.previous_pct, cur.previously_invoiced, cur.line_invoice_amount
HAVING cur.previously_invoiced <> COALESCE(SUM(prev.line_invoice_amount), 0)
    OR cur.previous_pct <> COALESCE(MAX(prev.current_pct), 0)
ORDER BY cur.organization_id, cur.created_at;

-- 2. Par ligne du marché : facturé cumulé (situations validées ou facturées) au-delà du montant de la ligne
SELECT ed.organization_id,
       COALESCE('C:' || ed.contract_id::text, 'Q:' || ed.source_quote_id::text) AS engagement,
       el.source_line_id, MAX(el.total_contract) AS montant_ligne,
       SUM(el.line_invoice_amount) AS facture_cumule, COUNT(DISTINCT ed.id) AS situations
FROM execution_documents ed
JOIN execution_lines el ON el.execution_document_id = ed.id
WHERE ed.exec_type = 'progress' AND ed.status IN ('validated', 'invoiced')
  AND el.source_line_id IS NOT NULL
GROUP BY 1, 2, 3
HAVING SUM(el.line_invoice_amount) > MAX(el.total_contract)
ORDER BY 1, 2;

-- 3. Situations à engagement dont des lignes n'ont pas de ligne du marché (duplication, saisie)
SELECT ed.organization_id, ed.number, ed.status, COUNT(*) AS lignes_sans_origine
FROM execution_documents ed
JOIN execution_lines el ON el.execution_document_id = ed.id
WHERE ed.exec_type = 'progress' AND el.source_line_id IS NULL
  AND (ed.contract_id IS NOT NULL OR ed.source_quote_id IS NOT NULL)
GROUP BY ed.id
ORDER BY 1, 2;

-- 4. Factures issues de situations, par statut (attendu : aucune, le sujet A n'est pas déployé)
SELECT inv.status, inv.number IS NOT NULL AS numerotee, COUNT(*)
FROM invoices inv
JOIN execution_documents ed ON ed.id = inv.execution_document_id
WHERE ed.exec_type = 'progress'
GROUP BY 1, 2;
```

Lecture : la requête 1 liste les lignes fausses (critère « créées avant » approché par `created_at`, la base ne garde pas l'ordre de validation des anciennes) ; la 2 dit si un marché a déjà été facturé au-delà de son montant ; la 3 compte les lignes que la règle ne peut pas rattacher ; la 4 dit si une facture est concernée. Si les requêtes 1 à 3 ne rendent rien, la question Q2 est close.

## Décisions prises pour Emmanuel

- **P1. Règle du centime** : cumul arrondi une fois (ROUND_HALF_UP), puis différence avec le déjà facturé. C'est la règle que demande le besoin ; elle remplace la formule de la spec 15.
- **P2. Déjà facturé = somme de ce que les situations précédentes ont facturé sur la ligne**, et non « cumul de la dernière ». Les deux sont égaux dans une suite normale. La somme protège en plus contre les situations anciennes fausses et contre un montant de marché modifié : le facturé total d'une ligne ne dépasse jamais son cumul, et un cumul inférieur au déjà facturé est refusé au lieu de produire une facture négative.
- **P3. Situations précédentes = validées ou facturées, validées avant**, de la même organisation et du même engagement (contrat, sinon devis). Les brouillons ne comptent jamais. Une validée non facturée compte, car elle est figée et sera facturée telle quelle (CA4.8). Le « dernier » ne dépend plus de `situation_number`.
- **P4. Le serveur seul calcule le précédent**, à chaque création et à chaque `PATCH` des lignes ; ce que le client envoie pour ces champs est ignoré. Aucun champ ajouté à `ExecutionLineIn`.
- **P5. Gardes à la validation et à la facturation** (409) quand le précédent enregistré n'est plus celui que la règle calcule : protège contre deux brouillons concurrents et contre les situations validées avant le sujet. Ne modifie aucune donnée.
- **P6. Pas de contrainte en base** pour `current_pct >= previous_pct` : appliquée par le service, sans migration.
- **P7. Codes HTTP** : 422 pour une saisie refusée (pourcentage, montant, ligne en double), 409 pour un état qui l'interdit (statut, précédent périmé). Messages de 409 existants inchangés.
- **P8. Duplication d'une situation** : garde l'origine des lignes, sinon la copie refacturerait tout le cumul. Les autres types de documents ne sont pas touchés.
- **P9. TVA** : chaque facture garde sa TVA arrondie par ligne (règle du sujet A). L'égalité exigée au centime porte sur le HT ; la somme des TVA des factures peut différer d'un centime par ligne et par situation d'une TVA calculée sur le cumul final. Dans le scénario du CA1, elles sont égales.
- **P11. Borne de 100 % portée par le service** (plan de l'architecte) : retirée de Pydantic pour rendre le message français avec le numéro de ligne, et appliquée à tous les types de documents d'exécution, sinon une commande ou un bon de livraison à plus de 100 % tomberait sur la contrainte de base (erreur 500).
- **P12. Situation validée sans `validated_at`** (plan de l'architecte) : exclue du précédent d'une situation validée, comptée dans celui d'un brouillon.
- **P10. Écran** : lignes d'une situation brouillon modifiables, message sous le champ et envoi bloqué au lieu du bornage silencieux, avec les blocs du kit.

## Questions

**Bloquantes : aucune.** Pas de migration, aucune donnée modifiée, la règle de calcul est celle que le besoin énonce, la facture et son calcul sont inchangés.

**Non bloquantes** (réponse par défaut appliquée) :
- **Q1. Situations autonomes** (« Nouveau document » de type Situation, sans contrat ni devis) : deux situations successives saisies à la main pour un même chantier refactureraient tout le cumul, faute de lien entre elles. Par défaut : inchangé dans ce sujet ; sujet séparé à décider (rattacher une situation saisie à un contrat ou à un devis, ou n'autoriser la création d'une situation que depuis un contrat ou un devis).
- **Q2. Situations déjà validées avec un déjà facturé faux** : bloquées à la facturation par P5 (409). Par défaut : bloquer, ne rien corriger ; lire d'abord les requêtes ci-dessus. S'il en existe, Emmanuel décide (sujet séparé, modification de données avec retour arrière).
- **Q3. Avoir sur une facture de situation** : la situation reste `invoiced` et son montant reste compté comme facturé. Par défaut : inchangé ; le parcours « avoir puis situation corrigée » (spec 15, règle 1) est un sujet séparé.
- **Q4. Situation sans avancement** : sa facturation crée une facture à 0,00 (comportement actuel, déjà testé par le sujet A). Par défaut : inchangé.
- **Q5. Facture brouillon issue d'une situation** : ses lignes restent modifiables à la main, ce qui casserait l'égalité avec le cumul. Par défaut : inchangé dans ce sujet ; à décider (interdire la modification des montants d'une facture issue d'un document d'exécution).

## Relevés hors périmètre (pour le tableau)

- `from-execution` vers une situation : lignes sans `total_contract` ni `current_pct`, et `source_line_id` = identifiant de la ligne d'exécution source, pas de la ligne du marché.
- `situation_number` jamais posé par `POST /executions`, `from-quote` et `duplicate` ; la facture issue a alors `situation_number` nul.
- **Deux validations simultanées sur un même engagement** (risque relevé par l'architecte) : les deux contrôles de P5 lisent le précédent avant que l'autre validation soit enregistrée et passent tous les deux ; deux situations ont alors le même précédent et l'avancement serait facturé deux fois. Fenêtre très courte (en pratique un utilisateur par chantier), non testable sans deux processus. Parade possible : verrou de ligne sur le contrat ou le devis (`SELECT ... FOR UPDATE`) dans `validate_execution`. Hors périmètre de ce sujet, à porter au tableau (montant légal).
- `POST /executions` et `from-quote` acceptent un second brouillon de situation sur un même contrat (seul `from-contract` le refuse).

## Journal
- 2026-12-13 : création (usine-analyste), d'après la demande d'Emmanuel transmise le 2026-12-13 par l'orchestrateur et le code de `beta` à `106716a`. Aucune migration nécessaire (colonnes présentes depuis `0030`). Décisions P1 à P10 prises sans validation préalable, selon le cadre de la demande ; aucune question bloquante.
- 2026-12-13 : écarts du plan de l'architecte reportés (usine-analyste, sur demande de l'orchestrateur). `ExecutionLineIn.current_pct` perd la borne `le=100` (aucun champ ajouté) ; refus au-dessus de 100 % par le service pour tous les types de documents d'exécution ; situation validée sans `validated_at` exclue du précédent d'une situation validée (P11, P12). Risque des deux validations simultanées ajouté aux relevés (hors périmètre, tableau). Critères modifiés : CA3.2 (message exact, autre type de document) ; table des refus, vocabulaire, contrats touchés.
- 2026-12-13 : clôture (usine-analyste), d'après le code lu à `4fefb41` et les exécutions transmises par l'orchestrateur (49083631643 rouge, 24 échecs ; 49084453241 verte, 320 passés ; 49085567492 verte, vitest 338). Statut « livrée », non déployée. Critères cochés sauf CA8.1 (`verif` non transmise) ; CA6.4 vérifié par lecture seulement. Écarts 1 à 6 et relevés des revues notés dans « Livré ». Specs de référence : 01 (exemple des situations), 15, 18, 19 (§ Suivi), 19b (points 88 et 107) ; tableau ; fiche sections 6 et 7. Non modifiée : 02 (décrit encore les anciennes tables `situations`, retard antérieur, au tableau).
- 2026-12-13 : retouches de la relecture de clôture (usine-analyste, demande de l'orchestrateur) : CA8.1 coché (`usine.py verif` réussie sur `4fefb41` et `64b8799`, exécution 49086281039) ; spec 01 (tables des situations : `execution_documents` / `execution_lines`), spec 15 règle 4 (acomptes sans BPU, vocabulaire actuel, non implémenté), spec 18 règle 4 (situation validée ou facturée sans `validated_at`) corrigées.
