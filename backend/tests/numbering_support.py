# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests de la numérotation par société (docs/usine/numerotation-par-societe/), non collectés.

Les règles d'unicité sont lues dans le catalogue de PostgreSQL ; de la migration, seule sa marque est lue
(`migration_module`).
"""

import asyncio
import importlib.util
import subprocess
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from uuid import UUID, uuid4

import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import alembic_run, build_schema, truncate_tables

MIGRATION_FILE = (
    Path(__file__).resolve().parents[1] / "migrations" / "versions" / "20261215_0031_unique_numbers_per_org.py"
)
UNIQUE_VIOLATION = "23505"

# Préfixe -> insertion d'un document de ce numéro dans la société `m`.
DOCUMENT_SQL = {
    "FA": "INSERT INTO invoices (id, organization_id, client_id, number, issue_date) "
    "VALUES (:id, :oid, :cid, :number, :day)",
    "AV": "INSERT INTO invoices (id, organization_id, client_id, number, is_credit_note, issue_date) "
    "VALUES (:id, :oid, :cid, :number, true, :day)",
    "PF": "INSERT INTO invoices (id, organization_id, client_id, proforma_number, issue_date) "
    "VALUES (:id, :oid, :cid, :number, :day)",
    "DV": "INSERT INTO quotes (id, organization_id, number, issue_date) VALUES (:id, :oid, :number, :day)",
    "CT": "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, created_by) "
    "VALUES (:id, :oid, :cid, 'fixed_price', :number, :uid)",
    "PJ": "INSERT INTO attachments (id, organization_id, reference, label, original_filename, s3_path) "
    "VALUES (:id, :oid, :number, 'Pièce', 'piece.pdf', 'pieces/piece.pdf')",
    "BC": "INSERT INTO execution_documents (id, organization_id, exec_type, number) "
    "VALUES (:id, :oid, 'order', :number)",
}
SUPPLIER_TABLES = ("supplier_quotes", "supplier_orders", "supplier_invoices")

GLOBAL_RULES = [
    ("invoices", ("number",)),
    ("quotes", ("number",)),
    ("contracts", ("reference",)),
    ("supplier_quotes", ("number",)),
    ("supplier_orders", ("number",)),
    ("supplier_invoices", ("number",)),
]
# Règles déjà présentes en 0030 sur la base jetable : gardées par la montée, sans marque.
KEPT_RULES = [
    ("invoices", ("organization_id", "number")),
    ("quotes", ("organization_id", "number")),
    ("execution_documents", ("organization_id", "number")),
]
# Règles créées par la montée : nom prévu et marque.
CREATED_RULES = {
    ("invoices", ("organization_id", "proforma_number")): "idx_invoice_proforma_number",
    ("contracts", ("organization_id", "reference")): "idx_contract_reference",
    ("attachments", ("organization_id", "reference")): "idx_attachment_reference",
    ("supplier_quotes", ("organization_id", "supplier_id", "number")): "idx_supplier_quote_number",
    ("supplier_orders", ("organization_id", "supplier_id", "number")): "idx_supplier_order_number",
    ("supplier_invoices", ("organization_id", "supplier_id", "number")): "idx_supplier_invoice_number",
}
PER_ORG_RULES = KEPT_RULES + list(CREATED_RULES)


def migration_module():
    spec = importlib.util.spec_from_file_location("migration_0031", MIGRATION_FILE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


async def insert_document(db, kind: str, m: dict, number: str) -> None:
    params = {
        "id": str(uuid4()), "oid": str(m["org_id"]), "cid": m["client_id"], "uid": str(m["user_id"]),
        "number": number, "day": date.today(),
    }
    await db.execute(text(DOCUMENT_SQL[kind]), params)


async def insert_supplier_doc(db, table: str, org_id: UUID, supplier_id: str, number: str) -> None:
    await db.execute(
        text(
            f"INSERT INTO {table} (id, organization_id, supplier_id, number, issue_date) "
            "VALUES (:id, :oid, :sid, :number, :day)"
        ),
        {"id": str(uuid4()), "oid": str(org_id), "sid": supplier_id, "number": number, "day": date.today()},
    )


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
    return _sorted_rules((table, columns, predicate) for table, columns, predicate, _, _ in await unique_indexes(db))


def _sorted_rules(rules) -> list[tuple[str, tuple[str, ...], str | None]]:
    return sorted(rules, key=lambda r: (r[0], r[1], r[2] or ""))


def rules_at_0030(head_rules) -> list[tuple[str, tuple[str, ...], str | None]]:
    """Règles attendues après la descente à 0030, déduites de celles de la tête selon la spec (D2, CA3.2) :
    sans les règles créées par la montée, avec les règles globales sur une seule colonne, sans prédicat."""
    rules = list(head_rules)
    for table, columns in CREATED_RULES:
        rules.remove((table, columns, None))
    return _sorted_rules(rules + [(table, columns, None) for table, columns in GLOBAL_RULES])


async def per_org_rule_names(db, table: str, columns: tuple[str, ...]) -> list[str]:
    """Index uniques qui protègent exactement `columns` (ordre indifférent) : hors clé primaire, valides,
    non partiels, sans expression, valeurs vides distinctes."""
    rows = (
        await db.execute(
            text(
                "SELECT ic.relname::text "
                "FROM pg_index i "
                "JOIN pg_class ic ON ic.oid = i.indexrelid "
                "WHERE i.indrelid = CAST(CAST(:table AS text) AS regclass) "
                "AND i.indisunique AND NOT i.indisprimary AND i.indisvalid "
                "AND i.indpred IS NULL AND i.indexprs IS NULL AND NOT i.indnullsnotdistinct "
                "AND i.indnkeyatts = :n "
                "AND (SELECT array_agg(a.attname::text ORDER BY a.attname) "
                "     FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) "
                "     JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum "
                "     WHERE k.ord <= i.indnkeyatts) = CAST(:columns AS text[]) "
                "ORDER BY 1"
            ),
            {"table": table, "n": len(columns), "columns": sorted(columns)},
        )
    ).scalars().all()
    await db.commit()
    return list(rows)


async def single_column_rule_names(db, table: str, column: str) -> list[tuple[str, str | None]]:
    """(index, contrainte ou None) de chaque règle unique hors clé primaire dont la seule colonne clé est `column`."""
    rows = (
        await db.execute(
            text(
                "SELECT ic.relname::text, c.conname::text "
                "FROM pg_index i "
                "JOIN pg_class ic ON ic.oid = i.indexrelid "
                "JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0] "
                "LEFT JOIN pg_constraint c ON c.conindid = i.indexrelid AND c.contype = 'u' "
                "WHERE i.indrelid = CAST(CAST(:table AS text) AS regclass) "
                "AND i.indisunique AND NOT i.indisprimary AND i.indnkeyatts = 1 AND i.indexprs IS NULL "
                "AND a.attname = :column "
                "ORDER BY 1"
            ),
            {"table": table, "column": column},
        )
    ).all()
    await db.commit()
    return [(row[0], row[1]) for row in rows]


async def index_comment(db, name: str) -> str | None:
    comment = (
        await db.execute(text("SELECT obj_description(to_regclass(:name), 'pg_class')"), {"name": name})
    ).scalar()
    await db.commit()
    return comment


async def alembic_version(db) -> str:
    version = (await db.execute(text("SELECT version_num FROM alembic_version"))).scalar_one()
    await db.commit()
    return version


async def data_fingerprint(db) -> dict[str, tuple[int, str]]:
    """Par table de RULE_TABLES : nombre de lignes et empreinte de toutes les colonnes, lignes triées par id."""
    fingerprint = {}
    for table in RULE_TABLES:
        row = (
            await db.execute(
                text(
                    "SELECT COUNT(*), md5(COALESCE(string_agg(md5(CAST(t AS text)), ',' ORDER BY t.id), '')) "
                    f"FROM {table} t"
                )
            )
        ).one()
        fingerprint[table] = (row[0], row[1])
    await db.commit()
    return fingerprint


@dataclass
class Sandbox:
    db: AsyncSession

    async def alembic(self, *args: str) -> subprocess.CompletedProcess:
        """Alembic après commit : la session du test ne garde aucun verrou pendant la migration."""
        await self.db.commit()
        return alembic_run(*args)

    async def migrate(self, *args: str) -> subprocess.CompletedProcess:
        result = await self.alembic(*args)
        assert result.returncode == 0, f"alembic {' '.join(args)} a échoué :\n{result.stderr}"
        return result


async def _schema_state(db) -> tuple:
    return await alembic_version(db), await unique_indexes(db)


@pytest_asyncio.fixture
async def migration_sandbox(db):
    """Base jetable qu'un test peut descendre, remonter et mettre en échec ; rendue à la fin dans l'état
    du début (version, règles d'unicité avec leurs noms et commentaires), tables vides."""
    start = await _schema_state(db)
    yield Sandbox(db)
    await db.rollback()
    # Vider d'abord : des doublons posés en 0030 bloqueraient la remontée.
    await truncate_tables(db)
    if await _schema_state(db) != start:
        alembic_run("upgrade", "head")
    if await _schema_state(db) != start:
        # Règle renommée, retirée ou remplacée par le test : schéma reconstruit en entier.
        await asyncio.to_thread(build_schema)
    assert await _schema_state(db) == start, "la base n'a pas été rendue dans son état du début"
