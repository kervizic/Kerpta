# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Remise globale des documents d'exécution et des factures qui en sont issues
(docs/usine/remise-globale/spec.md, CA1.6 pour les documents d'exécution, CA4.1 à CA4.7)."""

from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from tests.global_discount_support import (  # noqa: F401 (fixture)
    CASES,
    EXECUTIONS,
    FIXED_ON_PROGRESS,
    NOT_SPLITTABLE,
    QUOTES,
    REFUSED,
    call,
    count,
    create_document,
    discount_org,
    expected_totals,
    lines_body,
    rows,
    stored_document,
    stored_rule,
    stored_totals,
)

D = Decimal
QUANTITY_TYPES = ["order", "delivery", "work_report"]
# Cas « Plusieurs taux » du sujet A (docs/usine/tva-situations/spec.md, CA3), à 100 %
MULTI_RATE_PROGRESS = [("1000.00", "20"), ("333.33", "10"), ("89.00", "5.5"), ("2.50", "2.1"), ("500.00", "0")]
FIXED_20 = {"discount_type": "fixed", "discount_value": "20.00"}


def _execution_body(org: dict, case: dict, exec_type: str = "order", **overrides) -> dict:
    return {
        "exec_type": exec_type,
        "client_id": org["client_id"],
        "discount_type": case["discount_type"],
        "discount_value": case["discount_value"],
        "lines": lines_body(case["lines"]),
        **overrides,
    }


def _progress_lines(specs: list[tuple], quotes: list | None = None) -> list[dict]:
    return [
        {
            "position": i,
            "description": f"Lot {i + 1}",
            "vat_rate": rate,
            "total_contract": total_contract,
            "current_pct": "100",
            "source_quote_id": quotes[i] if quotes else None,
        }
        for i, (total_contract, rate) in enumerate(specs)
    ]


async def _create(main_client, org: dict, body: dict) -> str:
    return (await call(main_client, org, "POST", EXECUTIONS, body, 201))["id"]


async def _validate(main_client, org: dict, exec_id: str) -> None:
    await call(main_client, org, "POST", f"{EXECUTIONS}/{exec_id}/validate")


async def _invoice(main_client, org: dict, exec_id: str, mode: str = "global"):
    return await main_client.post(
        f"{EXECUTIONS}/{exec_id}/invoice", json={"grouping_mode": mode}, headers=org["headers"]
    )


async def _invoice_ids(db, exec_id: str) -> list[str]:
    found = await rows(db, "SELECT id::text FROM invoices WHERE execution_document_id = :id ORDER BY created_at", {"id": exec_id})
    return [invoice_id for (invoice_id,) in found]


async def _state(db) -> tuple:
    """Nombre de documents d'exécution et de lignes, dernier numéro de situation, nombre de factures."""
    last_sa = await rows(db, "SELECT MAX(number) FROM execution_documents WHERE exec_type = 'progress'")
    return await count(db, "execution_documents"), await count(db, "execution_lines"), last_sa, await count(db, "invoices")


async def _status(db, exec_id: str) -> str:
    return (await rows(db, "SELECT status FROM execution_documents WHERE id = :id", {"id": exec_id}))[0][0]


def _refusal(response) -> tuple:
    return response.status_code, response.json().get("detail")


# ── CA1.6 : refus des remises hors bornes ───────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", REFUSED)
async def test_creation_d_un_document_d_execution_refuse_la_remise_hors_bornes(main_client, db, discount_org, case_id):
    case = CASES[case_id]
    before = await _state(db)

    response = await main_client.post(EXECUTIONS, json=_execution_body(discount_org, case), headers=discount_org["headers"])

    assert _refusal(response) == (422, case["error"])
    assert await _state(db) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("case_id", REFUSED)
async def test_modification_d_un_document_d_execution_refuse_la_remise_hors_bornes(main_client, db, discount_org, case_id):
    case = CASES[case_id]
    exec_id = await _create(main_client, discount_org, _execution_body(discount_org, CASES["B13"]))
    before = (await _state(db), await stored_document(db, "execution_documents", exec_id))

    response = await main_client.patch(
        f"{EXECUTIONS}/{exec_id}",
        json={"discount_type": case["discount_type"], "discount_value": case["discount_value"], "lines": lines_body(case["lines"])},
        headers=discount_org["headers"],
    )

    assert _refusal(response) == (422, case["error"])
    assert (await _state(db), await stored_document(db, "execution_documents", exec_id)) == before


@pytest.mark.asyncio
async def test_type_de_remise_inconnu_refuse(main_client, db, discount_org):
    exec_id = await _create(main_client, discount_org, _execution_body(discount_org, CASES["B13"]))
    before = (await _state(db), await stored_document(db, "execution_documents", exec_id))

    created = await main_client.post(
        EXECUTIONS, json=_execution_body(discount_org, CASES["B13"], discount_type="foo"), headers=discount_org["headers"]
    )
    patched = await main_client.patch(
        f"{EXECUTIONS}/{exec_id}", json={"discount_type": "foo"}, headers=discount_org["headers"]
    )

    assert (created.status_code, patched.status_code) == (422, 422)
    assert (await _state(db), await stored_document(db, "execution_documents", exec_id)) == before


# ── CA4.1 à CA4.3 : totaux enregistrés ──────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("exec_type", QUANTITY_TYPES)
async def test_document_a_quantites_enregistre_les_totaux_de_la_regle(main_client, db, discount_org, exec_type):
    exec_id = await _create(main_client, discount_org, _execution_body(discount_org, CASES["B1"], exec_type))

    assert await stored_totals(db, "execution_documents", exec_id) == expected_totals("B1")
    lines = (await stored_document(db, "execution_documents", exec_id))["lines"]
    assert [(ht, vat) for _, ht, vat in lines] == [
        (D("100.00"), D("20.00")), (D("50.00"), D("2.75")), (D("33.33"), D("3.33")), (D("10.00"), D("0.00"))
    ]


@pytest.mark.asyncio
async def test_situation_remisee_en_pourcentage_enregistre_les_totaux_de_la_regle(main_client, db, discount_org):
    body = {
        "exec_type": "progress",
        "client_id": discount_org["client_id"],
        "discount_type": "percent",
        "discount_value": "10",
        "lines": _progress_lines(MULTI_RATE_PROGRESS),
    }
    exec_id = await _create(main_client, discount_org, body)

    assert await stored_totals(db, "execution_documents", exec_id) == (D("1732.35"), D("214.46"), D("1946.81"))
    assert (await stored_rule(db, "execution_documents", exec_id))["discount"] == D("192.48")


@pytest.mark.asyncio
async def test_modification_de_la_seule_remise_d_un_brouillon_recalcule_les_totaux(main_client, db, discount_org):
    exec_id = await _create(
        main_client, discount_org, _execution_body(discount_org, CASES["B1"], discount_type="none", discount_value="0")
    )

    await call(main_client, discount_org, "PATCH", f"{EXECUTIONS}/{exec_id}", {"discount_type": "percent", "discount_value": "10"})

    assert await stored_totals(db, "execution_documents", exec_id) == expected_totals("B1")


# ── CA4.4 : facture issue en mode global ────────────────────────────────────


@pytest.mark.asyncio
async def test_facture_globale_egale_au_document_remise(main_client, db, discount_org):
    exec_id = await _create(main_client, discount_org, _execution_body(discount_org, CASES["B1"]))
    await _validate(main_client, discount_org, exec_id)

    response = await _invoice(main_client, discount_org, exec_id)

    assert response.status_code == 200, response.text
    [invoice_id] = await _invoice_ids(db, exec_id)
    document = await stored_totals(db, "execution_documents", exec_id)
    assert await stored_totals(db, "invoices", invoice_id) == document == expected_totals("B1")
    assert (await stored_rule(db, "invoices", invoice_id))["rates"] == (
        await stored_rule(db, "execution_documents", exec_id)
    )["rates"]


# ── CA4.5 : remise en montant sur une situation ─────────────────────────────


async def _fixed_quote(main_client, org: dict, **overrides) -> str:
    case = {**CASES["B0"], **FIXED_20}
    return await create_document(main_client, org, QUOTES, case, **overrides)


async def _insert_situation(db, org: dict, status: str, quotes: tuple) -> str:
    """Situation autonome à remise fixe de 20,00 €, insérée telle quelle, lignes de deux devis."""
    exec_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO execution_documents (id, organization_id, exec_type, number, client_id, status, "
            "validated_at, subtotal_ht, total_vat, total_ttc, discount_type, discount_value) "
            "VALUES (:id, :oid, 'progress', 'SA-TEST-0001', :cid, :status, now(), "
            "1500.00, 300.00, 1800.00, 'fixed', 20.00)"
        ),
        {"id": exec_id, "oid": org["org_id"], "cid": org["client_id"], "status": status},
    )
    for position, (amount, quote_id) in enumerate((("1000.00", quotes[0]), ("500.00", quotes[1]))):
        await db.execute(
            text(
                "INSERT INTO execution_lines (id, execution_document_id, source_quote_id, position, description, "
                "vat_rate, total_contract, previous_pct, current_pct, cumulative_amount, previously_invoiced, "
                "line_invoice_amount, total_ht, total_vat) "
                "VALUES (:id, :eid, :qid, :pos, 'Lot', 20, :amount, 0, 100, :amount, 0, :amount, :amount, :vat)"
            ),
            {
                "id": str(uuid4()), "eid": exec_id, "qid": quote_id, "pos": position,
                "amount": amount, "vat": str(D(amount) / 5),
            },
        )
    await db.commit()
    return exec_id


@pytest.mark.asyncio
async def test_situation_a_remise_fixe_refusee_a_la_creation(main_client, db, discount_org):
    before = await _state(db)
    body = {
        "exec_type": "progress",
        "client_id": discount_org["client_id"],
        **FIXED_20,
        "lines": _progress_lines(MULTI_RATE_PROGRESS[:1]),
    }

    response = await main_client.post(EXECUTIONS, json=body, headers=discount_org["headers"])

    assert _refusal(response) == (422, FIXED_ON_PROGRESS)
    assert await _state(db) == before


def _progress_view(document: dict) -> tuple:
    """Remise du document et lignes (marque Remise, montant du marché, taux) d'une situation relue par GET."""
    return (
        document["discount_type"],
        D(str(document["discount_value"])),
        [(ln.get("is_discount") is True, D(str(ln["total_contract"])), D(str(ln["vat_rate"]))) for ln in document["lines"]],
    )


# Remise du devis en montant : portée par une ligne Remise, plus par le document
# (docs/usine/remise-situations/spec.md, CA1.2, règle 2 ; remplace D5 de remise-globale)
FIXED_20_AS_LINE = ("none", D("0"), [(False, D("1000.00"), D("20")), (True, D("-20.00"), D("20"))])


@pytest.mark.asyncio
async def test_situation_depuis_un_devis_a_remise_fixe_creee_avec_une_ligne_remise(main_client, db, discount_org):
    quote_id = await _fixed_quote(main_client, discount_org)

    response = await main_client.post(
        f"{EXECUTIONS}/from-quote/{quote_id}", json={"exec_type": "progress"}, headers=discount_org["headers"]
    )

    assert response.status_code == 201, response.text
    document = await call(main_client, discount_org, "GET", f"{EXECUTIONS}/{response.json()['id']}")
    assert _progress_view(document) == FIXED_20_AS_LINE


@pytest.mark.asyncio
async def test_situation_a_remise_fixe_refusee_a_la_duplication(main_client, db, discount_org):
    exec_id = await _insert_situation(db, discount_org, "draft", discount_org["quotes"])
    before = await _state(db)

    response = await main_client.post(f"{EXECUTIONS}/{exec_id}/duplicate", headers=discount_org["headers"])

    assert _refusal(response) == (422, FIXED_ON_PROGRESS)
    assert await _state(db) == before


@pytest.mark.asyncio
async def test_situation_a_remise_fixe_refusee_a_la_modification(main_client, db, discount_org):
    body = {"exec_type": "progress", "client_id": discount_org["client_id"], "lines": _progress_lines(MULTI_RATE_PROGRESS[:1])}
    exec_id = await _create(main_client, discount_org, body)
    before = (await _state(db), await stored_document(db, "execution_documents", exec_id))

    response = await main_client.patch(f"{EXECUTIONS}/{exec_id}", json=FIXED_20, headers=discount_org["headers"])

    assert _refusal(response) == (422, FIXED_ON_PROGRESS)
    assert (await _state(db), await stored_document(db, "execution_documents", exec_id)) == before


@pytest.mark.asyncio
async def test_situation_a_remise_fixe_refusee_a_la_facturation_message_prioritaire(main_client, db, discount_org):
    exec_id = await _insert_situation(db, discount_org, "validated", discount_org["quotes"])
    before = await _state(db)

    response = await _invoice(main_client, discount_org, exec_id, "by_origin")

    assert _refusal(response) == (422, FIXED_ON_PROGRESS)
    assert (await _state(db), await _status(db, exec_id)) == (before, "validated")


@pytest.mark.asyncio
async def test_acceptation_d_un_devis_a_remise_fixe_en_situation_reussie(main_client, db, discount_org):
    from app.services.quotes import accept_quote

    contract_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, total_budget, created_by) "
            "VALUES (:id, :oid, :cid, 'fixed_price', 'CT-TEST-0001', 5000.00, :uid)"
        ),
        {"id": contract_id, "oid": discount_org["org_id"], "cid": discount_org["client_id"], "uid": str(discount_org["user_id"])},
    )
    await db.commit()
    quote_id = await _fixed_quote(main_client, discount_org, contract_id=contract_id)
    await call(main_client, discount_org, "POST", f"{QUOTES}/{quote_id}/send")

    try:
        await accept_quote(UUID(discount_org["org_id"]), quote_id, db, exec_type="progress")
    except HTTPException as refused:  # avant : 422, remise en montant refusée sur une situation
        await db.rollback()
        pytest.fail(f"acceptation refusée : {refused.status_code} {refused.detail}")

    [(status, accepted_at)] = await rows(db, "SELECT status, accepted_at FROM quotes WHERE id = :id", {"id": quote_id})
    assert (status, accepted_at is not None) == ("accepted", True)
    situations = await rows(
        db, "SELECT id::text FROM execution_documents WHERE exec_type = 'progress' AND source_quote_id = :id", {"id": quote_id}
    )
    assert len(situations) == 1
    document = await call(main_client, discount_org, "GET", f"{EXECUTIONS}/{situations[0][0]}")
    assert _progress_view(document) == FIXED_20_AS_LINE


# ── CA4.6 : remise et facturation par origine ───────────────────────────────


async def _two_origin_order(main_client, org: dict, discount: dict, quotes: tuple) -> str:
    lines = lines_body(CASES["B2"]["lines"])
    for line, quote_id in zip(lines, quotes):
        line["source_quote_id"] = quote_id
    exec_id = await _create(main_client, org, {"exec_type": "order", "client_id": org["client_id"], **discount, "lines": lines})
    await _validate(main_client, org, exec_id)
    return exec_id


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "discount",
    [{"discount_type": "percent", "discount_value": "10"}, FIXED_20],
    ids=["pourcentage", "montant"],
)
async def test_facturation_par_origine_d_une_remise_a_repartir_refusee(main_client, db, discount_org, discount):
    exec_id = await _two_origin_order(main_client, discount_org, discount, discount_org["quotes"])
    before = await _state(db)

    response = await _invoice(main_client, discount_org, exec_id, "by_origin")

    assert _refusal(response) == (422, NOT_SPLITTABLE)
    assert (await _state(db), await _status(db, exec_id)) == (before, "validated")


@pytest.mark.asyncio
async def test_facturation_par_origine_d_une_seule_origine_egale_au_mode_global(main_client, db, discount_org):
    quote_a = discount_org["quotes"][0]
    discount = {"discount_type": "percent", "discount_value": "10"}
    by_origin_id = await _two_origin_order(main_client, discount_org, discount, (quote_a, quote_a))
    global_id = await _two_origin_order(main_client, discount_org, discount, (quote_a, quote_a))

    responses = [await _invoice(main_client, discount_org, by_origin_id, "by_origin"), await _invoice(main_client, discount_org, global_id)]

    assert [r.status_code for r in responses] == [200, 200]
    [by_origin_invoice], [global_invoice] = await _invoice_ids(db, by_origin_id), await _invoice_ids(db, global_id)
    by_origin_rule = await stored_rule(db, "invoices", by_origin_invoice)
    assert by_origin_rule == await stored_rule(db, "invoices", global_invoice)
    assert await stored_totals(db, "invoices", by_origin_invoice) == by_origin_rule["totals"] == (
        D("135.00"), D("20.48"), D("155.48")
    )


# ── CA4.7 : commande créée à l'acceptation d'un devis remisé ────────────────


@pytest.mark.asyncio
async def test_commande_creee_a_l_acceptation_d_un_devis_remise(main_client, db, discount_org):
    quote_id = await create_document(main_client, discount_org, QUOTES, CASES["B1"])

    accepted = await call(main_client, discount_org, "POST", f"{QUOTES}/{quote_id}/accept")

    order_totals = await stored_totals(db, "execution_documents", accepted["execution_id"])
    assert order_totals == await stored_totals(db, "quotes", quote_id) == expected_totals("B1")
