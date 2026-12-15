# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests de la numérotation par société (docs/usine/numerotation-par-societe/), non collectés.

Les règles d'unicité sont lues dans le catalogue de PostgreSQL, sans rien importer de la migration.
"""

import asyncio
import subprocess
from dataclasses import dataclass
from uuid import uuid4

import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from tests.conftest import alembic_run, build_schema, truncate_tables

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
