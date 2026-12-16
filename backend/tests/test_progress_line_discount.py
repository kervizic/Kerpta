# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Remises de ligne d'un marché facturé par situations : montant du marché remisé, cumul, refus d'une remise
de ligne sur une ligne du marché, isolation, documents figés (docs/usine/remise-ligne-situations/spec.md,
CA1.1, CA2, CA3, CA6)."""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from tests.global_discount_support import call, rows
from tests.progress_discount_support import (  # noqa: F401 (fixtures)
    EXECUTIONS,
    INVOICES,
    dec,
    detail_lines,
    expected_invoice_amounts,
    expected_lines,
    expected_rates,
    facturx_org,
    from_contract,
    invoice,
    invoice_lines,
    lines_body,
    new_situation,
    patch_lines,
    rates,
    run_steps,
    set_pcts,
    situation_org,
    state,
    stored_lines,
    totals,
    validate,
)
from tests.progress_line_discount_support import (
    CASES,
    MARKET_LINE_DISCOUNT,
    SCENARIOS,
    add_avenant,
    create_contract,
    create_quote,
    insert_situation,
    market_for,
)
from tests.test_progress_discount import _other_organization, _snapshot

D = Decimal
C4 = SCENARIOS["C4"]


async def _validated_invoice(main_client, org: dict, exec_id: str) -> str:
    """Situation validée, facturée en global, facture validée."""
    await validate(main_client, org, exec_id)
    [invoice_id] = await invoice(main_client, org, exec_id)
    await call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/validate")
    return invoice_id


async def _inserted_before_fix(main_client, org: dict, market: dict, inserted: dict) -> tuple[str, str]:
    """S1 insérée avec les montants du marché d'avant la correction, validée puis facturée."""
    s1 = await insert_situation(
        org["db"], org, market, inserted["lines"], inserted["totals"], status="draft", number="SA-REPRISE-0001"
    )
    return s1, await _validated_invoice(main_client, org, s1)


# ── CA1.1 a : preuve du défaut ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_premiere_situation_de_v1_facture_les_lignes_a_leur_prix_remise(main_client, db, situation_org):
    step = SCENARIOS["V1"]["steps"][0]
    market = await create_contract(main_client, situation_org, "M1")
    situation = await from_contract(main_client, situation_org, market)

    await set_pcts(main_client, situation_org, situation, step["pcts"], step["remise_pcts"])

    # Aujourd'hui : montants du marché 6 000,00 et 3 000,00, S1 HT 2 700,00
    assert await totals(db, "execution_documents", situation) == dec(step["totals"])
    assert await stored_lines(db, situation) == expected_lines(step)


# ── CA1.1 b à d, CA2.1, CA2.2, C1, C2 : parcours complets ──────────────────

PARCOURS = [("V1", "contract"), ("V2", "contract"), ("V3", "contract"), ("V4", "contract"), ("V5", "contract"),
            ("V6", "contract"), ("V2", "quote"), ("V5", "quote"), ("C1", "quote"), ("C2", "contract")]


@pytest.mark.asyncio
@pytest.mark.parametrize("scenario_id, via", PARCOURS, ids=[f"{s}-{v}" for s, v in PARCOURS])
async def test_parcours_de_situations_au_centime(main_client, db, situation_org, scenario_id, via):
    scenario = SCENARIOS[scenario_id]
    market = await market_for(main_client, situation_org, scenario["market"], via)

    done = await run_steps(main_client, situation_org, market, scenario["steps"])

    invoiced = [D("0")] * 3
    for k, (step, ids) in enumerate(zip(scenario["steps"], done, strict=True), start=1):
        situation, invoice_id = ids["exec_id"], ids["invoice_id"]
        assert (k, await totals(db, "execution_documents", situation)) == (k, dec(step["totals"]))
        assert (k, await totals(db, "invoices", invoice_id)) == (k, dec(step["totals"]))
        assert (k, await stored_lines(db, situation)) == (k, expected_lines(step))
        assert (k, await rates(db, "execution_documents", situation)) == (k, expected_rates(step))
        assert (k, await rates(db, "invoices", invoice_id)) == (k, expected_rates(step))
        lines = await invoice_lines(db, invoice_id)
        assert (k, [line[1:] for line in lines]) == (k, expected_invoice_amounts(step))
        invoiced = [a + b for a, b in zip(invoiced, await totals(db, "invoices", invoice_id))]
    assert invoiced == list(dec(scenario["sum"]))
    [(quote_ht,)] = await rows(db, "SELECT subtotal_ht FROM quotes WHERE id = :id", {"id": market["quote"]["id"]})
    assert invoiced[0] == quote_ht


@pytest.mark.asyncio
async def test_total_facture_du_contrat_apres_chaque_situation_de_v2(main_client, db, situation_org):
    # CA2.3
    market = await create_contract(main_client, situation_org, "M1_PCT5")
    found = []
    for step in SCENARIOS["V2"]["steps"]:
        await run_steps(main_client, situation_org, market, [step])
        found += await rows(
            db, "SELECT total_invoiced, total_budget FROM contracts WHERE id = :id", {"id": market["contract_id"]}
        )

    assert found == [(D("1710.00"), D("5700.00")), (D("3990.00"), D("5700.00")), (D("5700.00"), D("5700.00"))]


@pytest.mark.asyncio
async def test_aucune_remise_de_ligne_sur_la_situation_ni_sur_la_facture(main_client, db, situation_org):
    # CA2.4
    market = await create_contract(main_client, situation_org, "M1_PCT5")

    [s1] = await run_steps(main_client, situation_org, market, SCENARIOS["V2"]["steps"][:1])

    assert await rows(
        db, "SELECT description, discount_percent FROM execution_lines WHERE execution_document_id = :id ORDER BY position",
        {"id": s1["exec_id"]},
    ) == [("Charpente", D("0")), ("Couverture", D("0")), ("Remise", D("0"))]
    assert await rows(
        db, "SELECT quantity, discount_percent FROM invoice_lines WHERE invoice_id = :id ORDER BY position",
        {"id": s1["invoice_id"]},
    ) == [(D("1"), D("0")), (D("1"), D("0")), (D("-1"), D("0"))]


# ── CA3.1 : cas limites C3 à C8 ─────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["modification", "création"])
async def test_remise_de_ligne_sur_une_ligne_du_marche_refusee_c3(main_client, db, situation_org, case):
    market = await create_contract(main_client, situation_org, "M1")
    draft = await from_contract(main_client, situation_org, market)
    body = lines_body(await detail_lines(main_client, situation_org, draft), ["30", "30"], [])
    body[0]["discount_percent"] = "50"
    before = await state(db, draft)

    if case == "modification":
        response = await patch_lines(main_client, situation_org, draft, body)
    else:
        created = {"exec_type": "progress", "client_id": situation_org["client_id"],
                   "source_quote_id": market["quote"]["id"], "contract_id": market["contract_id"], "lines": body}
        response = await main_client.post(EXECUTIONS, json=created, headers=situation_org["headers"])

    assert (response.status_code, response.json().get("detail")) == (422, MARKET_LINE_DISCOUNT.format(n=1))
    assert await state(db, draft) == before


@pytest.mark.asyncio
async def test_ligne_ajoutee_a_la_main_garde_sa_remise_de_ligne_c3(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "M1")
    draft = await from_contract(main_client, situation_org, market)
    body = lines_body(await detail_lines(main_client, situation_org, draft), ["30", "30"], [])
    body.append({"position": 2, "description": "Travaux supplémentaires", "vat_rate": "20", "total_contract": "1000.00",
                 "current_pct": "50", "discount_percent": "10"})

    response = await patch_lines(main_client, situation_org, draft, body)

    assert response.status_code == 200, response.text
    assert await rows(
        db,
        "SELECT discount_percent, line_invoice_amount, total_ht FROM execution_lines "
        "WHERE execution_document_id = :id AND description = 'Travaux supplémentaires'",
        {"id": draft},
    ) == [(D("10"), D("500.00"), D("450.00"))]


@pytest.mark.asyncio
async def test_chantier_commence_avant_la_correction_c4(main_client, db, situation_org):
    inserted = C4["inserted"]
    market = await create_contract(main_client, situation_org, "M1")
    _, s1_invoice = await _inserted_before_fix(main_client, situation_org, market, inserted)

    done = await run_steps(main_client, situation_org, market, C4["steps"])

    invoiced = list(await totals(db, "invoices", s1_invoice))
    assert invoiced == list(dec(inserted["totals"]))
    for k, (step, ids) in enumerate(zip(C4["steps"], done, strict=True), start=2):
        assert (k, await totals(db, "invoices", ids["invoice_id"])) == (k, dec(step["totals"]))
        assert (k, await stored_lines(db, ids["exec_id"])) == (k, expected_lines(step))
        invoiced = [a + b for a, b in zip(invoiced, await totals(db, "invoices", ids["invoice_id"]))]
    assert invoiced == list(dec(C4["sum"]))


@pytest.mark.asyncio
async def test_chantier_deja_surfacture_refuse_c5(main_client, db, situation_org):
    c5 = CASES["c5"]
    market = await create_contract(main_client, situation_org, "M1")
    s1, _ = await _inserted_before_fix(main_client, situation_org, market, c5["inserted"])
    before = await state(db, s1)

    response = await main_client.post(
        f"{EXECUTIONS}/from-contract/{market['contract_id']}", json={"exec_type": "progress"},
        headers=situation_org["headers"],
    )

    assert (response.status_code, response.json().get("detail")) == (422, c5["detail"])
    assert await state(db, s1) == before


@pytest.mark.asyncio
async def test_pourcentage_par_defaut_de_la_remise_pondere_par_les_montants_remises_c6(main_client, db, situation_org):
    [step] = SCENARIOS["C6"]["steps"]
    market = await create_contract(main_client, situation_org, "M1_PCT5")
    situation = await from_contract(main_client, situation_org, market)

    await set_pcts(main_client, situation_org, situation, step["pcts"], step["remise_pcts"])

    # Aujourd'hui : défaut 66,67, pondéré par 6 000,00 et 3 000,00
    assert await stored_lines(db, situation) == expected_lines(step)
    assert await totals(db, "execution_documents", situation) == dec(step["totals"])


@pytest.mark.asyncio
async def test_avenant_a_remise_de_ligne_facture_par_origine_c7(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "M1")
    await add_avenant(main_client, situation_org, market, "AV_C7")
    situation = await from_contract(main_client, situation_org, market)
    await set_pcts(main_client, situation_org, situation, ["50", "50", "50"], [])
    await validate(main_client, situation_org, situation)

    invoice_ids = await invoice(main_client, situation_org, situation, "by_origin")

    found = sorted([(await totals(db, "invoices", i))[:2] for i in invoice_ids])
    assert found == [(D("750.00"), D("150.00")), (D("3000.00"), D("600.00"))]


@pytest.mark.asyncio
async def test_brouillon_enregistre_avant_la_correction_garde_son_montant_c8(main_client, db, situation_org):
    # CA6.2 : ni lecture, ni situation suivante, ni refus, ni enregistrement des lignes relues ne le corrigent
    inserted = C4["inserted"]
    market = await create_contract(main_client, situation_org, "M1")
    draft = await insert_situation(
        db, situation_org, market, inserted["lines"], inserted["totals"], status="draft", number="SA-REPRISE-0001"
    )
    before = await state(db, draft)
    assert before[2] == expected_lines(inserted)

    lines = await detail_lines(main_client, situation_org, draft)
    following = await main_client.post(
        f"{EXECUTIONS}/from-contract/{market['contract_id']}", json={"exec_type": "progress"},
        headers=situation_org["headers"],
    )
    above = await patch_lines(main_client, situation_org, draft, lines_body(lines, ["101", "30"], []))
    assert (following.status_code, above.status_code) == (409, 422)
    assert await state(db, draft) == before

    response = await patch_lines(main_client, situation_org, draft, lines_body(lines, inserted["pcts"], []))

    assert response.status_code == 200, response.text
    assert await state(db, draft) == before


# ── CA3.2 : acceptation du devis en situation ───────────────────────────────


@pytest.mark.asyncio
async def test_acceptation_du_devis_de_v2_en_situation(main_client, db, situation_org):
    from app.services.quotes import accept_quote

    quote = await create_quote(main_client, situation_org, "M1_PCT5")
    await db.execute(text("UPDATE quotes SET status = 'sent', accepted_at = NULL WHERE id = :id"), {"id": quote["id"]})
    await db.commit()

    try:
        await accept_quote(UUID(situation_org["org_id"]), quote["id"], db, exec_type="progress")
    except HTTPException as refused:
        await db.rollback()
        pytest.fail(f"acceptation refusée : {refused.status_code} {refused.detail}")

    [(situation,)] = await rows(
        db, "SELECT id::text FROM execution_documents WHERE exec_type = 'progress' AND source_quote_id = :id",
        {"id": quote["id"]},
    )
    assert [line[:3] for line in await stored_lines(db, situation)] == [
        ("Charpente", D("20"), D("3000.00")), ("Couverture", D("20"), D("3000.00")), ("Remise", D("20"), D("-300.00"))
    ]


# ── CA3.3 : isolation ───────────────────────────────────────────────────────


async def _other_quote_line(db, market: dict) -> str:
    """Avenant accepté d'une autre organisation rattaché au contrat du marché, une ligne remisée de 25 %."""
    other_org, other_client = await _other_organization(db)
    other_quote, other_line = str(uuid4()), str(uuid4())
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, document_type, status, issue_date, contract_id, "
            "is_avenant, discount_type, discount_value) "
            "VALUES (:id, :oid, :cid, 'DV-AUTRE-0001', 'devis', 'accepted', CURRENT_DATE, :ctid, true, 'none', 0)"
        ),
        {"id": other_quote, "oid": other_org, "cid": other_client, "ctid": market["contract_id"]},
    )
    await db.execute(
        text(
            "INSERT INTO quote_lines (id, quote_id, position, description, quantity, unit_price, vat_rate, "
            "discount_percent, total_ht, total_vat) VALUES (:id, :qid, 0, 'Autre', 1, 2000.00, 20, 25, 1500.00, 300.00)"
        ),
        {"id": other_line, "qid": other_quote},
    )
    await db.commit()
    return other_line


@pytest.mark.asyncio
async def test_ligne_remisee_d_un_avenant_d_une_autre_organisation_jamais_lue(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "M1")
    await _other_quote_line(db, market)

    situation = await from_contract(main_client, situation_org, market)

    own = await rows(
        db, "SELECT id::text FROM quote_lines WHERE quote_id = :qid ORDER BY position", {"qid": market["quote"]["id"]}
    )
    found = await detail_lines(main_client, situation_org, situation)
    assert [(line["description"], line["source_line_id"]) for line in found] == [
        ("Charpente", own[0][0]), ("Couverture", own[1][0])
    ]


@pytest.mark.asyncio
async def test_ligne_d_un_devis_d_une_autre_organisation_garde_sa_remise_de_ligne(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "M1")
    other_line = await _other_quote_line(db, market)
    draft = await from_contract(main_client, situation_org, market)
    body = lines_body(await detail_lines(main_client, situation_org, draft), ["30", "30"], [])
    body.append({"position": 2, "description": "Ligne venue d'ailleurs", "vat_rate": "20", "total_contract": "1000.00",
                 "current_pct": "50", "discount_percent": "10", "source_line_id": other_line})

    response = await patch_lines(main_client, situation_org, draft, body)

    assert response.status_code == 200, response.text
    assert await rows(
        db,
        "SELECT discount_percent, total_ht FROM execution_lines "
        "WHERE execution_document_id = :id AND description = :description",
        {"id": draft, "description": "Ligne venue d'ailleurs"},
    ) == [(D("10"), D("450.00"))]


# ── CA6 : documents figés ───────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_premiere_situation_de_v6_et_sa_facture_figees_pendant_les_suivantes(main_client, db, situation_org):
    # CA6.1
    steps = SCENARIOS["V6"]["steps"]
    market = await create_contract(main_client, situation_org, "M3_FIX500")
    [s1] = await run_steps(main_client, situation_org, market, steps[:1])
    frozen = await _snapshot(db, s1["exec_id"], s1["invoice_id"])

    s2 = await new_situation(main_client, situation_org, market)
    await set_pcts(main_client, situation_org, s2, ["50", "50", "50"], [None, None, None])
    await set_pcts(main_client, situation_org, s2, steps[1]["pcts"], steps[1]["remise_pcts"])
    await validate(main_client, situation_org, s2)
    await invoice(main_client, situation_org, s2)
    await run_steps(main_client, situation_org, market, steps[2:])

    assert await _snapshot(db, s1["exec_id"], s1["invoice_id"]) == frozen
    assert frozen[1] == expected_lines(steps[0])


@pytest.mark.asyncio
async def test_situation_d_avant_la_correction_et_sa_facture_figees_c4(main_client, db, situation_org, monkeypatch):
    # CA6.2 : lectures, PDF, tentative refusée, situations suivantes
    from tests.facturx_support import produce

    market = await create_contract(main_client, situation_org, "M1")
    s1, s1_invoice = await _inserted_before_fix(main_client, situation_org, market, C4["inserted"])
    before = await _snapshot(db, s1, s1_invoice)

    await call(main_client, situation_org, "GET", f"{EXECUTIONS}/{s1}")
    await call(main_client, situation_org, "GET", f"{INVOICES}/{s1_invoice}")
    await produce(main_client, situation_org, INVOICES, s1_invoice, monkeypatch)
    refused = await patch_lines(
        main_client, situation_org, s1, lines_body(await detail_lines(main_client, situation_org, s1), ["30", "30"], [])
    )
    await run_steps(main_client, situation_org, market, C4["steps"])

    assert refused.status_code == 409, refused.text
    assert await _snapshot(db, s1, s1_invoice) == before
    assert before[1] == expected_lines(C4["inserted"])
