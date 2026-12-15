# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Migration 0031 sur une base en 0030 peuplée comme le serveur de test, puis numérotation qui continue
(docs/usine/numerotation-par-societe/spec.md, CA4.1 et CA4.2). En 0030, documents posés par SQL avec les numéros
de `generate_number`, comme les données du serveur ; montée à 0031 vérifiée, puis base à la tête avant la suite
par les services, qui lisent les colonnes des migrations suivantes (écart E2, docs/usine/facturx-tva-zero/spec.md,
CA9.2b). Base jetable rendue dans son état du début par `migration_sandbox`."""

from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text

from app.schemas.invoices import InvoiceCreate, InvoiceLineIn
from app.schemas.quotes import QuoteCreate, QuoteLineIn
from app.services.invoices import create_invoice, validate_invoice
from app.services.numbering import generate_number
from app.services.quotes import create_quote
from tests.numbering_support import (
    alembic_version,
    data_fingerprint,
    insert_document,
    insert_org,
    migration_sandbox,  # noqa: F401 (fixture)
)

YEAR = date.today().year


def _ids(m: dict) -> tuple[UUID, UUID]:
    return UUID(m["org_id"]), UUID(m["user_id"])


async def _new_invoice(db, m: dict) -> dict:
    """Brouillon par le service : numéro proforma PF."""
    line = InvoiceLineIn(quantity=Decimal("1"), unit_price=Decimal("100.00"), vat_rate=Decimal("20"))
    data = InvoiceCreate(client_id=m["client_id"], issue_date=date.today(), lines=[line])
    return await create_invoice(*_ids(m), data, db)


async def _validate(db, m: dict, invoice_id: str) -> str:
    return (await validate_invoice(UUID(m["org_id"]), invoice_id, db))["number"]


async def _new_quote(db, m: dict) -> str:
    line = QuoteLineIn(quantity=Decimal("1"), unit_price=Decimal("100.00"), vat_rate=Decimal("20"))
    data = QuoteCreate(client_id=m["client_id"], issue_date=date.today(), lines=[line])
    return (await create_quote(*_ids(m), data, db))["number"]


async def _numbered(db, m: dict, doc_type: str, kind: str) -> str:
    """Document posé par SQL avec le prochain numéro de `generate_number`."""
    number = await generate_number(doc_type, UUID(m["org_id"]), db)
    await insert_document(db, kind, m, number)
    await db.commit()
    return number


async def _sql_invoice(db, m: dict) -> dict:
    """Brouillon posé par SQL comme `create_invoice` : numéro proforma PF, une ligne de 100 HT à 20 %."""
    invoice_id = str(uuid4())
    number = await generate_number("proforma", UUID(m["org_id"]), db)
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, proforma_number, status, issue_date, "
            "subtotal_ht, total_vat, total_ttc) "
            "VALUES (:id, :oid, :cid, :number, 'draft', :day, 100.00, 20.00, 120.00)"
        ),
        {"id": invoice_id, "oid": m["org_id"], "cid": m["client_id"], "number": number, "day": date.today()},
    )
    await db.execute(
        text(
            "INSERT INTO invoice_lines (id, invoice_id, position, quantity, unit_price, vat_rate, "
            "total_ht, total_vat) "
            "VALUES (:id, :iid, 0, 1, 100.00, 20.00, 100.00, 20.00)"
        ),
        {"id": str(uuid4()), "iid": invoice_id},
    )
    await db.commit()
    return {"id": invoice_id, "proforma_number": number}


async def _sql_validate(db, m: dict, invoice_id: str) -> str:
    """Validation posée par SQL comme `validate_invoice` : numéro FA."""
    number = await generate_number("invoice", UUID(m["org_id"]), db)
    await db.execute(
        text(
            "UPDATE invoices SET number = :number, status = 'validated', validated_at = now(), updated_at = now() "
            "WHERE id = :id AND organization_id = :oid"
        ),
        {"number": number, "id": invoice_id, "oid": m["org_id"]},
    )
    await db.commit()
    return number


async def _old_draft(db, m: dict) -> None:
    """Brouillon d'avant 0011 : ni numéro FA, ni numéro proforma."""
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, status, issue_date) "
            "VALUES (:id, :oid, :cid, 'draft', :day)"
        ),
        {"id": str(uuid4()), "oid": m["org_id"], "cid": m["client_id"], "day": date.today()},
    )
    await db.commit()


async def _numbers(db, m: dict) -> dict:
    """Numéros FA et proforma des factures de la société, triés."""
    rows = (
        await db.execute(
            text("SELECT number, proforma_number FROM invoices WHERE organization_id = :oid"),
            {"oid": m["org_id"]},
        )
    ).all()
    await db.commit()
    return {
        "FA": sorted(row[0] for row in rows if row[0] is not None),
        "PF": sorted(row[1] for row in rows if row[1] is not None),
        "sans_FA": len([row for row in rows if row[0] is None]),
    }


def _seq(prefix: str, *numbers: int) -> list[str]:
    return [f"{prefix}-{YEAR}-{n:04d}" for n in numbers]


# ── CA4.1 : une société ──────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_societe_peuplee_montee_puis_numerotation_continue(db, migration_sandbox):
    await migration_sandbox.migrate("downgrade", "0030")
    m = await insert_org(db, "Société peuplée")

    drafts = [await _sql_invoice(db, m) for _ in range(6)]
    assert [d["proforma_number"] for d in drafts] == _seq("PF", 1, 2, 3, 4, 5, 6)
    assert [await _sql_validate(db, m, d["id"]) for d in drafts[:3]] == _seq("FA", 1, 2, 3)
    await _old_draft(db, m)
    assert [await _numbered(db, m, "quote", "DV") for _ in range(7)] == _seq("DV", 1, 2, 3, 4, 5, 6, 7)
    assert await _numbered(db, m, "contract", "CT") == f"CT-{YEAR}-0001"
    await insert_document(db, "PJ", m, f"PJ-{YEAR}-0001")
    await insert_document(db, "BC", m, f"BC-{YEAR}-0001")
    await db.commit()
    assert await _numbers(db, m) == {"FA": _seq("FA", 1, 2, 3), "PF": _seq("PF", 1, 2, 3, 4, 5, 6), "sans_FA": 4}

    fingerprint = await data_fingerprint(db)
    await migration_sandbox.migrate("upgrade", "0031")
    assert await alembic_version(db) == "0031"
    assert await data_fingerprint(db) == fingerprint
    await migration_sandbox.migrate("upgrade", "head")

    draft = await _new_invoice(db, m)
    assert draft["proforma_number"] == f"PF-{YEAR}-0007"
    assert await _validate(db, m, draft["id"]) == f"FA-{YEAR}-0004"
    assert await _new_quote(db, m) == f"DV-{YEAR}-0008"


# ── CA4.2 : deux sociétés ────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_deux_societes_peuplees_montee_puis_meme_numero_fa(db, migration_sandbox):
    await migration_sandbox.migrate("downgrade", "0030")
    a = await insert_org(db, "Société A")
    b = await insert_org(db, "Société B")

    a_invoice = await _sql_invoice(db, a)
    assert await _sql_validate(db, a, a_invoice["id"]) == f"FA-{YEAR}-0001"
    await _sql_invoice(db, a)
    # Même numéro proforma que les deux de A : la règle globale de 0030 ne porte pas sur proforma_number.
    b_drafts = [await _sql_invoice(db, b) for _ in range(2)]
    assert [d["proforma_number"] for d in b_drafts] == _seq("PF", 1, 2)
    assert await _numbers(db, a) == {"FA": _seq("FA", 1), "PF": _seq("PF", 1, 2), "sans_FA": 1}

    fingerprint = await data_fingerprint(db)
    await migration_sandbox.migrate("upgrade", "0031")
    assert await alembic_version(db) == "0031"
    assert await data_fingerprint(db) == fingerprint
    await migration_sandbox.migrate("upgrade", "head")

    b_number = await _validate(db, b, b_drafts[0]["id"])
    assert b_number == f"FA-{YEAR}-0001"
    owners = (
        await db.execute(
            text("SELECT id::text, organization_id::text FROM invoices WHERE number = :number"),
            {"number": b_number},
        )
    ).all()
    await db.commit()
    expected = [(a_invoice["id"], a["org_id"]), (b_drafts[0]["id"], b["org_id"])]
    assert sorted(tuple(row) for row in owners) == sorted(expected)
