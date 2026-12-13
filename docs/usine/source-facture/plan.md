# Plan - Document d'exécution source d'une facture

Spec : `docs/usine/source-facture/spec.md` (commit `54688a5`, statut prête). Code lu sur `beta` à `54688a5` :
`services/invoices.py` (`list_invoices`, `create_invoice`, `get_invoice`, `send_invoice`), `schemas/invoices.py`
(entier), `api/routes/invoices.py` (routes), `schemas/execution.py`, `tests/test_display_status.py` (fixtures),
`tests/test_progress_vat.py` (helpers) ; `frontend/src/lib/invoices.ts` (types), `lib/invoices.test.ts` (fabrique
`inv`), `lib/executions.ts` (`EXEC_TYPES`, `execTypeLabel`, imports), `components/app/invoices/InvoiceHeaderFields.tsx`
(entier), `InvoiceOverlay.tsx` (appel), `pages/kit/previewDocuments.ts` (`makeInvoice`, adaptateur `/invoices`),
`pages/kit/preview.test.ts`. Plan suivi pour le découpage : `docs/usine/cumul-situations/plan.md`.

## Approche retenue

Jointure dans les deux requêtes de lecture existantes : `LEFT JOIN execution_documents ed ON ed.id =
i.execution_document_id AND ed.organization_id = i.organization_id`, qui rend `ed.id`, `ed.exec_type`, `ed.number`
sous les trois noms du contrat. Le filtre d'organisation est dans la condition de jointure : un document absent ou
d'une autre organisation donne trois `null` ensemble, par construction, sans branche Python. Le fragment (colonnes et
jointure) est une constante de module de `invoices.py`, sur le modèle d'`INVOICE_DISPLAY_STATUS`, utilisée par `list_invoices` et `get_invoice`
(deuxième cas réel). `InvoiceOut` gagne trois champs nullables. Front : une fonction pure rend le libellé, la fiche le
lit dans la facture et cesse d'appeler `useExecution`. Aucune migration, aucune dépendance, aucune écriture.

## Approche écartée

**Requête séparée** : après la lecture des factures, un `SELECT id, exec_type, number FROM execution_documents WHERE
organization_id = :org_id AND id = ANY(:ids)` puis fusion en Python dans chaque fonction. Même résultat, mais deux
allers-retours, une boucle de fusion à écrire deux fois (ou un helper de plus), et un oubli possible du filtre dans
l'une des deux fonctions. La jointure tient en une ligne par requête, `execution_documents.id` est la clé primaire
(aucune ligne dupliquée, `COUNT(*)` de la liste inchangé) et la colonne `invoices.execution_document_id` est déjà lue.

Écartée aussi : le « correctif d'une ligne » de 19b point 110 (ajouter `execution_document_id` à `InvoiceOut`), qui
renverrait l'identifiant d'un document d'une autre organisation (spec, contradictions relevées).

## Contrats

### `backend/app/services/invoices.py`

```python
# Document d'exécution source, lu à la demande et filtré par l'organisation de la facture :
# absent, supprimé ou d'une autre organisation = trois null.
EXECUTION_SOURCE_COLUMNS = (
    "ed.id::text AS execution_document_id, "
    "ed.exec_type AS execution_document_type, "
    "ed.number AS execution_document_number"
)
EXECUTION_SOURCE_JOIN = (
    "LEFT JOIN execution_documents ed "
    "ON ed.id = i.execution_document_id AND ed.organization_id = i.organization_id"
)
```

- `list_invoices`, requête des éléments : `i.execution_document_id::text` remplacé par `{EXECUTION_SOURCE_COLUMNS}`,
  `{EXECUTION_SOURCE_JOIN}` ajouté après `LEFT JOIN clients c`. Requête `COUNT(*)` inchangée.
- `get_invoice` : mêmes deux changements. Requête des lignes inchangée.
- Rien d'autre dans le fichier (CA4.2) : aucune requête d'écriture, aucun calcul.

### `backend/app/schemas/invoices.py`

`InvoiceOut` (donc `InvoiceDetailOut`) : après `contract_id`,
```python
execution_document_id: str | None = None
execution_document_type: str | None = None
execution_document_number: str | None = None
```
Défaut `None`, pas d'`exclude_none` sur les routes : les trois clés sont toujours présentes. `situation_id` laissé
tel quel (hors périmètre). `InvoiceCreate` inchangé.

### `frontend/src/lib/invoices.ts`

- `Invoice` (liste et détail) : `execution_document_id: string | null`, `execution_document_type: string | null`,
  `execution_document_number: string | null`. Le champ optionnel commenté « ABSENT du schéma » de `InvoiceDetail`
  disparaît.
- ```ts
  /** « Situation SA-2026-0004 » ; null sans type ou sans numéro. Libellé du registre EXEC_TYPES. */
  export function invoiceSourceLabel(
    invoice: Pick<Invoice, 'execution_document_type' | 'execution_document_number'>,
  ): string | null
  ```
  S'appuie sur `execTypeLabel` de `lib/executions.ts` (aucune dépendance circulaire : `executions.ts` n'importe pas
  `invoices.ts`). Champs absents (`undefined`) traités comme `null`.

### `frontend/src/components/app/invoices/InvoiceHeaderFields.tsx`

Prop `executionId?: string | null` remplacée par `sourceLabel?: string | null` ; `useExecution` et `execTypeLabel`
retirés ; la `DescriptionList` existante s'affiche si `sourceLabel` est non vide. `InvoiceOverlay.tsx` passe
`sourceLabel={detail.data ? invoiceSourceLabel(detail.data) : null}` (nouvelle facture : `detail.data` absent, rien).

## Tâches

### T1 - Écrire les tests rouges de la source d'une facture
- Périmètre : `backend/tests/test_invoice_source.py` (nouveau, **seul fichier du commit**). Ni `conftest.py`, ni
  autre test, ni `app/`.
- Moyen : HTTP sur l'application réelle (`main_client`), `db` pour préparer (`UPDATE` des CA2.3 et CA3, `INSERT` des
  devis du CA1.3 si aucune route ne les pose plus simplement) et relire ; `auth_header` + `X-Organization-Id`. Aucun
  import de `app.`. Fixture locale : installation terminée, deux organisations A et B, chacune avec son membre
  `owner` et son client, et les données d'organisation dont `validate` et `send` ont besoin (reprendre ce que fait
  `test_progress_cumulative.py`, copié, pas importé). Helpers : créer un document (`POST /executions`), valider,
  facturer (`mode`), lire la facture par `GET /invoices/{id}` et son élément dans `GET /invoices`, assertion
  « trois clés présentes et égales à » (CA intro).
- Tests, un par critère, noms en français, identifiant en commentaire : CA1.1 paramétré sur les quatre types, CA1.2,
  CA1.3, CA1.4, CA1.5, CA2.1, CA2.2, CA2.3, CA3.1, CA3.2, CA3.3, CA3.4 **en deux tests** (`..._a_voit_sa_source`,
  `..._b_recoit_404`) pour que la liste rouge/vert ci-dessous se lise test par test, CA4.1.
- Résultat attendu sur ce SHA (journal du job `backend`, test par test) :
  - rouges (clé absente de la réponse) : CA1.1 x4, CA1.2, CA1.3, CA1.4, CA1.5, CA2.1, CA2.2, CA2.3, CA3.1, CA3.2,
    CA3.4 A, soit 14 (le « 15 » initial était une erreur d'addition, corrigée à la clôture) ;
  - verts : CA3.3, CA3.4 B (404), CA4.1, et tout le reste de la suite.
  Un rouge pour une autre raison (500, 302 vers `/setup`, validation de facture refusée faute de donnée, `INSERT`
  incomplet) se corrige dans T1 par un nouveau commit de tests seul ; le SHA rouge de référence est le dernier (CA6.1).
- Fait quand : commit poussé seul, exécution `Verification` terminée, `backend` rouge avec exactement ces 14 échecs,
  `frontend` vert ; numéro d'exécution, nombre et noms des échecs dans la note de livraison (CA6.1, CA6.3).
  `usine.py verif` refusera ce SHA : attendu.
- Zone critique : non. Dépend de : -

### T2 - Rendre la source d'une facture dans l'API
- Périmètre : `backend/app/services/invoices.py` (deux constantes, deux requêtes de lecture),
  `backend/app/schemas/invoices.py` (trois champs). **Aucun fichier de test modifié ou ajouté.** Environ 20 lignes.
- Fait quand : poussé seul après le rouge de T1 ; `backend` vert, toute la suite comprise (`test_display_status.py`
  relit les factures) ; `git diff <SHA rouge> HEAD -- backend/tests/` vide, cité (CA6.2) ;
  `git diff 54688a5 HEAD -- backend/migrations/ backend/app/services/executions.py backend/app/services/pdf.py` vide
  et diff de `invoices.py` cité, lectures seules (CA4.2) ; note : la jointure filtre par `organization_id` (CA3).
  Couvre CA1 à CA4 et CA6.2.
- Barrière zone critique : **dérogation** dans le message, par exemple
  `Derogation-usine: correction prouvee par les tests de T1 (<SHA rouge>, execution <n>), qui doivent rester inchanges entre rouge et vert (CA6.2 de la spec source-facture)`.
  Même motif qu'aux sujets précédents : un test ajouté ici serait un doublon de T1 ou soustrait à la preuve.
- Zone critique : **oui** (`invoices.py`). Dépend de : T1 (rouge observé et noté).

### T3 - Afficher la source dans la fiche facture
- Périmètre : `frontend/src/lib/invoices.ts` (types, `invoiceSourceLabel`), `lib/invoices.test.ts` (fabrique `inv`
  complétée, tests), `components/app/invoices/InvoiceHeaderFields.tsx`, `InvoiceOverlay.tsx` (une prop),
  `pages/kit/previewDocuments.ts` (trois champs dans `makeInvoice` ; une facture factice non brouillon, non avoir,
  avec `progress` / un numéro `SA-2026-...` et un identifiant de situation des aperçus si l'un existe), 
  `pages/kit/preview.test.ts`.
- Tests (vitest) : `invoiceSourceLabel` rend « Commande BC-2026-0001 », « Bon de livraison BL-2026-0002 »,
  « Attachement AT-2026-0003 », « Situation SA-2026-0004 », attendus construits depuis `EXEC_TYPES` et pas recopiés ;
  `null` pour les trois `null`, champs absents, type sans numéro, numéro sans type (CA5.1). `preview.test.ts` : sur
  `GET /invoices/{id}` de l'adaptateur, la facture choisie a sa source, une autre a les trois champs à `null` (CA5.4).
- Fait quand : `frontend` et `backend` verts ; relecture : plus d'`useExecution` ni de `GET /executions/{id}` dans la
  fiche, ligne absente sans source et en création, `DescriptionList` seul, aucune classe ni valeur en dur, commentaire
  « ABSENT du schéma » supprimé (CA5.2, CA5.3, CA5.5) ; aperçu `/kit?ecran=factures` consulté s'il est déployé,
  parcours connecté dit non vérifié ; `usine.py verif` acceptée sur le commit final (CA7.1).
- Zone critique : non. Dépend de : T2 (contrat livré).

Tailles hors tests et documentation : T1 0, T2 environ 20, T3 environ 40. Chaque tâche poussée seule, contrôles
attendus jusqu'au bout (`gh run watch`) avant la suivante. Rien n'est déployé sans accord d'Emmanuel.

Clôture (analyste, hors tâches) : specs 18, 19b point 110, 01, 02 (`situation_id` -> `execution_document_id`), 19
étape 4a, 00 si concernée ; fiche sections 6 et 7 ; tableau. Aucun document d'architecture du dépôt ne décrit la
structure touchée.

## Décisions du propriétaire

Aucune ne bloque : lecture seule, aucune migration, aucune donnée modifiée, contrat public étendu par ajout seulement.
Q1 à Q4 de la spec restent au tableau avec leurs réponses par défaut.

Décisions prises à sa place (réversibles) :
- Jointure filtrée dans les deux requêtes (fragment partagé) plutôt qu'une requête séparée.
- Filtre `ed.organization_id = i.organization_id` dans la condition de jointure (équivalent à `:org_id`, la facture
  étant déjà filtrée), pour que le fragment n'impose aucun paramètre.
- Les trois champs dans le type `Invoice` (liste comprise), puisque l'API les rend aussi dans la liste ; la liste
  n'en affiche rien (E5).
- La fiche reçoit un libellé (`sourceLabel`) plutôt que la facture entière : le composant reste sans logique.

## Écarts avec la spec (à reporter par l'analyste)

1. **CA3.4 en deux tests** : la spec le compte pour moitié rouge, moitié vert ; le plan en fait deux tests pour que
   la liste attendue soit vérifiable test par test. Total attendu : 14 rouges.
2. **Type sans libellé connu** : `execTypeLabel` rend le code brut pour un type inconnu. La base n'admet que les
   quatre types (contrainte de `0030`) ; le plan n'ajoute aucune garde. À dire seulement si l'analyste juge utile.

## Risques

- **Risque principal : rouge de T1 pour une mauvaise raison**, surtout la préparation de CA1.2 (validation et envoi
  d'une facture : numérotation, instantanés vendeur et client) et de CA1.3 (deux devis de l'organisation référencés
  par les lignes). Se lit dans le journal contre la liste des 14 ; corrigé par un commit de tests seul avant T2.
- **Ambiguïté de colonne** : une colonne non préfixée ajoutée plus tard dans ces requêtes (`number`, `status`,
  `notes`...) deviendrait ambiguë avec `ed`. Aujourd'hui toutes sont préfixées `i.` ou `c.`, `INVOICE_DISPLAY_STATUS`
  (`services/display_status.py`) et les filtres de `list_invoices` aussi (vérifié). Une erreur se verrait en 500 sur toute la suite de `test_display_status.py`.
- **Autres lecteurs de `get_invoice`** : seule la route l'appelle ; le dict gagne des clés, sans effet ailleurs.
- **Front** : rendre les champs obligatoires dans `Invoice` casse `tsc` sur toute fabrique oubliée ; le job
  `frontend` le dit (fabriques connues : `inv` de `invoices.test.ts`, `makeInvoice` des aperçus).
