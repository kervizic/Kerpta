# Plan - Statuts « Expiré », « En retard » et « Partiel » calculés à la lecture

Spec : `docs/usine/statuts-derives/spec.md` (commit `6380bc2`, statut prête). Code lu sur `beta` à `6380bc2` :
`services/quotes.py` (`search_quote_lines`, `list_quotes`, `get_quote`, `update_quote`, `send_quote`,
`accept_quote`, `refuse_quote`, `duplicate_quote`), `services/invoices.py` (`list_invoices`, `get_invoice`,
`mark_paid`, `create_credit_note`), `services/contracts.py` (`get_contract_quotes`), `services/executions.py`
(`create_from_quote`), `services/pdf.py` (lecture du statut), `api/routes/quotes.py`, `invoices.py`, `contracts.py`,
`schemas/quotes.py`, `schemas/invoices.py`, `core/database.py` (`get_db`), `backend/Dockerfile`,
`tests/conftest.py`, `tests/test_progress_vat.py`, migrations 0001 (quotes, invoices), 0027, 0030,
`.github/workflows/verification.yml` ; `frontend/src/lib/dashboard.ts` (+ test), `lib/quotes.ts` (+ test),
`lib/invoices.ts`, `hooks/useQuotes.ts`, `hooks/useInvoices.ts`, `hooks/useImports.ts`,
`components/app/dashboard/columns.tsx`, `pages/app/DashboardPage.tsx`, `components/app/quotes/QuoteOverlay.tsx`,
`pages/kit/preview.ts`, `previewApi.ts`, `previewDocuments.ts`, `pages/KitPageData.ts`.

## Approche retenue

Deux expressions SQL `CASE`, une pour les devis, une pour les factures, écrites une seule fois dans un nouveau
module `services/display_status.py` et insérées telles quelles dans le `SELECT` (`... AS status`) et dans le
`WHERE` (`... = :status`) des six lectures concernées. « Aujourd'hui » est
`(now() AT TIME ZONE 'Europe/Paris')::date`, calculé par PostgreSQL : indépendant du fuseau du conteneur et de la
session, sans base de fuseaux côté Python, et identique pour les lignes et le `COUNT` d'une même réponse (`now()`
est figé au début de la transaction, et `get_db` exécute les deux requêtes dans la même). Le `total` paginé reste
exact sans rien changer d'autre. Aucune écriture, aucun schéma, aucune dépendance ; environ 60 lignes backend.

## Approches écartées

| Approche | Ce qu'elle change | Pourquoi écartée |
|---|---|---|
| B. Statut calculé en Python après lecture (`display_status(row, today)`) | Une fonction Python appliquée aux lignes rendues | Le filtre `?status=` et le `total` doivent porter sur le statut affiché : soit on garde un filtre SQL qui réécrit la même règle (deux exemplaires, en deux langages, qui divergeront), soit on filtre en Python, ce qui oblige à lire toutes les lignes de l'organisation pour paginer et compter. Plus de code, moins juste |
| C. Fonction ou vue PostgreSQL (`CREATE FUNCTION quote_display_status(...)`) | Une migration | Un seul exemplaire aussi, mais la spec exclut toute migration (CA3.2) et le retour arrière demanderait un `downgrade` |
| D. Date du jour en Python (`datetime.now(ZoneInfo("Europe/Paris"))`) passée en `:today` | Un paramètre lié | L'image `python:3.12-slim` n'installe pas `tzdata` (`backend/Dockerfile`) : `ZoneInfo` lèverait en production, sauf à ajouter la dépendance `tzdata`. PostgreSQL connaît déjà les fuseaux : rien à ajouter |
| E. Crochet d'injection de la date (fonction `paris_today()` remplacée par `monkeypatch` dans les tests) | Un point d'entrée de plus dans le code de production | Les tests de T1 doivent tourner inchangés avant et après T2 (CA5.2) : remplacer un symbole qui n'existe pas encore ferait échouer T1 par une erreur de fixture, pas par une assertion de statut (contraire à CA5.1). Voir « Maîtrise de la date dans les tests » |

## Contrats

### `backend/app/services/display_status.py` (nouveau)

En-tête de licence, docstring qui renvoie à la spec. Trois constantes, aucune fonction (un seul alias par table
dans tout le code touché : `q` pour `quotes`, `i` pour `invoices`, donc pas de paramètre).

```python
PARIS_TODAY = "(now() AT TIME ZONE 'Europe/Paris')::date"

QUOTE_DISPLAY_STATUS = f"""(CASE
    WHEN q.status NOT IN ('sent', 'expired') THEN q.status
    WHEN q.expiry_date < {PARIS_TODAY} THEN 'expired'
    ELSE 'sent' END)"""

INVOICE_DISPLAY_STATUS = f"""(CASE
    WHEN i.is_credit_note OR i.status NOT IN ('sent', 'partial', 'overdue') THEN i.status
    WHEN i.total_ttc > 0 AND i.amount_paid < i.total_ttc AND i.due_date < {PARIS_TODAY} THEN 'overdue'
    WHEN i.amount_paid > 0 AND i.amount_paid < i.total_ttc THEN 'partial'
    ELSE 'sent' END)"""
```

- `expiry_date` / `due_date` nuls : la comparaison vaut `NULL`, la branche n'est pas prise (jamais expiré, jamais en
  retard). `status`, `is_credit_note`, `total_ttc`, `amount_paid` sont `NOT NULL` (migration 0001) : pas de `COALESCE`.
- Comparaisons sur `NUMERIC(15,2)` en base : exactes au centime, aucun flottant.
- Le texte est une constante du code, jamais une valeur reçue : aucune injection possible ; les valeurs filtrées
  restent des paramètres nommés.

### Requêtes modifiées (lecture seule ; filtre `organization_id` conservé tel quel dans chacune)

| Fonction | `SELECT` | `WHERE` |
|---|---|---|
| `quotes.list_quotes` | `{QUOTE_DISPLAY_STATUS} AS status` | `{QUOTE_DISPLAY_STATUS} = :status` (sert au `COUNT` et à la page) |
| `quotes.get_quote` | `{QUOTE_DISPLAY_STATUS} AS status` | inchangé |
| `quotes.search_quote_lines` | `{QUOTE_DISPLAY_STATUS} AS quote_status` | `= :status` ou `IN (:st_0, ...)` sur l'expression |
| `contracts.get_contract_quotes` | `{QUOTE_DISPLAY_STATUS} AS status` | inchangé |
| `invoices.list_invoices` | `{INVOICE_DISPLAY_STATUS} AS status` | `{INVOICE_DISPLAY_STATUS} = :status` (sert au `COUNT` et à la page) |
| `invoices.get_invoice` | `{INVOICE_DISPLAY_STATUS} AS status` | inchangé |

Inchangés : routes, schémas Pydantic (`status: str`), toutes les actions (`update_quote`, `send_quote`,
`accept_quote`, `refuse_quote`, `mark_paid`, `create_credit_note`... lisent la colonne), `duplicate_quote` (n'utilise
de `get_quote` que les lignes), `pdf.py` (lit la colonne, filigrane du seul brouillon), `clients.py`,
`executions.get_chain` (D7), `_calc_line`, `_calc_invoice_line`.

### Sens de l'API (changement décrit par la spec, D8)

`status` de `GET /quotes`, `/quotes/{id}`, `/quotes/lines` (`quote_status`), `/contracts/{id}/quotes`, `/invoices`,
`/invoices/{id}` = statut affiché ; paramètre `status` de ces listes = filtre sur le statut affiché, `total` compris.
Valeurs possibles inchangées.

### Frontend (T3)

- `lib/dashboard.ts` :
  - `PENDING_QUOTE_STATUSES = ['sent', 'expired'] as const` (nouveau), `RECEIVABLE_STATUSES` inchangé ;
  - `mergeStatusLists<T>(results: readonly StatusListResult<T>[], size: number)` (nouveau, pur) avec
    `StatusListResult<T> = { data?: { items: T[]; total: number }; isLoading: boolean; isError: boolean; refetch: () => unknown }` ;
    rend `{ rows, count, isLoading, isError, refetch }` : `rows = mostRecent(items, size)`, `count` = somme des `total`,
    `isLoading`/`isError` = au moins un, `refetch` relance tout. C'est le second cas réel (factures à encaisser, devis
    en attente) : la fusion sort de `useReceivables` au lieu d'être recopiée ;
  - `isPastDate` supprimé (plus aucun appelant après T3) avec ses tests.
- `hooks/useInvoices.ts` `useReceivables` et `hooks/useQuotes.ts` `usePendingQuotes` : `useQueries` sur leur liste de
  statuts, résultat par `mergeStatusLists`. Forme rendue de `usePendingQuotes` inchangée (`rows`, `count`, `isLoading`,
  `isError`, `refetch`), clé de cache `[QUOTES, org, 'summary', 'pending', status]`.
- `lib/imports.ts` : `IMPORT_QUOTE_STATUSES = 'draft,sent,expired,accepted'` (déplacé depuis la constante privée de
  `hooks/useImports.ts`, qui l'importe).
- `lib/quotes.ts` : `isQuoteEditable` vrai pour `undefined`, `draft`, `sent`, `expired`.
- `components/app/dashboard/columns.tsx` : `receivableColumns()` et `pendingQuoteColumns()` sans paramètre ; dates
  par `DateText` seul (marques retirées, `DateWithFlag` supprimé) ; `pendingQuoteColumns` gagne
  `{ key: 'status', header: 'Statut', cell: StatusBadge kind="quote", mobile: 'badge' }`.
- `pages/app/DashboardPage.tsx` : appels sans `today`, `toISODate` retiré s'il n'a plus d'usage.

### Aperçus `/kit` (T4)

- `pages/kit/preview.ts` : `previewQuoteStatus(q: { status: string; expiry_date: string | null }, today: string)` et
  `previewInvoiceStatus(inv: { status; is_credit_note; due_date; total_ttc; amount_paid }, today: string)`, même règle
  que les deux `CASE` (montants comparés en centimes entiers, jamais en flottant brut). Réservées à l'adaptateur
  factice, qui imite le serveur : l'application, elle, n'en dérive jamais (une seule règle, celle du serveur, D6).
- `previewApi.ts` : liste, détail et `/quotes/lines` rendent et filtrent sur le statut dérivé ; `toDetail` donne au
  devis dont le statut factice est `expired` une validité passée (sinon la règle l'afficherait « Envoyé »).
- `previewDocuments.ts` : liste et détail des factures, même chose.

## Maîtrise de la date dans les tests

Pas de crochet dans le code de production (approche E écartée). Les tests lisent « aujourd'hui » à la même source,
par la même expression que le service : `SELECT (now() AT TIME ZONE 'Europe/Paris')::date` sur la session `db`
(même serveur PostgreSQL, même horloge), puis posent les dates en A-1, A, A+1... C'est la notation de la spec
(« A calculée par le test comme par le service »).

- **Passage de minuit à Paris pendant un test** (fenêtre de l'ordre de la seconde) : la fixture locale `today` relit
  A en fin de test et échoue avec un message explicite (« test exécuté au passage de minuit à Paris : relancer ») au
  lieu d'un faux écart de statut. Aucun `skip`.
- **Indépendance du fuseau** (section « Date du jour » de la spec, qu'aucun CA ne couvre) : un test paramétré sur
  deux fuseaux, `Pacific/Kiritimati` (UTC+14) et `Etc/GMT+12` (UTC-12), qui règle à la fois le fuseau du processus
  (`monkeypatch.setenv("TZ", ...)` + `time.tzset()`, l'application tourne dans le processus du test par
  `main_client`) et le fuseau par défaut de la base (`ALTER DATABASE <current_database()> SET timezone`, remis par
  `RESET` dans un `finally` ; la base jetable est à l'utilisateur `kerpta`, propriétaire). À toute heure, l'un des
  deux fuseaux donne un autre jour que Paris : une implémentation fondée sur `CURRENT_DATE` ou `date.today()` échoue
  sur l'un des deux cas. Assertions : devis A-1 `expired`, devis A `sent`, facture échue A-1 `overdue`, échue A `sent`.

## Tâches

### T1 - Écrire les tests rouges des statuts affichés
- Périmètre : `backend/tests/test_display_status.py` (nouveau, seul fichier du commit). Ni `app/`, ni `conftest.py`.
- Moyen : comme `test_progress_vat.py`. Fixture locale `org` : `platform_config` (`setup_completed = true`),
  utilisateur, organisation, adhésion `owner`, client, en-têtes `auth_header(...)` + `X-Organization-Id` ; seconde
  organisation (avec son client) pour CA4. Fixture `today` (ci-dessus). Documents insérés en base par `text()` avec
  les colonnes obligatoires (`quotes` : `id, organization_id, client_id, number, issue_date, status, expiry_date`,
  **`assigned_to` = l'utilisateur** ; `invoices` : `id, organization_id, client_id, number, issue_date, status,
  due_date, total_ttc, amount_paid, is_credit_note`), montants en chaînes, relus en `Decimal`. Appels HTTP par
  `main_client`. Noms de tests en français, un comportement par test.
- Tests :
  - CA1.1 à CA1.4 : statut de `GET /quotes` et `GET /quotes/{id}` (paramétré sur les cas de la spec).
  - CA1.5 : `?status=expired` (ids et `total`), `?status=sent` sans eux, somme des deux `total` = nombre de colonnes `sent`.
  - CA1.6 : `GET /contracts/{id}/quotes` (contrat minimal inséré, devis rattachés), `GET /quotes/lines?status=sent,expired`
    (`quote_status` affiché) et `?status=sent` (lignes du devis expiré absentes).
  - CA1.7 : précondition `expired` vérifiée par `GET`, puis `PATCH` validité A+10 (200, puis `sent`), `accept` (200,
    `accepted`), `refuse` sur un autre (200, `refused`). `assigned_to` posé sinon `accept_quote` crée l'exécution avec
    l'identifiant nul et répond 500 (clé étrangère `created_by`), rouge qui resterait après T2.
  - CA2.1 à CA2.7 : statut de `GET /invoices` et `GET /invoices/{id}` (paramétré sur les cas de la spec).
  - CA2.8 : `?status=overdue|partial|sent` (ids et `total`), somme avec `is_credit_note=false` = nombre de non-avoirs
    de colonne `sent|partial|overdue`, et la même chose avec `archived=true`.
  - CA2.9 : `mark-paid` sur une facture échue A-1 (P = 0) puis une à P = 50 échéance A+5 : 200, colonne `paid`,
    `amount_paid = total_ttc`. **Sans assertion du statut affiché avant l'action** : la spec (CA5.1) range CA2.9
    parmi les tests déjà verts ; la précondition est prouvée par CA2.1 et CA2.3.
  - CA3.1 : instantané en base (`status, updated_at, subtotal_ht, total_vat, total_ttc, amount_paid, number` et
    lignes) avant puis après tous les `GET` : identique.
  - CA4.1 : la seconde organisation détient le seul devis expiré et la seule facture en retard ; l'organisation qui
    interroge n'en a aucun : `?status=expired` et `?status=overdue` rendent `total = 0` et aucun de leurs ids, la
    liste sans filtre non plus, et `GET` de leur détail répond 404. Vert dès T1, et significatif après T2.
  - Fuseaux (ci-dessus), paramétré sur deux fuseaux.
- Résultat attendu sur ce SHA (à vérifier test par test dans le journal du job `backend`) :
  - rouges sur une assertion de statut ou de `total` : CA1.1, CA1.3, CA1.5, CA1.6, CA1.7 (précondition), CA2.1,
    CA2.3 (`partial`), CA2.4 (P = 50), CA2.7, CA2.8, les deux cas de fuseau ;
  - verts : CA1.2, CA1.4, CA2.2, CA2.3 (P = 120 et 130), CA2.4 (P = 120), CA2.5, CA2.6, CA2.9, CA3.1, CA4.1, et tout
    le reste de la suite.
  Un rouge pour une autre raison (colonne oubliée, 302 vers `/setup`, 500, fixture) se corrige **dans T1** par un
  nouveau commit de tests seul ; le SHA rouge de référence est le dernier de T1.
- Fait quand : commit poussé seul ; job `backend` rouge avec exactement ces échecs, job `frontend` vert ; numéro
  d'exécution et nombre d'échecs dans la note de livraison (CA5.1). `usine.py verif` refusera ce SHA : attendu.
- Tests à écrire : ceux du périmètre (intégration HTTP sur la base jetable).
- Zone critique : non (tests seuls).
- Dépend de : -

### T2 - Calculer le statut affiché des devis et des factures à la lecture
- Périmètre : `backend/app/services/display_status.py` (nouveau), `services/quotes.py` (`search_quote_lines`,
  `list_quotes`, `get_quote`), `services/invoices.py` (`list_invoices`, `get_invoice`), `services/contracts.py`
  (`get_contract_quotes`). **Aucun fichier de `backend/tests/` modifié ou ajouté.**
- Fait quand : poussé seul après le rouge de T1 ; job `backend` vert, suite entière ; `git diff <SHA rouge> HEAD --
  backend/tests/` vide, cité (CA5.2) ; `git diff <SHA de départ> HEAD -- backend/migrations/ .github/workflows/
  backend/app/services/pdf.py` vide et aucun `UPDATE`/`INSERT` ajouté (grep du diff cité), `_calc_line` et
  `_calc_invoice_line` hors du diff (CA3.2) ; chaque requête modifiée garde `organization_id` (CA4.1, relu). Couvre
  CA1.1 à CA1.7, CA2.1 à CA2.9, CA3, CA4.1, la section « Date du jour ».
- Tests à écrire : aucun ; la preuve est T1, inchangé.
- Barrière zone critique : **dérogation** dans le message de commit, par exemple
  `Derogation-usine: correction prouvee par les tests de T1 (<SHA rouge>, execution <n>), inchanges entre rouge et vert (CA5.2 de la spec statuts-derives)`.
  Même motif que le sujet tva-situations : un test ajouté ici serait un doublon de T1 ou un test soustrait à la preuve.
- Zone critique : **oui** (`quotes.py`, `invoices.py`, `contracts.py`).
- Dépend de : T1 (rouge observé et noté).

### T3 - Afficher les statuts du serveur au tableau de bord et dans les devis
- Périmètre : `frontend/src/lib/dashboard.ts` (+ `dashboard.test.ts`), `lib/quotes.ts` (+ `quotes.test.ts`),
  `lib/imports.ts` (+ `imports.test.ts`), `hooks/useQuotes.ts`, `hooks/useInvoices.ts`, `hooks/useImports.ts`,
  `components/app/dashboard/columns.tsx`, `pages/app/DashboardPage.tsx`.
- Fait quand : CA6.1 (le test existant qui attend `isQuoteEditable('expired') === false` est **réécrit** : la règle
  change, D5), CA6.2 (constantes et `mergeStatusLists` testés : `count` = somme des `total`, lignes fusionnées,
  états), CA6.3 (constante testée), CA6.4 (relecture des colonnes ; plus aucun `isPastDate` dans `src/`) ; job
  `frontend` vert.
- Tests à écrire : vitest dans les trois fichiers de test cités.
- Zone critique : non (ni `money.ts` ni `documentLines.ts`).
- Dépend de : T2 (sans lui, le tableau de bord demanderait `status=expired` à un serveur qui n'en rend aucun ;
  sans dommage, mais l'ordre garde chaque commit juste).

### T4 - Appliquer la règle des statuts dans les aperçus /kit
- Périmètre : `frontend/src/pages/kit/preview.ts`, `preview.test.ts` (nouveau), `previewApi.ts`, `previewDocuments.ts`.
- Fait quand : les deux fonctions testées sur les cas de CA1 et CA2 (avec `today` passé en argument, donc sans
  horloge) ; un devis envoyé à validité passée est `expired` et `?status=expired` le retrouve dans l'adaptateur
  (test vitest de `createPreviewApi().get('/quotes', { status: 'expired' })`) ; vérification à l'écran de
  `/kit?ecran=...` du tableau de bord et des listes après déploiement, ou dite non vérifiée (CA6.5) ; contrôles
  `frontend` et `backend` verts et `usine.py verif` acceptée sur ce SHA final (CA6.6, CA7.1).
- Tests à écrire : `pages/kit/preview.test.ts`.
- Zone critique : non.
- Dépend de : T3 (colonnes et constantes que les aperçus affichent).

Tailles estimées hors tests et documentation : T1 0, T2 environ 60, T3 environ 90, T4 environ 50. Aucune
n'approche 800. Chaque tâche poussée seule, contrôles attendus jusqu'au bout (`gh run watch`) avant la suivante.

Clôture (hors tâches de développement) : l'analyste met à jour les specs de référence listées par la spec (01, 02,
03, 08, 19e, 19b, 00), la fiche (tests backend : nouveau fichier sur base) et le tableau (Q1 à Q3, relevés
ci-dessous). Le dépôt n'a pas de document d'architecture du backend décrivant les services : rien à créer ;
`display_status.py` est cité dans `00 - Contexte Implémenté.md` à la clôture.

## Décisions du propriétaire

Aucune ne bloque : rien n'est écrit en base, aucune migration, aucune dépendance, aucun montant ne change ; le
changement de sens du champ `status` se défait en redéployant le commit précédent (D8 de la spec). Q1 à Q3 restent
au tableau avec les réponses par défaut de la spec.

Décisions prises à sa place (réversibles) :
- Date du jour calculée par PostgreSQL, sans crochet d'injection ; tests calés sur la même source.
- Constantes SQL partagées dans un module nouveau plutôt que fonctions ou vue en base.
- Dérogation à la barrière zone critique sur T2, motivée par CA5.2.
- Fusion des listes multi-statuts factorisée dans `lib/dashboard.ts` (`mergeStatusLists`), `isPastDate` supprimé.
- Règle recopiée dans l'adaptateur factice des aperçus seulement (jamais dans l'application).

## Écarts avec la spec (à reporter par l'analyste)

1. **Aucun CA ne couvre la section « Date du jour »** (indépendance du fuseau du conteneur et de la session). Le plan
   l'ajoute au T1 (test des deux fuseaux). À inscrire comme critère (par exemple CA1.8) pour que la relecture le tienne.
2. **CA2.9 et CA5.1** : CA5.1 range CA2.9 parmi les tests verts dès T1 ; le test ne vérifie donc pas le statut affiché
   avant « Marquer payée ». À dire dans CA2.9 (« facture échue A-1 », « facture à P = 50 », sans assertion préalable).
3. **CA4.1 et CA5.1** : pour être vert dès T1 et utile après T2, le test réserve les documents en retard et expirés à
   l'autre organisation (`total = 0` attendu chez celle qui interroge). Compatible avec le texte, précisé pour la
   relecture du rouge.
4. **Colonne `expired` enregistrée** (données de Q1, aucun chemin ne l'écrit) : la règle peut l'afficher « Expiré »
   ou « Envoyé » et l'écran la rend modifiable, mais `update_quote`, `accept_quote` et `refuse_quote` lisent la colonne
   et répondent 409 (`draft`/`sent` seulement). Conforme à « les routes d'action continuent de lire la colonne »,
   contraire à D5 pour ces seuls documents. Rien à faire si Q1 n'en trouve aucun ; sinon, à traiter avec Q1.
5. **Test existant contraire** : `lib/quotes.test.ts` attend `isQuoteEditable('expired') === false` ; T3 le réécrit
   (la règle change). CA5.2 ne vise que `backend/tests/`, pas d'incompatibilité.
6. **Aperçu `/kit`** : le devis factice de statut `expired` n'a pas de date de validité (`toDetail` ne la pose que pour
   `sent`) ; sous la règle il s'afficherait « Envoyé ». T4 lui donne une validité passée.

## Relevés (hors périmètre, pour le tableau)

- `list_quotes` et `list_invoices` : le `COUNT` lit `FROM quotes q` / `FROM invoices i` sans la jointure `clients c`,
  alors que le filtre `client_search` porte sur `c.name` : toute recherche par client doit répondre 500 (lu, non
  essayé). Non corrigé ici (le sujet ne touche que l'expression de statut de ces requêtes).
- `accept_quote` sur un devis sans `assigned_to` (import, données anciennes) crée l'exécution avec l'identifiant nul :
  clé étrangère `execution_documents.created_by`, 500 (lu, non essayé ; même famille que R2 de tva-situations).
- Les listes ne rendent pas `total_pages` (règle du projet) : existant.

## Risques

- **Rouge pour une mauvaise raison en T1** (colonne obligatoire oubliée, `assigned_to` absent, contrat minimal
  incomplet, `ALTER DATABASE` refusé) : se lit test par test dans le journal du job contre la liste attendue,
  corrigé par un commit de tests avant T2.
- **Fuseau de la base laissé modifié** si le test des fuseaux s'interrompt avant son `finally` : les tests suivants
  liraient une autre date par défaut, mais l'expression du service n'en dépend pas, et la base jetable disparaît avec
  l'exécution. Aucun effet hors CI : la garde `assert_disposable_database` refuse toute autre base.
- **Performance** : filtre non indexé sur une expression ; balayage des devis ou factures de l'organisation, déjà
  le cas pour `ILIKE`. Sans effet à l'échelle d'une TPE ; à revoir si une liste dépasse quelques dizaines de milliers.
- **Écran qui dérive encore de son côté** : `markPaid` de `lib/invoices.ts` liste déjà `sent`, `partial`, `overdue` ;
  le filtre « Payé » reste calculé sur les montants (D3). Toute autre comparaison de date côté navigateur disparaît
  avec `isPastDate` ; la relecture de T3 cherche `new Date()` dans les fichiers touchés.
- **Une facture `paid` dont `amount_paid` diffère du TTC** reste affichée « Payée » (colonne hors règle) : voulu
  (spec, documents déjà enregistrés, point 3).
