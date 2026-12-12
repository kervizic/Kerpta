# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""TVA des situations d'avancement : totaux enregistrés égaux à ceux de la facture issue
(spec tva-situations, CA1, CA2, CA3 et CA6.2)."""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text

from tests.conftest import auth_header

D = Decimal
CENT = D("0.01")
EXECUTIONS = "/api/v1/executions"

# Cas du tableau CA3 : lignes (montant du marché, %, taux, remise de ligne),
# lignes attendues (cumul, montant à facturer, HT, TVA), totaux attendus (HT, TVA, TTC).
CASES = [
    pytest.param(
        [
            ("1000.00", "100", "20", "0"),
            ("333.33", "100", "10", "0"),
            ("89.00", "100", "5.5", "0"),
            ("2.50", "100", "2.1", "0"),
            ("500.00", "100", "0", "0"),
        ],
        [
            ("1000.00", "1000.00", "1000.00", "200.00"),
            ("333.33", "333.33", "333.33", "33.33"),
            ("89.00", "89.00", "89.00", "4.90"),
            ("2.50", "2.50", "2.50", "0.05"),
            ("500.00", "500.00", "500.00", "0.00"),
        ],
        ("1924.83", "238.28", "2163.11"),
        id="plusieurs_taux",
    ),
    pytest.param(
        [("0.05", "100", "10", "0")],
        [("0.05", "0.05", "0.05", "0.01")],
        ("0.05", "0.01", "0.06"),
        id="demi_centime_tva",
    ),
    pytest.param(
        [("10.01", "50", "20", "0")],
        [("5.01", "5.01", "5.01", "1.00")],
        ("5.01", "1.00", "6.01"),
        id="demi_centime_cumul",
    ),
    pytest.param(
        [("1000.00", "0", "20", "0")],
        [("0.00", "0.00", "0.00", "0.00")],
        ("0.00", "0.00", "0.00"),
        id="montant_nul",
    ),
    pytest.param(
        [("1000.00", "100", "0", "0")],
        [("1000.00", "1000.00", "1000.00", "0.00")],
        ("1000.00", "0.00", "1000.00"),
        id="tva_zero",
    ),
    pytest.param(
        [("1000.00", "100", "20", "100")],
        [("1000.00", "1000.00", "0.00", "0.00")],
        ("0.00", "0.00", "0.00"),
        id="remise_100",
    ),
    pytest.param(
        [("0.10", "100", "10", "50")],
        [("0.10", "0.10", "0.05", "0.01")],
        ("0.05", "0.01", "0.06"),
        id="remise_et_demi_centime",
    ),
    pytest.param(
        [("-0.05", "100", "10", "0")],
        [("-0.05", "-0.05", "-0.05", "-0.01")],
        ("-0.05", "-0.01", "-0.06"),
        id="montant_negatif",
    ),
    pytest.param([], [], ("0.00", "0.00", "0.00"), id="sans_ligne"),
]
CASES_WITH_LINES = [case for case in CASES if case.id != "sans_ligne"]
MULTI_RATE = CASES[0].values
MULTI_RATE_BREAKDOWN = {
    D("20"): (D("1000.00"), D("200.00")),
    D("10"): (D("333.33"), D("33.33")),
    D("5.5"): (D("89.00"), D("4.90")),
    D("2.1"): (D("2.50"), D("0.05")),
    D("0"): (D("500.00"), D("0.00")),
}


@pytest_asyncio.fixture
async def org(db) -> dict:
    """Installation terminée, un membre propriétaire, un client et deux devis minimaux."""
    user_id, org_id, client_id = uuid4(), str(uuid4()), str(uuid4())
    quote_a, quote_b = str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, 'artisan@example.test', false)"),
        {"id": str(user_id)},
    )
    await db.execute(
        text("INSERT INTO organizations (id, name) VALUES (:id, 'Atelier Situations')"),
        {"id": org_id},
    )
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client Chantier')"),
        {"id": client_id, "oid": org_id},
    )
    for quote_id, number in ((quote_a, "DV-TEST-0001"), (quote_b, "DV-TEST-0002")):
        await db.execute(
            text(
                "INSERT INTO quotes (id, organization_id, number, issue_date) "
                "VALUES (:id, :oid, :number, :day)"
            ),
            {"id": quote_id, "oid": org_id, "number": number, "day": date.today()},
        )
    await db.commit()
    return {
        "user_id": user_id,
        "org_id": org_id,
        "client_id": client_id,
        "quotes": (quote_a, quote_b),
        "headers": {**auth_header(user_id, "artisan@example.test"), "X-Organization-Id": org_id},
    }


def _lines_body(specs: list, quotes: list | None = None) -> list[dict]:
    return [
        {
            "position": i,
            "description": f"Lot {i}",
            "vat_rate": rate,
            "discount_percent": discount,
            "total_contract": total_contract,
            "current_pct": pct,
            "source_quote_id": quotes[i] if quotes else None,
        }
        for i, (total_contract, pct, rate, discount) in enumerate(specs)
    ]


async def _create(main_client, org: dict, lines: list[dict]) -> str:
    response = await main_client.post(
        EXECUTIONS,
        json={"exec_type": "progress", "client_id": org["client_id"], "lines": lines},
        headers=org["headers"],
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def _validate(main_client, org: dict, exec_id: str) -> None:
    response = await main_client.post(f"{EXECUTIONS}/{exec_id}/validate", headers=org["headers"])
    assert response.status_code == 200, response.text


async def _invoice(main_client, org: dict, exec_id: str, mode: str = "global"):
    return await main_client.post(
        f"{EXECUTIONS}/{exec_id}/invoice", json={"grouping_mode": mode}, headers=org["headers"]
    )


async def _rows(db, sql: str, params: dict) -> list[tuple]:
    rows = (await db.execute(text(sql), params)).all()
    await db.commit()
    return [tuple(row) for row in rows]


async def _document_totals(db, exec_id: str) -> tuple:
    rows = await _rows(
        db,
        "SELECT subtotal_ht, total_vat, total_ttc FROM execution_documents WHERE id = :id",
        {"id": exec_id},
    )
    return rows[0]


async def _progress_lines(db, exec_id: str) -> list[tuple]:
    return await _rows(
        db,
        "SELECT cumulative_amount, line_invoice_amount, total_ht, total_vat "
        "FROM execution_lines WHERE execution_document_id = :id ORDER BY position",
        {"id": exec_id},
    )


async def _situation_by_rate(db, exec_id: str) -> dict:
    rows = await _rows(
        db,
        "SELECT vat_rate, SUM(total_ht), SUM(total_vat) FROM execution_lines "
        "WHERE execution_document_id = :id GROUP BY vat_rate",
        {"id": exec_id},
    )
    return {rate: (ht, vat) for rate, ht, vat in rows}


async def _invoices_by_rate(db, exec_id: str) -> dict:
    rows = await _rows(
        db,
        "SELECT il.vat_rate, SUM(il.total_ht), SUM(il.total_vat) FROM invoice_lines il "
        "JOIN invoices i ON i.id = il.invoice_id "
        "WHERE i.execution_document_id = :id GROUP BY il.vat_rate",
        {"id": exec_id},
    )
    return {rate: (ht, vat) for rate, ht, vat in rows}


async def _invoices(db, exec_id: str) -> list[tuple]:
    return await _rows(
        db,
        "SELECT id::text, subtotal_ht, total_vat, total_ttc, assigned_to::text FROM invoices "
        "WHERE execution_document_id = :id ORDER BY created_at",
        {"id": exec_id},
    )


def _decimals(values) -> tuple:
    return tuple(D(value) for value in values)


def _round(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


# ── CA1 et CA3.1 : montants enregistrés ─────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(("specs", "expected_lines", "expected_totals"), CASES)
async def test_situation_enregistre_les_montants_de_la_facture(
    main_client, db, org, specs, expected_lines, expected_totals
):
    exec_id = await _create(main_client, org, _lines_body(specs))

    assert (await _document_totals(db, exec_id), await _progress_lines(db, exec_id)) == (
        _decimals(expected_totals),
        [_decimals(line) for line in expected_lines],
    )
    previously = await _rows(
        db,
        "SELECT previously_invoiced FROM execution_lines WHERE execution_document_id = :id",
        {"id": exec_id},
    )
    assert all(value == D("0") for (value,) in previously)


@pytest.mark.asyncio
async def test_situation_plusieurs_taux_relue_par_l_api_et_ventilee_par_taux(main_client, db, org):
    specs, _, expected_totals = MULTI_RATE
    exec_id = await _create(main_client, org, _lines_body(specs))
    expected = _decimals(expected_totals)

    detail = await main_client.get(f"{EXECUTIONS}/{exec_id}", headers=org["headers"])
    listing = await main_client.get(EXECUTIONS, params={"exec_type": "progress"}, headers=org["headers"])

    assert detail.status_code == 200 and listing.status_code == 200
    item = next(i for i in listing.json()["items"] if i["id"] == exec_id)
    for body in (detail.json(), item):
        assert _decimals(str(body[key]) for key in ("subtotal_ht", "total_vat", "total_ttc")) == expected
    assert await _situation_by_rate(db, exec_id) == MULTI_RATE_BREAKDOWN


@pytest.mark.asyncio
async def test_modification_des_lignes_d_un_brouillon_recalcule_les_montants(main_client, db, org):
    specs, expected_lines, expected_totals = MULTI_RATE
    exec_id = await _create(main_client, org, _lines_body([("100.00", "100", "20", "0")]))

    response = await main_client.patch(
        f"{EXECUTIONS}/{exec_id}", json={"lines": _lines_body(specs)}, headers=org["headers"]
    )

    assert response.status_code == 200, response.text
    assert (await _document_totals(db, exec_id), await _progress_lines(db, exec_id)) == (
        _decimals(expected_totals),
        [_decimals(line) for line in expected_lines],
    )


async def _assert_invoice_rule(db, exec_id: str, require_vat: bool) -> None:
    """Chaque ligne suit la règle de la facture sur son montant à facturer enregistré ; totaux = sommes.
    `require_vat` : exiger une TVA non nulle (situation à montant à facturer et taux non nuls connus)."""
    lines = await _rows(
        db,
        "SELECT line_invoice_amount, COALESCE(discount_percent, 0), vat_rate, total_ht, total_vat "
        "FROM execution_lines WHERE execution_document_id = :id ORDER BY position",
        {"id": exec_id},
    )
    expected = []
    for amount, discount, rate, _, _ in lines:
        ht = _round(amount * (1 - discount / 100))
        expected.append((ht, _round(ht * rate / 100)))
    ht_sum = sum((ht for ht, _ in expected), D("0"))
    vat_sum = sum((vat for _, vat in expected), D("0"))

    assert ([(ht, vat) for *_, ht, vat in lines], await _document_totals(db, exec_id)) == (
        expected,
        (ht_sum, vat_sum, ht_sum + vat_sum),
    )
    if require_vat:
        assert vat_sum != 0


@pytest.mark.asyncio
async def test_situation_creee_depuis_un_contrat_suit_la_regle_de_la_facture(main_client, db, org):
    bpu_id, contract_id = str(uuid4()), str(uuid4())
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, document_type, status, issue_date) "
            "VALUES (:id, :oid, :cid, 'DV-TEST-BPU', 'bpu', 'accepted', :day)"
        ),
        {"id": bpu_id, "oid": org["org_id"], "cid": org["client_id"], "day": date.today()},
    )
    for position, (qty, price, rate) in enumerate(
        (("2", "500.00", "20"), ("1", "333.33", "10"), ("3", "29.67", "5.5"))
    ):
        ht = _round(D(qty) * D(price))
        await db.execute(
            text(
                "INSERT INTO quote_lines (id, quote_id, position, description, quantity, unit_price, "
                "vat_rate, discount_percent, total_ht, total_vat) "
                "VALUES (:id, :qid, :pos, :desc, :qty, :price, :rate, 0, :ht, :vat)"
            ),
            {
                "id": str(uuid4()), "qid": bpu_id, "pos": position, "desc": f"Poste {position}",
                "qty": qty, "price": price, "rate": rate, "ht": str(ht),
                "vat": str(_round(ht * D(rate) / 100)),
            },
        )
    await db.execute(
        text(
            "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, "
            "bpu_quote_id, created_by) VALUES (:id, :oid, :cid, 'progress_billing', 'CT-TEST-0001', :bpu, :uid)"
        ),
        {"id": contract_id, "oid": org["org_id"], "cid": org["client_id"], "bpu": bpu_id, "uid": str(org["user_id"])},
    )
    await db.commit()
    from_contract = f"{EXECUTIONS}/from-contract/{contract_id}"

    first = await main_client.post(from_contract, json={"exec_type": "progress"}, headers=org["headers"])
    assert first.status_code == 201, first.text
    first_id = first.json()["id"]
    detail = (await main_client.get(f"{EXECUTIONS}/{first_id}", headers=org["headers"])).json()
    lines = [
        {
            "position": ln["position"],
            "description": ln["description"],
            "vat_rate": str(ln["vat_rate"]),
            "total_contract": str(ln["total_contract"]),
            "current_pct": "50",
            "source_line_id": ln["source_line_id"],
            "source_quote_id": ln["source_quote_id"],
        }
        for ln in detail["lines"]
    ]
    patched = await main_client.patch(f"{EXECUTIONS}/{first_id}", json={"lines": lines}, headers=org["headers"])
    assert patched.status_code == 200, patched.text
    await _validate(main_client, org, first_id)
    await _assert_invoice_rule(db, first_id, require_vat=True)
    invoiced = await _invoice(main_client, org, first_id)
    assert invoiced.status_code == 200, invoiced.text
    second = await main_client.post(from_contract, json={"exec_type": "progress"}, headers=org["headers"])
    assert second.status_code == 201, second.text

    # La 2e situation est pré-remplie à 50 % : son montant à facturer dépend du déjà facturé
    # (défaut R1, sujet D) ; seule la règle de la facture est exigée, pas une TVA non nulle.
    await _assert_invoice_rule(db, second.json()["id"], require_vat=False)


# ── CA2 et CA3.2 : identique à la facture issue ─────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(("specs", "expected_lines", "expected_totals"), CASES_WITH_LINES)
async def test_facture_issue_a_les_totaux_de_la_situation(
    main_client, db, org, specs, expected_lines, expected_totals
):
    exec_id = await _create(main_client, org, _lines_body(specs))
    await _validate(main_client, org, exec_id)

    response = await _invoice(main_client, org, exec_id)

    assert response.status_code == 200, response.text
    invoices = await _invoices(db, exec_id)
    assert len(invoices) == 1
    assert invoices[0][1:4] == await _document_totals(db, exec_id) == _decimals(expected_totals)


@pytest.mark.asyncio
async def test_situation_sans_ligne_n_est_pas_facturable(main_client, db, org):
    exec_id = await _create(main_client, org, [])
    await _validate(main_client, org, exec_id)

    response = await _invoice(main_client, org, exec_id)

    assert response.status_code == 422
    assert response.json()["detail"] == "Aucune ligne facturable"
    assert await _rows(db, "SELECT COUNT(*) FROM invoices", {}) == [(0,)]


@pytest.mark.asyncio
async def test_facture_globale_ventilee_par_taux_comme_la_situation(main_client, db, org):
    specs, _, _ = MULTI_RATE
    exec_id = await _create(main_client, org, _lines_body(specs))
    await _validate(main_client, org, exec_id)

    response = await _invoice(main_client, org, exec_id)

    assert response.status_code == 200, response.text
    invoices = await _invoices(db, exec_id)
    assert len(invoices) == 1
    assert invoices[0][1:4] == await _document_totals(db, exec_id)
    assert await _invoices_by_rate(db, exec_id) == await _situation_by_rate(db, exec_id)


@pytest.mark.asyncio
async def test_factures_par_origine_somment_les_montants_de_la_situation(main_client, db, org):
    specs, _, _ = MULTI_RATE
    quote_a, quote_b = org["quotes"]
    exec_id = await _create(
        main_client, org, _lines_body(specs, [quote_a, quote_a, quote_a, quote_b, quote_b])
    )
    await _validate(main_client, org, exec_id)

    response = await _invoice(main_client, org, exec_id, "by_origin")

    assert response.status_code == 200, response.text
    invoices = await _invoices(db, exec_id)
    assert len(invoices) == 2
    sums = tuple(sum((inv[k] for inv in invoices), D("0")) for k in (1, 2, 3))
    assert sums == await _document_totals(db, exec_id)
    assert await _invoices_by_rate(db, exec_id) == await _situation_by_rate(db, exec_id)


@pytest.mark.asyncio
async def test_facture_issue_assignee_a_l_utilisateur_qui_facture(main_client, db, org):
    exec_id = await _create(main_client, org, _lines_body([("1000.00", "100", "20", "0")]))
    await _validate(main_client, org, exec_id)

    response = await _invoice(main_client, org, exec_id)

    assert response.status_code == 200, response.text
    invoices = await _invoices(db, exec_id)
    assert len(invoices) == 1
    assert invoices[0][4] == str(org["user_id"])
    assert response.json() == {"invoices": [{"invoice_id": invoices[0][0], "invoice_number": None}]}


# ── CA6.2 : une situation enregistrée n'est jamais recalculée ───────────────


async def _insert_legacy_situation(db, org: dict) -> str:
    """Situation enregistrée comme avant la correction : TVA à 0, lignes à 0."""
    exec_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO execution_documents (id, organization_id, exec_type, number, client_id, status, "
            "subtotal_ht, total_vat, total_ttc) "
            "VALUES (:id, :oid, 'progress', 'SA-TEST-0001', :cid, 'draft', 1000.00, 0, 1000.00)"
        ),
        {"id": exec_id, "oid": org["org_id"], "cid": org["client_id"]},
    )
    await db.execute(
        text(
            "INSERT INTO execution_lines (id, execution_document_id, position, description, vat_rate, "
            "total_contract, previous_pct, current_pct, cumulative_amount, previously_invoiced, "
            "line_invoice_amount, total_ht, total_vat) "
            "VALUES (:id, :eid, 0, 'Lot ancien', 20, 1000.00, 0, 100, 1000.00, 0, 1000.00, 0, 0)"
        ),
        {"id": str(uuid4()), "eid": exec_id},
    )
    await db.commit()
    return exec_id


LEGACY_TOTALS = (D("1000.00"), D("0.00"), D("1000.00"))
LEGACY_LINES = [(D("1000.00"), D("1000.00"), D("0.00"), D("0.00"))]


@pytest.mark.asyncio
async def test_situation_existante_validee_garde_ses_totaux(main_client, db, org):
    exec_id = await _insert_legacy_situation(db, org)

    await _validate(main_client, org, exec_id)
    detail = await main_client.get(f"{EXECUTIONS}/{exec_id}", headers=org["headers"])

    assert detail.status_code == 200
    assert (await _document_totals(db, exec_id), await _progress_lines(db, exec_id)) == (
        LEGACY_TOTALS,
        LEGACY_LINES,
    )


@pytest.mark.asyncio
async def test_situation_existante_facturee_garde_ses_totaux(main_client, db, org):
    exec_id = await _insert_legacy_situation(db, org)
    await _validate(main_client, org, exec_id)

    response = await _invoice(main_client, org, exec_id)

    assert response.status_code == 200, response.text
    assert (await _document_totals(db, exec_id), await _progress_lines(db, exec_id)) == (
        LEGACY_TOTALS,
        LEGACY_LINES,
    )
