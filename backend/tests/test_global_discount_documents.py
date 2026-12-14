# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Remise globale déduite des totaux des devis, factures et avoirs
(docs/usine/remise-globale/spec.md, CA1.1 à CA1.6, CA2, CA5.1, CA5.2)."""

from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.global_discount_support import (  # noqa: F401 (fixture)
    CASES,
    INVOICES,
    QUOTES,
    REFUSED,
    call,
    capture_pdf,
    count,
    create_document,
    credit_note,
    discount_org,
    document_body,
    expected_rates,
    expected_totals,
    generated,
    lines_body,
    negated,
    r2,
    stored_document,
    stored_rule,
    stored_totals,
    validated_invoice,
)

D = Decimal
KINDS = [pytest.param(QUOTES, "quotes", id="devis"), pytest.param(INVOICES, "invoices", id="facture")]
DOCUMENT_CASES = [case_id for case_id, case in CASES.items() if "expected" in case and "credit_note_of" not in case]
CREDIT_NOTES = [
    pytest.param(case["credit_note_of"], case_id, id=case_id) for case_id, case in CASES.items() if "credit_note_of" in case
]
B1_WITHOUT_DISCOUNT = (D("193.33"), D("26.08"), D("219.41"))


# ── CA1.1, CA1.2 : totaux enregistrés à la création ─────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(("url", "table"), KINDS)
@pytest.mark.parametrize("case_id", DOCUMENT_CASES)
async def test_creation_enregistre_les_totaux_de_la_regle(main_client, db, discount_org, url, table, case_id):
    doc_id = await create_document(main_client, discount_org, url, CASES[case_id])

    detail = await call(main_client, discount_org, "GET", f"{url}/{doc_id}")

    expected = expected_totals(case_id)
    assert await stored_totals(db, table, doc_id) == expected
    assert tuple(D(str(detail[key])) for key in ("subtotal_ht", "total_vat", "total_ttc")) == expected


# ── CA1.3, CA1.4 : modification d'un brouillon ──────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(("url", "table"), KINDS)
async def test_modification_de_la_seule_remise_recalcule_les_totaux(main_client, db, discount_org, url, table):
    doc_id = await create_document(main_client, discount_org, url, CASES["B1"], discount_type="none", discount_value="0")
    assert await stored_totals(db, table, doc_id) == B1_WITHOUT_DISCOUNT

    await call(main_client, discount_org, "PATCH", f"{url}/{doc_id}", {"discount_type": "percent", "discount_value": "10"})

    assert await stored_totals(db, table, doc_id) == expected_totals("B1")


@pytest.mark.asyncio
@pytest.mark.parametrize(("url", "table"), KINDS)
async def test_modification_des_lignes_suit_la_remise_enregistree(main_client, db, discount_org, url, table):
    case = CASES["B18"]
    doc_id = await create_document(main_client, discount_org, url, case, lines=lines_body(case["lines"][:1]))

    await call(main_client, discount_org, "PATCH", f"{url}/{doc_id}", {"lines": lines_body(case["lines"])})

    assert await stored_totals(db, table, doc_id) == expected_totals("B18")


# ── CA1.5 : duplication d'un devis ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_duplication_d_un_devis_remise_recalcule_les_totaux(main_client, db, discount_org):
    quote_id = await create_document(main_client, discount_org, QUOTES, CASES["B2"])
    # Totaux du devis source faux (sommes des lignes) : la copie ne doit pas les reprendre
    await db.execute(
        text("UPDATE quotes SET subtotal_ht = 150.00, total_vat = 22.75, total_ttc = 172.75 WHERE id = :id"),
        {"id": quote_id},
    )
    await db.commit()

    copy_id = (await call(main_client, discount_org, "POST", f"{QUOTES}/{quote_id}/duplicate"))["id"]

    assert await stored_totals(db, "quotes", copy_id) == expected_totals("B2")


# ── CA1.6 : refus des remises hors bornes ───────────────────────────────────


async def _snapshot(db, table: str) -> tuple:
    lines_table = "quote_lines" if table == "quotes" else "invoice_lines"
    return await count(db, table), await count(db, lines_table)


@pytest.mark.asyncio
@pytest.mark.parametrize(("url", "table"), KINDS)
@pytest.mark.parametrize("case_id", REFUSED)
async def test_creation_refuse_la_remise_hors_bornes(main_client, db, discount_org, url, table, case_id):
    case = CASES[case_id]
    before = await _snapshot(db, table)

    response = await main_client.post(url, json=document_body(discount_org, case), headers=discount_org["headers"])

    assert (response.status_code, response.json().get("detail")) == (422, case["error"])
    assert await _snapshot(db, table) == before


@pytest.mark.asyncio
@pytest.mark.parametrize(("url", "table"), KINDS)
@pytest.mark.parametrize("case_id", REFUSED)
async def test_modification_refuse_la_remise_hors_bornes(main_client, db, discount_org, url, table, case_id):
    case = CASES[case_id]
    doc_id = await create_document(main_client, discount_org, url, CASES["B13"])
    before = (await _snapshot(db, table), await stored_document(db, table, doc_id))

    response = await main_client.patch(
        f"{url}/{doc_id}",
        json={
            "discount_type": case["discount_type"],
            "discount_value": case["discount_value"],
            "lines": lines_body(case["lines"]),
        },
        headers=discount_org["headers"],
    )

    assert (response.status_code, response.json().get("detail")) == (422, case["error"])
    assert (await _snapshot(db, table), await stored_document(db, table, doc_id)) == before


@pytest.mark.asyncio
@pytest.mark.parametrize(("url", "table"), KINDS)
async def test_remise_a_zeros_non_significatifs_acceptee(main_client, db, discount_org, url, table):
    # « 10.500 » n'a que 2 décimales non nulles : accepté, enregistré 10.50 et appliqué
    doc_id = await create_document(main_client, discount_org, url, CASES["B1"], discount_value="10.500")

    result = await stored_rule(db, table, doc_id)

    assert result["applies"]
    assert await stored_totals(db, table, doc_id) == result["totals"]


# ── CA2 : avoirs ────────────────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(("invoice_case", "credit_case"), CREDIT_NOTES)
async def test_avoir_oppose_exact_de_la_facture_remisee(main_client, db, discount_org, invoice_case, credit_case):
    invoice_id, credit_id = await credit_note(main_client, discount_org, CASES[invoice_case])

    invoice, credit = await stored_document(db, "invoices", invoice_id), await stored_document(db, "invoices", credit_id)
    invoice_rule, credit_rule = await stored_rule(db, "invoices", invoice_id), await stored_rule(db, "invoices", credit_id)

    assert credit["head"][:3] == expected_totals(credit_case) == tuple(-v for v in invoice["head"][:3])
    assert credit["head"][3:5] == invoice["head"][3:5]
    assert credit_rule["rates"] == negated(invoice_rule["rates"]) == expected_rates(credit_case)


@pytest.mark.asyncio
@pytest.mark.parametrize(("invoice_case", "credit_case"), CREDIT_NOTES)
async def test_avoir_brouillon_modifie_sans_lignes_garde_ses_totaux(main_client, db, discount_org, invoice_case, credit_case):
    _, credit_id = await credit_note(main_client, discount_org, CASES[invoice_case])
    before = await stored_document(db, "invoices", credit_id)
    detail = await call(main_client, discount_org, "GET", f"{INVOICES}/{credit_id}")

    await call(main_client, discount_org, "PATCH", f"{INVOICES}/{credit_id}",
               {"discount_type": detail["discount_type"], "discount_value": str(detail["discount_value"])})
    await call(main_client, discount_org, "PATCH", f"{INVOICES}/{credit_id}", {"notes": "Avoir relu"})

    assert await stored_document(db, "invoices", credit_id) == before


# ── CA5 : une facture validée n'est jamais recalculée ───────────────────────


async def _read_everything(main_client, org: dict, invoice_id: str, capture) -> None:
    await call(main_client, org, "PATCH", f"{INVOICES}/{invoice_id}", {"notes": "Relue"})
    await call(main_client, org, "GET", f"{INVOICES}/{invoice_id}")
    await generated(main_client, org, INVOICES, invoice_id, capture)


@pytest.mark.asyncio
async def test_facture_validee_remisee_garde_ses_montants(main_client, db, discount_org, monkeypatch):
    capture = capture_pdf(monkeypatch)
    invoice_id = await validated_invoice(main_client, discount_org, CASES["B2"])
    before = await stored_document(db, "invoices", invoice_id)

    await _read_everything(main_client, discount_org, invoice_id, capture)
    for action in ("send", "mark-paid"):
        await call(main_client, discount_org, "POST", f"{INVOICES}/{invoice_id}/{action}")

    after = await stored_document(db, "invoices", invoice_id)
    assert (after["head"][:5], after["lines"]) == (before["head"][:5], before["lines"])
    assert after["head"][5] == expected_totals("B2")[2] == D("115.16")


@pytest.mark.asyncio
async def test_facture_validee_inseree_hors_regle_garde_ses_montants(main_client, db, discount_org, monkeypatch):
    capture = capture_pdf(monkeypatch)
    invoice_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, number, status, issue_date, "
            "subtotal_ht, total_vat, total_ttc, discount_type, discount_value) "
            "VALUES (:id, :oid, :cid, 'FA-TEST-0001', 'validated', :day, 193.33, 26.08, 219.41, 'percent', 10)"
        ),
        {"id": invoice_id, "oid": discount_org["org_id"], "cid": discount_org["client_id"], "day": date.today()},
    )
    for position, line in enumerate(CASES["B1"]["lines"]):
        ht = D(line["unit_price"])  # quantité 1, sans remise de ligne
        await db.execute(
            text(
                "INSERT INTO invoice_lines (id, invoice_id, position, description, quantity, unit_price, "
                "vat_rate, discount_percent, total_ht, total_vat) "
                "VALUES (:id, :iid, :pos, 'Ligne', 1, :price, :rate, 0, :ht, :vat)"
            ),
            {
                "id": str(uuid4()), "iid": invoice_id, "pos": position, "price": line["unit_price"],
                "rate": line["vat_rate"], "ht": str(ht), "vat": str(r2(ht * D(line["vat_rate"]) / 100)),
            },
        )
    await db.commit()
    before = await stored_document(db, "invoices", invoice_id)

    await _read_everything(main_client, discount_org, invoice_id, capture)

    assert before["head"][:3] == B1_WITHOUT_DISCOUNT
    assert await stored_document(db, "invoices", invoice_id) == before
