# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Montée, descente et refus de la migration 0031 (docs/usine/numerotation-par-societe/spec.md, CA3.2 à CA3.6,
CA3.8 à CA3.10), sur la base jetable, rendue dans son état du début par `migration_sandbox`."""

import re

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from tests.conftest import BACKEND_DIR
from tests.numbering_support import (
    DOCUMENT_SQL,
    GLOBAL_RULES,
    MIGRATION_FILE,
    PER_ORG_RULES,
    SUPPLIER_TABLES,
    UNIQUE_VIOLATION,
    alembic_version,
    data_fingerprint,
    index_comment,
    insert_document,
    insert_org,
    insert_supplier_doc,
    migration_module,
    migration_sandbox,  # noqa: F401 (fixture)
    per_org_rule_names,
    rules_at_0030,
    single_column_rule_names,
    unique_rules,
)

UPGRADE_REFUSED = "Rien n'a été modifié : la base est restée en 0030."
DOWNGRADE_REFUSED = "Rien n'a été modifié : la base est restée en 0031."


async def _populate(db) -> list[dict]:
    """Deux sociétés, un document de chaque sorte chacune, aucun numéro partagé (la descente reste possible)."""
    orgs = [await insert_org(db, "Société A"), await insert_org(db, "Société B")]
    for n, m in enumerate(orgs, start=1):
        for kind in DOCUMENT_SQL:
            await insert_document(db, kind, m, f"{kind}-2026-000{n}")
        for table in SUPPLIER_TABLES:
            await insert_supplier_doc(db, table, m["org_id"], m["supplier_id"], f"F-000{n}")
    await db.commit()
    return orgs


async def _drop_rule(db, table: str, name: str) -> None:
    """Retire une règle, contrainte ou simple index."""
    is_constraint = (
        await db.execute(
            text(
                "SELECT 1 FROM pg_constraint "
                "WHERE conname = :name AND conrelid = CAST(CAST(:table AS text) AS regclass)"
            ),
            {"name": name, "table": table},
        )
    ).scalar()
    sql = f'ALTER TABLE {table} DROP CONSTRAINT "{name}"' if is_constraint else f'DROP INDEX "{name}"'
    await db.execute(text(sql))
    await db.commit()


async def _drop_global_rule(db, table: str, column: str) -> None:
    rules = await single_column_rule_names(db, table, column)
    assert len(rules) == 1, rules
    await _drop_rule(db, table, rules[0][0])


def _assert_per_org_rules(rules) -> None:
    """CA2.5 : aucune règle globale, chacune des neuf règles par société une seule fois."""
    for table, columns in GLOBAL_RULES:
        assert [r for r in rules if r[0] == table and r[1] == columns] == [], (table, columns)
    for table, columns in PER_ORG_RULES:
        same = [r for r in rules if r[0] == table and sorted(r[1]) == sorted(columns)]
        assert len(same) == 1 and same[0][2] is None, (table, columns, same)


async def _duplicate_refused(db, kind: str, m: dict) -> str | None:
    """Code SQLSTATE du refus d'un second document de même numéro dans la société ; rien n'est gardé."""
    code = None
    try:
        await insert_document(db, kind, m, f"{kind}-2026-0099")
        await insert_document(db, kind, m, f"{kind}-2026-0099")
    except IntegrityError as exc:
        code = exc.orig.sqlstate
    await db.rollback()
    return code


# ── CA3.2, CA3.3 : aller-retour sans toucher aux données ────────────────────


@pytest.mark.asyncio
async def test_montee_descente_remontee(db, migration_sandbox):
    await migration_sandbox.migrate("downgrade", "0031")
    await _populate(db)
    fingerprint = await data_fingerprint(db)
    head_rules = await unique_rules(db)

    await migration_sandbox.migrate("downgrade", "0030")
    assert await alembic_version(db) == "0030"
    rules_0030 = await unique_rules(db)
    assert rules_0030 == rules_at_0030(head_rules)
    assert await data_fingerprint(db) == fingerprint

    for _ in range(2):
        await migration_sandbox.migrate("upgrade", "0031")
        assert await alembic_version(db) == "0031"
        rules = await unique_rules(db)
        _assert_per_org_rules(rules)
        assert rules == head_rules
        assert await data_fingerprint(db) == fingerprint

        await migration_sandbox.migrate("downgrade", "0030")
        assert await alembic_version(db) == "0030"
        assert await unique_rules(db) == rules_0030
        assert await data_fingerprint(db) == fingerprint

    await migration_sandbox.migrate("upgrade", "0031")
    _assert_per_org_rules(await unique_rules(db))


def test_migration_n_ecrit_aucune_donnee():
    source = MIGRATION_FILE.read_text(encoding="utf-8")
    assert re.findall(r"\b(INSERT|UPDATE|DELETE|TRUNCATE)\b", source) == []


# ── CA3.4, CA3.5 : refus sans rien modifier ─────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "kind, table, column",
    [
        ("PF", "invoices", "proforma_number"),
        ("CT", "contracts", "reference"),
        ("PJ", "attachments", "reference"),
    ],
)
async def test_montee_refusee_sur_doublon_dans_une_societe(db, migration_sandbox, kind, table, column):
    a, _ = await _populate(db)
    await migration_sandbox.migrate("downgrade", "0030")
    if kind == "CT":
        # En 0030 la règle globale interdit ce doublon : elle est retirée d'abord (CA3.4).
        await _drop_global_rule(db, table, column)
    number = f"{kind}-2026-0001"
    await insert_document(db, kind, a, number)
    await db.commit()
    rules, fingerprint = await unique_rules(db), await data_fingerprint(db)

    result = await migration_sandbox.alembic("upgrade", "0031")

    assert result.returncode != 0
    for expected in (
        f"{table}.{column} : 1 numéros en double",
        f"société {a['org_id']}, numéro {number}",
        f"SELECT organization_id, {column}, COUNT(*) FROM {table}",
        "HAVING COUNT(*) > 1",
        UPGRADE_REFUSED,
    ):
        assert expected in result.stderr, (expected, result.stderr)
    assert await alembic_version(db) == "0030"
    assert await unique_rules(db) == rules
    assert await data_fingerprint(db) == fingerprint


@pytest.mark.asyncio
async def test_descente_refusee_si_un_numero_est_partage(db, migration_sandbox):
    await migration_sandbox.migrate("downgrade", "0031")
    a, b = await _populate(db)
    await insert_document(db, "FA", b, "FA-2026-0001")  # même numéro que la facture de A, permis en 0031
    await db.commit()
    rules, fingerprint = await unique_rules(db), await data_fingerprint(db)

    result = await migration_sandbox.alembic("downgrade", "0030")

    assert result.returncode != 0
    assert any(f"société {m['org_id']}, numéro FA-2026-0001" in result.stderr for m in (a, b)), result.stderr
    for expected in (
        "Retour à 0030 refusé",
        "invoices.number : 1 numéros sont utilisés plusieurs fois",
        "l'ancienne règle d'unicité sur toute la plateforme ne peut pas être remise",
        DOWNGRADE_REFUSED,
    ):
        assert expected in result.stderr, (expected, result.stderr)
    assert await alembic_version(db) == "0031"
    assert await unique_rules(db) == rules
    assert await data_fingerprint(db) == fingerprint


# ── CA3.6 : règle globale trouvée par sa forme ──────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("variant", ["contrainte_renommee", "simple_index"])
async def test_regle_globale_retiree_quel_que_soit_son_nom(db, migration_sandbox, variant):
    await _populate(db)
    await migration_sandbox.migrate("downgrade", "0030")
    [(name, _)] = await single_column_rule_names(db, "invoices", "number")
    if variant == "contrainte_renommee":
        await db.execute(text(f'ALTER TABLE invoices RENAME CONSTRAINT "{name}" TO regle_nommee_ailleurs'))
        expected = ("regle_nommee_ailleurs", "regle_nommee_ailleurs")
    else:
        await _drop_rule(db, "invoices", name)
        await db.execute(text("CREATE UNIQUE INDEX autre_nom ON invoices (number)"))
        expected = ("autre_nom", None)
    await db.commit()
    assert await single_column_rule_names(db, "invoices", "number") == [expected]

    await migration_sandbox.migrate("upgrade", "0031")

    assert await single_column_rule_names(db, "invoices", "number") == []
    _assert_per_org_rules(await unique_rules(db))


# ── CA3.8 : règle par société absente, créée puis retirée par la descente ───


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "kind, table, name",
    [
        ("FA", "invoices", "idx_invoice_number"),
        ("DV", "quotes", "idx_quote_number"),
        ("BC", "execution_documents", "idx_execution_document_number"),
    ],
)
async def test_regle_par_societe_absente_creee(db, migration_sandbox, kind, table, name):
    columns = ("organization_id", "number")
    a, _ = await _populate(db)
    expected_before = rules_at_0030(await unique_rules(db))
    expected_before.remove(next(r for r in expected_before if r[0] == table and sorted(r[1]) == sorted(columns)))
    await migration_sandbox.migrate("downgrade", "0030")
    [existing] = await per_org_rule_names(db, table, columns)
    await _drop_rule(db, table, existing)
    rules_before, fingerprint = await unique_rules(db), await data_fingerprint(db)
    assert rules_before == expected_before

    await migration_sandbox.migrate("upgrade", "0031")
    assert await per_org_rule_names(db, table, columns) == [name]
    assert await index_comment(db, name) == migration_module().CREATED_MARK
    assert await _duplicate_refused(db, kind, a) == UNIQUE_VIOLATION
    assert await data_fingerprint(db) == fingerprint

    await migration_sandbox.migrate("downgrade", "0030")
    assert await unique_rules(db) == rules_before
    assert await data_fingerprint(db) == fingerprint

    await migration_sandbox.migrate("upgrade", "0031")
    _assert_per_org_rules(await unique_rules(db))
    assert await data_fingerprint(db) == fingerprint


# ── CA3.9 : règle par société équivalente sous un autre nom, gardée ─────────


@pytest.mark.asyncio
async def test_regle_equivalente_sous_un_autre_nom_gardee(db, migration_sandbox):
    await _populate(db)
    await migration_sandbox.migrate("downgrade", "0030")
    await db.execute(text("ALTER INDEX idx_quote_number RENAME TO regle_maison"))
    await db.execute(text("DROP INDEX idx_invoice_number"))
    await db.execute(text("CREATE UNIQUE INDEX autre_ordre ON invoices (number, organization_id)"))
    await db.commit()
    kept = {"quotes": "regle_maison", "invoices": "autre_ordre"}

    await migration_sandbox.migrate("upgrade", "0031")
    _assert_per_org_rules(await unique_rules(db))
    for table, name in kept.items():
        assert await per_org_rule_names(db, table, ("organization_id", "number")) == [name]
        assert await index_comment(db, name) is None

    await migration_sandbox.migrate("downgrade", "0030")
    for table, name in kept.items():
        assert await per_org_rule_names(db, table, ("organization_id", "number")) == [name]


# ── CA3.10 : nom prévu pris par une règle d'une autre forme ─────────────────


@pytest.mark.asyncio
async def test_montee_refusee_si_le_nom_prevu_est_pris(db, migration_sandbox):
    await _populate(db)
    await migration_sandbox.migrate("downgrade", "0030")
    await db.execute(text("DROP INDEX idx_invoice_number"))
    await db.execute(
        text(
            "CREATE UNIQUE INDEX idx_invoice_number ON invoices (organization_id, number) "
            "WHERE number LIKE 'FA-%'"
        )
    )
    await db.commit()
    rules, fingerprint = await unique_rules(db), await data_fingerprint(db)

    result = await migration_sandbox.alembic("upgrade", "0031")

    assert result.returncode != 0
    assert "le nom idx_invoice_number est déjà utilisé" in result.stderr, result.stderr
    assert UPGRADE_REFUSED in result.stderr, result.stderr
    assert await alembic_version(db) == "0030"
    assert await unique_rules(db) == rules
    assert await data_fingerprint(db) == fingerprint


# ── Témoin : à garder en dernier, les fichiers suivants ont besoin d'une base à la tête ──


@pytest.mark.asyncio
async def test_base_rendue_a_la_tete_apres_les_essais(db):
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    assert await alembic_version(db) == ScriptDirectory.from_config(config).get_current_head()
    _assert_per_org_rules(await unique_rules(db))
