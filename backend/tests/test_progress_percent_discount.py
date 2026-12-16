# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Remise en pourcentage d'un marché facturé par situations : lignes Remise, cumul, refus de la double
remise, isolation, documents figés (docs/usine/remise-pourcentage-situations/spec.md, CA1.1, CA2, CA3, CA6)."""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from tests.global_discount_support import call, rows
from tests.progress_discount_support import (  # noqa: F401 (fixtures)
    EXECUTIONS,
    INVOICES,
    REFUSALS,
    dec,
    detail_lines,
    expected_invoice_amounts,
    expected_line,
    expected_lines,
    expected_rates,
    facturx_org,
    from_contract,
    from_quote,
    invoice,
    invoice_lines,
    is_discount,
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
from tests.progress_percent_support import (
    CASES,
    PERCENT_IN_LINES,
    SCENARIOS,
    add_avenant,
    create_contract,
    create_quote,
    discounts,
    insert_situation,
    market_for,
)
from tests.test_progress_discount import _other_organization, _snapshot

D = Decimal
E1 = SCENARIOS["E1"]["steps"]
NO_DISCOUNT = ("none", D("0"))


async def _remises(db, exec_id: str) -> list[tuple]:
    """(libellé, taux, montant du marché) des lignes Remise enregistrées."""
    return [(line[0], line[1], line[2]) for line in await stored_lines(db, exec_id) if line[0].startswith("Remise")]


# ── CA1.1 a et b : preuve du défaut ─────────────────────────────────────────


@pytest.mark.asyncio
async def test_e1_depuis_le_contrat_facture_l_avancement_remise(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "E1")
    situation = await from_contract(main_client, situation_org, market)

    await set_pcts(main_client, situation_org, situation, ["30"], [None])

    # Aujourd'hui : 3 000,00 / 600,00 / 3 600,00, remise du BPU perdue
    assert await totals(db, "execution_documents", situation) == dec(E1[0]["totals"])
    assert await stored_lines(db, situation) == expected_lines(E1[0])


@pytest.mark.asyncio
async def test_e1_depuis_le_devis_porte_une_ligne_remise_et_aucune_remise_de_document(main_client, db, situation_org):
    quote = await create_quote(main_client, situation_org, "E1")
    situation = await from_quote(main_client, situation_org, quote["id"])

    await set_pcts(main_client, situation_org, situation, ["30"], [None])

    # Aujourd'hui : remise de document « percent 5 » recopiée, aucune ligne Remise
    assert await discounts(db, "execution_documents", situation) == NO_DISCOUNT
    assert await stored_lines(db, situation) == expected_lines(E1[0])


# ── CA1.1 c et d, CA2.1 à CA2.3, C1, C2 : parcours complets ────────────────

PARCOURS = [("E1", "contract"), ("E1", "quote"), ("E2", "contract"), ("C1", "contract"), ("C1_ONE", "contract"),
            ("C2", "quote")]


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
        assert (k, await discounts(db, "execution_documents", situation)) == (k, NO_DISCOUNT)
        assert (k, await discounts(db, "invoices", invoice_id)) == (k, NO_DISCOUNT)
        assert (k, await stored_lines(db, situation)) == (k, expected_lines(step))
        assert (k, await rates(db, "execution_documents", situation)) == (k, expected_rates(step))
        assert (k, await rates(db, "invoices", invoice_id)) == (k, expected_rates(step))
        lines = await invoice_lines(db, invoice_id)
        assert (k, [line[1:] for line in lines]) == (k, expected_invoice_amounts(step))
        invoiced = [a + b for a, b in zip(invoiced, await totals(db, "invoices", invoice_id))]
    assert invoiced == list(dec(scenario["sum"]))


@pytest.mark.asyncio
async def test_total_facture_du_contrat_apres_chaque_situation_de_e1(main_client, db, situation_org):
    # CA2.4
    market = await create_contract(main_client, situation_org, "E1")
    found = []
    for step in E1:
        await run_steps(main_client, situation_org, market, [step])
        found += await rows(
            db, "SELECT total_invoiced, total_budget FROM contracts WHERE id = :id", {"id": market["contract_id"]}
        )

    assert found == [(D("2850.00"), D("9500.00")), (D("6650.00"), D("9500.00")), (D("9500.00"), D("9500.00"))]


# ── CA3.1 : cas limites C3 à C10 ────────────────────────────────────────────


@pytest.mark.asyncio
async def test_avenant_sans_remise_facture_par_origine_c3(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "E1")
    await add_avenant(main_client, situation_org, market, "AV_PLAIN")
    situation = await from_contract(main_client, situation_org, market)
    await set_pcts(main_client, situation_org, situation, ["50", "50"], [None])
    await validate(main_client, situation_org, situation)

    invoice_ids = await invoice(main_client, situation_org, situation, "by_origin")

    found = [
        ((await totals(db, "invoices", i))[0], [(line[1], line[2], line[4]) for line in await invoice_lines(db, i)])
        for i in invoice_ids
    ]
    assert sorted(found) == [
        (D("1000.00"), [(D("1"), D("1000.00"), D("1000.00"))]),
        (D("4750.00"), [(D("1"), D("5000.00"), D("5000.00")), (D("-1"), D("250.00"), D("-250.00"))]),
    ]


@pytest.mark.asyncio
async def test_pourcentage_et_montant_dans_le_meme_marche_c4(main_client, db, situation_org):
    c4 = CASES["c4"]
    market = await create_contract(main_client, situation_org, "E1")
    avenant = await add_avenant(main_client, situation_org, market, "AV_FIXED")
    steps = [{"pcts": pcts, "remise_pcts": [None, None]} for pcts in c4["pcts"]]

    done = await run_steps(main_client, situation_org, market, steps)

    labels = [f"Remise {market['quote']['number']}", f"Remise {avenant['number']}"]
    expected_remises = [(label, D(rate), D(amount)) for label, (amount, rate) in zip(labels, c4["remises"], strict=True)]
    assert await _remises(db, done[0]["exec_id"]) == expected_remises
    found = [await totals(db, "invoices", ids["invoice_id"]) for ids in done]
    assert found == [dec(t) for t in c4["totals"]]
    assert [sum(column) for column in zip(*found)] == list(dec(c4["sum"]))


@pytest.mark.asyncio
async def test_remise_calculee_sur_les_bases_apres_remises_de_ligne_c5(main_client, db, situation_org):
    # Seules les lignes Remise sont affirmées ; lignes du marché remisées : test_progress_line_discount.py
    market = await create_contract(main_client, situation_org, "C5")
    situation = await from_contract(main_client, situation_org, market)

    await set_pcts(main_client, situation_org, situation, ["100", "100"], [None, None])

    found = [line for line in await stored_lines(db, situation) if line[0].startswith("Remise")]
    assert found == [expected_line(line) for line in CASES["c5_remises"]]


@pytest.mark.asyncio
async def test_chantier_commence_avant_le_deploiement_c6(main_client, db, situation_org):
    scenario = SCENARIOS["C6"]
    inserted = scenario["inserted"]
    market = await create_contract(main_client, situation_org, "E1")
    s1 = await insert_situation(db, situation_org, market, inserted["lines"][0], status="draft", number="SA-REPRISE-0001")
    await validate(main_client, situation_org, s1)
    [s1_invoice] = await invoice(main_client, situation_org, s1)
    await call(main_client, situation_org, "POST", f"{INVOICES}/{s1_invoice}/validate")

    done = await run_steps(main_client, situation_org, market, scenario["steps"])

    invoiced = list(await totals(db, "invoices", s1_invoice))
    assert invoiced == list(dec(inserted["totals"]))
    for k, (step, ids) in enumerate(zip(scenario["steps"], done, strict=True), start=2):
        assert (k, await totals(db, "invoices", ids["invoice_id"])) == (k, dec(step["totals"]))
        assert (k, await stored_lines(db, ids["exec_id"])) == (k, expected_lines(step))
        invoiced = [a + b for a, b in zip(invoiced, await totals(db, "invoices", ids["invoice_id"]))]
    assert invoiced == list(dec(scenario["sum"]))


async def _c2_situation(db, org: dict, quote: dict, status: str, number: str) -> str:
    """Situation de C2 insérée telle quelle (avant ce sujet) : ligne à 50 %, remise de document `percent` 1."""
    line = SCENARIOS["C2"]["steps"][0]["lines"][0]
    return await insert_situation(
        db, org, {"contract_id": None, "quote": quote}, line, status=status, number=number,
        discount=("percent", "1"), totals=("495.49", "99.10", "594.59"),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["création", "modification", "situation validée"])
async def test_double_remise_refusee_c7(main_client, db, situation_org, case):
    quote = await create_quote(main_client, situation_org, "C2")
    draft = str(uuid4())
    if case == "modification":
        draft = await _c2_situation(db, situation_org, quote, "draft", "SA-REPRISE-0001")
    if case == "situation validée":
        await _c2_situation(db, situation_org, quote, "validated", "SA-REPRISE-0001")
    before = await state(db, draft)

    if case == "création":
        body = {"exec_type": "progress", "client_id": situation_org["client_id"], "source_quote_id": quote["id"],
                "discount_type": "percent", "discount_value": "1", "lines": []}
        response = await main_client.post(EXECUTIONS, json=body, headers=situation_org["headers"])
    elif case == "modification":
        body = lines_body(await detail_lines(main_client, situation_org, draft), ["50"], [None])
        response = await patch_lines(main_client, situation_org, draft, body)
    else:
        response = await main_client.post(
            f"{EXECUTIONS}/from-quote/{quote['id']}", json={"exec_type": "progress"}, headers=situation_org["headers"]
        )

    assert (response.status_code, response.json().get("detail")) == (422, PERCENT_IN_LINES)
    assert await state(db, draft) == before


@pytest.mark.asyncio
async def test_remise_de_document_en_pourcentage_acceptee_hors_marche_remise_en_pourcentage_c8(
    main_client, db, situation_org
):
    # Situation autonome, puis situation d'un marché remisé en montant seulement (règle P4.4)
    fixed = await create_quote(main_client, situation_org, "AV_FIXED")
    line = {"position": 0, "description": "Travaux", "vat_rate": "20", "total_contract": "1000.00", "current_pct": "50"}
    found = []
    for source in (None, fixed["id"]):
        body = {"exec_type": "progress", "client_id": situation_org["client_id"], "source_quote_id": source,
                "discount_type": "percent", "discount_value": "10", "lines": [line]}
        created = await call(main_client, situation_org, "POST", EXECUTIONS, body, 201)
        found.append(await discounts(db, "execution_documents", created["id"]))

    assert found == [("percent", D("10.00"))] * 2


@pytest.mark.asyncio
@pytest.mark.parametrize("market_id", ["ZERO", "PLAIN"])
async def test_remise_nulle_ou_absente_sans_ligne_remise_c9(main_client, db, situation_org, market_id):
    market = await create_contract(main_client, situation_org, market_id)
    situation = await from_contract(main_client, situation_org, market)

    await set_pcts(main_client, situation_org, situation, ["30"], [None])

    assert len(await stored_lines(db, situation)) == 1
    assert await totals(db, "execution_documents", situation) == (D("3000.00"), D("600.00"), D("3600.00"))


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ["C3", "C4", "C5", "C9"])
async def test_refus_de_la_remise_en_montant_repris_en_pourcentage_c10(main_client, db, situation_org, case_id):
    case = REFUSALS[case_id]
    market = await create_contract(main_client, situation_org, "E1")
    await run_steps(main_client, situation_org, market, E1[: case["prior_steps"]])
    draft = await from_contract(main_client, situation_org, market)
    body = lines_body(await detail_lines(main_client, situation_org, draft), case["pcts"], case["remise_pcts"])
    before = await state(db, draft)

    response = await patch_lines(main_client, situation_org, draft, body)

    assert (response.status_code, response.json().get("detail")) == (422, case["detail"])
    assert await state(db, draft) == before


# ── CA3.2 : acceptation du devis en situation ───────────────────────────────


@pytest.mark.asyncio
async def test_acceptation_du_devis_de_e1_en_situation(main_client, db, situation_org):
    from app.services.quotes import accept_quote

    quote = await create_quote(main_client, situation_org, "E1")
    await db.execute(text("UPDATE quotes SET status = 'sent', accepted_at = NULL WHERE id = :id"), {"id": quote["id"]})
    await db.commit()

    try:
        await accept_quote(UUID(situation_org["org_id"]), quote["id"], db, exec_type="progress")
    except HTTPException as refused:
        await db.rollback()
        pytest.fail(f"acceptation refusée : {refused.status_code} {refused.detail}")

    assert await rows(db, "SELECT status FROM quotes WHERE id = :id", {"id": quote["id"]}) == [("accepted",)]
    [(situation,)] = await rows(
        db, "SELECT id::text FROM execution_documents WHERE exec_type = 'progress' AND source_quote_id = :id",
        {"id": quote["id"]},
    )
    assert await discounts(db, "execution_documents", situation) == NO_DISCOUNT
    assert [line[:3] for line in await stored_lines(db, situation)] == [
        ("Gros œuvre", D("20"), D("10000.00")), ("Remise", D("20"), D("-500.00"))
    ]


# ── CA3.3 : isolation ───────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_remise_en_pourcentage_d_un_devis_d_une_autre_organisation_jamais_lue(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "PLAIN")
    other_org, other_client = await _other_organization(db)
    other_quote = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, document_type, status, issue_date, contract_id, "
            "is_avenant, discount_type, discount_value) "
            "VALUES (:id, :oid, :cid, 'DV-AUTRE-0001', 'devis', 'accepted', CURRENT_DATE, :ctid, true, 'percent', 5)"
        ),
        {"id": other_quote, "oid": other_org, "cid": other_client, "ctid": market["contract_id"]},
    )
    await db.execute(
        text(
            "INSERT INTO quote_lines (id, quote_id, position, description, quantity, unit_price, vat_rate, "
            "discount_percent, total_ht, total_vat) VALUES (:id, :qid, 0, 'Autre', 1, 2000.00, 20, 0, 2000.00, 400.00)"
        ),
        {"id": str(uuid4()), "qid": other_quote},
    )
    await db.commit()

    situation = await from_contract(main_client, situation_org, market)

    assert [is_discount(line) for line in await detail_lines(main_client, situation_org, situation)] == [False]


@pytest.mark.asyncio
async def test_situation_d_une_autre_organisation_ne_declenche_pas_le_refus(main_client, db, situation_org):
    quote = await create_quote(main_client, situation_org, "C2")
    other_org, other_client = await _other_organization(db)
    await db.execute(
        text(
            "INSERT INTO execution_documents (id, organization_id, exec_type, number, client_id, source_quote_id, "
            "status, discount_type, discount_value, subtotal_ht, total_vat, total_ttc, validated_at) "
            "VALUES (:id, :oid, 'progress', 'SA-AUTRE-0001', :cid, :qid, 'validated', 'percent', 1, "
            "495.49, 99.10, 594.59, now())"
        ),
        {"id": str(uuid4()), "oid": other_org, "cid": other_client, "qid": quote["id"]},
    )
    await db.commit()

    response = await main_client.post(
        f"{EXECUTIONS}/from-quote/{quote['id']}", json={"exec_type": "progress"}, headers=situation_org["headers"]
    )

    assert response.status_code == 201, response.text


# ── CA6 : documents figés ───────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_premiere_situation_et_sa_facture_figees_pendant_les_suivantes(main_client, db, situation_org):
    # CA6.1
    steps = SCENARIOS["E2"]["steps"]
    market = await create_contract(main_client, situation_org, "E2")
    [s1] = await run_steps(main_client, situation_org, market, steps[:1])
    frozen = await _snapshot(db, s1["exec_id"], s1["invoice_id"])
    assert frozen[1] == expected_lines(steps[0])

    s2 = await new_situation(main_client, situation_org, market)
    await set_pcts(main_client, situation_org, s2, ["50", "50", "50"], [None, None, None])
    await set_pcts(main_client, situation_org, s2, steps[1]["pcts"], steps[1]["remise_pcts"])
    await validate(main_client, situation_org, s2)
    await invoice(main_client, situation_org, s2)
    await run_steps(main_client, situation_org, market, steps[2:])

    assert await _snapshot(db, s1["exec_id"], s1["invoice_id"]) == frozen


@pytest.mark.asyncio
async def test_situation_remisee_en_document_et_sa_facture_ni_recalculees_ni_modifiees(
    main_client, db, situation_org, monkeypatch
):
    # CA6.2 : S1 de C7 c et sa facture validée, relues, imprimées, puis tentative refusée
    from tests.facturx_support import produce

    quote = await create_quote(main_client, situation_org, "C2")
    s1 = await _c2_situation(db, situation_org, quote, "invoiced", "SA-REPRISE-0001")
    body = {
        "client_id": situation_org["client_id"], "issue_date": "2026-12-16", "discount_type": "percent",
        "discount_value": "1",
        "lines": [{"position": 0, "description": "Lot unique", "quantity": "1", "unit_price": "500.50", "vat_rate": "20"}],
    }
    s1_invoice = (await call(main_client, situation_org, "POST", INVOICES, body, 201))["id"]
    await call(main_client, situation_org, "POST", f"{INVOICES}/{s1_invoice}/validate")
    await db.execute(text("UPDATE invoices SET execution_document_id = :eid WHERE id = :id"), {"eid": s1, "id": s1_invoice})
    await db.commit()

    async def frozen() -> tuple:
        return (await _snapshot(db, s1, s1_invoice), await discounts(db, "execution_documents", s1),
                await discounts(db, "invoices", s1_invoice))

    before = await frozen()
    await call(main_client, situation_org, "GET", f"{EXECUTIONS}/{s1}")
    await call(main_client, situation_org, "GET", f"{INVOICES}/{s1_invoice}")
    await produce(main_client, situation_org, INVOICES, s1_invoice, monkeypatch)
    await main_client.post(
        f"{EXECUTIONS}/from-quote/{quote['id']}", json={"exec_type": "progress"}, headers=situation_org["headers"]
    )

    assert await frozen() == before
    assert before[0][0][0][2:] == (D("495.49"), D("99.10"), D("594.59"))
