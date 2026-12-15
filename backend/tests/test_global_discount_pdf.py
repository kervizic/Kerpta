# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""PDF et Factur-X d'un document remisé (docs/usine/remise-globale/spec.md, CA6.1, CA6.2, CA6.3, CA6.5).

Le PDF est vérifié sur le HTML du vrai gabarit, rendu avec le contexte du code de production par le
vrai chemin HTTP ; seul le passage du HTML au fichier PDF est remplacé (D15). Un dernier test lit le
fichier PDF réel de la facture B18."""

from decimal import Decimal
from io import BytesIO

import pytest

from tests.global_discount_support import (  # noqa: F401 (fixture)
    CASES,
    INVOICES,
    QUOTES,
    capture_pdf,
    create_document,
    credit_note,
    discount_org,
    discounted_rows,
    expected_rates,
    expected_totals,
    facturx_views,
    generated,
    opposite,
    parse_amount,
    plain_rows,
    read_facturx,
    stored_document,
    stored_rule,
    totals_rows,
    validated_invoice,
)

D = Decimal
KINDS = ["facture", "avoir", "devis"]
DISCOUNTED = ["B0", "B2", "B14", "B18", "B6", "B7", "B1", "B8"]
NOT_DISCOUNTED = ["B13", "B17a", "B17b", "B9"]


async def _document(main_client, org: dict, kind: str, case: dict) -> tuple[str, str, str]:
    """(url, table, id) : facture validée, avoir brouillon de cette facture, ou devis."""
    if kind == "devis":
        return QUOTES, "quotes", await create_document(main_client, org, QUOTES, case)
    if kind == "facture":
        return INVOICES, "invoices", await validated_invoice(main_client, org, case)
    _, credit_id = await credit_note(main_client, org, case)
    return INVOICES, "invoices", credit_id


async def _generate(main_client, db, org: dict, kind: str, case: dict, capture) -> dict:
    url, table, doc_id = await _document(main_client, org, kind, case)
    head = (await stored_document(db, table, doc_id))["head"]
    html, xml = await generated(main_client, org, url, doc_id, capture)
    return {
        "stored": head[:3],
        "discount": head[3:5],
        "amount_paid": head[5] if table == "invoices" else D("0"),
        "rule": await stored_rule(db, table, doc_id),
        "html": html,
        "xml": read_facturx(xml),
    }


def _facturx(doc: dict, kind: str, **options) -> tuple[dict, dict]:
    """Vue Factur-X (lu, attendu). Avoir : l'opposé des montants enregistrés, positifs
    (docs/usine/facturx-tva-zero/spec.md, CA6.3, écart E1) ; la base et le HTML restent négatifs."""
    result, stored, paid = doc["rule"], doc["stored"], doc["amount_paid"]
    if kind == "avoir":
        result, stored, paid = opposite(result), tuple(-amount for amount in stored), -paid
    return facturx_views(doc["xml"], result, stored, paid, **options)


# ── CA6.1, CA6.2 : document remisé ──────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("case_id", DISCOUNTED)
async def test_pdf_et_facturx_d_un_document_remise(main_client, db, discount_org, monkeypatch, kind, case_id):
    capture = capture_pdf(monkeypatch)
    doc = await _generate(main_client, db, discount_org, kind, CASES[case_id], capture)
    result, stored = doc["rule"], doc["stored"]

    rows = totals_rows(doc["html"])
    xml, wanted_xml = _facturx(doc, kind, full=all(rate > 0 for rate in result["rates"]))

    assert (rows, xml) == (discounted_rows(result, stored, *doc["discount"]), wanted_xml)
    assert result["totals"] == stored
    # Total HT avant remise - remise + TVA de chaque taux = Total TTC imprimé, au centime
    assert sum((parse_amount(value) for _, value in rows[:2] + rows[3:-1]), D("0")) == parse_amount(rows[-1][1])


# ── CA6.3 : document sans remise ────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("case_id", NOT_DISCOUNTED)
async def test_pdf_et_facturx_sans_remise_inchanges(main_client, db, discount_org, monkeypatch, kind, case_id):
    capture = capture_pdf(monkeypatch)
    # B9 sans remise : un taux positif à TVA nulle reste dans la ventilation (règle 8)
    case = {**CASES[case_id], "discount_type": "none", "discount_value": "0"} if case_id == "B9" else CASES[case_id]
    doc = await _generate(main_client, db, discount_org, kind, case, capture)

    xml, wanted_xml = _facturx(doc, kind)

    assert (totals_rows(doc["html"]), xml) == (plain_rows(doc["rule"], doc["stored"]), wanted_xml)


# ── CA6.5 : base, PDF et Factur-X égaux entre eux et aux valeurs partagées ──


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ["B18", "B14"])
async def test_croisement_base_pdf_facturx(main_client, db, discount_org, monkeypatch, case_id):
    capture = capture_pdf(monkeypatch)
    case = CASES[case_id]
    e = case["expected"]
    doc = await _generate(main_client, db, discount_org, "facture", case, capture)

    shared = {"gross_ht": D(e["gross_ht"]), "discount": D(e["discount"]), "rates": expected_rates(case_id)}
    s = dict(doc["xml"]["summation"])
    facturx = {
        "BT-106": s.get("LineTotalAmount"),
        "BT-107": s.get("AllowanceTotalAmount"),
        "BT-109": s.get("TaxBasisTotalAmount"),
        "BG-20": {a["rate"]: a["amount"] for a in doc["xml"]["allowances"]},
        "BG-23": {rate: (base, vat) for rate, base, vat, _ in doc["xml"]["taxes"]},
        "BT-110": s.get("TaxTotalAmount"),
        "BT-112": s.get("GrandTotalAmount"),
    }

    totals = expected_totals(case_id)
    rows = discounted_rows(shared, totals, case["discount_type"], case["discount_value"])
    assert (doc["stored"], totals_rows(doc["html"]), facturx) == (totals, rows, {
        "BT-106": shared["gross_ht"],
        "BT-107": shared["discount"],
        "BT-109": totals[0],
        "BG-20": {rate: d for rate, (_, _, d) in shared["rates"].items()},
        "BG-23": {rate: (base, vat) for rate, (base, vat, _) in shared["rates"].items()},
        "BT-110": totals[1],
        "BT-112": totals[2],
    })


# ── Fichier PDF réel (test de fumée, sans double) ───────────────────────────


@pytest.mark.asyncio
async def test_pdf_reel_de_la_facture_b18(main_client, discount_org):
    import fitz
    from facturx import get_xml_from_pdf

    invoice_id = await validated_invoice(main_client, discount_org, CASES["B18"])

    response = await main_client.get(f"{INVOICES}/{invoice_id}/pdf", headers=discount_org["headers"])

    assert response.status_code == 200, response.text
    with fitz.open(stream=response.content, filetype="pdf") as pdf:
        printed = " ".join(" ".join(page.get_text() for page in pdf).split()).lower()
    expected = [
        "total ht avant remise", "180,00 €", "remise globale", "-20,00 €", "160,00 €",
        "tva 20 % sur 88,89 €", "17,78 €", "tva 10 % sur 44,44 €", "4,44 €",
        "tva 5,5 % sur 26,67 €", "1,47 €", "total ttc", "183,69 €",
    ]
    assert [text for text in expected if text not in printed] == []
    _, xml = get_xml_from_pdf(BytesIO(response.content), check_xsd=False)
    assert xml is not None, "XML Factur-X absent du PDF"
    assert dict(read_facturx(xml)["summation"]) == {
        "LineTotalAmount": D("180.00"),
        "AllowanceTotalAmount": D("20.00"),
        "TaxBasisTotalAmount": D("160.00"),
        "TaxTotalAmount": D("23.69"),
        "GrandTotalAmount": D("183.69"),
        "DuePayableAmount": D("183.69"),
    }
