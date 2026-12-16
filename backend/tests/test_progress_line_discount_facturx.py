# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""PDF et Factur-X des factures issues de situations d'un marché à remises de ligne
(docs/usine/remise-ligne-situations/spec.md, CA5.1 à CA5.3) : XML extrait du PDF réel rendu par la route HTTP,
passé au validateur EN 16931."""

from decimal import Decimal

import pytest
from lxml import etree

from tests.facturx_support import XML_NS, assert_valid, produce, read_document
from tests.global_discount_support import call, plain_rows, totals_rows
from tests.progress_discount_support import (  # noqa: F401 (fixtures)
    INVOICES,
    dec,
    expected_invoice_amounts,
    expected_rates,
    facturx_org,
    invoice_lines,
    rates,
    run_steps,
    situation_org,
    totals,
)
from tests.progress_line_discount_support import SCENARIOS, create_contract
from tests.test_progress_discount_facturx import _views, _xml_lines

D = Decimal
V6_S2 = SCENARIOS["V6"]["steps"][1]


@pytest.mark.asyncio
async def test_facture_de_la_deuxieme_situation_de_v6_valide_au_validateur(
    main_client, db, situation_org, tmp_path, monkeypatch
):
    # Garde (CA5.1) : facture saisie directement avec les six lignes de S2 de V6, Remise à quantité -1
    lines = [
        {"position": i, "description": line["description"], "quantity": str(quantity), "unit_price": str(price),
         "vat_rate": line["vat_rate"]}
        for i, (line, (quantity, price, *_)) in enumerate(zip(V6_S2["lines"], expected_invoice_amounts(V6_S2), strict=True))
    ]
    body = {"client_id": situation_org["client_id"], "issue_date": "2026-12-16", "lines": lines}
    invoice_id = (await call(main_client, situation_org, "POST", INVOICES, body, 201))["id"]
    await call(main_client, situation_org, "POST", f"{INVOICES}/{invoice_id}/validate")

    _, xml, _ = await produce(main_client, situation_org, INVOICES, invoice_id, monkeypatch)

    assert [line[1:] for line in await invoice_lines(db, invoice_id)] == expected_invoice_amounts(V6_S2)
    assert await totals(db, "invoices", invoice_id) == dec(V6_S2["totals"])
    assert (await rates(db, "invoices", invoice_id))[D("10")] == (D("1113.05"), D("111.30"))
    assert_valid(xml, tmp_path)


def _market_lines(xml: bytes) -> tuple[list[tuple], list, list]:
    """(BT-129, BT-146, BT-131) des lignes du marché ; prix bruts (BT-148, BT-147) et remises de ligne (BG-27)."""
    root = etree.fromstring(xml)
    item = ".//ram:IncludedSupplyChainTradeLineItem"
    return (
        [line[1:4] for line in _xml_lines(xml) if not line[0].startswith("Remise")],
        root.findall(f"{item}//ram:GrossPriceProductTradePrice", XML_NS),
        root.findall(f"{item}//ram:SpecifiedTradeAllowanceCharge", XML_NS),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("scenario_id", ["V1", "V2", "V3", "V4", "V5", "V6"])
async def test_factures_des_situations_valides_au_validateur(main_client, db, situation_org, tmp_path, monkeypatch, scenario_id):
    # CA5.1, CA5.2
    scenario = SCENARIOS[scenario_id]
    market = await create_contract(main_client, situation_org, scenario["market"])

    done = await run_steps(main_client, situation_org, market, scenario["steps"])

    for k, (step, ids) in enumerate(zip(scenario["steps"], done, strict=True), start=1):
        assert (k, await totals(db, "invoices", ids["invoice_id"])) == (k, dec(step["totals"]))
        _, xml, _ = await produce(main_client, situation_org, INVOICES, ids["invoice_id"], monkeypatch)
        actual, wanted = _views(xml, step, await totals(db, "invoices", ids["invoice_id"]))
        assert (k, actual) == (k, wanted)
        xml_rates = {rate: (base, vat) for rate, base, vat, *_ in read_document(xml)["taxes"]}
        assert (k, xml_rates) == (k, await rates(db, "invoices", ids["invoice_id"])) == (k, expected_rates(step))
        market_lines = [(D("1"), D(line["to_invoice"]), D(line["to_invoice"])) for line in step["lines"] if not line["is_discount"]]
        assert (k, _market_lines(xml)) == (k, (market_lines, [], []))
        assert_valid(xml, tmp_path)


@pytest.mark.asyncio
async def test_deuxieme_situation_de_v6_identique_en_base_dans_le_pdf_et_le_factur_x(main_client, db, situation_org, monkeypatch):
    # CA5.3 (l'écran : progressLineDiscount.test.ts, mêmes valeurs du fichier de cas)
    market = await create_contract(main_client, situation_org, "M3_FIX500")
    [_, s2] = await run_steps(main_client, situation_org, market, SCENARIOS["V6"]["steps"][:2])

    page, xml, _ = await produce(main_client, situation_org, INVOICES, s2["invoice_id"], monkeypatch)

    stored = await totals(db, "invoices", s2["invoice_id"])
    wanted_rates = expected_rates(V6_S2)
    assert stored == dec(V6_S2["totals"])
    assert await rates(db, "execution_documents", s2["exec_id"]) == wanted_rates
    assert await rates(db, "invoices", s2["invoice_id"]) == wanted_rates
    assert totals_rows(page) == plain_rows({"rates": {rate: (*values, None) for rate, values in wanted_rates.items()}}, stored)
    document = read_document(xml)
    s = document["summation"]
    assert (s["TaxBasisTotalAmount"], s["TaxTotalAmount"], s["GrandTotalAmount"]) == stored
    assert {rate: (base, vat) for rate, base, vat, *_ in document["taxes"]} == wanted_rates
