# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Pré-remplissage d'une ligne du marché déjà facturée au-delà de son cumul (règle L6, décision D9 de
docs/usine/remise-ligne-situations/spec.md) : état à la création de S2 de C4, cas C10 et C11, fonction pure."""

from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text

from app.services.executions import _discount_line_key, _prefill_pct
from tests.global_discount_support import call
from tests.progress_discount_support import (  # noqa: F401 (fixtures)
    EXECUTIONS,
    INVOICES,
    expected_line,
    facturx_org,
    from_contract,
    from_quote,
    invoice,
    set_pcts,
    situation_org,
    state,
    stored_lines,
    totals,
    validate,
)
from tests.progress_line_discount_support import (
    MARKETS,
    SCENARIOS,
    create_contract,
    insert_situation,
    market_for,
)

D = Decimal

# C10 : devis seul, une ligne 1 x 45,00 à 20 %, remise de ligne 33,33 % (HT du devis arrondi(30,0015) = 30,00)
C10_MARKET = {
    "lines": [{"description": "Peinture", "quantity": "1", "unit_price": "45.00", "vat_rate": "20",
               "discount_percent": "33.33"}],
    "discount_type": "none",
    "discount_value": "0",
    "remises": [],
}
C10_S1 = {
    "description": "Peinture", "vat_rate": "20", "total_contract": "45.00", "previous_pct": "0",
    "current_pct": "22.22", "cumulative": "10.00", "previously_invoiced": "0.00", "to_invoice": "10.00",
    "vat": "2.00",
}

# C11 : S1 du marché de V2 (M1, remise globale 5 %) insérée comme avant la correction, à 30 %
C11_S1_LINES = [
    {"description": "Charpente", "vat_rate": "20", "total_contract": "6000.00", "previous_pct": "0",
     "current_pct": "30", "cumulative": "1800.00", "previously_invoiced": "0.00", "to_invoice": "1800.00",
     "vat": "360.00"},
    {"description": "Couverture", "vat_rate": "20", "total_contract": "3000.00", "previous_pct": "0",
     "current_pct": "30", "cumulative": "900.00", "previously_invoiced": "0.00", "to_invoice": "900.00",
     "vat": "180.00"},
]
C11_DETAIL = (
    "Ligne 3 : la remise déduite dans cette situation dépasse les travaux facturés ; baissez son pourcentage."
)


async def _validate_and_invoice(main_client, org: dict, exec_id: str) -> str:
    await validate(main_client, org, exec_id)
    [invoice_id] = await invoice(main_client, org, exec_id)
    await call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/validate")
    return invoice_id


def _line(description, contract, previous, pct, cumulative, invoiced, to_invoice, vat) -> tuple:
    """Ligne attendue sous la forme de `stored_lines`, taux 20 %."""
    return expected_line({
        "description": description, "vat_rate": "20", "total_contract": contract, "previous_pct": previous,
        "current_pct": pct, "cumulative": cumulative, "previously_invoiced": invoiced, "to_invoice": to_invoice,
        "vat": vat,
    })


# ── Fonction pure ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("case", "total_contract", "previous_pct", "previously_invoiced", "expected"),
    [
        ("C4 L1, cumul au % précédent sous le déjà facturé", "3000.00", "30", "1800.00", "60.00"),
        ("C4 L2, cumul au % précédent égal au déjà facturé", "3000.00", "30", "900.00", "30"),
        ("C5, déjà facturé au-delà du marché", "3000.00", "60", "3600.00", "60"),
        ("C10, plus petit % au centième, pas le plafond", "30.00", "22.22", "10.00", "33.32"),
        ("montant du marché nul", "0", "50", "10.00", "50"),
        ("ligne Remise, montant du marché négatif", "-300.00", "30", "-90.00", "30"),
        ("ligne ordinaire", "6000.00", "30", "1800.00", "30"),
        ("première situation", "3000.00", "0", "0", "0"),
    ],
)
def test_pourcentage_pre_rempli_regle_l6(case, total_contract, previous_pct, previously_invoiced, expected):
    found = _prefill_pct(D(total_contract), D(previous_pct), D(previously_invoiced))
    assert (case, found) == (case, D(expected))


# ── Par l'API, sur la base ──────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_s2_de_c4_pre_remplie_sans_rien_facturer(main_client, db, situation_org):
    inserted = SCENARIOS["C4"]["inserted"]
    market = await create_contract(main_client, situation_org, "M1")
    s1 = await insert_situation(
        db, situation_org, market, inserted["lines"], inserted["totals"], status="draft", number="SA-REPRISE-0001"
    )
    await _validate_and_invoice(main_client, situation_org, s1)

    s2 = await from_contract(main_client, situation_org, market)

    assert await stored_lines(db, s2) == [
        _line("Charpente", "3000.00", "30", "60", "1800.00", "1800.00", "0.00", "0.00"),
        _line("Couverture", "3000.00", "30", "30", "900.00", "900.00", "0.00", "0.00"),
    ]
    assert await totals(db, "execution_documents", s2) == (D("0.00"), D("0.00"), D("0.00"))


@pytest.mark.asyncio
async def test_plus_petit_pourcentage_au_centieme_par_devis_c10(main_client, db, situation_org, monkeypatch):
    monkeypatch.setitem(MARKETS, "C10", C10_MARKET)
    market = await market_for(main_client, situation_org, "C10", via="quote")
    s1 = await insert_situation(
        db, situation_org, market, [C10_S1], ["10.00", "2.00", "12.00"], status="draft", number="SA-REPRISE-0001"
    )
    s1_invoice = await _validate_and_invoice(main_client, situation_org, s1)

    s2 = await from_quote(main_client, situation_org, market["quote"]["id"])

    assert await stored_lines(db, s2) == [
        _line("Peinture", "30.00", "22.22", "33.32", "10.00", "10.00", "0.00", "0.00")
    ]
    await set_pcts(main_client, situation_org, s2, ["100"], [])
    assert await stored_lines(db, s2) == [
        _line("Peinture", "30.00", "22.22", "100", "30.00", "10.00", "20.00", "4.00")
    ]
    s2_invoice = await _validate_and_invoice(main_client, situation_org, s2)
    first, second = await totals(db, "invoices", s1_invoice), await totals(db, "invoices", s2_invoice)
    assert second == (D("20.00"), D("4.00"), D("24.00"))
    assert first[0] + second[0] == D("30.00")


@pytest.mark.asyncio
async def test_chantier_avec_remise_globale_reste_refuse_c11(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "M1_PCT5")
    s1 = await insert_situation(
        db, situation_org, market, C11_S1_LINES, ["2610.00", "522.00", "3132.00"], status="draft",
        number="SA-REPRISE-0001",
    )
    bpu_id = market["quote"]["id"]
    await db.execute(
        text(
            "INSERT INTO execution_lines (id, execution_document_id, source_line_id, source_quote_id, position, "
            "description, vat_rate, total_contract, previous_pct, current_pct, cumulative_amount, "
            "previously_invoiced, line_invoice_amount, total_ht, total_vat) "
            "VALUES (:id, :eid, :slid, :qid, 2, 'Remise', 20, -300.00, 0, 30, -90.00, 0, -90.00, -90.00, -18.00)"
        ),
        {"id": str(uuid4()), "eid": s1, "slid": _discount_line_key(bpu_id, D("20")), "qid": bpu_id},
    )
    await db.commit()
    await _validate_and_invoice(main_client, situation_org, s1)
    before = await state(db, s1)

    response = await main_client.post(
        f"{EXECUTIONS}/from-contract/{market['contract_id']}", json={"exec_type": "progress"},
        headers=situation_org["headers"],
    )

    assert (response.status_code, response.json().get("detail")) == (422, C11_DETAIL)
    assert await state(db, s1) == before
