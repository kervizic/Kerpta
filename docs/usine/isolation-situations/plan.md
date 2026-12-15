# Plan - Isolation entre sociétés des situations et des documents d'exécution

Spec : `docs/usine/isolation-situations/spec.md` (statut prête, `f0afae2`). Code lu en entier sur `beta` à `f0afae2`
(identique à `8e363d8` pour le code) : `services/executions.py`, `services/contracts.py`, `services/quotes.py`,
`api/routes/executions.py`, `api/routes/contracts.py`, `api/routes/quotes.py` (création, modification, acceptation),
`schemas/execution.py`, `schemas/contracts.py`, `schemas/quotes.py`, `core/database.py` (`get_db` : commit après la
route, rollback sur exception), `core/permissions.py`, migrations `0001` (tables `products`, `billing_profiles`,
`contracts`), `0030` (tables d'exécution, clés étrangères), `0031` (en-tête) ; `tests/conftest.py`,
`tests/test_invoice_source.py`, `tests/progress_discount_support.py`, `tests/global_discount_support.py` (`call`,
`rows`), `tests/facturx_support.py` (`facturx_org`), appels directs à `create_quote` / `create_contract` dans
`test_numbering_per_organization.py`, `test_unique_numbers.py`, `test_migration_0031_populated.py` ;
`.claude/usine/config.json` (`taille_max` 800, zones critiques). Tous les numéros de ligne du recensement de la spec
ont été vérifiés : ils sont exacts.

## Approche retenue

Trois mécanismes, chacun écrit une seule fois :

1. **Entrée (I1)** : une fonction unique `assert_owned(org_id, db, *refs)` dans `services/executions.py`, appelée en
   tête de chaque service qui reçoit un identifiant d'une requête (avant tout calcul et tout numéro). Un registre
   table -> message donne la réponse 404 ; autre société et inexistant passent par la même requête, donc la même
   réponse, octet pour octet. Au plus une requête par table.
2. **Lecture (I2)** : un lien se lit au travers d'un `LEFT JOIN` qui porte la condition de société, et la réponse
   sélectionne l'identifiant **de la table jointe** (`c.id::text AS client_id`), pas la colonne du document. Un lien
   vers une autre société vaut donc `null`, ainsi que tout ce qui en dépend. Fragments SQL constants dans
   `executions.py` (même procédé que `QUOTE_DISPLAY_STATUS`). Comme `get_execution` est lu par `validate`, `invoice`,
   `duplicate`, `from-execution` et `chain`, les créations dérivées héritent de la neutralisation sans code de plus ;
   le client, obligatoire, devient un 404 `Client introuvable` (D3) par une fonction d'une ligne.
3. **Écriture et cumul (I3, I4)** : `AND organization_id = :org_id` ajouté aux requêtes relevées (brouillon existant,
   `situation_number`, BPU et avenants, BL livrés, mises à jour par `id` seul, totaux et budget du contrat,
   `avenant_number`). `update_contract_totals` et `_update_contract_budget` reçoivent `org_id`.

Pourquoi : le plus court qui couvre toute la spec sans dupliquer (un contrôle d'entrée, un motif de lecture, des
filtres d'une ligne), aucune migration, aucun schéma Pydantic modifié, et tout le code reste dans les trois fichiers
de la zone critique, donc sous la barrière « test dans le même commit ».

## Approches écartées

| Approche | Ce qu'elle change | Ce qu'elle coûte / rend difficile | Verdict |
|---|---|---|---|
| B. Filtres et contrôles écrits requête par requête, sans fonction commune | Chaque service fait son `SELECT 1 ... WHERE id AND organization_id` et son `raise 404` | Une quinzaine de copies du même contrôle et des mêmes messages ; l'ordre des contrôles et l'égalité « autre société = inexistant » à vérifier partout ; la prochaine route oubliera un cas | Écartée (duplication) |
| C. Contrôle dans l'`INSERT` (`INSERT ... SELECT ... WHERE EXISTS`) | Pas de requête de plus | Impossible de dire quel identifiant est faux (message de la règle I1) sans requêtes supplémentaires ; ne couvre pas les `UPDATE` dynamiques | Écartée |
| D. Dépendance FastAPI qui contrôle les identifiants du corps | Contrôle dans la couche route | Logique dans les routes (interdit) ; les créations dérivées (`accept`, `from-*`, `duplicate`) ne passent pas par la route | Écartée |
| E. Lectures neutralisées en Python (lire, puis vider les identifiants non possédés) | Requêtes SQL inchangées | Une requête de plus par lien et par lecture, logique répétée dans chaque lecture ; le `client_name` d'une autre société est lu puis effacé | Écartée au profit des jointures conditionnées |
| F. Clés étrangères composées `(id, organization_id)` ou RLS effective | Garantie en base | Migration (exclue, D7) ; RLS sans effet aujourd'hui (D8) | Hors sujet (questions 2 et 3 de la spec) |
| G. `assert_owned` dans un module neuf `services/ownership.py` | Fichier dédié, plus lisible | Hors de la liste des zones critiques de `config.json` : un changement de ce contrôle de sécurité échapperait à la barrière (même motif qu'au sujet `remise-situations`, approche E) ; modifier la liste demande l'accord d'Emmanuel | Écartée pour ce sujet ; à reprendre au sujet suivant (factures saisies), deuxième domaine réel, voir « Décisions » |

Coût assumé : `contracts.py` et `quotes.py` importent `assert_owned` depuis `executions.py`. Pas de cycle :
`executions.py` n'importe au chargement que `schemas.execution`, `services.invoices` et `services.numbering`
(`invoices.py` n'importe ni contrats, ni devis, ni exécution) ; ses imports de `contracts` restent locaux.

## Contrats

### `services/executions.py` - contrôle d'entrée (T1)

```python
# Regle I1 (docs/usine/isolation-situations/spec.md) : table d'une societe -> message d'un identifiant absent
_NOT_FOUND = {
    "clients": "Client introuvable",
    "quotes": "Devis introuvable",
    "contracts": "Contrat introuvable",
    "billing_profiles": "Profil introuvable",
    "products": "Article introuvable",
    "execution_documents": "Document d'execution introuvable",
}

async def assert_owned(org_id: uuid.UUID, db: AsyncSession, *refs: tuple[str, str | None]) -> None:
    """HTTPException(404, _NOT_FOUND[table]) au premier identifiant non nul de `refs` (dans leur ordre) qui n'est
    pas une ligne de la societe dans `table` : autre societe ou inexistant, meme reponse. `None` est ignore.
    N'ecrit rien. Au plus une requete par table : SELECT id::text FROM {table}
    WHERE organization_id = :org_id AND id = ANY(:ids)."""

def _line_refs(lines: list[ExecutionLineIn]) -> list[tuple[str, str | None]]:
    """("quotes", source_quote_id), ("products", product_id) de chaque ligne, dans l'ordre des lignes."""
```

- `table` vient toujours d'une clé de `_NOT_FOUND` (jamais de la requête) : le nom de table interpolé est une
  constante, les identifiants sont des paramètres nommés.
- Si asyncpg refuse la liste pour `ANY(:ids)`, le développeur reprend le motif de `archive_executions`
  (paramètres `:id_0, :id_1...`) ; le contrat (ordre, message, une requête par table) ne change pas.
- Identifiant mal formé : l'erreur de conversion de PostgreSQL reste une 500, comme aujourd'hui (D9).

Ordre des contrôles (détermine le message quand plusieurs identifiants sont faux, identique pour une autre société
et un inexistant) :

| Service | Appel, avant tout calcul, tout numéro, toute écriture |
|---|---|
| `create_execution` (en tête) | `("clients", client_id)`, `("quotes", source_quote_id)`, `("contracts", contract_id)`, `("billing_profiles", billing_profile_id)`, puis `_line_refs(lines)` |
| `update_execution` (après le 404 du document et le 409 du statut) | `("clients", client_id)`, `("billing_profiles", billing_profile_id)`, puis `_line_refs(lines or [])` |
| `create_link` (avant le `try`, sinon le 404 deviendrait 409) | `("execution_documents", exec_a_id)`, `("execution_documents", exec_b_id)` |
| `get_linked_documents` (en tête) | `("execution_documents", exec_id)` |
| `create_contract` (avant `generate_number`) | `("clients", client_id)`, `("quotes", bpu_quote_id)` |
| `update_contract` (après le 422 « Aucun champ ») | `("quotes", bpu_quote_id)` s'il est envoyé |
| `create_quote` (en tête, avant `check_global_discount`) | `("clients", client_id)`, `("contracts", contract_id)`, `("quotes", bpu_source_id)`, `("billing_profiles", billing_profile_id)` |
| `update_quote` (après le 404 et le 409 du statut) | `("clients", client_id)`, `("billing_profiles", billing_profile_id)` |

Comme `create_execution` contrôle aussi les appels internes, une création dérivée qui lui passe un client d'une
autre société reçoit `404 Client introuvable` (D3) ; ses autres identifiants lui arrivent déjà neutralisés (I2).

### `services/executions.py` - lectures (T2)

```python
# Regle I2 : un lien vers une autre societe se lit comme absent (identifiant et valeurs lues a null)
_CLIENT_JOIN = "LEFT JOIN clients c ON c.id = ed.client_id AND c.organization_id = ed.organization_id"
_DOC_JOINS = _CLIENT_JOIN + """
    LEFT JOIN quotes q ON q.id = ed.source_quote_id AND q.organization_id = ed.organization_id
    LEFT JOIN contracts ct ON ct.id = ed.contract_id AND ct.organization_id = ed.organization_id
    LEFT JOIN invoices inv ON inv.id = ed.invoice_id AND inv.organization_id = ed.organization_id
"""
_DOC_REFS = ("c.id::text AS client_id, c.name AS client_name, q.id::text AS source_quote_id, "
             "ct.id::text AS contract_id, inv.id::text AS invoice_id")

def _doc_client(doc: dict) -> str:
    """Client d'un document lu par get_execution, obligatoire pour une creation derivee ou une facture :
    HTTPException(404, "Client introuvable") s'il est absent ou d'une autre societe (D3)."""
```

| Lecture | Changement |
|---|---|
| `list_executions` | comptage : `_CLIENT_JOIN` ; éléments : `_DOC_JOINS` et `_DOC_REFS` à la place de `ed.client_id`, `c.name`, `ed.source_quote_id`, `ed.contract_id`, `ed.invoice_id` |
| `get_execution` (document) | `_DOC_JOINS` + `LEFT JOIN billing_profiles bp ON bp.id = ed.billing_profile_id AND bp.organization_id = ed.organization_id` ; sélection `_DOC_REFS`, `bp.id::text AS billing_profile_id`, `q.number`, `ct.reference`, `inv.number` |
| `get_execution` (lignes) | `LEFT JOIN quotes lq ON lq.id = el.source_quote_id AND lq.organization_id = :org_id`, `LEFT JOIN products p ON p.id = el.product_id AND p.organization_id = :org_id` ; sélection `lq.id::text AS source_quote_id`, `p.id::text AS product_id` (les lignes restent lues par le document contrôlé, D12) |
| `get_linked_documents` | autre document : `WHERE ed.id = :oid AND ed.organization_id = :org_id`, `_CLIENT_JOIN`, `c.id::text AS client_id` ; un lien vers une autre société disparaît |
| `get_chain` | devis et facture lus avec `AND organization_id = :org_id` ; liste des documents : `_CLIENT_JOIN`, `c.id::text AS client_id` |
| `duplicate_execution`, `create_from_execution`, `invoice_execution` | `client_id=_doc_client(doc)` ; dans `invoice_execution`, appel juste après le 409 du statut, avant toute facture |

`get_linked_documents` et `get_chain` ne sélectionnent pas `_DOC_REFS` : leurs réponses n'ont aujourd'hui ni
`source_quote_id`, ni `contract_id`, ni `invoice_id` (valeurs par défaut `null`), et une société seule doit recevoir
exactement les mêmes réponses.

### `services/executions.py` - créations dérivées (T3)

| Fonction | Changement |
|---|---|
| `create_from_contract`, lecture du contrat | `LEFT JOIN quotes bq ON bq.id = ct.bpu_quote_id AND bq.organization_id = ct.organization_id`, `bq.id::text AS bpu_quote_id` : un BPU d'une autre société vaut « pas de BPU » (422 existant) ; `ct.client_id` reste lu tel quel (refus D3 par `create_execution`) |
| brouillon existant, `situation_number` | `AND organization_id = :org_id` |
| lignes du BPU et des avenants | `WHERE q.organization_id = :org_id AND (...)` ; `LEFT JOIN products p ON p.id = ql.product_id AND p.organization_id = :org_id`, `p.id::text AS product_id` |
| `UPDATE ... situation_number` | `AND organization_id = :org_id` |
| `create_from_quote`, lecture du devis | `LEFT JOIN contracts ct ... AND ct.organization_id = q.organization_id`, `LEFT JOIN billing_profiles bp ... AND bp.organization_id = q.organization_id` ; `ct.id::text AS contract_id`, `bp.id::text AS billing_profile_id` ; `q.client_id` tel quel (D3) |
| lignes du devis | jointure `products` conditionnée comme ci-dessus (lignes lues par le devis contrôlé, D12) |
| `create_from_execution`, quantités livrées | `AND ed.organization_id = :org_id` |

La jointure `products` conditionnée s'écrit en ligne dans les trois requêtes de lignes (une ligne SQL chacune, alias
différents) : une constante paramétrée par alias coûterait plus qu'elle n'économise.

### Totaux du contrat (T4)

```python
# services/contracts.py
async def update_contract_totals(org_id: uuid.UUID, contract_id: str, db: AsyncSession) -> None:
    """total_budget (devis acceptes) et total_invoiced (documents factures) du contrat de la societe,
    sommes sur la seule societe ; ne touche aucun contrat d'une autre societe."""

# services/quotes.py
async def _update_contract_budget(org_id: uuid.UUID, contract_id: str, db: AsyncSession) -> None:
```

Les deux `UPDATE contracts` : `WHERE id = :cid AND organization_id = :org_id` ; chaque sous-requête de somme :
`AND organization_id = :org_id`. Appelants : `invoice_execution` (seul appelant de `update_contract_totals`),
`accept_quote` (seul appelant de `_update_contract_budget`). Dans `invoice_execution`, l'`UPDATE
execution_documents ... status = 'invoiced'` reçoit `AND organization_id = :org_id` ; dans `accept_quote`, la lecture
de `assigned_to` aussi. Les deux fonctions de budget restent distinctes (les fusionner recalculerait
`total_invoiced` à l'acceptation, ce qui changerait les montants d'une société seule) : relevé au tableau.

### Contrats et devis (T5)

`create_contract`, `update_contract`, `create_quote`, `update_quote` : appels d'`assert_owned` du tableau T1 ;
`create_quote`, `avenant_number` : `AND organization_id = :org_id` ; `create_contract_from_quote`, `UPDATE quotes` :
`AND organization_id = :org_id`. `supplier_id`, `duplicate_quote`, lectures de devis et de contrats : inchangés
(tableau, spec).

### Réponses HTTP

Celles de la section « Contrats touchés » de la spec, rien de plus ; aucun schéma Pydantic modifié, aucun schéma de
base, aucun fichier de `frontend/` (aucun écran n'appelle `/links` ni `/chain` : recherche dans `frontend/src`).

## Tâches

Ordre : T0, puis T1 à T5. Chaque tâche de correction touche au moins un fichier de zone critique et apporte un test
dans le même commit (fichier `backend/tests/test_isolation_rules.py`, créé en T1 et complété ensuite ; ce n'est pas
un fichier de T0, il peut évoluer). Aucune dérogation prévue. Le job `backend` reste rouge de T0 jusqu'à T5 sur les
tests de CA1 pas encore corrigés : c'est attendu (pratique des sujets précédents) ; à chaque tâche, la note de
livraison liste les tests de CA1 passés au vert et vérifie qu'aucun autre test n'est rouge.

### T0 - Écrire le test d'intégration deux sociétés (rouge)

- Périmètre : `backend/tests/isolation_support.py` (module d'aide non collecté) et
  `backend/tests/test_isolation_executions.py`. Aucun code applicatif. Commit seul, poussé, SHA noté comme « SHA
  rouge » ; ces deux fichiers ne sont plus jamais modifiés (CA1.0), donc le module d'aide doit d'emblée servir aussi
  aux tests de T1 à T5.
- Fait quand : CA1.0 (rouge dans `backend` sur les seuls tests de CA1 de ce fichier, `frontend` vert) ; tests de
  CA2.2 et gardes existantes verts sur ce même SHA.
- Zone critique : non (tests seuls).
- Dépend de : -

**Fixtures et données** (fixtures `db` + `main_client` de `conftest.py`, `auth_header`, en-tête
`X-Organization-Id`, comme `test_invoice_source.py`) :

- En SQL `text()`, paramètres nommés : `platform_config` (`setup_completed` vrai, étape 3), puis pour A et B :
  `users` (`id`, `email`, `is_platform_admin`), `organizations` (`id`, `name`), `organization_memberships` (rôle
  `owner`, `joined_at`), `clients` (`id`, `organization_id`, `type` `'company'`, `name` : « Client A » / « Client B
  secret »), `billing_profiles` (`id`, `organization_id`, `name`, `is_default` vrai ; les autres colonnes ont une
  valeur par défaut dans `0001`), `products` (`id`, `organization_id`, `name` « Article B secret », `vat_rate`,
  `unit_price` ; seuls `name` et `vat_rate` sont obligatoires).
- Par l'API, avec les identifiants de la société elle-même (réponses identiques avant et après le sujet) :
  BPU (`POST /quotes`, `document_type` `bpu`, lignes « Ligne A 1 », « Ligne A 2 » / « Ligne B secrète 1 »,
  « Ligne B secrète 2 », montants distincts : A 10 x 100.00 et 5 x 40.00, B 3 x 777.77 et 7 x 313.13, TVA 20),
  devis simple (`POST /quotes`), contrat (`POST /contracts`, `progress_billing`, son client, son BPU), documents
  (`POST /executions`, `from-contract`, `from-execution`, `/validate`, `/invoice`), facture directe de B
  (`POST /invoices`, corps de `test_invoice_source._direct_invoice`).
- En SQL, seulement ce que l'API ne fait pas ou ne doit plus faire : statut `accepted` d'un devis
  (`UPDATE quotes SET status = 'accepted', accepted_at = now()`), et **chaque lien entre sociétés** posé « en base »
  par la spec (`contracts.bpu_quote_id`, `quotes.contract_id`, `execution_documents.client_id / source_quote_id /
  contract_id / invoice_id / situation_number / status / validated_at`, `INSERT INTO execution_links (id,
  execution_a_id, execution_b_id, link_type)` avec `link_type` `fulfills`, a différent de b, couple unique).
  Aucune colonne absente des migrations ; aucune table créée.
- « Inexistant » : `str(uuid4())`, jamais inséré.
- Montants comparés en `Decimal` (jamais `float`), lus en chaînes dans les réponses.

**Aides du module** (noms indicatifs) : `two_orgs` (fixture : A et B complets, identifiants, en-têtes, libellés) ;
`same_as_missing(main_client, org, method, url_autre, corps_autre, url_absent, corps_absent, detail)` qui affirme
d'abord `(statut, json)` de l'appel « autre société » `== (404, {"detail": detail})`, puis la même chose pour
l'inexistant (l'assertion qui échoue aujourd'hui porte donc sur le défaut, pas sur la 500 de l'inexistant) ;
`snapshot(db, org)` : lignes de l'autre société dans `quotes`, `quote_lines` (par ses devis), `contracts`,
`execution_documents`, `execution_lines` (par ses documents), `execution_links` (touchant ses documents),
`invoices`, `updated_at` compris, triées par `id` (CA3.2) ; `numbers(db, org)` : numéros `CT`, `DV`, `BC`, `SA` de la
société, pour « prochain numéro inchangé » (la numérotation est `MAX + 1`, donc des numéros identiques avant et après
suffisent) ; `assert_no_trace(texte_de_reponse, b)` : aucun identifiant de B, aucun « secret » / « secrète », aucun
montant de B (`777.77`, `313.13`, prix de l'article) dans la réponse.

**Tests et résultat attendu sur le SHA rouge** (un test par comportement, paramétré quand la spec énumère des
champs ; chaque test de CA1 finit par `snapshot` de B identique) :

| Test (nom indicatif) | CA | Aujourd'hui (code lu) | Vert après |
|---|---|---|---|
| `test_contrat_identifiant_autre_societe` [POST `bpu_quote_id`, POST `client_id`, PATCH `bpu_quote_id`] | 1.1 | 201 / 201 / 200 au lieu de 404 : **rouge** | T5 |
| `test_from_contract_bpu_autre_societe` [progress, order] | 1.2 | 201 avec les lignes de B au lieu de 422 : **rouge** | T3 |
| `test_from_contract_ignore_avenant_autre_societe` | 1.3 | lignes de B reprises : **rouge** | T3 |
| `test_avenant_sur_contrat_autre_societe` | 1.3 | 201 au lieu de 404 `Contrat introuvable` : **rouge** | T5 |
| `test_from_contract_ignore_brouillon_autre_societe` | 1.4 | 409 au lieu de 201 : **rouge** | T3 |
| `test_numero_de_situation_par_societe` (situation validée de B n° 5 seule) | 1.4 | `situation_number` 6 au lieu de 1 : **rouge** | T3 |
| `test_creation_document_identifiant_autre_societe` [`client_id`, `source_quote_id`, `contract_id`, `billing_profile_id`, `lines[0].source_quote_id`, `lines[0].product_id` en `order`, plus `contract_id` en `progress`] | 1.5 | 201 au lieu de 404 : **rouge** | T1 |
| `test_modification_brouillon_identifiant_autre_societe` [`client_id`, `billing_profile_id`, ligne `source_quote_id`, ligne `product_id`] | 1.5 | 200 au lieu de 404 : **rouge** | T1 |
| `test_devis_identifiant_autre_societe` [POST `client_id`, `bpu_source_id`, `billing_profile_id` ; PATCH `client_id`, `billing_profile_id`] | 1.6 | 201 / 200 au lieu de 404 : **rouge** | T5 |
| `test_lien_vers_autre_societe_refuse` [`execution_b_id` de B ; chemin = document de B] | 1.7 | 201 au lieu de 404 : **rouge** | T1 |
| `test_liens_d_un_document_autre_societe` (`GET /executions/{doc B}/links`) | 1.7 | 200 au lieu de 404 : **rouge** | T1 |
| `test_lien_enregistre_vers_autre_societe_invisible` (`/links` et `linked_documents`) | 1.7 | document de B affiché : **rouge** | T2 |
| `test_bl_autre_societe_ne_compte_pas` | 1.8 | 6 proposées au lieu de 10 : **rouge** | T3 |
| `test_facturation_n_ecrit_pas_chez_autre_societe` | 1.9 a | contrat de B réécrit, facture rattachée à son contrat : **rouge** | T2 (identifiant neutralisé, plus d'appel) ; filtre en T4 |
| `test_acceptation_n_ecrit_pas_chez_autre_societe` | 1.9 b | budget et `updated_at` du contrat de A réécrits : **rouge** | T4 |
| `test_lectures_sans_donnees_autre_societe` (détail, liste, chaîne) | 1.10 | nom, numéro, référence de B rendus : **rouge** | T2 |
| `test_parcours_societe_seule_*` (contrat + `from-contract` n° 1 puis 2 avec BPU et avenant accepté de A ; `POST`/`PATCH /executions` avec ses client, devis, contrat, profil, article ; avenants n° 1 puis 2 ; liens entre ses documents ; BL depuis sa commande, restant 6 après un BL de 4 ; facturation qui met à jour son contrat) | 2.2 | **vert** | reste vert |
| `test_gardes_existantes` [A sur un identifiant de B, comparé au même appel sur un inexistant : `GET`, `PATCH`, `DELETE` (409), `/validate` (409), `/invoice`, `/duplicate`, `/chain` de `/executions/{id}` ; `from-quote`, `from-execution`, `from-contract` ; `GET`/`PATCH /contracts/{id}`, `/budget` ; `GET`/`PATCH /quotes/{id}`, `/accept` (409), `/convert-to-contract` ; `batch/archive` (`count` 0)] | 2.2 (non-régression) | **vert** : ces routes filtrent déjà par société | reste vert |

`DELETE /contracts/{id}` n'est pas dans les gardes (existence révélée, hors périmètre, au tableau). Un test de CA1
vert sur le SHA rouge est signalé à l'analyste, jamais réécrit (CA1.0).

### T1 - Refuser à l'entrée des documents d'exécution les identifiants d'une autre société (I1)

- Périmètre : `backend/app/services/executions.py` (`_NOT_FOUND`, `assert_owned`, `_line_refs` ; appels dans
  `create_execution`, `update_execution`, `create_link`, `get_linked_documents`) ; `.claude/rules/architecture.md`,
  section Multi-tenant (une ligne : tout identifiant reçu d'une requête passe par `assert_owned`) ;
  `backend/tests/test_isolation_rules.py` (créé).
- Fait quand : CA1.5, CA1.7 (création de lien, `GET /links` d'un document d'une autre société) verts ; D4 (`/links`
  inexistant : 404).
- Tests à écrire (base jetable, fixture `two_orgs` du module de T0) : `assert_owned` appelé directement sur `db` :
  `None` ignoré, identifiant de la société accepté, pour chacune des six tables autre société et inexistant lèvent la
  même `HTTPException` (404, message du registre), le premier faux dans l'ordre des `refs` donne le message ; par
  l'API, `POST /executions` de situation avec `source_quote_id` de B **et** une ligne à 150 % répond 404 `Devis
  introuvable`, pas 422 (règle « pas de 422 avant le 404 »).
- Zone critique : oui. Taille estimée : 40 lignes.
- Dépend de : T0.

### T2 - Lire comme absents les liens vers une autre société (I2)

- Périmètre : `backend/app/services/executions.py` (`_CLIENT_JOIN`, `_DOC_JOINS`, `_DOC_REFS`, `_doc_client` ;
  `list_executions`, `get_execution`, `get_linked_documents`, `get_chain`, `duplicate_execution`,
  `create_from_execution`, `invoice_execution` pour le seul `_doc_client`) ; `.claude/rules/architecture.md`
  (une ligne : un lien se lit par une jointure qui porte la condition de société) ; `test_isolation_rules.py`.
- Fait quand : CA1.7 (lien enregistré invisible), CA1.9 a, CA1.10 verts ; I2 pour `duplicate` et la facturation.
- Tests à écrire : document de A dont une ligne porte en base le `product_id` et le `source_quote_id` de B et dont
  `billing_profile_id` est celui de B : `/duplicate` répond 201, la copie n'a ni l'article, ni le devis, ni le profil
  de B ; document de A au client de B : `/duplicate` et `/invoice` (document validé) répondent 404 `Client
  introuvable`, aucun document ni facture créé (D3).
- Zone critique : oui. Taille estimée : 60 lignes.
- Dépend de : T1 (même fichier, ordre des commits).

### T3 - Isoler les créations depuis un contrat, un devis ou un document (I2, I3)

- Périmètre : `backend/app/services/executions.py` (`create_from_contract`, `create_from_quote`,
  `create_from_execution`) ; `test_isolation_rules.py`.
- Fait quand : CA1.2, CA1.3 (lignes), CA1.4, CA1.8 verts ; I2 pour `from-quote` et `accept`.
- Tests à écrire : devis de A portant en base le `contract_id` et le `billing_profile_id` de B :
  `from-quote` répond 201, le document n'a ni le contrat ni le profil de B, le contrat de B est inchangé ; devis de A
  au client de B : `from-quote` et `/accept` répondent 404 `Client introuvable`, devis toujours non accepté, aucun
  document ; contrat de A au client de B : `from-contract` répond 404 `Client introuvable` ; ligne du BPU de A portant
  l'article de B : la situation créée n'a pas l'article de B.
- Zone critique : oui. Taille estimée : 50 lignes.
- Dépend de : T2.

### T4 - Ne mettre à jour que les totaux du contrat de la société (I3)

- Périmètre : `backend/app/services/contracts.py` (`update_contract_totals(org_id, contract_id, db)`),
  `backend/app/services/executions.py` (`invoice_execution` : appel et `UPDATE ... 'invoiced'`),
  `backend/app/services/quotes.py` (`_update_contract_budget(org_id, ...)`, `accept_quote`) ;
  `test_isolation_rules.py`.
- Fait quand : CA1.9 b vert, CA1.9 a toujours vert ; sommes sur la seule société (I3).
- Tests à écrire : situation facturée de B rattachée en base au contrat de A : après facturation d'une situation de
  A, `total_invoiced` du contrat de A ne compte que celle de A ; devis accepté de B rattaché en base au contrat de A :
  après acceptation d'un avenant de A, `total_budget` ne compte que les devis de A (montants en `Decimal`).
- Zone critique : oui (trois fichiers, une seule règle : écritures sur le contrat). Taille estimée : 25 lignes.
- Dépend de : T3.

### T5 - Refuser à l'entrée des contrats et des devis les identifiants d'une autre société (I1, I3)

- Périmètre : `backend/app/services/contracts.py` (`create_contract`, `update_contract`,
  `create_contract_from_quote`), `backend/app/services/quotes.py` (`create_quote` avec `avenant_number`,
  `update_quote`) ; `test_isolation_rules.py`.
- Fait quand : CA1.1, CA1.3 (avenant refusé), CA1.6 verts : tous les tests de T0 sont verts ; CA2.1, CA3.1.
- Tests à écrire : avenant de B (`avenant_number` 7) rattaché en base au contrat de A : le prochain avenant de A
  reçoit 1 ; `PATCH /contracts/{contrat de A}` avec `bpu_quote_id` `null` puis avec son BPU : 200 (vide toujours
  accepté) ; `POST /contracts` avec client inexistant et BPU de B : 404 `Client introuvable` (ordre des contrôles).
- Zone critique : oui. Taille estimée : 20 lignes.
- Dépend de : T1 (`assert_owned`), T4 (`quotes.py`, ordre des commits).

Après T5 : `git diff <SHA rouge> <SHA final> -- backend/tests/test_isolation_executions.py
backend/tests/isolation_support.py` vide ; `git diff f0afae2 <SHA final> -- backend/tests/ scripts/` ne montre que
des fichiers ajoutés (CA2.1) ; rien dans `backend/migrations/`, `frontend/`, `.github/`.

## Décisions du propriétaire

Aucune bloquante. Pour information, à trancher au sujet suivant (factures saisies, profils de facturation) et pas
maintenant : ce sujet aura besoin d'`assert_owned` dans `invoices.py` et `billing.py`. Recommandation à ce moment :
déplacer la fonction dans `services/ownership.py` et ajouter ce fichier aux zones critiques de
`.claude/usine/config.json` (modification qui demande l'accord d'Emmanuel).

Relevés pour le tableau (hors périmètre, découverts en lisant) : `_update_contract_budget` (devis) et
`update_contract_totals` (contrats) recalculent tous deux `total_budget` ; `total_invoiced` n'est recalculé qu'à la
facturation d'une situation, alors qu'il somme aussi les autres documents facturés du contrat ;
`create_from_contract` sur un contrat sans client lève une `ValidationError` (500).

## Risques

| Risque | Ce qui casserait | Comment on le saura |
|---|---|---|
| **Principal** : une jointure neutralisante mal écrite dans `get_execution` (alias, condition) met à `null` un identifiant de la société elle-même | Tous les lecteurs de `get_execution` : validation et facturation des situations (cumul par contrat ou devis), facture sans contrat ni devis, contrat non mis à jour, duplication sans profil | Tests de CA2.2 et gardes de T0 ; suites existantes qui passent par ces chemins : `test_progress_vat.py`, `test_progress_cumulative.py`, `test_progress_discount*.py`, `test_global_discount_executions.py`, `test_invoice_source.py` |
| Un appel interne à `create_execution` ou `create_link` passe un identifiant légitime mais pas encore visible | 404 inattendu sur `from-execution` (lien posé après la création) ou `accept` | La création et le contrôle partagent la session : la ligne insérée est visible ; couvert par le parcours BL de CA2.2 |
| `assert_owned` placé dans le `try` de `create_link` | Le 404 devient 409 | `test_lien_vers_autre_societe_refuse` (T0) reste rouge |
| `ANY(:ids)` mal typé par asyncpg | 500 sur toutes les créations | Job `backend` dès T1 ; repli prévu (paramètres numérotés) |
| Import circulaire `contracts` / `quotes` -> `executions` | L'application ne démarre plus | Analysé : aucun cycle au chargement ; tout test `main_client` échouerait dès T5 |
| Appels directs aux services dans des tests existants (`create_quote`, `create_contract` dans `test_numbering_per_organization.py`, `test_unique_numbers.py`, `test_migration_0031_populated.py`) | Échec si leur client n'était pas de la même société | Lu : chacun passe le client de sa propre organisation ; le job `backend` le confirme |
| Réponses changées pour des données déjà fausses (404 `Client introuvable` sur une création dérivée, `null` à la lecture) | Une société dont la base contient déjà un lien entre sociétés | Lecture préalable de la spec (« Documents déjà enregistrés ») avant déploiement : attendu 0 partout |
| `GET /executions/{id}/links` inexistant : 404 au lieu de `[]` (D4), `POST /links` inexistant : 404 au lieu de 409 | Un appelant qui comptait sur l'ancienne réponse | Aucun appel dans `frontend/src` (recherche faite) |
