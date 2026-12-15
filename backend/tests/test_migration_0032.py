# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Migration 0032, motif de TVA à 0 % des factures (docs/usine/facturx-tva-zero/spec.md, CA9.1, CA9.2, CA7.2),
sur la base jetable, rendue dans son état du début par `migration_sandbox`."""

from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.numbering_support import (
    alembic_version,
    insert_org,
    migration_sandbox,  # noqa: F401 (fixture)
)

NEW_COLUMNS = {
    ("invoices", "vat_exemption_reason", "character varying", 20, "YES", None),
    ("invoices", "vat_exemption_text", "text", None, "YES", None),
}


async def _columns(db) -> set[tuple]:
    """(table, colonne, type, longueur, facultative, défaut) de chaque colonne de chaque table du schéma."""
    rows = (
        await db.execute(
            text(
                "SELECT table_name::text, column_name::text, data_type::text, character_maximum_length, "
                "is_nullable::text, column_default::text "
                "FROM information_schema.columns WHERE table_schema = current_schema()"
            )
        )
    ).all()
    await db.commit()
    return {tuple(row) for row in rows}


async def _invoice_rows(db, invoice_id: str) -> tuple[dict, list[dict]]:
    """Facture et lignes, toutes colonnes sauf celles de 0032."""
    invoice = (
        await db.execute(text("SELECT * FROM invoices WHERE id = :id"), {"id": invoice_id})
    ).mappings().one()
    lines = (
        await db.execute(
            text("SELECT * FROM invoice_lines WHERE invoice_id = :id ORDER BY id"), {"id": invoice_id}
        )
    ).mappings().all()
    await db.commit()
    kept = {k: v for k, v in invoice.items() if k not in ("vat_exemption_reason", "vat_exemption_text")}
    return kept, [dict(line) for line in lines]


async def _exemption(db, invoice_id: str) -> tuple:
    row = (
        await db.execute(
            text("SELECT vat_exemption_reason, vat_exemption_text FROM invoices WHERE id = :id"),
            {"id": invoice_id},
        )
    ).one()
    await db.commit()
    return tuple(row)


@pytest.mark.asyncio
async def test_montee_descente_remontee(db, migration_sandbox):
    head_columns = await _columns(db)
    await migration_sandbox.migrate("downgrade", "0031")
    assert await alembic_version(db) == "0031"
    columns_0031 = await _columns(db)
    assert head_columns - columns_0031 == NEW_COLUMNS
    assert columns_0031 - head_columns == set()

    m = await insert_org(db, "Société")
    invoice_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, number, status, issue_date, "
            "subtotal_ht, total_vat, total_ttc, legal_mentions) "
            "VALUES (:id, :oid, :cid, 'FA-2026-0001', 'validated', :day, 100.00, 10.00, 110.00, 'Mention')"
        ),
        {"id": invoice_id, "oid": m["org_id"], "cid": m["client_id"], "day": date.today()},
    )
    for position, (rate, vat) in enumerate((("0.00", "0.00"), ("20.00", "10.00"))):
        await db.execute(
            text(
                "INSERT INTO invoice_lines (id, invoice_id, position, description, quantity, unit_price, "
                "vat_rate, total_ht, total_vat) "
                "VALUES (:id, :iid, :pos, 'Ligne', 1, 50.00, :rate, 50.00, :vat)"
            ),
            {"id": str(uuid4()), "iid": invoice_id, "pos": position, "rate": rate, "vat": vat},
        )
    await db.commit()
    before = await _invoice_rows(db, invoice_id)

    for _ in range(2):
        await migration_sandbox.migrate("upgrade", "0032")
        assert await alembic_version(db) == "0032"
        assert await _columns(db) == head_columns
        assert await _invoice_rows(db, invoice_id) == before
        assert await _exemption(db, invoice_id) == (None, None)

        await migration_sandbox.migrate("downgrade", "0031")
        assert await alembic_version(db) == "0031"
        assert await _columns(db) == columns_0031
        assert await _invoice_rows(db, invoice_id) == before

    await migration_sandbox.migrate("upgrade", "0032")
    assert await _columns(db) == head_columns
    assert await _invoice_rows(db, invoice_id) == before
