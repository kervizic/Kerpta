# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""PDF et Factur-X des factures issues de situations à lignes Remise (docs/usine/remise-situations/spec.md,
CA5.1 à CA5.5) : XML extrait du PDF réel rendu par la route HTTP, passé au validateur EN 16931."""

from decimal import Decimal

import pytest
from lxml import etree
from lxml import html as lxml_html

from tests.facturx_support import XML_NS, assert_valid, produce, read_document
from tests.global_discount_support import call, plain_rows, totals_rows
from tests.progress_discount_support import (  # noqa: F401 (fixtures)
    INVOICES,
    SCENARIOS,
    create_contract,
    dec,
    facturx_org,
    invoice_lines,
    run_steps,
    situation_org,
    totals,
)

D = Decimal


def _xml_lines(xml: bytes) -> list[tuple]:
    """(BT-153, BT-129, BT-146, BT-131, BT-151, BT-152) de chaque ligne."""
    tax = "ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/"
    paths = (
        "ram:SpecifiedLineTradeDelivery/ram:BilledQuantity",
        "ram:SpecifiedLineTradeAgreement/ram:NetPriceProductTradePrice/ram:ChargeAmount",
        "ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeSettlementLineMonetarySummation/ram:LineTotalAmount",
    )
    return [
        (
            item.find("ram:SpecifiedTradeProduct/ram:Name", XML_NS).text,
            *(D(item.find(path, XML_NS).text) for path in paths),
            item.find(tax + "ram:CategoryCode", XML_NS).text,
            D(item.find(tax + "ram:RateApplicablePercent", XML_NS).text),
        )
        for item in etree.fromstring(xml).iterfind(".//ram:IncludedSupplyChainTradeLineItem", XML_NS)
    ]


def _views(xml: bytes, step: dict, stored: tuple) -> tuple[dict, dict]:
    """CA5.2 : (lu, attendu), montants recalculés depuis le XML lui-même."""
    doc, lines = read_document(xml), _xml_lines(xml)
    s = doc["summation"]
    by_rate: dict = {}
    for _, _, _, amount, _, rate in lines:
        by_rate[rate] = by_rate.get(rate, D("0")) + amount
    subtotal, vat, ttc = stored
    actual = {
        "lignes Remise (BT-129, BT-146, BT-131, BT-151, BT-152)": [line[1:] for line in lines if line[0].startswith("Remise")],
        "BT-106": s.get("LineTotalAmount"),
        "somme des BT-131": sum((line[3] for line in lines), D("0")),
        "BT-109": s.get("TaxBasisTotalAmount"),
        "BT-116 par taux": {rate: base for rate, base, *_ in doc["taxes"]},
        "BT-110": s.get("TaxTotalAmount"),
        "BT-112": s.get("GrandTotalAmount"),
        "BG-20": doc["allowances"],
    }
    wanted = {
        "lignes Remise (BT-129, BT-146, BT-131, BT-151, BT-152)": [
            (D("-1"), -D(line["to_invoice"]), D(line["to_invoice"]), "S", D(line["vat_rate"]))
            for line in step["lines"]
            if line["is_discount"] and D(line["to_invoice"]) != 0
        ],
        "BT-106": subtotal,
        "somme des BT-131": subtotal,
        "BT-109": subtotal,
        "BT-116 par taux": by_rate,
        "BT-110": vat,
        "BT-112": ttc,
        "BG-20": [],
    }
    return actual, wanted


@pytest.mark.asyncio
@pytest.mark.parametrize("scenario_id", ["E1", "E2"])
async def test_factures_des_situations_valides_au_validateur(main_client, db, situation_org, tmp_path, monkeypatch, scenario_id):
    # CA5.1, CA5.2
    scenario = SCENARIOS[scenario_id]
    market = await create_contract(main_client, situation_org, scenario["market"])

    done = await run_steps(main_client, situation_org, market, scenario["steps"])

    for k, (step, ids) in enumerate(zip(scenario["steps"], done, strict=True), start=1):
        _, xml, _ = await produce(main_client, situation_org, INVOICES, ids["invoice_id"], monkeypatch)
        actual, wanted = _views(xml, step, await totals(db, "invoices", ids["invoice_id"]))
        assert (k, actual) == (k, wanted)
        assert (k, dec(step["totals"])) == (k, await totals(db, "invoices", ids["invoice_id"]))
        assert_valid(xml, tmp_path)


def _row_texts(page: str) -> list[list[str]]:
    rows = lxml_html.fromstring(page).xpath('//table[contains(concat(" ", @class, " "), " lines-table ")]/tbody/tr')
    return [[" ".join(cell.text_content().split()) for cell in row.xpath("./td")] for row in rows]


@pytest.mark.asyncio
async def test_pdf_de_la_deuxieme_situation_de_e2(main_client, db, situation_org, monkeypatch):
    # CA5.3
    step = SCENARIOS["E2"]["steps"][1]
    market = await create_contract(main_client, situation_org, "E2")
    [_, s2] = await run_steps(main_client, situation_org, market, SCENARIOS["E2"]["steps"][:2])

    page, xml, _ = await produce(main_client, situation_org, INVOICES, s2["invoice_id"], monkeypatch)

    found = [cells for cells in _row_texts(page) if "Remise TVA 20 % (30.00% -> 70.00%)" in cells]
    assert len(found) == 1, _row_texts(page)
    remise = found[0]
    assert "116,66 €" in remise and "-116,66 €" in remise, remise
    assert any(cell.replace(",", ".").rstrip("0").rstrip(".") == "-1" for cell in remise), remise
    stored = await totals(db, "invoices", s2["invoice_id"])
    rates = {D(rate): (D(base), D(vat), None) for rate, (base, vat) in step["rates"].items()}
    assert stored == dec(step["totals"])
    assert totals_rows(page) == plain_rows({"rates": rates}, stored)
    s = read_document(xml)["summation"]
    assert (s["TaxBasisTotalAmount"], s["TaxTotalAmount"], s["GrandTotalAmount"]) == dec(step["totals"])
    assert {rate: (base, vat) for rate, base, vat, *_ in read_document(xml)["taxes"]} == {
        rate: (base, vat) for rate, (base, vat, _) in rates.items()
    }


@pytest.mark.asyncio
async def test_avoir_de_la_premiere_facture_de_e2(main_client, db, situation_org, tmp_path, monkeypatch):
    # CA5.4
    market = await create_contract(main_client, situation_org, "E2")
    [s1] = await run_steps(main_client, situation_org, market, SCENARIOS["E2"]["steps"][:1])

    credit_id = (await call(main_client, situation_org, "POST", f"{INVOICES}/{s1['invoice_id']}/credit-note"))["id"]
    await call(main_client, situation_org, "POST", f"{INVOICES}/{credit_id}/validate")

    invoice_totals, credit_totals = await totals(db, "invoices", s1["invoice_id"]), await totals(db, "invoices", credit_id)
    assert credit_totals == tuple(-amount for amount in invoice_totals)
    assert [line[1:] for line in await invoice_lines(db, credit_id)] == [
        (-quantity, price, rate, -ht, -vat) for _, quantity, price, rate, ht, vat in await invoice_lines(db, s1["invoice_id"])
    ]
    _, xml, _ = await produce(main_client, situation_org, INVOICES, credit_id, monkeypatch)
    remises = [line[1:3] for line in _xml_lines(xml) if line[0].startswith("Remise")]
    assert remises == [(D("-1"), D("87.50")), (D("-1"), D("50.00")), (D("-1"), D("12.50"))]
    assert_valid(xml, tmp_path)


@pytest.mark.asyncio
async def test_facture_negative_de_la_situation_qui_termine_le_marche(main_client, db, situation_org, tmp_path, monkeypatch):
    # CA5.5 (C10) : un refus du validateur arrête le sujet (question 2), sans contourner
    scenario = SCENARIOS["C10"]
    market = await create_contract(main_client, situation_org, "E1")
    [_, s2] = await run_steps(main_client, situation_org, market, scenario["steps"])

    _, xml, _ = await produce(main_client, situation_org, INVOICES, s2["invoice_id"], monkeypatch)

    assert await totals(db, "invoices", s2["invoice_id"]) == dec(scenario["steps"][1]["totals"])
    assert_valid(xml, tmp_path)
