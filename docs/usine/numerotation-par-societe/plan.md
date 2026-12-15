# Plan - Numérotation des documents propre à chaque société

Spec : `docs/usine/numerotation-par-societe/spec.md` (commit `e2ee980`). Lu sur `beta` à `e2ee980` :
`tests/conftest.py` (entier), `migrations/env.py`, `alembic.ini`, migrations 0001 (colonnes `number` et
`reference`, index `idx_invoice_number` et `idx_quote_number`), 0012 (`attachments`), 0030 (en-tête, règle
d'`execution_documents`), `services/numbering.py` (entier), `create_invoice`, `validate_invoice`, `create_quote`,
`create_contract` (signatures et `commit`), `schemas/contracts.py`, modèles `invoice.py`, `quote.py`,
`contract.py`, `attachment.py`, `purchase.py`, `execution.py`, `.github/workflows/verification.yml`,
`tests/test_invoice_source.py` et `tests/test_display_status.py` (fixtures d'organisation),
`tests/global_discount_support.py` (module d'aide non collecté).

## Approche retenue

Une migration `0031` écrite en Python avec `op.get_bind()` et `text()`, comme `0030`. Montée, dans la
transaction unique d'Alembic : (1) contrôles avant tout changement (doublons par société, nom prévu déjà pris
par une règle d'une autre forme), refus en `RuntimeError` au message français ; (2) retrait des règles
globales trouvées dans `pg_index` / `pg_constraint` par leur définition, quel que soit leur nom ; (3) pour
chacune des neuf règles par société (D1 et D4, y compris FA/AV, DV et exécution déjà protégées en `0030`), la
garantie qu'elle existe : gardée si le catalogue en montre une équivalente sous n'importe quel nom, sinon créée
sous le nom prévu et marquée d'un commentaire d'index. La descente ne retire que les index qui portent ce
commentaire, puis remet les règles globales. Code de numérotation inchangé (D7), modèles alignés. Les tests de
migration appellent Alembic en sous-processus comme `conftest.py`, dans une fixture qui ramène la base à la tête.

## Approches écartées

| Approche | Ce qu'elle change | Pourquoi écartée |
|---|---|---|
| A. `DROP CONSTRAINT IF EXISTS invoices_number_key` (noms supposés) | Migration plus courte | Noms du serveur non relevés : une règle au nom différent resterait en place sans erreur, le défaut survivrait à une migration « réussie ». Interdit par D6 |
| B. Bloc `DO $$ ... $$` PL/pgSQL qui cherche et retire les règles et lève `RAISE EXCEPTION` | Tout en SQL | Message multi-lignes (table, nombre, exemple, requête) pénible à composer en PL/pgSQL, logique moins lisible que le Python des migrations existantes, même résultat |
| C. Règles par société en `UNIQUE` constraint `uq_*` | Nommage | Les règles sœurs existantes (`idx_invoice_number`, `idx_quote_number`) sont des index uniques `idx_*` : un second style sur les mêmes tables. Retenu : index uniques `idx_*` |
| D. Tests de migration sur une seconde base créée par le test (`CREATE DATABASE kerpta_mig_test`) | Isolation complète | Privilège `CREATEDB` supposé, moteur, session et Alembic à dupliquer pour une autre URL, schéma reconstruit (0001, stamp, tête) à chaque test. Plus de code pour un risque que la fixture de restauration couvre déjà |
| E. Remplacer `generate_number` par une table de compteurs | Code et schéma | Le calcul est déjà par société (spec, Constat) ; D7 l'exclut |
| F. Descente qui retire les index par leur nom (noms de 0031 sauf `idx_invoice_number` / `idx_quote_number`) | Pas de commentaire posé | Descente inexacte : un `idx_invoice_number` créé parce qu'il manquait resterait, une règle posée à la main sous un nom de 0031 partirait. Retenu : marque `COMMENT ON INDEX` |

## Contrats

### Migration `backend/migrations/versions/20261215_0031_unique_numbers_per_org.py`

En-tête licence ; `revision = "0031"`, `down_revision = "0030"`. Aucun `INSERT`, `UPDATE`, `DELETE`,
`TRUNCATE`, ni `ON DELETE` dans le fichier (CA3.3, vérifié par un test qui lit le fichier). Les seules écritures
sont des changements de structure (`DROP CONSTRAINT`, `DROP INDEX`, `CREATE UNIQUE INDEX`, `COMMENT ON INDEX`,
`ADD CONSTRAINT ... UNIQUE`).

```python
# Règles globales retirées par la montée, remises par la descente (D2).
GLOBAL_RULES: list[tuple[str, str]] = [
    ("invoices", "number"), ("quotes", "number"), ("contracts", "reference"),
    ("supplier_quotes", "number"), ("supplier_orders", "number"), ("supplier_invoices", "number"),
]
# Règles par société que la montée GARANTIT (D1, D3, D4) : chacune existe à la fin de la montée, gardée si une
# règle équivalente existe déjà (quel que soit son nom), créée sous ce nom sinon. La dernière colonne est le numéro.
PER_ORG_RULES: list[tuple[str, str, tuple[str, ...]]] = [
    ("idx_invoice_number", "invoices", ("organization_id", "number")),                 # existe en 0030
    ("idx_quote_number", "quotes", ("organization_id", "number")),                     # existe en 0030
    ("idx_execution_document_number", "execution_documents", ("organization_id", "number")),
        # en 0030 : contrainte sans nom de 0030 (execution_documents_organization_id_number_key), donc gardée
    ("idx_invoice_proforma_number", "invoices", ("organization_id", "proforma_number")),
    ("idx_contract_reference", "contracts", ("organization_id", "reference")),
    ("idx_attachment_reference", "attachments", ("organization_id", "reference")),
    ("idx_supplier_quote_number", "supplier_quotes", ("organization_id", "supplier_id", "number")),
    ("idx_supplier_order_number", "supplier_orders", ("organization_id", "supplier_id", "number")),
    ("idx_supplier_invoice_number", "supplier_invoices", ("organization_id", "supplier_id", "number")),
]
# Marque des index créés par cette migration, posée par COMMENT ON INDEX, seule source de vérité de la descente.
CREATED_MARK = "kerpta-0031: index cree par la migration 0031, retire par sa descente"

def _listing_sql(table: str, columns: tuple[str, ...]) -> str:
    """Requête affichée dans le message et exécutée pour compter :
    SELECT <cols>, COUNT(*) FROM <table> WHERE <dernière col> IS NOT NULL
    GROUP BY <cols> HAVING COUNT(*) > 1 ORDER BY <cols>"""

def _duplicates(conn, table, columns) -> tuple[int, tuple | None]:
    """(nombre de numéros en double, premier exemple) d'après _listing_sql."""

def _refuse_if_duplicates(conn, checks, header: str, footer: str) -> None:
    """Lève RuntimeError(message) si au moins un contrôle trouve un doublon, sans rien modifier."""

def _single_column_rules(conn, table: str, column: str) -> list[tuple[str, str | None]]:
    """(nom de l'index, nom de la contrainte ou None) de toute règle unique, hors clé primaire,
    dont la seule colonne clé est `column`, prédicat partiel compris."""
    # SELECT i.indexrelid::regclass::text, c.conname
    #   FROM pg_index i
    #   JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
    #   LEFT JOIN pg_constraint c ON c.conindid = i.indexrelid AND c.conrelid = i.indrelid
    #                            AND c.contype = 'u'
    #  WHERE i.indrelid = CAST(:table AS regclass) AND i.indisunique AND NOT i.indisprimary
    #    AND i.indnkeyatts = 1 AND i.indexprs IS NULL AND a.attname = :column

def _equivalent_rules(conn, table: str, columns: tuple[str, ...]) -> list[str]:
    """Noms des index (contrainte UNIQUE comprise, par son index) qui protègent déjà exactement `columns`.
    Équivalent = toutes ces conditions :
      indisunique, NOT indisprimary, indisvalid (un index invalide ne protège rien),
      indpred IS NULL (non partiel), indexprs IS NULL (pas d'expression),
      NOT indnullsnotdistinct (D5 : brouillons sans numéro permis),
      indnkeyatts = len(columns) et ensemble des colonnes clés = ensemble de `columns`
      (ordre indifférent : (number, organization_id) interdit les mêmes lignes que (organization_id, number)).
    Colonnes INCLUDE ignorées (hors indnkeyatts)."""
    # SELECT i.indexrelid::regclass::text
    #   FROM pg_index i
    #  WHERE i.indrelid = CAST(:table AS regclass) AND i.indisunique AND NOT i.indisprimary
    #    AND i.indisvalid AND i.indpred IS NULL AND i.indexprs IS NULL AND NOT i.indnullsnotdistinct
    #    AND i.indnkeyatts = :n
    #    AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
    #           FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
    #           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
    #          WHERE k.ord <= i.indnkeyatts)
    #        = CAST(:sorted_columns AS text[])

def _name_taken(conn, name: str) -> bool:
    """Vrai si une relation de ce nom existe dans le schéma courant (to_regclass(:name) IS NOT NULL)."""

def _created_by_0031(conn) -> list[tuple[str, str]]:
    """(table, index) des index des tables de PER_ORG_RULES dont le commentaire vaut exactement CREATED_MARK
    (obj_description(i.indexrelid, 'pg_class') = :mark), quel que soit leur nom actuel."""
```

Montée :
1. Contrôles, tous avant le premier changement, regroupés dans un seul message d'erreur :
   - `_refuse_if_duplicates` sur les neuf `PER_ORG_RULES` (doublons par société, par fournisseur pour les trois
     tables fournisseurs ; sur `invoices.number`, `quotes.number` et `execution_documents.number` il n'en trouve
     aucun tant qu'une règle globale ou par société existe, mais il couvre une base où elles manqueraient).
     Message, une ligne par colonne en défaut :
     `Migration 0031 refusée : des numéros en double dans une même société empêchent la règle d'unicité par société.`
     puis `- invoices.proforma_number : 2 numéros en double, par exemple société <uuid>, numéro PF-2026-0001.
     Pour les lister : <_listing_sql>;` (fournisseurs : `société <uuid>, fournisseur <uuid>, numéro <n>`).
   - pour chaque règle sans équivalent (`_equivalent_rules` vide) dont le nom prévu est déjà pris
     (`_name_taken`) : ligne `- <table> : le nom <nom> est déjà utilisé par un autre objet que la règle
     (<table>, <colonnes>) ; règle non créée.` On ne devine pas : ni suppression, ni autre nom.
   - fin du message : `Rien n'a été modifié : la base est restée en 0030.` Jamais de nom de société ni de client.
2. Pour chaque `GLOBAL_RULES` : chaque règle de `_single_column_rules` est retirée, par
   `ALTER TABLE <t> DROP CONSTRAINT <nom>` si elle porte une contrainte, sinon `DROP INDEX <nom>` ; noms entre
   guillemets par `conn.dialect.identifier_preparer.quote`. Pas de `CASCADE` (une dépendance inattendue fait
   échouer la migration entière, sans rien laisser). Les règles par société ont deux colonnes clés ou plus :
   `_single_column_rules` ne peut pas les viser.
3. Pour chaque `PER_ORG_RULES` : si `_equivalent_rules` rend au moins un nom, rien (la règle existante est gardée
   telle quelle, quel que soit son nom, contrainte ou index : D2) ; sinon
   `op.create_index(name, table, list(columns), unique=True)` puis
   `COMMENT ON INDEX <nom> IS '<CREATED_MARK>'` (texte constant du module, pas de valeur venue de la base).
4. Contrôle final, dans la même transaction : pour chaque `PER_ORG_RULES`, `_equivalent_rules` non vide, sinon
   `RuntimeError` (`Migration 0031 interrompue : la règle par société <table> (<colonnes>) est absente après la
   montée. Rien n'a été modifié : la base est restée en 0030.`), ce qui annule tout. Garantit l'invariant demandé
   même si une étape future du fichier le casse.

Descente :
1. `_refuse_if_duplicates` sur `GLOBAL_RULES` (doublons sur la seule colonne, toutes sociétés confondues).
   Message : `Retour à 0030 refusé : <table>.<colonne> : N numéros sont utilisés plusieurs fois (par exemple
   société <uuid>, numéro FA-2026-0001) ; l'ancienne règle d'unicité sur toute la plateforme ne peut pas être
   remise. Pour les lister : <requête>; Rien n'a été modifié : la base est restée en 0031.` L'exemple donne la
   société d'une des lignes (requête de liste groupée sur le numéro seul, `MIN(organization_id::text)`).
2. `DROP INDEX` de chaque index rendu par `_created_by_0031`, et de lui seul. Une règle par société qui existait
   avant la montée (`idx_invoice_number`, `idx_quote_number`, contrainte d'`execution_documents`, ou toute règle
   équivalente posée à la main) n'a pas ce commentaire : elle reste. Une règle que la montée a créée parce
   qu'elle manquait (par exemple `idx_invoice_number` absent du serveur) l'a : elle part, et la base revient
   exactement à son état d'avant.
3. `op.create_unique_constraint(f"{table}_{column}_key", table, [column])` pour chaque `GLOBAL_RULES`
   (noms par défaut de PostgreSQL, ceux de la base jetable ; sur le serveur, les noms d'origine ne sont pas
   connus : la règle remise est la même par sa définition, c'est ce que CA3.2 compare).

Règle de la descente, choisie contre le critère par nom (« retirer les index aux noms de 0031 sauf
`idx_invoice_number` et `idx_quote_number` ») : le commentaire est posé dans la même transaction que la création,
il disparaît avec l'index (rien à nettoyer), il suit un renommage, il est gardé par `pg_dump` / `pg_restore`
(une sauvegarde restaurée sait encore ce que 0031 a créé), et il ne dépend d'aucune hypothèse sur l'état du
serveur. Le critère par nom laisserait en place un `idx_invoice_number` créé par 0031 (descente inexacte) et
retirerait une règle posée à la main sous un nom de 0031. Limite acceptée : quelqu'un qui remplacerait ou
effacerait ce commentaire à la main changerait la descente ; seul cas, et il se verrait dans CA2.5 / CA3.2.

### Modèles (D7, CA3.7)

- `invoice.py` : `number` sans `unique=True` ; `__table_args__` déclare
  `Index("idx_invoice_number", "organization_id", "number", unique=True)` et
  `Index("idx_invoice_proforma_number", "organization_id", "proforma_number", unique=True)`.
- `quote.py` : `number` sans `unique=True` ; `Index("idx_quote_number", "organization_id", "number", unique=True)`.
- `contract.py` : `reference` sans `unique=True` ; `Index("idx_contract_reference", ...)`.
- `attachment.py` : `Index("idx_attachment_reference", "organization_id", "reference", unique=True)`.
- `purchase.py` : les trois `number` sans `unique=True` ; `Index("idx_supplier_<quote|order|invoice>_number",
  "organization_id", "supplier_id", "number", unique=True)`.
- `execution.py` : inchangé (sa `UniqueConstraint("organization_id", "number")` est la règle de la base jetable,
  gardée par la montée ; `idx_execution_document_number` n'est créé que sur une base où elle manquerait).
- Si un modèle a déjà un `__table_args__`, l'index y est ajouté (tuple). Les modèles ne créent aucune table
  (aucun `create_all` dans `app/`) : la déclaration décrit le schéma, elle ne le produit pas.

### Aide de test `backend/tests/numbering_support.py` (non collecté, en-tête licence)

Créé en T2, complété en T3. Ne s'importe pas de la migration : il lit le catalogue lui-même.

```python
RULE_TABLES = ("invoices", "quotes", "contracts", "attachments", "execution_documents",
               "supplier_quotes", "supplier_orders", "supplier_invoices")

async def insert_org(db, name: str) -> dict          # T2 : user, organization, membership owner, client, supplier
                                                    # -> {"org_id", "user_id", "client_id", "supplier_id"}
async def unique_rules(db) -> list[tuple[str, tuple[str, ...], str | None]]
    # T2 : (table, colonnes clés dans l'ordre, prédicat) de chaque index unique hors clé primaire des
    # RULE_TABLES (pg_index, unnest(indkey) WITH ORDINALITY, pg_get_expr(indpred)), trié ; sans les noms.
async def data_fingerprint(db) -> dict[str, tuple[int, str]]
    # T3 : par table de RULE_TABLES, (COUNT(*), md5(string_agg(md5(t::text), ',' ORDER BY id))).
async def single_column_rule_names(db, table, column) -> list[tuple[str, str | None]]
    # T3 : même définition que la migration, écrite à nouveau (le test ne dépend pas du code testé).
async def per_org_rule_names(db, table, columns) -> list[str]
    # T3 : index uniques valides, non partiels, sans expression, colonnes clés = ensemble `columns` ; réécrit.
async def index_comment(db, name) -> str | None   # T3 : obj_description(to_regclass(:name), 'pg_class')
async def alembic_version(db) -> str                # T3
```

Fixture `migration_sandbox` (T3, dans `numbering_support.py`, importée par les fichiers de test comme
`discount_org` l'est depuis `global_discount_support.py`) :

```python
@pytest_asyncio.fixture
async def migration_sandbox(db):
    """Base jetable qu'un test peut descendre, remonter et mettre en échec ; ramenée à la tête à la fin."""
    yield Sandbox(db)       # Sandbox.alembic(*args) -> CompletedProcess
    # Démontage, toujours :
    #   rollback + commit de db (aucune connexion du test ne garde de verrou),
    #   TRUNCATE de toutes les tables sauf alembic_version (enlève les doublons laissés en 0030),
    #   alembic upgrade head ; si échec : build_schema() (reconstruction complète), puis échec signalé.
```

- `Sandbox.alembic(*args)` fait `await db.commit()` puis appelle `alembic_run(*args)` : la session du test ne
  tient aucune connexion pendant qu'Alembic prend ses verrous `ACCESS EXCLUSIVE`.
- Les tests qui l'utilisent n'utilisent ni `client` ni `main_client` (moteur de l'application, connexions en
  réserve possibles) ; ils appellent les services avec `db`.

### `backend/tests/conftest.py` (T3, comportement des fixtures existantes inchangé)

```python
ALEMBIC_TIMEOUT = 180  # secondes : une attente de verrou devient un échec, pas un job bloqué 20 minutes

def alembic_run(*args: str) -> subprocess.CompletedProcess:
    """alembic en sous-processus sur la base acceptée par la garde, sans lever sur code de retour non nul.
    env : DATABASE_URL, APP_ENV, PYTHONIOENCODING=utf-8 ; timeout=ALEMBIC_TIMEOUT."""

def _alembic(*args: str) -> None   # inchangé pour ses appelants : lève RuntimeError si returncode != 0

def build_schema() -> None
    """Garde, _reset_schema, upgrade 0001, stamp 0005, upgrade head (corps actuel de migrated_database)."""

@pytest.fixture(scope="session")
def migrated_database() -> None:   # appelle build_schema()
```

## Tâches

### T1 - Écrire le test qui reproduit le blocage de la deuxième société
- Périmètre : `backend/tests/test_numbering_per_organization.py` (nouveau). Rien d'autre : ni `app/`, ni
  `conftest.py`, ni module d'aide.
- Contenu : un test `test_deux_societes_ont_chacune_leur_premier_numero(db)` qui
  1. insère deux sociétés A et B par SQL (helper local au fichier, même forme que `_insert_member_org` de
     `test_invoice_source.py` : utilisateur, société, adhésion propriétaire, client) ;
  2. pour A puis pour B, par les services existants avec `db` : `create_invoice` (une ligne) puis
     `validate_invoice`, `create_quote` (une ligne), `create_contract` (`contract_type="fixed_price"`) ;
  3. chaque appel est fait dans `try` / `except IntegrityError` : en cas d'erreur, `await db.rollback()` et la
     société, le document et le texte de l'erreur d'origine (`exc.orig`) sont notés ; on continue ;
  4. assertion finale : aucune erreur notée (le message liste chaque refus avec son texte PostgreSQL) ;
     puis A et B ont chacune `FA-AAAA-0001`, `DV-AAAA-0001`, `CT-AAAA-0001` (`AAAA = date.today().year`),
     et chaque document relu en base par son `id` a l'`organization_id` de sa société.
  Appels directs aux services, pas aux routes : l'erreur d'unicité apparaît en clair dans le journal (une route
  par `main_client` ne rendrait qu'un 500 muet, ce qui ne prouverait pas CA1.2).
- Rouge attendu : les trois documents de B sont refusés, `invoices_number_key`, `quotes_number_key`,
  `contracts_reference_key` (`UniqueViolationError`), tous trois visibles dans le message d'assertion. Rien
  d'autre ne change : les autres tests restent verts (la fixture `db` vide la base au test suivant).
- Fait quand : commit seul, poussé ; job `backend` du SHA rouge **sur ce seul test**, avec les trois refus
  d'unicité de B dans le journal (numéro d'exécution noté dans la note de livraison) ; job `frontend` vert.
  Couvre CA1.1 (écrit), moitié rouge de CA1.2.
- Tests à écrire : celui-ci (intégration, base jetable).
- Zone critique : non (test seul). `usine.py verif` refusera ce SHA : attendu, rien ne se livre depuis lui.
- Dépend de : -

### T2 - Ajouter la migration 0031 des règles d'unicité par société et aligner les modèles
- Périmètre : `backend/migrations/versions/20261215_0031_unique_numbers_per_org.py` (nouveau),
  `backend/app/models/invoice.py`, `quote.py`, `contract.py`, `attachment.py`, `purchase.py`,
  `backend/tests/numbering_support.py` (nouveau : `insert_org`, `unique_rules`, `RULE_TABLES`),
  `backend/tests/test_unique_numbers.py` (nouveau). **Aucune modification** de
  `test_numbering_per_organization.py`.
- Tests à écrire dans `test_unique_numbers.py` (base à la tête, fixture `db`, insertions SQL minimales sauf
  CA2.6 qui passe par les services) :
  - CA2.1, paramétré par colonne (FA et AV dans `invoices.number`, `invoices.proforma_number`, `quotes.number`,
    `contracts.reference`, `attachments.reference`, `execution_documents.number`) : même numéro, même société,
    refus par PostgreSQL vérifié par le code SQLSTATE `23505` (pas une erreur de clé étrangère ni de `NOT NULL`).
  - CA2.2, même paramétrage : même numéro, deux sociétés, accepté.
  - CA2.3 : deux factures sans `number`, puis deux sans `proforma_number`, même société : acceptées.
  - CA2.4, paramétré par table fournisseur : deux fournisseurs, même société, même numéro : accepté ; même
    fournisseur : refusé (`23505`) ; même fournisseur dans deux sociétés (une fiche `suppliers` par société,
    même nom et même SIREN, puisqu'un `supplier_id` appartient à une seule société), même numéro : accepté.
  - CA2.5 : `unique_rules(db)` ne contient aucune règle à une seule colonne `number` sur `invoices`, `quotes`,
    `supplier_*`, ni `reference` sur `contracts`, et contient chacune des neuf règles de D1 et D4 **une seule
    fois** (la montée n'a pas doublé `idx_invoice_number`, `idx_quote_number` ni la contrainte
    d'`execution_documents`).
  - Marque de création : sur la base jetable, `obj_description` vaut le texte de `CREATED_MARK` pour les six
    index nouveaux et rien pour `idx_invoice_number`, `idx_quote_number` et l'index de la contrainte
    d'`execution_documents` (règles d'avant, que la descente doit laisser).
  - CA2.6 : A valide trois factures (`FA-AAAA-0001` à `0003`), B valide la sienne : `FA-AAAA-0001` ; le
    proforma suivant de A vaut `MAX + 1` de A, le devis suivant de A aussi.
  - CA3.1 : lecture du module de migration (`revision == "0031"`, `down_revision == "0030"`, fonctions
    `upgrade` et `downgrade` présentes).
  - CA3.7 : lecture des modèles par `Model.__table__` : aucune colonne de numéro `unique`, index de D1 et D4
    déclarés avec `unique=True`.
- Fait quand : commit poussé ; job `backend` vert, **test de T1 vert sans modification**
  (`git diff <SHA T1> <SHA T2> -- backend/tests/test_numbering_per_organization.py` vide, cité avec les deux
  numéros d'exécution) ; job `frontend` vert. Note de livraison : recherches de CA5.1 relancées sur le diff
  (`grep -rnE "(number|reference|proforma_number) *= *:" backend/app`, `ON CONFLICT`, `IntegrityError`) avec
  le filtre de société de chaque résultat. Couvre CA1.1, CA1.2, CA2.1 à CA2.6, CA3.1, CA3.7, D7.
- Exigence de la montée (demande du 2026-12-15, choix prudent) : à la fin de la montée, chacune des neuf colonnes
  de numéro de `PER_ORG_RULES`, dont `invoices.number`, `quotes.number` et `execution_documents.number`, a une
  règle unique par société, constatée dans le catalogue (étape 4) ; sinon la migration échoue et ne laisse rien.
  Aucune règle globale n'est retirée sans que sa remplaçante par société soit garantie dans la même transaction.
- Zone critique : non (migrations et modèles hors barrière ; « à relire de près », fiche section 5). Tests
  inclus quand même. Taille estimée : migration environ 230 lignes, modèles environ 25.
- Dépend de : T1 (contrôles rouges de T1 observés et notés avant de pousser T2).

### T3 - Tester la montée, la descente et les refus de la migration 0031
- Périmètre : `backend/tests/conftest.py` (`alembic_run`, `build_schema`, `ALEMBIC_TIMEOUT` ; `_alembic` et
  `migrated_database` réécrits sur eux, comportement inchangé), `backend/tests/numbering_support.py`
  (`data_fingerprint`, `single_column_rule_names`, `per_org_rule_names`, `index_comment`, `alembic_version`,
  `Sandbox`, `migration_sandbox`),
  `backend/tests/test_migration_0031.py` (nouveau). Rien dans `app/` ni dans la migration, sauf correction d'un
  défaut révélé par ces tests (alors dans le même commit, signalée dans la note).
- Tests à écrire (tous sur `migration_sandbox`, base peuplée par SQL : deux sociétés, factures, proformas,
  devis, contrat, pièce jointe, document d'exécution, une ligne par table fournisseur) :
  - CA3.2 : depuis la tête, descente à `0030` (règles R0, empreinte E), montée (règles = CA2.5), descente
    (règles = R0), remontée (règles = CA2.5) ; `alembic_version` lu à chaque étape ; l'empreinte vaut E à
    chaque étape (CA3.3).
  - CA3.3 : lecture du fichier de migration : aucun mot `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` (expression
    régulière, majuscules, mots entiers).
  - CA3.4, paramétré `proforma_number`, `contracts.reference`, `attachments.reference` : base en `0030`,
    doublon dans une société, montée en échec (code de retour non nul) ; `stderr` contient la table et la
    colonne, le nombre, l'identifiant de société et le numéro, la requête `SELECT ... HAVING COUNT(*) > 1`,
    « Rien n'a été modifié » ; ensuite `alembic_version = 0030`, `unique_rules` et empreinte identiques à avant.
    Cas `contracts.reference` : en `0030` la règle globale interdit déjà le doublon ; le test retire d'abord
    cette règle (trouvée par `single_column_rule_names`) pour pouvoir le poser, et compare aux règles d'après
    ce retrait. Signalé à l'analyste (voir plus bas).
  - CA3.5 : à la tête, deux sociétés avec la même `FA-AAAA-0001` ; descente en échec ; message en français
    (numéro partagé, règle globale impossible, « Rien n'a été modifié ») ; `alembic_version = 0031`, règles et
    empreinte inchangées.
  - CA3.6, paramétré : en `0030`, (a) contrainte globale de `invoices.number` renommée
    (`ALTER TABLE invoices RENAME CONSTRAINT <nom trouvé> TO regle_nommee_ailleurs`) ; (b) contrainte remplacée
    par un simple `CREATE UNIQUE INDEX autre_nom ON invoices (number)` (règle sans contrainte, branche
    `DROP INDEX`). Montée réussie, CA2.5 vérifié.
  - Règle par société absente avant la montée (demande du 2026-12-15) : en `0030`, `DROP INDEX idx_invoice_number`
    (règles R1 relevées après ce retrait, empreinte E) ; montée réussie ; `per_org_rule_names(invoices,
    (organization_id, number))` rend exactement `["idx_invoice_number"]`, son commentaire vaut `CREATED_MARK`, et
    deux factures de même `number` dans une société sont refusées (`23505`, dans un point de sauvegarde) ;
    descente : règles = R1 (l'index créé par 0031 est retiré, la base revient à son état d'avant) ; remontée :
    CA2.5. Empreinte E à chaque étape.
  - Même cas, paramétré avec le précédent, pour `quotes.number` (retrait de `idx_quote_number`) et
    `execution_documents.number` (retrait de sa contrainte, trouvée par `per_org_rule_names`) : la montée crée
    `idx_quote_number` / `idx_execution_document_number`, marqués, retirés par la descente.
  - Règle équivalente sous un autre nom : en `0030`, `ALTER INDEX idx_quote_number RENAME TO regle_maison`, et
    `idx_invoice_number` remplacé par `CREATE UNIQUE INDEX autre_ordre ON invoices (number, organization_id)` ;
    montée réussie ; une seule règle par société sur chacune (`regle_maison`, `autre_ordre`), aucun
    `idx_quote_number` ni `idx_invoice_number` créé, aucun commentaire posé sur elles ; après la descente, les deux
    sont toujours là.
  - Nom prévu pris par une règle d'une autre forme : en `0030`, `idx_invoice_number` remplacé par
    `CREATE UNIQUE INDEX idx_invoice_number ON invoices (organization_id, number) WHERE number LIKE 'FA-%'`
    (partiel, donc non équivalent) ; montée en échec, `stderr` nomme `idx_invoice_number` et dit
    « Rien n'a été modifié » ; `alembic_version = 0030`, règles et empreinte inchangées.
  - Fixture : un test final de ce fichier vérifie qu'après les autres la base est à la tête et que ses règles
    valent CA2.5 (preuve que le démontage remet la base en état pour les fichiers suivants).
- Fait quand : commit poussé ; job `backend` vert, **tous les autres fichiers de test verts aussi** (même
  décompte qu'en T2, plus les nouveaux) ; job `frontend` vert. Couvre CA3.2 à CA3.6.
- Zone critique : non.
- Dépend de : T2.

### T4 - Essayer la migration sur une base peuplée comme le serveur de test
- Périmètre : `backend/tests/test_migration_0031_populated.py` (nouveau). Utilise `migration_sandbox`,
  `insert_org`, `data_fingerprint`. Rien d'autre.
- Tests à écrire :
  - CA4.1 : descente à `0030` ; une société peuplée **par les services** (`db`) : 6 factures par
    `create_invoice` (`PF-AAAA-0001` à `0006`), dont 3 validées (`FA-AAAA-0001` à `0003`), plus 1 brouillon
    inséré par SQL sans `number` ni `proforma_number` (facture d'avant 0011) : 3 FA, 4 brouillons sans FA,
    6 proformas ; 7 devis par `create_quote` ; 1 contrat par `create_contract` ; 1 pièce jointe par SQL
    (`PJ-AAAA-0001`, le service passe par le stockage). Empreinte, montée, empreinte identique ; puis
    `create_invoice` rend `PF-AAAA-0007`, sa validation `FA-AAAA-0004`, `create_quote` `DV-AAAA-0008`.
  - CA4.2 : en `0030`, A comme ci-dessus (réduit : 1 facture validée, 1 brouillon) ; B : deux brouillons par
    `create_invoice` (`PF-AAAA-0001`, `0002`, mêmes numéros que des proformas de A, possible en `0030`).
    Montée réussie, empreinte identique ; B valide un brouillon : `FA-AAAA-0001`, même numéro que la facture
    de A, accepté ; les deux factures relues appartiennent chacune à leur société.
- Fait quand : commit poussé ; contrôles `frontend` et `backend` verts ; `python3 ~/.claude/usine/usine.py verif`
  accepté sur ce SHA (CA6.1 si c'est le dernier commit de code). Couvre CA4.1, CA4.2, CA6.1.
- Zone critique : non.
- Dépend de : T3.

Taille hors tests : T2 seule porte du code (environ 255 lignes, au-dessus des 195 d'avant à cause de la
garantie des règles par société ; la migration reste un seul fichier, relisible seul). T1, T3 et T4 ne touchent que `backend/tests/`.

Clôture (hors tâches de développement, analyste) : specs de référence de la spec (01, 02, 07, 18, 00), fiche
sections 6 à 8, tableau (CA5.2, CA6.2), revérification de l'inventaire CA5.1 sur le diff final, CA6.3.
Aucun document d'architecture du dépôt ne décrit la structure touchée : rien à créer.

## Décisions du propriétaire

Aucune ne bloque le développement. Restent à Emmanuel :
- **Mise en ligne de 0031** (D8) : interdite sans son autorisation écrite. Réponse par défaut : non appliquée ;
  dès que T2 est sur `beta`, aucun déploiement de `beta` (un `git pull` applique la migration par le
  rechargement d'uvicorn) ; la remise globale se déploie depuis `43af62e` si besoin.
- Questions 1 à 3 de la spec (copies PDF sur le S3, numéros fournisseurs, retour arrière limité) : réponses par
  défaut de la spec appliquées.

Décisions prises à sa place (réversibles) :
- Règles par société en index uniques `idx_*` (convention des règles sœurs), pas en contraintes `uq_*`.
- Une règle par société existante est reconnue par sa définition (unique, valide, non partielle, sans
  expression, colonnes clés = même ensemble, nulls distincts) et gardée quel que soit son nom ; si le nom prévu
  est pris par autre chose, la montée refuse au lieu de choisir un autre nom.
- La descente reconnaît ce que la montée a créé par un commentaire d'index (`CREATED_MARK`), pas par le nom.
- La descente remet les règles globales sous les noms par défaut `<table>_<colonne>_key` (même définition ;
  les noms d'origine du serveur ne sont pas connus).
- Test de CA1 par appels directs aux services (erreur d'unicité lisible), pas par les routes.
- Tests de migration sur la base jetable partagée, avec restauration à la tête, plutôt qu'une seconde base.

Pour l'analyste (non bloquant, à reporter dans la spec) : CA3.4 demande un doublon de `contracts.reference` dans
une société en `0030`, état impossible tant que la règle globale existe ; T3 le construit en retirant cette règle
d'abord. Même remarque, sans test demandé, pour les trois tables fournisseurs.

## Risques

- **Fixture de restauration défaillante** : un test de migration laisse la base en `0030`, avec des doublons
  ou une règle renommée, et les fichiers suivants (`test_numbering*`, `test_progress*`, `test_setup*`...)
  échouent en chaîne. Parade : démontage toujours exécuté (vidage, `upgrade head`, sinon reconstruction
  complète par `build_schema`) et test témoin final de T3. On le saurait par une cascade d'échecs après
  `test_migration_0031*` dans le journal du job `backend`.
- **Blocage sur verrou** : Alembic attend un verrou tenu par la session du test (ou un moteur resté ouvert) et
  le job pend jusqu'à sa limite. Parade : `commit` avant chaque appel, pas de `main_client` dans ces tests,
  `timeout` de 180 s du sous-processus qui transforme l'attente en échec lisible.
- **Règle par société absente ou différente sur le serveur** : n'est plus un risque silencieux. La montée crée
  toute règle par société manquante (`idx_invoice_number`, `idx_quote_number`, exécution comprises) et vérifie
  les neuf avant de valider sa transaction (étape 4). Deux arrêts restent, voulus : nom prévu occupé par une
  règle d'une autre forme (partielle, invalide, `NULLS NOT DISTINCT`), ou doublons par société si une colonne
  n'avait plus aucune règle. On le saurait par l'échec de la montée, message en français, base restée en `0030`
  (et sur le serveur, avant, par l'étape 2 de « Déploiement »). Une ancienne règle « par société » non
  équivalente mais au nom libre (partielle sous un autre nom) reste à côté de la nouvelle : sans danger, elle
  n'interdit qu'une partie de ce que la nouvelle interdit ; 0031 ne la retire jamais.
- **Commentaire de marque modifié à la main** : la descente se fie à `CREATED_MARK`. Un commentaire effacé
  laisserait après la descente un index créé par 0031 (protection en plus, sans casse) ; un commentaire copié sur
  une autre règle la ferait retirer. Aucun code du dépôt n'écrit de commentaire d'index ; CA3.2 le montrerait.
- **Création d'index au déploiement** : si une règle manquait sur le serveur, la montée construit l'index sous
  verrou (sans `CONCURRENTLY`, Alembic est transactionnel). Quelques dizaines de lignes aujourd'hui : négligeable.
- **Dépendance sur une règle globale** (clé étrangère qui viserait `invoices(number)`, jamais vue dans le
  dépôt) : `DROP CONSTRAINT` sans `CASCADE` échoue, la transaction annule tout, base restée en `0030` ;
  sur le serveur, api et worker en boucle de redémarrage (spec, Constat). Même étape 2 de « Déploiement ».
- **`beta` non déployable dès T2** : un déploiement ordinaire de `beta` appliquerait 0031 sans autorisation.
  À porter au tableau dès le push de T2, pas seulement à la clôture.
- **Rouge de T1 pour une autre raison** (schéma de `InvoiceCreate`, fixture) : la note de T1 doit citer les
  trois `UniqueViolationError` de B ; sinon T1 est corrigé avant T2.
- **Passage de minuit le 31 décembre** pendant un test : l'année des numéros change entre deux appels ; se
  verrait par un numéro d'une autre année dans le message.
