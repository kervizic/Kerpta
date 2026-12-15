# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests de la numérotation par société (docs/usine/numerotation-par-societe/), non collectés.

Les règles d'unicité sont lues dans le catalogue de PostgreSQL, sans rien importer de la migration.
"""

from uuid import uuid4

from sqlalchemy import text

RULE_TABLES = (
    "invoices",
    "quotes",
    "contracts",
    "attachments",
    "execution_documents",
    "supplier_quotes",
    "supplier_orders",
    "supplier_invoices",
)


async def insert_org(db, name: str) -> dict:
    """Société, son membre propriétaire, un client et un fournisseur."""
    user_id, org_id, client_id, supplier_id = (str(uuid4()) for _ in range(4))
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, :email, false)"),
        {"id": user_id, "email": f"{user_id}@example.test"},
    )
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, :name)"), {"id": org_id, "name": name})
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": user_id, "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client')"),
        {"id": client_id, "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO suppliers (id, organization_id, name) VALUES (:id, :oid, 'Fournisseur')"),
        {"id": supplier_id, "oid": org_id},
    )
    await db.commit()
    return {"org_id": org_id, "user_id": user_id, "client_id": client_id, "supplier_id": supplier_id}


async def unique_indexes(db) -> list[tuple[str, tuple[str, ...], str | None, str, str | None]]:
    """(table, colonnes clés dans l'ordre, prédicat, nom, commentaire) de chaque index unique hors clé
    primaire des RULE_TABLES, contraintes UNIQUE comprises (par leur index)."""
    rows = (
        await db.execute(
            text(
                "SELECT t.relname::text, "
                "       ARRAY(SELECT a.attname::text "
                "             FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) "
                "             JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum "
                "             WHERE k.ord <= i.indnkeyatts ORDER BY k.ord), "
                "       pg_get_expr(i.indpred, i.indrelid), ic.relname::text, "
                "       obj_description(i.indexrelid, 'pg_class') "
                "FROM pg_index i "
                "JOIN pg_class t ON t.oid = i.indrelid "
                "JOIN pg_class ic ON ic.oid = i.indexrelid "
                "WHERE t.relnamespace = CAST(current_schema() AS regnamespace) "
                "AND t.relname::text = ANY(CAST(:tables AS text[])) "
                "AND i.indisunique AND NOT i.indisprimary"
            ),
            {"tables": list(RULE_TABLES)},
        )
    ).all()
    await db.commit()
    return sorted(((row[0], tuple(row[1]), row[2], row[3], row[4]) for row in rows), key=lambda r: (r[0], r[1], r[3]))


async def unique_rules(db) -> list[tuple[str, tuple[str, ...], str | None]]:
    """(table, colonnes clés dans l'ordre, prédicat) de chaque règle d'unicité, sans les noms."""
    rules = [(table, columns, predicate) for table, columns, predicate, _, _ in await unique_indexes(db)]
    return sorted(rules, key=lambda r: (r[0], r[1], r[2] or ""))
