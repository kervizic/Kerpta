# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""PDF et Factur-X des factures issues de situations d'un marché remisé en pourcentage
(docs/usine/remise-pourcentage-situations/spec.md, CA0.1, CA5.1 à CA5.3) : XML extrait du PDF réel rendu par
la route HTTP, passé au validateur EN 16931."""

from decimal import Decimal

import pytest

from tests.facturx_support import assert_valid, produce, read_document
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
from tests.progress_percent_support import SCENARIOS, create_contract
from tests.test_progress_discount_facturx import _views

E2_S1 = SCENARIOS["E2"]["steps"][0]


@pytest.mark.asyncio
async def test_facture_de_la_premiere_situation_de_e2_valide_au_validateur(
    main_client, db, situation_org, tmp_path, monkeypatch
):
    # CA0.1 (garde) : facture saisie directement avec les six lignes de S1 de E2, dont trois à quantité -1
    lines = [
        {"position": i, "description": line["description"], "quantity": str(quantity), "unit_price": str(price),
         "vat_rate": line["vat_rate"]}
        for i, (line, (quantity, price, *_)) in enumerate(zip(E2_S1["lines"], expected_invoice_amounts(E2_S1), strict=True))
    ]
    body = {"client_id": situation_org["client_id"], "issue_date": "2026-12-16", "lines": lines}
    invoice_id = (await call(main_client, situation_org, "POST", INVOICES, body, 201))["id"]
    await call(main_client, situation_org, "POST", f"{INVOICES}/{invoice_id}/validate")

    _, xml, _ = await produce(main_client, situation_org, INVOICES, invoice_id, monkeypatch)

    assert [line[1:] for line in await invoice_lines(db, invoice_id)] == expected_invoice_amounts(E2_S1)
    assert await totals(db, "invoices", invoice_id) == dec(E2_S1["totals"])
    assert (await rates(db, "invoices", invoice_id))[Decimal("5.5")] == (Decimal("285.00"), Decimal("15.67"))
    assert_valid(xml, tmp_path)


@pytest.mark.asyncio
@pytest.mark.parametrize("scenario_id", ["E1", "E2"])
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
        assert_valid(xml, tmp_path)


@pytest.mark.asyncio
async def test_premiere_situation_de_e2_identique_en_base_dans_le_pdf_et_le_factur_x(main_client, db, situation_org, monkeypatch):
    # CA5.3 (l'écran : progressPercentDiscount.test.ts, mêmes valeurs du fichier de cas)
    market = await create_contract(main_client, situation_org, "E2")
    [s1] = await run_steps(main_client, situation_org, market, [E2_S1])

    page, xml, _ = await produce(main_client, situation_org, INVOICES, s1["invoice_id"], monkeypatch)

    stored = await totals(db, "invoices", s1["invoice_id"])
    wanted_rates = expected_rates(E2_S1)
    assert stored == dec(E2_S1["totals"])
    assert await rates(db, "execution_documents", s1["exec_id"]) == wanted_rates
    assert await rates(db, "invoices", s1["invoice_id"]) == wanted_rates
    assert totals_rows(page) == plain_rows({"rates": {rate: (*values, None) for rate, values in wanted_rates.items()}}, stored)
    document = read_document(xml)
    s = document["summation"]
    assert (s["TaxBasisTotalAmount"], s["TaxTotalAmount"], s["GrandTotalAmount"]) == stored
    assert {rate: (base, vat) for rate, base, vat, *_ in document["taxes"]} == wanted_rates
