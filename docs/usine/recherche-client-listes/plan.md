# Plan - Recherche par client dans les listes Devis et Factures, et « Importer un devis »

Rédigé le 2026-12-16 par l'architecte sur `beta` à `7dcab17`, d'après `spec.md` (statut prête, non soumise à validation
préalable à la demande d'Emmanuel). Code lu en entier : `list_quotes` et `search_quote_lines` (`services/quotes.py`),
`list_invoices` et `INVOICE_LINK_JOINS` (`services/invoices.py`), routes `GET /quotes` et `GET /invoices`, schémas
`PaginatedQuotes`, `PaginatedInvoices`, `PaginatedExecutions`, `QUOTE_DISPLAY_STATUS`, modules d'aide
`isolation_support.py`, `invoice_isolation_support.py`, `global_discount_support.py`. Seules les routes appellent ces
trois fonctions de service.

## Décisions du propriétaire

Aucune bloquante : pas de migration, pas de donnée modifiée, pas de dépendance, contrats changés par ajout compatible
(`total_pages`, liste de statuts) ou sur des données déjà fausses seulement. Les deux questions non bloquantes de la spec
(devis lié au client d'une autre société : visible sans nom ; devis sans client : non listé, non compté) gardent leur
réponse par défaut, que ce plan applique.

## Approche retenue

Une seule clause `FROM ... JOIN` par liste, partagée par la requête de comptage et la requête des éléments : le comptage
voit ainsi exactement les mêmes tables, conditions et alias que la liste (défaut a, et a2 par construction). Côté devis,
la jointure des clients devient `LEFT JOIN` avec la condition de société (règle du projet, a3) et la condition
`q.client_id IS NOT NULL` rejoint le `WHERE` commun (devis sans client ni rendu ni compté, D5). La découpe de la liste de
statuts qui existe dans `search_quote_lines` est extraite en une fonction privée utilisée par les deux lectures de devis
(défaut b, deuxième cas réel). `total_pages` est calculé par une petite fonction réutilisée par les deux listes (a4).
Tout est côté serveur, l'écran ne change pas (D2 de la spec).

## Approches écartées

- **Comptage par fonction de fenêtre (`COUNT(*) OVER ()`) dans la requête des éléments** : une seule requête, plus de
  divergence possible. Écartée : une page au-delà de la dernière ne rend aucune ligne, donc aucun total, alors que la
  spec exige le même `total` (CA1.3, page 3) ; il faudrait une seconde requête de repli, soit plus de code que la clause
  partagée.
- **Condition de recherche en sous-requête (`EXISTS (SELECT 1 FROM clients ...)`) sans toucher aux jointures** :
  répare le 500 avec le comptage actuel. Écartée : elle laisse a2 (devis sans client comptés) et a3 (jointure sans
  condition de société dans la requête des éléments), qu'il faudrait corriger à part, et répète la condition de société
  à deux endroits (sous-requête et jointure) au lieu d'un.
- **Côté écran, envoyer un appel par statut dans `useQuotesWithLines`** (autre voie de D2) : changerait `frontend/`,
  la constante testée et la preuve CA1.6, et laisserait `GET /quotes` différent de `GET /quotes/lines` sur le même
  paramètre. Écartée, comme dans la spec.

## Contrats

### `GET /api/v1/quotes` (schéma `PaginatedQuotes`, `backend/app/schemas/quotes.py`)

```python
class PaginatedQuotes(BaseModel):
    items: list[QuoteOut]
    total: int
    page: int
    page_size: int
    total_pages: int = 0   # ajout, même forme que PaginatedExecutions
```

- `status` : une ou plusieurs valeurs de statut affiché séparées par des virgules. Espaces autour des valeurs et
  valeurs vides ignorés ; une seule valeur = comportement actuel ; valeur inconnue = ne correspond à rien. Paramètre
  composé uniquement de virgules ou d'espaces : aucun filtre de statut (comportement actuel de `GET /quotes/lines`,
  décision de l'architecte, réversible).
- `client_search` : 200 ; correspondance `ILIKE` sur le nom du client **de la société** (`c.name`, nul pour un client
  d'une autre société, donc jamais trouvé).
- Éléments : `client_id` tel qu'enregistré, `client_name` = nom du client de la société ou `null` (D6).
- Devis dont `client_id` est nul : ni rendus, ni comptés.
- `total_pages` = `ceil(total / page_size)`, 0 si `total` = 0.

### `GET /api/v1/invoices` (schéma `PaginatedInvoices`, `backend/app/schemas/invoices.py`)

- Même champ `total_pages: int = 0`, même règle.
- `client_search` : 200, règle inchangée `COALESCE(i.client_name, c.name)` sur `INVOICE_LINK_JOINS` (déjà filtré par
  société).

### Service (noms indicatifs, privés au backend)

- `services/quotes.py` :
  - `QUOTE_CLIENT_JOIN = "LEFT JOIN clients c ON c.id = q.client_id AND c.organization_id = q.organization_id"`,
    utilisé par le comptage et par la requête des éléments de `list_quotes` ;
  - `_display_status_condition(status: str | None, params: dict) -> str | None` : code extrait tel quel de
    `search_quote_lines` (découpe, `= :status` pour une valeur, `IN (:st_0, ...)` pour plusieurs), appelé par
    `search_quote_lines` et `list_quotes` ;
  - comptage : `SELECT COUNT(*) FROM quotes q {QUOTE_CLIENT_JOIN} WHERE {where}` ; `where` commence par
    `q.organization_id = :org_id AND q.client_id IS NOT NULL`.
- `services/invoices.py` :
  - comptage : `SELECT COUNT(*) FROM invoices i {INVOICE_LINK_JOINS} WHERE {where}` (jointures gauches sur clés
    primaires : aucune ligne dupliquée) ;
  - `page_count(total: int, page_size: int) -> int` : `(total + page_size - 1) // page_size if total > 0 else 0`,
    importée par `quotes.py` (qui importe déjà ses aides de `invoices.py`). `executions.py` garde sa ligne identique,
    hors périmètre : alignement relevé au tableau (zone critique, aucun défaut).

Aucune migration, aucune écriture, aucun fichier `frontend/` touché.

## Tâches

### T0 - Écrire les tests des listes Devis et Factures et de « Importer un devis » (rouge)

- Périmètre : `backend/tests/test_list_client_search.py` (créé). Aucun code applicatif, aucun autre fichier. Commit
  seul, poussé sur `beta`, SHA noté « SHA rouge » dans la note de livraison ; ce fichier n'est plus jamais modifié
  (CA1.0).
- Fait quand : CA1.0 (job `backend` rouge sur les seuls tests attendus rouges de ce fichier, chacun sur l'assertion du
  défaut ; `frontend` vert) ; tests de garde et de CA2.1 verts sur ce même SHA ; CA1.0 bis appliqué à tout test attendu
  rouge trouvé vert (signalé, jamais réécrit).
- Zone critique : non (tests seuls). Taille : hors barrière (tests).
- Dépend de : -

**Outils** : fixtures `db`, `main_client` ; `two_orgs` importée de `tests/isolation_support.py` avec `read`,
`create_quote`, `quote_body`, `accept_in_db`, `set_in_db`, `assert_no_trace`, `missing`, `QUOTES`, `INVOICES` ;
`invoice_body` de `tests/invoice_isolation_support.py` (sans sa fixture) ; `call`, `rows` de
`tests/global_discount_support.py`. Aucun de ces fichiers n'est modifié. Les requêtes passent par `read` (qui exige 200)
seulement dans les gardes ; dans les tests attendus rouges, lire la réponse brute et asserter d'abord
`status_code == 200, response.text` pour que l'échec nomme le 500.

**Pièges du jeu de données** (à respecter, sinon l'échec serait de préparation, pas de défaut) :

- `two_orgs` donne déjà à A, sur « Client A », deux devis : le BPU (`document_type=bpu`, statut `accepted`) et un devis
  brouillon ; aucune facture. Pour « trois devis de Client A » (CA1.2, CA1.3), l'ensemble attendu est
  `{bpu_id, quote_id, un devis créé}` ; pour CA1.5, créer un devis de plus et poser son `client_id` à `NULL` en base.
- Second client de A (CA1.1, CA1.2) : insertion en base ou `POST /clients`, nom sans « client a » (par exemple
  « Durand Bâtiment », jamais « Client Autre »).
- CA1.6 sur un **client de A dédié** créé par le test : le BPU accepté et le devis brouillon de la fixture seraient
  sinon rendus par `status=draft,sent,expired,accepted`. Statuts posés par `set_in_db` : `sent` avec `expiry_date`
  future, `sent` avec `expiry_date` passée, `accepted` (`accept_in_db`), `refused`, et un brouillon `is_archived=true`.
- CA1.4 b : `assert_no_trace` contrôle aussi `b["client_id"]` ; retirer cet identifiant du texte avant l'appel (seul
  identifiant toléré, D6), comme `assert_no_trace_but_client` de `invoice_isolation_support.py`.

**Tests** (un par comportement ; listes paramétrées `[QUOTES, INVOICES]` quand la spec traite les deux) :

| Test (nom indicatif) | CA | Aujourd'hui (code lu) | Vert après |
|---|---|---|---|
| `test_recherche_client_factures` (casse basse, casse haute, sans correspondance avec `total_pages` 0) | 1.1 | 500 : **rouge** | T1 |
| `test_recherche_client_devis` | 1.2 | 500 : **rouge** | T1 |
| `test_recherche_client_pagination` [devis, factures] (pages 1, 2, 3 à `page_size=2`, `total_pages` 2 ; puis `status=draft` et `search=<numéro>` combinés : `total` = éléments rendus) | 1.3 | 500 : **rouge** | T1 |
| `test_recherche_nom_autre_societe_vide` [devis, factures] (`client_search=secret`, texte sans « Client B secret ») | 1.4 a | 500 : **rouge** | T1 |
| `test_document_lie_au_client_de_b_jamais_trouve` [devis, factures] (`client_search=secret` : `total` 0) | 1.4 b | 500 : **rouge** | T1 |
| `test_liste_devis_client_de_b_sans_nom` (sans filtre : présent, `client_name` nul, aucune trace de B) | 1.4 b | nom de B rendu : **rouge** | T1 |
| `test_garde_liste_factures_client_de_b_sans_nom` | 1.4 b | **vert** (garde, `isolation-factures`) | reste vert |
| `test_garde_documents_de_b_jamais_rendus` [devis, factures] (sans filtre, `status`, `search`, `client_id` de B) | 1.4 c | **vert** | reste vert |
| `test_total_devis_sans_client` (`total` 2 = éléments, `total_pages` 1) | 1.5 | `total` 3, pas de `total_pages` : **rouge** | T1 |
| `test_importer_un_devis_appel_de_l_ecran` (les quatre statuts, `total` 4 ; avec `search` : le brouillon ; `status=draft, sent` : deux) | 1.6 | liste vide : **rouge** | T1 |
| `test_garde_importer_un_devis_client_de_b_ou_inexistant` (réponses identiques, vides, sans devis de B) | 1.6 | **vert** | reste vert |
| `test_un_seul_statut_inchange` [`GET /quotes?status=sent`, `GET /invoices?status=draft`] | 2.1 | **vert** | reste vert |
| `test_liste_sans_filtre_inchangee` [devis, factures] (mêmes `items` et `total`, sans asserter `total_pages`) | 2.1 | **vert** | reste vert |

Attention CA1.0 : un test qui asserte `total_pages` dans un test de garde le rendrait rouge à tort ; `total_pages`
n'est asserté que dans les tests attendus rouges. Les gardes ne comparent pas un « avant » enregistré : « mêmes
documents qu'avant » = l'ensemble attendu construit par le test, identique sur les deux SHA.

### T1 - Réparer la recherche, le total et la liste de statuts des listes Devis et Factures

- Périmètre : `backend/app/services/quotes.py` (`QUOTE_CLIENT_JOIN`, `_display_status_condition` extraite de
  `search_quote_lines`, `list_quotes` : `WHERE` commun avec `q.client_id IS NOT NULL`, jointure gauche partagée par les
  deux requêtes, liste de statuts, `total_pages`) ; `backend/app/services/invoices.py` (`page_count`, comptage sur
  `INVOICE_LINK_JOINS`, `total_pages`) ; `backend/app/schemas/quotes.py` et `backend/app/schemas/invoices.py`
  (`total_pages: int = 0`). Aucun fichier de test modifié, aucun fichier `frontend/`.
- Fait quand : tous les tests de `test_list_client_search.py` verts sans modification du fichier
  (`git diff <SHA rouge> HEAD -- backend/tests/test_list_client_search.py` vide) ; CA1.1 à CA1.6, CA2.1 à CA2.4 ;
  `test_display_status.py` (qui couvre `GET /quotes/lines` à un et deux statuts) vert sans modification.
- Tests à écrire : aucun ; la preuve est celle de T0. Le commit porte
  `Derogation-usine: zone critique (quotes.py, invoices.py) couverte par les tests de T0, rouges sur <SHA rouge>`,
  comme les sujets précédents.
- Zone critique : oui (`quotes.py`, `invoices.py`) ; aucun calcul de montant touché. Taille estimée : 50 à 70 lignes.
- Dépend de : T0.

Un défaut dont le test est vert sur le SHA rouge (CA1.0 bis) sort du périmètre de T1 : la partie de code
correspondante n'est pas modifiée, et T1 est réduite d'autant.

## Risques

- **Comptage et éléments divergent encore** si l'un des deux `FROM` évolue seul plus tard. Parade : jointure en
  constante unique par liste ; CA1.3 (`total` = somme des pages) le détecte.
- **Devis sans client** : déjà absents de la liste, ils disparaissent aussi du `total` ; un écran qui compterait sur
  l'ancien total n'existe pas (l'écran lit `total` pour la pagination seulement). Signalé par CA1.5.
- **Refactorisation de `search_quote_lines`** : même code déplacé ; `test_display_status.py` (`/quotes/lines` à
  `sent` et `sent,expired`) le garde.
- **Performance** : le comptage des factures joint trois tables de plus par clé primaire, filtrées par société ;
  négligeable aux volumes d'une TPE, non mesuré.
- **Déploiement** : le correctif est sur `beta`, qui porte `0032` non autorisée (tableau) ; il ne part pas sur le
  serveur de test par `git pull` tant qu'Emmanuel n'a pas tranché `0032`. Hors de ce plan, à rappeler à l'exploitant.

## Relevés pour le tableau (hors périmètre)

- `executions.py` calcule `total_pages` par sa propre ligne : à aligner sur `page_count` lors d'un sujet qui touche déjà
  ce fichier.
- Ceux listés en « Hors périmètre » de la spec, inchangés.
