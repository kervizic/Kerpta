# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Remise en montant d'un marché facturé par situations : lignes Remise, pourcentage par défaut,
refus, facture issue, documents figés (docs/usine/remise-situations/spec.md, CA1 à CA3, CA6, CA7.2)."""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from tests.global_discount_support import call, rows
from tests.progress_discount_support import (  # noqa: F401 (fixtures)
    CASES,
    EXECUTIONS,
    INVOICES,
    REFUSALS,
    SCENARIOS,
    add_avenant,
    create_contract,
    create_quote,
    dec,
    detail_lines,
    expected_invoice_amounts,
    expected_lines,
    expected_rates,
    facturx_org,
    from_contract,
    from_quote,
    invoice,
    invoice_lines,
    is_discount,
    lines_body,
    market_for,
    new_situation,
    patch_lines,
    rates,
    remise_lines,
    run_steps,
    sent_line,
    set_pcts,
    situation_org,
    state,
    stored_lines,
    totals,
    validate,
)

D = Decimal
E1 = SCENARIOS["E1"]["steps"]


def _remises(lines: list[dict]) -> list[tuple]:
    """(libellé, montant du marché, taux, %) des lignes Remise rendues par GET."""
    return [
        (ln["description"], D(str(ln["total_contract"])), D(str(ln["vat_rate"])), D(str(ln["current_pct"])))
        for ln in lines
        if is_discount(ln)
    ]


# ── CA1.1 a et b : création depuis un devis ou un contrat ──────────────────


@pytest.mark.asyncio
async def test_situation_depuis_un_devis_a_remise_en_montant_acceptee_avec_sa_ligne_remise(main_client, db, situation_org):
    quote = await create_quote(main_client, situation_org, "E1")

    response = await main_client.post(
        f"{EXECUTIONS}/from-quote/{quote['id']}", json={"exec_type": "progress"}, headers=situation_org["headers"]
    )

    # Aujourd'hui : 422 « Une remise globale en montant n'est pas acceptée sur une situation... »
    assert response.status_code == 201, response.text
    detail = await call(main_client, situation_org, "GET", f"{EXECUTIONS}/{response.json()['id']}")
    assert (detail["discount_type"], D(str(detail["discount_value"]))) == ("none", D("0"))
    assert _remises(detail["lines"]) == [("Remise", D("-500.00"), D("20"), D("0"))]


@pytest.mark.asyncio
async def test_situation_depuis_un_contrat_porte_la_ligne_remise_du_bpu(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "E1")

    exec_id = await from_contract(main_client, situation_org, market)

    # Aujourd'hui : la remise du BPU est perdue, aucune ligne Remise
    lines = await detail_lines(main_client, situation_org, exec_id)
    assert _remises(lines) == [("Remise", D("-500.00"), D("20"), D("0"))]
    assert [is_discount(ln) for ln in lines] == [False, True]


# ── CA1.1 c, CA2.1 à CA2.3, C1, C2, C6, C10 : parcours complets ────────────

PARCOURS = [("E1", "contract"), ("E1", "quote"), ("E2", "contract"), ("C1", "contract"), ("C2", "contract"),
            ("C6", "contract"), ("C10", "contract")]


@pytest.mark.asyncio
@pytest.mark.parametrize("scenario_id, via", PARCOURS, ids=[f"{s}-{v}" for s, v in PARCOURS])
async def test_parcours_de_situations_au_centime(main_client, db, situation_org, scenario_id, via):
    scenario = SCENARIOS[scenario_id]
    market = await market_for(main_client, situation_org, scenario["market"], via)

    done = await run_steps(main_client, situation_org, market, scenario["steps"])

    invoiced = [D("0")] * 3
    for k, (step, ids) in enumerate(zip(scenario["steps"], done, strict=True), start=1):
        situation, invoice_id = ids["exec_id"], ids["invoice_id"]
        assert (k, await stored_lines(db, situation)) == (k, expected_lines(step))
        assert (k, await totals(db, "execution_documents", situation)) == (k, dec(step["totals"]))
        assert (k, await totals(db, "invoices", invoice_id)) == (k, dec(step["totals"]))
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


# ── CA3.1 : cas limites C3 à C5, C7 à C9, C11 à C13 ────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", ["C3", "C4", "C5", "C9"])
async def test_refus_du_pourcentage_d_une_ligne_remise(main_client, db, situation_org, case_id):
    case = REFUSALS[case_id]
    market = await create_contract(main_client, situation_org, "E1")
    await run_steps(main_client, situation_org, market, E1[: case["prior_steps"]])
    draft = await from_contract(main_client, situation_org, market)
    body = lines_body(await detail_lines(main_client, situation_org, draft), case["pcts"], case["remise_pcts"])
    before = await state(db, draft)

    response = await patch_lines(main_client, situation_org, draft, body)

    assert (response.status_code, response.json().get("detail")) == (422, case["detail"])
    assert await state(db, draft) == before


@pytest.mark.asyncio
async def test_brouillon_modifie_trois_fois_c7(main_client, db, situation_org):
    c7 = CASES["brouillon_c7"]
    market = await create_contract(main_client, situation_org, "E1")
    await run_steps(main_client, situation_org, market, E1[:1])

    draft = await from_contract(main_client, situation_org, market)

    assert (await stored_lines(db, draft), await totals(db, "execution_documents", draft)) == (
        expected_lines(c7["created"]), dec(c7["created"]["totals"])
    )
    for k, patch in enumerate(c7["patches"], start=1):
        await set_pcts(main_client, situation_org, draft, patch["pcts"], patch["remise_pcts"])
        assert (k, await stored_lines(db, draft), await totals(db, "execution_documents", draft)) == (
            k, expected_lines(patch), dec(patch["totals"])
        )


@pytest.mark.asyncio
async def test_remise_ventilee_sur_les_bases_du_devis_remises_de_ligne_comprises_c8(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "C8")
    situation = await from_contract(main_client, situation_org, market)

    await set_pcts(main_client, situation_org, situation, ["30", "30"], [None, None])

    found = [line for line in await stored_lines(db, situation) if line[0].startswith("Remise")]
    assert [(label, rate, contract, pct, amount, vat) for label, rate, contract, _, pct, _, _, amount, vat in found] == [
        (r["description"], *dec((r["vat_rate"], r["total_contract"], r["current_pct"], r["to_invoice"], r["vat"])))
        for r in CASES["c8_s1_remises"]
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("identifier", ["inventé", "absent", "autre marché"])
async def test_ligne_remise_inconnue_refusee_c11(main_client, db, situation_org, identifier):
    market = await create_contract(main_client, situation_org, "E1")
    situation = await from_contract(main_client, situation_org, market)
    [gros_oeuvre] = [ln for ln in await detail_lines(main_client, situation_org, situation) if not is_discount(ln)]
    remise = {**sent_line(gros_oeuvre, "30"), "position": 1, "description": "Remise", "total_contract": "-500.00",
              "is_discount": True, "source_line_id": str(uuid4())}
    if identifier == "absent":
        remise["source_line_id"] = None
    if identifier == "autre marché":
        other = await from_quote(main_client, situation_org, (await create_quote(main_client, situation_org, "E1"))["id"])
        [other_remise] = remise_lines(await detail_lines(main_client, situation_org, other))
        remise.update(source_line_id=other_remise["source_line_id"], source_quote_id=other_remise["source_quote_id"])
    before = await state(db, situation)

    response = await patch_lines(main_client, situation_org, situation, [sent_line(gros_oeuvre, "30"), remise])

    assert (response.status_code, response.json().get("detail")) == (
        422, "Ligne 2 : cette remise ne correspond à aucune remise du marché."
    )
    assert await state(db, situation) == before


@pytest.mark.asyncio
async def test_devis_sans_remise_en_montant_sans_ligne_remise_c12(main_client, db, situation_org):
    plain = await create_contract(main_client, situation_org, "E1", discount_type="none")
    percent_quote = await create_quote(main_client, situation_org, "E1", discount_type="percent", discount_value="5")

    from_plain = await from_contract(main_client, situation_org, plain)
    await set_pcts(main_client, situation_org, from_plain, ["30"], [None])
    from_percent = await from_quote(main_client, situation_org, percent_quote["id"])
    await set_pcts(main_client, situation_org, from_percent, ["30"], [None])

    # Devis à 5 % : ligne Remise et aucune remise de document (remise-pourcentage-situations, CA1.2, D10)
    assert [len(await stored_lines(db, s)) for s in (from_plain, from_percent)] == [1, 2]
    assert await totals(db, "execution_documents", from_plain) == (D("3000.00"), D("600.00"), D("3600.00"))
    head = await rows(db, "SELECT discount_type, discount_value FROM execution_documents WHERE id = :id", {"id": from_percent})
    assert head == [("none", D("0.00"))]
    assert await totals(db, "execution_documents", from_percent) == (D("2850.00"), D("570.00"), D("3420.00"))


@pytest.mark.asyncio
async def test_devis_a_remise_sans_ligne_dans_la_situation_c13(main_client, db, situation_org):
    market = await create_contract(main_client, situation_org, "E1")
    avenant = await add_avenant(main_client, situation_org, market, "AV_REMISE")
    situation = await from_contract(main_client, situation_org, market)
    lines = await detail_lines(main_client, situation_org, situation)
    [bpu_line] = [ln for ln in lines if not is_discount(ln) and ln["source_quote_id"] == market["quote"]["id"]]

    first = await patch_lines(main_client, situation_org, situation, [sent_line(bpu_line, "100")])

    assert first.status_code == 200, first.text
    bpu_label, avenant_label = f"Remise {market['quote']['number']}", f"Remise {avenant['number']}"
    assert await stored_lines(db, situation) == [
        ("Gros œuvre", *dec(("20", "10000.00", "0", "100", "10000.00", "0.00", "10000.00", "2000.00"))),
        (bpu_label, *dec(("20", "-500.00", "0", "100", "-500.00", "0.00", "-500.00", "-100.00"))),
        (avenant_label, *dec(("20", "-100.00", "0", "0", "0.00", "0.00", "0.00", "0.00"))),
    ]
    assert await totals(db, "execution_documents", situation) == (D("9500.00"), D("1900.00"), D("11400.00"))

    remises = remise_lines(await detail_lines(main_client, situation_org, situation), 2)
    before = await state(db, situation)
    second = await patch_lines(
        main_client, situation_org, situation, [sent_line(bpu_line, "100"), *[sent_line(r, "100") for r in remises]]
    )

    assert (second.status_code, second.json().get("detail")) == (
        422, "Ligne 3 : la remise déduite dans cette situation dépasse les travaux facturés ; baissez son pourcentage."
    )
    assert await state(db, situation) == before


# ── CA3.2 à CA3.6 ───────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_valeurs_de_la_ligne_remise_imposees_par_le_serveur(main_client, db, situation_org):
    # CA3.2
    market = await create_contract(main_client, situation_org, "E1")
    situation = await from_contract(main_client, situation_org, market)
    lines = await detail_lines(main_client, situation_org, situation)
    body = lines_body(lines, ["30"], ["30"])
    body[1].update(description="Remise bidon", total_contract="-1.00", vat_rate="10", previous_pct="50",
                   previously_invoiced="-400.00")

    response = await patch_lines(main_client, situation_org, situation, body)

    assert response.status_code == 200, response.text
    assert await stored_lines(db, situation) == expected_lines(E1[0])


@pytest.mark.asyncio
async def test_duplication_d_une_situation_garde_ses_lignes_remise(main_client, db, situation_org):
    # CA3.3
    market = await create_contract(main_client, situation_org, "E1")
    await run_steps(main_client, situation_org, market, E1[:1])
    s2 = await from_contract(main_client, situation_org, market)
    await set_pcts(main_client, situation_org, s2, ["70"], [None])
    await validate(main_client, situation_org, s2)

    copy = (await call(main_client, situation_org, "POST", f"{EXECUTIONS}/{s2}/duplicate", None, 201))["id"]

    assert await stored_lines(db, copy) == [
        ("Gros œuvre", *dec(("20", "10000.00", "70", "70", "7000.00", "7000.00", "0.00", "0.00"))),
        ("Remise", *dec(("20", "-500.00", "70", "70", "-350.00", "-350.00", "0.00", "0.00"))),
    ]
    assert [is_discount(ln) for ln in await detail_lines(main_client, situation_org, copy)] == [False, True]


@pytest.mark.asyncio
async def test_acceptation_du_devis_de_e1_en_situation(main_client, db, situation_org):
    # CA3.4
    from app.services.quotes import accept_quote

    quote = await create_quote(main_client, situation_org, "E1")
    await db.execute(text("UPDATE quotes SET status = 'sent', accepted_at = NULL WHERE id = :id"), {"id": quote["id"]})
    await db.commit()

    try:
        await accept_quote(UUID(situation_org["org_id"]), quote["id"], db, exec_type="progress")
    except HTTPException as refused:  # aujourd'hui : 422, remise en montant refusée sur une situation
        await db.rollback()
        pytest.fail(f"acceptation refusée : {refused.status_code} {refused.detail}")

    assert await rows(db, "SELECT status FROM quotes WHERE id = :id", {"id": quote["id"]}) == [("accepted",)]
    [(situation,)] = await rows(
        db, "SELECT id::text FROM execution_documents WHERE exec_type = 'progress' AND source_quote_id = :id",
        {"id": quote["id"]},
    )
    assert [line[:3] for line in await stored_lines(db, situation)] == [
        ("Gros œuvre", D("20"), D("10000.00")), ("Remise", D("20"), D("-500.00"))
    ]


@pytest.mark.asyncio
async def test_facturation_par_origine_remise_dans_la_facture_du_bpu(main_client, db, situation_org):
    # CA3.5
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


async def _other_organization(db) -> tuple[str, str]:
    org_id, client_id = str(uuid4()), str(uuid4())
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, 'Autre entreprise')"), {"id": org_id})
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Autre client')"),
        {"id": client_id, "oid": org_id},
    )
    await db.commit()
    return org_id, client_id


@pytest.mark.asyncio
async def test_remise_d_un_devis_d_une_autre_organisation_jamais_lue(main_client, db, situation_org):
    # CA3.6 (devis)
    market = await create_contract(main_client, situation_org, "E1")
    other_org, other_client = await _other_organization(db)
    other_quote = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, document_type, status, issue_date, contract_id, "
            "is_avenant, discount_type, discount_value) "
            "VALUES (:id, :oid, :cid, 'DV-AUTRE-0001', 'devis', 'accepted', CURRENT_DATE, :ctid, true, 'fixed', 100)"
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

    assert _remises(await detail_lines(main_client, situation_org, situation)) == [("Remise", D("-500.00"), D("20"), D("0"))]


@pytest.mark.asyncio
async def test_ligne_remise_d_une_situation_d_une_autre_organisation_hors_du_precedent(main_client, db, situation_org):
    # CA3.6 (précédent)
    market = await create_contract(main_client, situation_org, "E1")
    situation = await from_contract(main_client, situation_org, market)
    [remise] = remise_lines(await detail_lines(main_client, situation_org, situation))
    other_org, other_client = await _other_organization(db)
    other_situation = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO execution_documents (id, organization_id, exec_type, number, client_id, source_quote_id, "
            "contract_id, status, subtotal_ht, total_vat, total_ttc, validated_at) "
            "VALUES (:id, :oid, 'progress', 'SA-AUTRE-0001', :cid, :qid, :ctid, 'validated', -400.00, -80.00, -480.00, now())"
        ),
        {"id": other_situation, "oid": other_org, "cid": other_client, "qid": market["quote"]["id"],
         "ctid": market["contract_id"]},
    )
    await db.execute(
        text(
            "INSERT INTO execution_lines (id, execution_document_id, source_line_id, source_quote_id, position, "
            "description, vat_rate, total_contract, previous_pct, current_pct, cumulative_amount, "
            "previously_invoiced, line_invoice_amount, total_ht, total_vat) "
            "VALUES (:id, :eid, :slid, :qid, 0, 'Remise', 20, -500.00, 0, 80, -400.00, 0, -400.00, -400.00, -80.00)"
        ),
        {"id": str(uuid4()), "eid": other_situation, "slid": remise["source_line_id"], "qid": market["quote"]["id"]},
    )
    await db.commit()

    await set_pcts(main_client, situation_org, situation, ["30"], [None])

    assert await stored_lines(db, situation) == expected_lines(E1[0])


# ── CA6 : documents figés ───────────────────────────────────────────────────


async def _snapshot(db, exec_id: str, invoice_id: str) -> tuple:
    head = await rows(
        db, "SELECT status, number, subtotal_ht, total_vat, total_ttc FROM execution_documents WHERE id = :id", {"id": exec_id}
    )
    invoice_head = await rows(
        db, "SELECT status, number, subtotal_ht, total_vat, total_ttc FROM invoices WHERE id = :id", {"id": invoice_id}
    )
    return head, await stored_lines(db, exec_id), invoice_head, await invoice_lines(db, invoice_id)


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
async def test_situation_validee_a_ligne_remise_faussee_ni_recalculee_ni_corrigee(main_client, db, situation_org):
    # CA6.2
    market = await create_contract(main_client, situation_org, "E1")
    situation = await new_situation(main_client, situation_org, market)
    await set_pcts(main_client, situation_org, situation, ["30"], [None])
    await validate(main_client, situation_org, situation)
    [remise] = remise_lines(await detail_lines(main_client, situation_org, situation))
    await db.execute(
        text("UPDATE execution_lines SET line_invoice_amount = -149.99, total_ht = -149.99 WHERE id = :id"),
        {"id": remise["id"]},
    )
    await db.commit()

    [reread] = remise_lines(await detail_lines(main_client, situation_org, situation))
    [invoice_id] = await invoice(main_client, situation_org, situation)

    assert D(str(reread["line_invoice_amount"])) == D("-149.99")
    assert [line[1:3] for line in await invoice_lines(db, invoice_id)] == [
        (D("1"), D("3000.00")), (D("-1"), D("149.99"))
    ]


# ── CA7.2 : quantité négative d'une ligne de facture ───────────────────────


@pytest.mark.asyncio
async def test_ligne_de_facture_a_quantite_negative_acceptee_quantite_nulle_refusee(main_client, db, situation_org):
    def body(quantity: str) -> dict:
        return {
            "client_id": situation_org["client_id"],
            "issue_date": "2026-12-12",
            "lines": [
                {"position": 0, "description": "Travaux", "quantity": "1", "unit_price": "1000.00", "vat_rate": "20"},
                {"position": 1, "description": "Remise", "quantity": quantity, "unit_price": "150.00", "vat_rate": "20"},
            ],
        }

    created = await main_client.post(INVOICES, json=body("-1"), headers=situation_org["headers"])
    assert created.status_code == 201, created.text
    invoice_id = created.json()["id"]
    patched = await main_client.patch(
        f"{INVOICES}/{invoice_id}", json={"lines": body("-1")["lines"]}, headers=situation_org["headers"]
    )
    assert patched.status_code == 200, patched.text
    assert await totals(db, "invoices", invoice_id) == (D("850.00"), D("170.00"), D("1020.00"))

    refused = await main_client.post(INVOICES, json=body("0"), headers=situation_org["headers"])

    assert refused.status_code == 422, refused.text
    errors = refused.json()["detail"]
    assert any(e["loc"][-1] == "quantity" and "La quantité ne peut pas être nulle." in e["msg"] for e in errors), errors
