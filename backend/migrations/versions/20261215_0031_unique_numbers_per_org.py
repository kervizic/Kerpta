# Kerpta - Migration : numéros uniques par société
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Numéros uniques par société (docs/usine/numerotation-par-societe/spec.md, D1 à D6).

Montée : refuse s'il existe des doublons par société ou si un nom prévu est pris par un autre objet ;
retire les règles d'unicité globales trouvées par leur définition ; garantit les neuf règles par société
(gardées si une règle équivalente existe sous n'importe quel nom, créées et marquées sinon) ; vérifie
qu'elles existent toutes avant de valider.
Descente : refuse si un numéro est partagé ; retire les seuls index marqués ; remet les règles globales.
Changements de structure seulement, aucune donnée écrite.
"""

revision = "0031"
down_revision = "0030"

from alembic import op
import sqlalchemy as sa

# Règles globales retirées par la montée, remises par la descente (D2).
GLOBAL_RULES: list[tuple[str, str]] = [
    ("invoices", "number"),
    ("quotes", "number"),
    ("contracts", "reference"),
    ("supplier_quotes", "number"),
    ("supplier_orders", "number"),
    ("supplier_invoices", "number"),
]

# Règles par société garanties par la montée (D1, D3, D4). La dernière colonne est le numéro.
PER_ORG_RULES: list[tuple[str, str, tuple[str, ...]]] = [
    ("idx_invoice_number", "invoices", ("organization_id", "number")),
    ("idx_quote_number", "quotes", ("organization_id", "number")),
    ("idx_execution_document_number", "execution_documents", ("organization_id", "number")),
    ("idx_invoice_proforma_number", "invoices", ("organization_id", "proforma_number")),
    ("idx_contract_reference", "contracts", ("organization_id", "reference")),
    ("idx_attachment_reference", "attachments", ("organization_id", "reference")),
    ("idx_supplier_quote_number", "supplier_quotes", ("organization_id", "supplier_id", "number")),
    ("idx_supplier_order_number", "supplier_orders", ("organization_id", "supplier_id", "number")),
    ("idx_supplier_invoice_number", "supplier_invoices", ("organization_id", "supplier_id", "number")),
]

# Commentaire posé sur chaque index créé par la montée : la descente ne retire que ceux-là.
CREATED_MARK = "kerpta-0031 index cree par la migration 0031, retire par sa descente"

UPGRADE_REFUSED = "Rien n'a été modifié : la base est restée en 0030."
DOWNGRADE_REFUSED = "Rien n'a été modifié : la base est restée en 0031."


def _quote(conn, name: str) -> str:
    return conn.dialect.identifier_preparer.quote(name)


def _listing_sql(table: str, columns: tuple[str, ...]) -> str:
    cols = ", ".join(columns)
    return (
        f"SELECT {cols}, COUNT(*) FROM {table} WHERE {columns[-1]} IS NOT NULL "
        f"GROUP BY {cols} HAVING COUNT(*) > 1 ORDER BY {cols}"
    )


def _shared_listing_sql(table: str, column: str) -> str:
    return (
        f"SELECT {column}, COUNT(*), MIN(organization_id::text) FROM {table} WHERE {column} IS NOT NULL "
        f"GROUP BY {column} HAVING COUNT(*) > 1 ORDER BY {column}"
    )


def _single_column_rules(conn, table: str, column: str) -> list[tuple[str, str | None]]:
    """(index, contrainte ou None) de chaque règle unique hors clé primaire dont la seule colonne clé est `column`."""
    rows = conn.execute(
        sa.text(
            "SELECT ic.relname::text, c.conname::text "
            "FROM pg_index i "
            "JOIN pg_class ic ON ic.oid = i.indexrelid "
            "JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0] "
            "LEFT JOIN pg_constraint c ON c.conindid = i.indexrelid AND c.conrelid = i.indrelid "
            "AND c.contype = 'u' "
            "WHERE i.indrelid = CAST(CAST(:table AS text) AS regclass) AND i.indisunique AND NOT i.indisprimary "
            "AND i.indnkeyatts = 1 AND i.indexprs IS NULL AND a.attname = :column"
        ),
        {"table": table, "column": column},
    ).all()
    return [(row[0], row[1]) for row in rows]


def _equivalent_rules(conn, table: str, columns: tuple[str, ...]) -> list[str]:
    """Index (contrainte comprise) qui protègent déjà exactement `columns`, ordre des colonnes indifférent :
    unique, hors clé primaire, valide, non partiel, sans expression, valeurs vides distinctes (D5)."""
    rows = conn.execute(
        sa.text(
            "SELECT ic.relname::text "
            "FROM pg_index i "
            "JOIN pg_class ic ON ic.oid = i.indexrelid "
            "WHERE i.indrelid = CAST(CAST(:table AS text) AS regclass) AND i.indisunique AND NOT i.indisprimary "
            "AND i.indisvalid AND i.indpred IS NULL AND i.indexprs IS NULL AND NOT i.indnullsnotdistinct "
            "AND i.indnkeyatts = :n "
            "AND ARRAY(SELECT a.attname::text "
            "          FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) "
            "          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum "
            "          WHERE k.ord <= i.indnkeyatts) "
            "    <@ CAST(:columns AS text[]) "
            "AND CAST(:columns AS text[]) <@ "
            "    ARRAY(SELECT a.attname::text "
            "          FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) "
            "          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum "
            "          WHERE k.ord <= i.indnkeyatts) "
            "ORDER BY 1"
        ),
        {"table": table, "n": len(columns), "columns": list(columns)},
    ).all()
    return [row[0] for row in rows]


def _name_taken(conn, name: str) -> bool:
    return conn.execute(sa.text("SELECT to_regclass(:name) IS NOT NULL"), {"name": name}).scalar()


def _created_by_0031(conn) -> list[str]:
    """Index des tables de PER_ORG_RULES dont le commentaire est CREATED_MARK, quel que soit leur nom."""
    tables = sorted({table for _, table, _ in PER_ORG_RULES})
    rows = conn.execute(
        sa.text(
            "SELECT ic.relname::text "
            "FROM pg_index i "
            "JOIN pg_class ic ON ic.oid = i.indexrelid "
            "WHERE i.indrelid = ANY(CAST(CAST(:tables AS text[]) AS regclass[])) "
            "AND obj_description(i.indexrelid, 'pg_class') = :mark "
            "ORDER BY 1"
        ),
        {"tables": tables, "mark": CREATED_MARK},
    ).all()
    return [row[0] for row in rows]


def _example(values: tuple) -> str:
    """Identifiant de société, de fournisseur s'il y en a un, et numéro : jamais de nom."""
    *ids, number = values
    labels = ["société", "fournisseur"]
    parts = [f"{label} {value}" for label, value in zip(labels, ids)]
    return ", ".join([*parts, f"numéro {number}"])


def upgrade() -> None:
    conn = op.get_bind()

    # 1. Contrôles, tous avant le premier changement.
    problems: list[str] = []
    for _, table, columns in PER_ORG_RULES:
        sql = _listing_sql(table, columns)
        rows = conn.execute(sa.text(sql)).all()
        if rows:
            problems.append(
                f"- {table}.{columns[-1]} : {len(rows)} numéros en double, par exemple "
                f"{_example(tuple(rows[0])[:-1])}. Pour les lister : {sql};"
            )
    for name, table, columns in PER_ORG_RULES:
        if not _equivalent_rules(conn, table, columns) and _name_taken(conn, name):
            problems.append(
                f"- {table} : le nom {name} est déjà utilisé par un autre objet que la règle "
                f"({table}, {', '.join(columns)}) ; règle non créée."
            )
    if problems:
        raise RuntimeError(
            "Migration 0031 refusée : la règle d'unicité par société ne peut pas être posée.\n"
            + "\n".join(problems)
            + f"\n{UPGRADE_REFUSED}"
        )

    # 2. Retrait des règles globales, trouvées par leur définition. Sans CASCADE : une dépendance
    #    inattendue fait échouer toute la migration.
    for table, column in GLOBAL_RULES:
        for index_name, constraint_name in _single_column_rules(conn, table, column):
            if constraint_name:
                conn.execute(
                    sa.text(f"ALTER TABLE {_quote(conn, table)} DROP CONSTRAINT {_quote(conn, constraint_name)}")
                )
            else:
                conn.execute(sa.text(f"DROP INDEX {_quote(conn, index_name)}"))

    # 3. Règles par société : gardées si une règle équivalente existe, créées et marquées sinon.
    for name, table, columns in PER_ORG_RULES:
        if not _equivalent_rules(conn, table, columns):
            op.create_index(name, table, list(columns), unique=True)
            conn.execute(sa.text(f"COMMENT ON INDEX {_quote(conn, name)} IS '{CREATED_MARK}'"))

    # 4. Contrôle de fin : une règle absente annule toute la migration.
    for _, table, columns in PER_ORG_RULES:
        if not _equivalent_rules(conn, table, columns):
            raise RuntimeError(
                f"Migration 0031 interrompue : la règle par société {table} ({', '.join(columns)}) "
                f"est absente après la montée. {UPGRADE_REFUSED}"
            )


def downgrade() -> None:
    conn = op.get_bind()

    problems: list[str] = []
    for table, column in GLOBAL_RULES:
        sql = _shared_listing_sql(table, column)
        rows = conn.execute(sa.text(sql)).all()
        if rows:
            number, _, org_id = rows[0]
            problems.append(
                f"- {table}.{column} : {len(rows)} numéros sont utilisés plusieurs fois (par exemple "
                f"société {org_id}, numéro {number}) ; l'ancienne règle d'unicité sur toute la plateforme "
                f"ne peut pas être remise. Pour les lister : {sql};"
            )
    if problems:
        raise RuntimeError("Retour à 0030 refusé :\n" + "\n".join(problems) + f"\n{DOWNGRADE_REFUSED}")

    for index_name in _created_by_0031(conn):
        conn.execute(sa.text(f"DROP INDEX {_quote(conn, index_name)}"))

    for table, column in GLOBAL_RULES:
        op.create_unique_constraint(f"{table}_{column}_key", table, [column])
