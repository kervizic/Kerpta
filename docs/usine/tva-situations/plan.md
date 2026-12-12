# Plan - TVA des situations d'avancement

Spec : `docs/usine/tva-situations/spec.md` (commit `6bc1281`, statut prête). Code lu sur `beta` à `6bc1281` :
`services/executions.py` (entier), `services/invoices.py` (`_calc_invoice_line`, `create_invoice`),
`services/quotes.py` (`accept_quote`, `invoice_quote`), `services/contracts.py` (`update_contract_totals`),
`api/routes/executions.py`, `schemas/execution.py`, `schemas/invoices.py`, `core/dependencies.py`
(`get_org_context`), `main.py` (middleware `/setup`), `tests/conftest.py`, `tests/test_executions.py`,
`tests/test_ai_membership.py`, migrations 0001 (clients, quote_lines, contracts), 0027, 0030 ;
`frontend/src/lib/money.ts`, `lib/money.test.ts`, `components/app/executions/ExecutionOverlay.tsx`.

## Approche retenue

Une ligne de situation est chiffrée comme la ligne de facture qu'elle deviendra : `_calc_line` (déjà dans
`executions.py`, formule identique à `_calc_invoice_line`) appliqué à `{quantité 1, prix = line_invoice_amount,
taux, remise de ligne}`, exactement ce que `invoice_execution` transmet à `create_invoice`. Un petit helper
local porte ce calcul ; `_calc_progress_line` l'ajoute à son résultat (les lignes enregistrent alors
`total_ht`/`total_vat` sans toucher aux boucles d'insertion) et la branche `progress` de
`_calc_document_totals` somme ses HT et TVA. `invoice_execution` reçoit l'utilisateur et le passe à
`create_invoice`. Environ 25 lignes de code, aucun schéma, aucune dépendance, `invoices.py` intact.

## Approches écartées

| Approche | Ce qu'elle change | Pourquoi écartée |
|---|---|---|
| B. Importer `invoices._calc_invoice_line` dans `executions.py` | Construit un `InvoiceLineIn` Pydantic par ligne de situation | Garantie « même fonction » séduisante, mais fait dépendre le calcul d'exécution d'une fonction privée et d'un schéma d'entrée d'un autre service (validation Pydantic à chaque ligne, `vat_rate` obligatoire alors que les lignes du test P7 n'en ont pas). `_calc_line` a la même formule, déjà testée (`TestCalcLigneQuantite`), et l'égalité réelle avec la facture est prouvée de bout en bout par CA2/CA3.2. La fusion des deux formules dupliquées va au tableau : elle toucherait `invoices.py` (interdit par CA2.4) |
| C. `_calc_document_totals` somme `total_ht`/`total_vat` pour tous les types (supprimer la branche `progress`) | Plus court | Casse `test_totaux_avancement` (lignes sans `total_ht` : HT attendu 5000, obtenu 0), contraire à P7 et CA1.6 |
| D. Recalculer à la lecture ou à la validation (SQL ou service) | `get_execution`, `validate_execution` | Réécrirait des données existantes en douce : interdit (P5, CA6.2) |

## Contrats

### `backend/app/services/executions.py`

```python
def _progress_invoice_amounts(line: dict) -> dict:
    """HT et TVA de la ligne de facture issue d'une ligne de situation :
    quantite 1, prix = line_invoice_amount, taux et remise de la ligne (regle de la facture)."""
    return _calc_line({
        "quantity": 1,
        "unit_price": line.get("line_invoice_amount", 0),
        "vat_rate": line.get("vat_rate", 0),
        "discount_percent": line.get("discount_percent", 0),
    })
```

- `_calc_progress_line(line) -> dict` : rend en plus `total_ht` et `total_vat`
  (= `_progress_invoice_amounts({**line, "line_invoice_amount": line_invoice_amount})`). Clés existantes et
  calcul de `cumulative_amount`, `previously_invoiced`, `line_invoice_amount` inchangés (CA1.2). `create_execution`
  et `update_execution` font déjà `ld.update(calc)` puis insèrent `ld["total_ht"]`, `ld["total_vat"]` :
  aucune ligne à changer dans ces deux fonctions.
- `_calc_document_totals(lines, "progress")` : HT = somme des `total_ht`, TVA = somme des `total_vat` de
  `_progress_invoice_amounts(line)` pour chaque ligne ; TTC = HT + TVA ; quantize final inchangé (sans effet sur
  des sommes à 2 décimales). Branche des autres types inchangée (CA1.6).
- `invoice_execution(org_id: uuid.UUID, exec_id: str, user_id: uuid.UUID, data: ExecutionInvoiceRequest, db: AsyncSession)`
  (ordre de `validate_execution` : organisation, document, utilisateur, ..., session) ;
  `create_invoice(org_id, user_id, invoice_data, db)` au lieu de `uuid.UUID(int=0)` (CA2.3, P4).
- Même fonction, retour : `"invoice_number": None` au lieu de `inv["number"]`. **Défaut non relevé par la spec** :
  `create_invoice` rend `{"id", "proforma_number"}`, sans clé `number` ; la ligne 1058 lève `KeyError` après le
  `commit` final, donc « Facturer » répond 500 même une fois la clé étrangère satisfaite (facture créée en base,
  réponse en erreur). `None` est la valeur juste : le numéro FA n'existe qu'à la validation de la facture, comme
  `invoice_number` de `GET /executions/{id}` (`inv.number`), et le front accepte déjà `string | null`
  (`useExecutions.ts` ligne 102, `ExecutionOverlay.tsx` ligne 109 : message « Facture créée »). Forme de la
  réponse inchangée.

### `backend/app/api/routes/executions.py`

`invoice_execution` : `exec_svc.invoice_execution(ctx.org_id, exec_id, ctx.user_id, data, db)`. URL, corps et
forme de réponse inchangés.

### `backend/app/services/quotes.py` (appelant imposé par la signature)

`invoice_quote` ligne 531 : `invoice_execution(org_id, execution_id, uuid.UUID(int=0), ExecutionInvoiceRequest(), db)`.
Comportement strictement inchangé (identifiant nul explicite, au lieu d'implicite) : la correction de ce chemin
est R2, hors sujet (il appelle aussi `validate_execution` avec l'identifiant nul, colonne `validated_by` sous clé
étrangère : passer l'utilisateur ici ne suffirait pas).

### Données

Aucune migration, aucun `UPDATE` nouveau. Écritures du sujet : lignes et totaux du document en cours de création
ou de modification brouillon (déjà existantes), facture créée par `invoice_execution` (déjà existante).

## Tâches

### T1 - Écrire les tests rouges de la TVA des situations
- Périmètre : `backend/tests/test_progress_vat.py` (nouveau, seul fichier du commit). Aucun fichier de `app/`,
  ni `conftest.py`, ni `test_executions.py`.
- Moyen : HTTP sur l'application réelle par la fixture `main_client` (+ `db` pour préparer et relire), pour que
  les tests ne dépendent ni de la signature interne de `invoice_execution` ni des helpers : ils tournent tels
  quels avant et après T2 (CA4.2). Fixture locale `org` : `platform_config` (`setup_completed = true`, sinon le
  middleware redirige vers `/setup`), utilisateur, organisation, adhésion `owner`, client, deux devis minimaux
  (`id, organization_id, number, issue_date`, pour `source_quote_id`) ; en-têtes `auth_header(...)` +
  `X-Organization-Id`. Montants envoyés en chaînes, relus en `Decimal` (base) ou `Decimal(json)` (API), jamais en
  flottant. Relecture après chaque appel par la session `db` (lecture validée).
- Tests (noms en français, un comportement par test) :
  - CA3.1, paramétré sur les 9 cas du tableau CA3 : `POST /executions` (`exec_type = progress`, remise de ligne
    dans le corps pour les deux cas « remise ») ; `execution_documents` et chaque `execution_lines` ont les
    valeurs exactes du tableau ; `cumulative_amount`, `previously_invoiced`, `line_invoice_amount` aussi (CA1.2).
  - CA1.1 et CA1.3 : cas « plusieurs taux » relu par `GET /executions/{id}` et `GET /executions?exec_type=progress`
    (trois totaux) ; sommes par taux des lignes en base = ventilation du tableau.
  - CA1.5 : situation créée avec une ligne, puis `PATCH` des lignes du cas « plusieurs taux » : mêmes valeurs.
  - CA1.4 : contrat avec BPU (lignes `quote_lines` à 20, 10 et 5,5 %) ; `from-contract` (pourcentages à 0), `PATCH`
    à 50 %, validation, second `from-contract` (pré-rempli à 50 %) : pour chaque ligne enregistrée,
    `total_ht = arrondi(line_invoice_amount × (1 - remise/100))`, `total_vat = arrondi(total_ht × taux/100)`, totaux
    = sommes, et au moins une TVA non nulle. Assertions relatives à `line_invoice_amount` enregistré, pour ne pas
    figer le défaut R1 (que le sujet D corrigera).
  - CA3.2, paramétré sur les 8 cas avec ligne : validation, `POST /executions/{id}/invoice` (mode `global`) en 200,
    une facture dont `subtotal_ht`, `total_vat`, `total_ttc` égalent ceux de la situation.
  - CA3.2 « Sans ligne » : facturation en 422 « Aucune ligne facturable », aucune ligne dans `invoices`.
  - CA2.1 : cas « plusieurs taux » facturé en `global` : sommes par taux des `invoice_lines` = sommes par taux des
    `execution_lines`.
  - CA2.2 : lignes du cas « plusieurs taux » réparties sur les deux devis (`source_quote_id`), mode `by_origin` :
    deux factures, sommes HT/TVA/TTC au total et par taux égales à la situation.
  - CA2.3 : `invoices.assigned_to` = l'utilisateur de l'en-tête.
  - CA6.2 (a) : situation insérée telle quelle en base (`total_vat = 0`, `total_ttc = subtotal_ht`, ligne à 20 %
    avec `total_ht = total_vat = 0`), validée par l'API puis lue : totaux et lignes inchangés.
  - CA6.2 (b) : la même, validée puis facturée : la situation garde `total_vat = 0` et ses lignes inchangées.
- Résultat attendu sur ce SHA (à vérifier dans le journal du job, test par test) :
  - rouges sur une assertion de montant : CA3.1 « plusieurs taux », « demi-centime TVA », « demi-centime cumul »,
    « TVA à 0 % » (ligne : `total_ht` 0 au lieu de 1000.00), « remise 100 % », « remise et demi-centime »,
    « montant négatif » ; CA1.1/CA1.3, CA1.4, CA1.5 ;
  - rouges sur la création de facture (500 : clé étrangère `fk_invoices_assigned_to`, puis `KeyError`) : les 8 CA3.2,
    CA2.1, CA2.2, CA2.3, CA6.2 (b) ;
  - verts : CA3.1 « montant nul » et « sans ligne », CA3.2 « sans ligne », CA6.2 (a), et tout le reste de la suite.
  Un rouge pour une autre raison (fixture, colonne obligatoire oubliée, redirection 302) se corrige **dans T1**,
  par un nouveau commit de tests seul, avant T2 : le SHA rouge de référence est le dernier de T1.
- Fait quand : commit poussé seul ; exécution `Verification` de son SHA terminée, job `backend` rouge avec
  exactement les échecs listés ci-dessus, job `frontend` vert ; numéro d'exécution et nombre de tests en échec
  notés dans la note de livraison (CA4.1, CA4.3). `usine.py verif` refusera ce SHA : attendu, rien ne part de lui.
- Tests à écrire : ceux du périmètre (intégration HTTP sur la base jetable).
- Zone critique : non (tests seuls, hors barrière).
- Dépend de : -

### T2 - Enregistrer la TVA des situations et l'auteur de la facture issue
- Périmètre : `backend/app/services/executions.py` (`_progress_invoice_amounts` nouveau, `_calc_progress_line`,
  `_calc_document_totals`, `invoice_execution`), `backend/app/api/routes/executions.py` (une ligne),
  `backend/app/services/quotes.py` (ligne 531, identifiant nul explicite). **Aucun fichier de test modifié ou ajouté.**
- Fait quand : poussé seul après l'observation du rouge de T1 ; job `backend` vert, y compris
  `test_executions.py` inchangé (CA1.6, P7) ; `git diff <SHA rouge> HEAD -- backend/tests/` vide, cité (CA4.2) ;
  `git diff <SHA de départ> HEAD -- backend/app/services/invoices.py backend/migrations/` vide, cité (CA2.4, CA6.1) ;
  note de livraison : relecture des requêtes du diff, aucune écriture dans `invoices`/`invoice_lines` hors
  `create_invoice` appelé par `invoice_execution` (CA6.3). Couvre CA1.1 à CA1.6, CA2.1 à CA2.4, CA3.1, CA3.2,
  CA6.1 à CA6.3.
- Tests à écrire : aucun ; la preuve est T1, inchangé.
- Barrière zone critique : **dérogation** dans le message de commit, par exemple
  `Derogation-usine: correction prouvee par les tests de T1 (<SHA rouge>, execution <n>), qui doivent rester inchanges entre rouge et vert (CA4.2 de la spec tva-situations)`.
  Justification : la spec exige que la preuve soit un commit de tests seul, puis une correction sans toucher les
  tests. Ajouter dans T2 un test « pour la barrière » serait soit un doublon de T1, soit un test qui aurait dû être
  rouge dans T1 et qu'on aurait soustrait à la preuve : dans les deux cas un test de façade. La dérogation est
  journalisée et remontée à Emmanuel ; elle ne couvre que ce commit. Même précédent que le sujet numérotation,
  sans le prétexte d'une fonction nouvelle à tester.
- Zone critique : **oui** (`executions.py`, `quotes.py`).
- Dépend de : T1 (rouge observé et noté).

### T3 - Croiser les montants des situations côté front et corriger les commentaires
- Périmètre : `frontend/src/lib/money.test.ts` (nouveau `describe` CA5.1), `frontend/src/lib/money.ts`
  (commentaire lignes 196 à 201 seulement), `components/app/executions/ExecutionOverlay.tsx` (commentaire lignes
  132 et 133 seulement). Aucun code exécuté ne change (CA5.2).
- Tests : `calcProgressTotals` sur les 7 cas du tableau CA3 sans remise de ligne (plusieurs taux, demi-centime
  TVA, demi-centime cumul, montant nul, TVA à 0 %, montant négatif, sans ligne) : HT, TVA, TTC et `vatByRate`
  égaux aux valeurs du backend (`toEqual` sur l'objet complet, comme les tests existants). Verts dès l'écriture :
  le front appliquait déjà la règle (P6).
- Nouveau texte des commentaires : la situation est enregistrée par le backend avec ces mêmes totaux
  (`_calc_progress_line`, `_calc_document_totals`), égaux à ceux de la facture issue ; plus d'« écart signalé ».
- Fait quand : contrôles `frontend` et `backend` verts sur le SHA ; `python3 ~/.claude/usine/usine.py verif`
  accepté sur le commit final (CA5.1 à CA5.3, CA7.1).
- Zone critique : oui (`money.ts`) ; le test est dans le même commit, sans dérogation.
- Dépend de : T2 (le commentaire ne devient vrai qu'après la correction).

Tailles estimées hors tests et documentation : T1 0, T2 environ 25 lignes, T3 environ 8. Aucune n'approche 800.
Ordre d'envoi : chaque tâche poussée seule, contrôles attendus jusqu'au bout (`gh run watch`) avant la suivante
(un envoi groupé n'a de contrôles que sur son dernier commit).

Clôture (hors tâches de développement) : l'analyste met à jour les specs de référence listées par la spec (18,
15, 02, 19 §10 et 19b point 107, 00), la fiche (section 7, « aucun calcul de montant n'est testé sur la base »
n'est plus vrai) et le tableau. Aucun document d'architecture du dépôt ne décrit la structure touchée : rien à
créer.

## Décisions du propriétaire

Aucune ne bloque : ni montant légal modifié (la facture et son calcul sont inchangés), ni schéma, ni donnée
existante. Q1 (situations déjà enregistrées) et Q2 (ordre avec le sujet D) restent au tableau avec les réponses
par défaut de la spec.

Décisions prises à sa place (réversibles) :
- Calcul par `_calc_line` local plutôt que par import de `_calc_invoice_line` (approche B écartée).
- `invoice_number` rendu à `null` par `POST /executions/{id}/invoice` (au lieu d'un `KeyError`).
- Dérogation à la barrière zone critique sur T2, motivée par CA4.2.
- Tests par HTTP (`main_client`) plutôt que par appel direct du service.

## Écarts avec la spec (à reporter par l'analyste)

1. **Second défaut bloquant de CA2.3 non relevé** : `KeyError: 'number'` dans `invoice_execution` (ligne 1058),
   après le `commit`. Corrigé dans T2 (dans le périmètre de CA2.3, « crée la facture sans erreur ») ; le constat de
   la spec est à compléter.
2. **`quotes.py` est touché** : `invoice_quote` (ligne 531) appelle `invoice_execution` ; le changement de
   signature l'impose. Comportement inchangé (identifiant nul explicite). La section « Zones critiques concernées »
   de la spec ne cite que `executions.py` ; elle doit ajouter `quotes.py`, et R2 doit citer aussi cet appel.
3. **CA1.6** nomme `TestCalcDocumentTotals` et `TestCalcLine` ; les classes réelles sont `TestCalcTotauxDocument`,
   `TestCalcLigneQuantite`, `TestCalcLigneAvancement`, `TestReglesMetier`. Le plan garde `test_executions.py`
   entier inchangé, ce qui couvre l'intention.
4. **CA4.1** : le cas « TVA à 0 % » sera rouge à la création (ligne enregistrée avec `total_ht = 0` au lieu de
   1000.00) ; la spec le classait parmi ceux qui « peuvent être verts ». Compatible avec le texte, dit pour éviter
   une fausse alerte à la lecture du rouge.

## Risques

- **Rouge pour une mauvaise raison** (colonne obligatoire oubliée dans la préparation, middleware `/setup` qui
  redirige en 302, contrainte `CHECK` sur `clients.type`) : se lit dans le journal du job T1, test par test, contre
  la liste attendue ci-dessus ; corrigé par un nouveau commit de tests avant T2.
- **Égalité situation = facture qui ne tiendrait plus plus tard** : si quelqu'un change `_calc_invoice_line` sans
  `_calc_line`, CA3.2, CA2.1 et CA2.2 deviennent rouges (preuve de bout en bout, pas par construction).
- **Remise globale** (sujet B) : ni la situation ni la facture ne la déduisent ; aucun test de ce sujet ne
  l'emploie, l'égalité reste vraie. Le sujet B devra revoir ces tests.
- **CA1.4 et le défaut R1** : assertions relatives au `line_invoice_amount` enregistré, pour que le sujet D puisse
  corriger le cumul sans réécrire ce test.
- **Chemin `invoice_quote`** : reste en erreur comme aujourd'hui (R2), non testé ici ; aucune régression puisque
  l'identifiant transmis est le même.
- **`contracts.total_invoiced`** : change seulement pour une situation créée par l'API avec remise de ligne (son HT
  devient celui de la facture), comme le dit la spec ; aucun chemin de l'écran ne pose de remise de ligne.
