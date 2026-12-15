# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Avoirs (docs/usine/facturx-tva-zero/spec.md, CA6).

Base, écran et PDF gardent les montants négatifs ; le Factur-X déclare l'opposé de chaque montant
enregistré et la facture d'origine (BT-25, BT-26). `test_avoir_de_r1` est V2 (CA3.1)."""

import json
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.facturx_support import (  # noqa: F401 (fixture)
    AUTOLIQUIDATION,
    CASES,
    INVOICES,
    R1_LINES,
    _call,
    _validated,
    assert_valid,
    case_invoice,
    facturx_org,
    frozen_exemption,
    get_invoice,
    marked_lines,
    produce,
    read_document,
)
from tests.global_discount_support import opposite, plain_rows, rule, totals_rows

D = Decimal
ORIGIN = "Avoir sur la facture"


async def _validated_credit_note(main_client, org: dict, invoice_id: str) -> str:
    credit_id = (await _call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/credit-note", None, 200))["id"]
    await _call(main_client, org, "POST", f"{INVOICES}/{credit_id}/validate", None, 200)
    return credit_id


def _positive_view(doc: dict) -> dict:
    s = doc["summation"]
    return {
        "type": doc["type"],
        "lignes (BT-129, BT-131)": [(quantity, amount) for quantity, _, _, amount in doc["lines"]],
        "BG-20": doc["allowances"],
        "BG-23": doc["taxes"],
        "totaux (BT-106, BT-109, BT-110, BT-112, BT-115)": tuple(
            s.get(k) for k in ("LineTotalAmount", "TaxBasisTotalAmount", "TaxTotalAmount", "GrandTotalAmount", "DuePayableAmount")
        ),
        "BT-25, BT-26": (doc["BT-25"], doc["BT-26"]),
    }


def _expected_positive(credit: dict, origin: dict, categories: dict) -> dict:
    """Opposé des montants enregistrés de l'avoir ; `categories` : taux -> (catégorie, BT-120, BT-121)."""
    lines = credit["lines"]
    result = opposite(
        rule([(line["vat_rate"], line["total_ht"], line["total_vat"]) for line in lines], credit["discount_type"], credit["discount_value"])
    )
    rates = sorted(result["rates"].items(), reverse=True)
    ttc, paid = D(credit["total_ttc"]), D(credit["amount_paid"])
    return {
        "type": "381",
        "lignes (BT-129, BT-131)": [(-D(line["quantity"]), -D(line["total_ht"])) for line in lines],
        "BG-20": [(t, categories[t][0], d) for t, (_, _, d) in rates if d is not None and d != 0],
        "BG-23": [(t, base, vat, *categories[t]) for t, (base, vat, _) in rates],
        "totaux (BT-106, BT-109, BT-110, BT-112, BT-115)": (
            result["gross_ht"], -D(credit["subtotal_ht"]), -D(credit["total_vat"]), -ttc, paid - ttc,
        ),
        "BT-25, BT-26": (origin["number"], origin["issue_date"].replace("-", "")),
    }


# ── CA6.1 (V2) : avoir de R1 ────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_avoir_de_r1(main_client, db, facturx_org, monkeypatch, tmp_path):
    invoice_id = await _validated(main_client, facturx_org, R1_LINES)
    await _call(main_client, facturx_org, "POST", f"{INVOICES}/{invoice_id}/send", None, 200)
    credit_id = await _validated_credit_note(main_client, facturx_org, invoice_id)

    _, xml, _ = await produce(main_client, facturx_org, INVOICES, credit_id, monkeypatch)
    origin = await get_invoice(main_client, facturx_org, invoice_id)
    credit = await get_invoice(main_client, facturx_org, credit_id)

    assert _positive_view(read_document(xml)) == _expected_positive(credit, origin, {D("20"): ("S", None, None)})
    assert -D(credit["total_ttc"]) == D(origin["total_ttc"]) == D("1080.00")
    assert_valid(xml, tmp_path)


# ── CA6.2 : avoir de M1b (motif recopié, remise) ────────────────────────────


@pytest.mark.asyncio
async def test_avoir_de_m1b(main_client, db, facturx_org, monkeypatch, tmp_path):
    invoice_id = await case_invoice(main_client, db, facturx_org, CASES["M1b"])
    credit_id = (await _call(main_client, facturx_org, "POST", f"{INVOICES}/{invoice_id}/credit-note", None, 200))["id"]
    copied = frozen_exemption(await get_invoice(main_client, facturx_org, credit_id))
    await _call(main_client, facturx_org, "POST", f"{INVOICES}/{credit_id}/validate", None, 200)

    _, xml, _ = await produce(main_client, facturx_org, INVOICES, credit_id, monkeypatch)
    origin = await get_invoice(main_client, facturx_org, invoice_id)
    credit = await get_invoice(main_client, facturx_org, credit_id)
    categories = {D("20"): ("S", None, None), D("0"): ("AE", AUTOLIQUIDATION, "VATEX-EU-AE")}

    assert (copied, _positive_view(read_document(xml))) == (
        ("reverse_charge", AUTOLIQUIDATION),
        _expected_positive(credit, origin, categories),
    )
    assert_valid(xml, tmp_path)


# ── CA6.3 : base inchangée ──────────────────────────────────────────────────


async def _stored_amounts(db, invoice_id: str) -> tuple:
    head = (
        await db.execute(text("SELECT subtotal_ht, total_vat, total_ttc FROM invoices WHERE id = :id"), {"id": invoice_id})
    ).one()
    lines = (
        await db.execute(
            text(
                "SELECT quantity, unit_price, vat_rate, total_ht, total_vat FROM invoice_lines "
                "WHERE invoice_id = :id ORDER BY position"
            ),
            {"id": invoice_id},
        )
    ).all()
    await db.commit()
    return tuple(head), [tuple(line) for line in lines]


@pytest.mark.asyncio
async def test_avoir_base_inchangee(main_client, db, facturx_org, monkeypatch):
    invoice_id = await case_invoice(main_client, db, facturx_org, CASES["M1b"])
    credit_id = await _validated_credit_note(main_client, facturx_org, invoice_id)
    await produce(main_client, facturx_org, INVOICES, credit_id, monkeypatch)

    (head, lines), (credit_head, credit_lines) = await _stored_amounts(db, invoice_id), await _stored_amounts(db, credit_id)

    assert (credit_head, credit_lines) == (
        tuple(-amount for amount in head),
        [(-quantity, price, rate, -ht, -vat) for quantity, price, rate, ht, vat in lines],
    )
    assert all(amount < 0 for amount in credit_head)


# ── CA6.4 : PDF de l'avoir ──────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_pdf_avoir_reference(main_client, db, facturx_org, monkeypatch):
    invoice_id = await _validated(main_client, facturx_org, R1_LINES)
    credit_id = await _validated_credit_note(main_client, facturx_org, invoice_id)

    html, _, _ = await produce(main_client, facturx_org, INVOICES, credit_id, monkeypatch)
    page = html.decode("utf-8")
    origin = await get_invoice(main_client, facturx_org, invoice_id)
    credit = await get_invoice(main_client, facturx_org, credit_id)
    stored = tuple(D(credit[k]) for k in ("subtotal_ht", "total_vat", "total_ttc"))
    lines = [(line["vat_rate"], line["total_ht"], line["total_vat"]) for line in credit["lines"]]

    assert (marked_lines(page, ORIGIN), totals_rows(page)) == (
        [f"{ORIGIN} {origin['number']} du 12/12/2026"],
        plain_rows(rule(lines, "none", "0"), stored),
    )
    assert stored == (D("-900.00"), D("-180.00"), D("-1080.00"))


# ── CA6.5 : facture d'origine d'une autre organisation ──────────────────────

OTHER_NUMBER = "FA-2026-0777"
OTHER_NAME = "Autre Organisation Facturx"


async def _other_organization_invoice(db) -> str:
    """Facture validée d'une autre organisation, insérée avec les seules colonnes existantes."""
    org_id, client_id, invoice_id = str(uuid4()), str(uuid4()), str(uuid4())
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, :name)"), {"id": org_id, "name": OTHER_NAME})
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client Autre')"),
        {"id": client_id, "oid": org_id},
    )
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, client_name, number, is_credit_note, status, "
            "issue_date, due_date, currency, subtotal_ht, total_vat, total_ttc, amount_paid, discount_type, "
            "discount_value, payment_terms, client_snapshot, seller_snapshot, validated_at, created_at, updated_at) "
            "VALUES (:id, :oid, :cid, 'Client Autre', :number, false, 'validated', :issue, :issue, 'EUR', "
            "900.00, 180.00, 1080.00, 0, 'none', 0, 30, CAST(:snap AS jsonb), CAST(:snap AS jsonb), "
            "now(), now(), now())"
        ),
        {
            "id": invoice_id,
            "oid": org_id,
            "cid": client_id,
            "number": OTHER_NUMBER,
            "issue": date(2026, 11, 30),
            "snap": json.dumps({"name": OTHER_NAME}),
        },
    )
    await db.commit()
    return invoice_id


@pytest.mark.asyncio
async def test_avoir_origine_autre_organisation(main_client, db, facturx_org, monkeypatch):
    invoice_id = await _validated(main_client, facturx_org, R1_LINES)
    credit_id = await _validated_credit_note(main_client, facturx_org, invoice_id)
    other_id = await _other_organization_invoice(db)
    await db.execute(text("UPDATE invoices SET credit_note_for = :other WHERE id = :id"), {"other": other_id, "id": credit_id})
    await db.commit()

    html, xml, _ = await produce(main_client, facturx_org, INVOICES, credit_id, monkeypatch)
    doc = read_document(xml)
    leaked = [
        marker for marker in (OTHER_NUMBER, OTHER_NAME, "20261130", "30/11/2026")
        if marker.encode("utf-8") in html or marker.encode("utf-8") in xml
    ]

    assert (marked_lines(html.decode("utf-8"), ORIGIN), doc["BT-25"], doc["BT-26"], leaked) == ([], None, None, [])
