# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Motif de la TVA à 0 % (docs/usine/facturx-tva-zero/spec.md, CA4 et CA5).

Factures créées et validées par les vraies routes ; motif envoyé dans le corps et relu par `GET` ;
PDF réel rendu par WeasyPrint, XML extrait du PDF et passé au validateur EN 16931 (CA1.2).
`test_facturx_valide[M1]` est V1 (CA3.1) : refusé avant correction, BR-S-05 cité."""

import pytest

from tests.facturx_support import (  # noqa: F401 (fixture)
    BUYER_VAT_REQUIRED,
    CASES,
    EXPORT_CLIENT_IN_FRANCE,
    GERMAN_BUYER,
    INTRA_EU_CLIENT_IN_FRANCE,
    INVOICES,
    MISSING,
    R1_LINES,
    REFERENCE_MISSING,
    SELLER_ID_REQUIRED,
    SELLER_VAT_REQUIRED,
    SWISS_BUYER,
    ExemptionCase,
    _call,
    _invoice,
    _validated,
    apply_variant,
    assert_valid,
    case_invoice,
    exemption_body,
    exemption_view,
    expected_exemption_view,
    facturx_org,
    frozen_exemption,
    get_invoice,
    marked_lines,
    produce,
    read_document,
)
from tests.global_discount_support import fr_amount, fr_number, totals_rows

ALL_CASES = ["M1", "M1b", "M2", "M2b", "M3", "M4", "M5"]
ZERO_VAT = "TVA à 0 % :"


async def _case_document(main_client, db, org: dict, case_id: str, monkeypatch, *, validate: bool = True):
    invoice_id = await case_invoice(main_client, db, org, CASES[case_id], validate=validate)
    html, xml, pdf = await produce(main_client, org, INVOICES, invoice_id, monkeypatch)
    return invoice_id, html.decode("utf-8"), xml, pdf


async def _refused(main_client, org: dict, invoice_id: str, action: str) -> tuple:
    """(code, message) de la validation, puis état de la facture : rien ne doit être écrit."""
    response = await main_client.post(f"{INVOICES}/{invoice_id}/{action}", headers=org["headers"])
    detail = response.json().get("detail")
    after = await get_invoice(main_client, org, invoice_id)
    return response.status_code, detail, (after["status"], after["number"], after["client_snapshot"], after["seller_snapshot"])


DRAFT_UNTOUCHED = ("draft", None, None, None)


# ── CA4.1 : motif effectif et texte figés ───────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ALL_CASES)
async def test_motif_fige_a_la_validation(main_client, db, facturx_org, case_id):
    case = CASES[case_id]
    invoice_id = await case_invoice(main_client, db, facturx_org, case)

    invoice = await get_invoice(main_client, facturx_org, invoice_id)

    assert frozen_exemption(invoice) == (case.effective, case.mention)


# ── CA4.2 : Factur-X de chaque motif ────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ALL_CASES)
async def test_facturx_du_motif(main_client, db, facturx_org, monkeypatch, case_id):
    _, _, xml, _ = await _case_document(main_client, db, facturx_org, case_id, monkeypatch)

    assert exemption_view(read_document(xml)) == expected_exemption_view(CASES[case_id])


# ── CA4.3, CA3.1 (V1 = M1) : validateur EN 16931 ────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ALL_CASES)
async def test_facturx_valide(main_client, db, facturx_org, monkeypatch, tmp_path, case_id):
    _, _, xml, _ = await _case_document(main_client, db, facturx_org, case_id, monkeypatch)

    assert_valid(xml, tmp_path)


# ── CA4.4 : PDF ─────────────────────────────────────────────────────────────


def _expected_rows(case: ExemptionCase) -> list[tuple]:
    """Bloc des totaux : chaque taux sur sa base, le taux 0 % en dernier, totaux enregistrés."""
    gross, discount, subtotal, _, ttc = case.totals
    head = [("Total HT", fr_amount(subtotal))]
    if discount is not None:
        head = [
            ("Total HT avant remise", fr_amount(gross)),
            (f"Remise globale ({fr_number(case.discount[1])} %)", fr_amount(-discount)),
            *head,
        ]
    return [
        *head,
        *[(f"TVA {fr_number(rate)} % sur {fr_amount(base)}", fr_amount(vat)) for rate, base, vat in case.positive],
        (f"TVA 0 % sur {fr_amount(case.zero_base)}", fr_amount(0)),
        ("Total TTC", fr_amount(ttc)),
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ALL_CASES)
async def test_pdf_du_motif(main_client, db, facturx_org, monkeypatch, case_id):
    case = CASES[case_id]
    invoice_id, html, _, _ = await _case_document(main_client, db, facturx_org, case_id, monkeypatch)
    invoice = await get_invoice(main_client, facturx_org, invoice_id)

    printed = (marked_lines(html, ZERO_VAT), totals_rows(html))
    stored = (fr_amount(invoice["subtotal_ht"]), fr_amount(invoice["total_ttc"]))

    assert (printed, stored) == (
        ([f"{ZERO_VAT} {case.mention}"], _expected_rows(case)),
        (fr_amount(case.totals[2]), fr_amount(case.totals[4])),
    )


@pytest.mark.asyncio
async def test_pdf_reel_m1(main_client, db, facturx_org, monkeypatch):
    import fitz

    _, _, _, pdf = await _case_document(main_client, db, facturx_org, "M1", monkeypatch)

    with fitz.open(stream=pdf, filetype="pdf") as document:
        printed = " ".join(" ".join(page.get_text() for page in document).split()).lower()
    expected = ["tva à 0 % : autoliquidation", "tva 0 % sur 1 000,00 €", "0,00 €", "total ttc", "1 000,00 €"]
    assert [fragment for fragment in expected if fragment not in printed] == []


# ── CA4.5 : brouillon (proforma) ────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ["M1", "M2"])
async def test_brouillon_proforma(main_client, db, facturx_org, monkeypatch, case_id):
    _, _, xml, _ = await _case_document(main_client, db, facturx_org, case_id, monkeypatch, validate=False)
    doc = read_document(xml)

    assert (doc["type"], exemption_view(doc)) == ("325", expected_exemption_view(CASES[case_id]))


# ── CA5.1 : validation refusée sans motif ───────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["validate", "send"])
async def test_validation_refusee_sans_motif(main_client, db, facturx_org, action):
    invoice_id = await _invoice(main_client, facturx_org, [("1", "1000.00", "0")])
    await _call(main_client, facturx_org, "PATCH", f"{INVOICES}/{invoice_id}", {"notes": "Brouillon sans motif"}, 200)

    refused = await _refused(main_client, facturx_org, invoice_id, action)
    next_id = await _validated(main_client, facturx_org, R1_LINES)
    next_number = (await get_invoice(main_client, facturx_org, next_id))["number"]

    assert (refused, next_number[-5:]) == ((422, MISSING, DRAFT_UNTOUCHED), "-0001")


# ── CA5.2 : autres refus, dans l'ordre de la règle 2 ────────────────────────

NO_SELLER_VAT = {"vat_number": None}
FRENCH_BUYER = {"country_code": "FR"}
REFUSALS = {
    "exempt-sans-reference": ([("1", "300.00", "0")], "exempt", {}, {}, REFERENCE_MISSING),
    # Structure et client sans numéro de TVA : le refus de la structure passe en premier
    "M1-structure-et-client-sans-tva": ([("1", "1000.00", "0")], "reverse_charge", NO_SELLER_VAT, {"vat_number": None}, SELLER_VAT_REQUIRED),
    "M3-structure-sans-tva": ([("10", "25.00", "0")], "intra_eu_goods", NO_SELLER_VAT, GERMAN_BUYER, SELLER_VAT_REQUIRED),
    "M4-structure-sans-tva": ([("1", "800.00", "0")], "export_goods", NO_SELLER_VAT, SWISS_BUYER, SELLER_VAT_REQUIRED),
    "M2-structure-sans-tva-ni-siren": ([("1", "500.00", "0")], None, {"vat_regime": "none", "vat_number": None, "siren": None}, {}, SELLER_ID_REQUIRED),
    "M1-client-sans-tva": ([("1", "1000.00", "0")], "reverse_charge", {}, {"vat_number": None}, BUYER_VAT_REQUIRED),
    "M3-client-sans-tva": ([("10", "25.00", "0")], "intra_eu_goods", {}, {**GERMAN_BUYER, "vat_number": None}, BUYER_VAT_REQUIRED),
    "M3-client-en-france": ([("10", "25.00", "0")], "intra_eu_goods", {}, FRENCH_BUYER, INTRA_EU_CLIENT_IN_FRANCE),
    "M4-client-en-france": ([("1", "800.00", "0")], "export_goods", {}, FRENCH_BUYER, EXPORT_CLIENT_IN_FRANCE),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("refusal", list(REFUSALS))
async def test_refus(main_client, db, facturx_org, refusal):
    lines, reason, seller, buyer, message = REFUSALS[refusal]
    await apply_variant(db, facturx_org, seller=seller, buyer=buyer)
    invoice_id = await _invoice(main_client, facturx_org, lines, **exemption_body(reason))

    assert await _refused(main_client, facturx_org, invoice_id, "validate") == (422, message, DRAFT_UNTOUCHED)


# ── CA5.3 : motif hors liste ou référence trop longue ───────────────────────

INVALID = {
    "hors-liste": exemption_body("zero_rated"),
    "301-caracteres": exemption_body("exempt", "x" * 301),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("method", ["POST", "PATCH"])
@pytest.mark.parametrize("invalid", list(INVALID))
async def test_motif_invalide_refuse(main_client, db, facturx_org, invalid, method):
    lines = [{"position": 0, "description": "Ligne 1", "quantity": "1", "unit_price": "1000.00", "vat_rate": "0", "discount_percent": "0"}]
    if method == "POST":
        before = await _call(main_client, facturx_org, "GET", INVOICES, None, 200)
        body = {"client_id": facturx_org["client_id"], "issue_date": "2026-12-12", "lines": lines, **INVALID[invalid]}
        response = await main_client.post(INVOICES, json=body, headers=facturx_org["headers"])
        after = await _call(main_client, facturx_org, "GET", INVOICES, None, 200)
        written = (before["total"], after["total"])
    else:
        invoice_id = await _invoice(main_client, facturx_org, [("1", "1000.00", "0")])
        body = {"notes": "Ne doit pas être enregistrée", **INVALID[invalid]}
        response = await main_client.patch(f"{INVOICES}/{invoice_id}", json=body, headers=facturx_org["headers"])
        invoice = await get_invoice(main_client, facturx_org, invoice_id)
        written = (invoice["notes"], frozen_exemption(invoice))

    unchanged = (0, 0) if method == "POST" else (None, (None, None))
    assert (response.status_code, written) == (422, unchanged)


# ── CA5.5 : motif non modifiable après validation ───────────────────────────


@pytest.mark.asyncio
async def test_motif_non_modifiable_apres_validation(main_client, db, facturx_org):
    invoice_id = await _validated(main_client, facturx_org, R1_LINES)

    response = await main_client.patch(
        f"{INVOICES}/{invoice_id}", json=exemption_body("reverse_charge"), headers=facturx_org["headers"]
    )

    detail = str(response.json().get("detail"))
    assert (response.status_code, detail.startswith("Champs non modifiables après validation : "), "vat_exemption_reason" in detail) == (409, True, True)
