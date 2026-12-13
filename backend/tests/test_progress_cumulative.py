# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Cumul des situations d'avancement : précédent calculé par le serveur, refus, gardes
de validation et de facturation (spec cumul-situations, CA1 à CA4)."""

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
INVOICES = "/api/v1/invoices"

# Marché du CA1 : (désignation, montant à quantité 1, taux de TVA)
MARKET = [
    ("Gros œuvre", "10000.00", "20"),
    ("Menuiseries", "3333.33", "10"),
    ("Isolation", "1234.57", "5.5"),
]
PCTS = {1: ("30", "33.33", "50"), 2: ("65", "66.67", "50"), 3: ("100", "100", "100")}


def _line(prev_pct, pct, cumulative, previously, to_invoice, vat) -> tuple:
    """Ligne attendue : % précédent, % cumulé, cumulé, déjà facturé, à facturer, HT (= à facturer), TVA."""
    return tuple(D(v) for v in (prev_pct, pct, cumulative, previously, to_invoice, to_invoice, vat))


EXPECTED_LINES = {
    1: [
        _line("0", "30", "3000.00", "0.00", "3000.00", "600.00"),
        _line("0", "33.33", "1111.00", "0.00", "1111.00", "111.10"),
        _line("0", "50", "617.29", "0.00", "617.29", "33.95"),
    ],
    2: [
        _line("30", "65", "6500.00", "3000.00", "3500.00", "700.00"),
        _line("33.33", "66.67", "2222.33", "1111.00", "1111.33", "111.13"),
        _line("50", "50", "617.29", "617.29", "0.00", "0.00"),
    ],
    3: [
        _line("65", "100", "10000.00", "6500.00", "3500.00", "700.00"),
        _line("66.67", "100", "3333.33", "2222.33", "1111.00", "111.10"),
        _line("50", "100", "1234.57", "617.29", "617.28", "33.95"),
    ],
}
EXPECTED_TOTALS = {
    1: (D("4728.29"), D("745.05"), D("5473.34")),
    2: (D("4611.33"), D("811.13"), D("5422.46")),
    3: (D("5228.28"), D("845.05"), D("6073.33")),
}
ZERO_TOTALS = (D("0.00"), D("0.00"), D("0.00"))
MSG_OVER_100 = "Ligne 1 : le pourcentage cumulé ne peut pas dépasser 100 %."
MSG_VALIDATE_STALE = (
    "Une situation précédente a été validée depuis le dernier enregistrement de celle-ci : "
    "enregistrez de nouveau ses lignes avant de la valider."
)
MSG_INVOICE_STALE = (
    "Le déjà facturé de cette situation ne correspond pas aux situations précédentes : "
    "elle ne peut pas être facturée."
)


def _round(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


async def _rows(db, sql: str, params: dict | None = None) -> list[tuple]:
    rows = (await db.execute(text(sql), params or {})).all()
    await db.commit()
    return [tuple(row) for row in rows]


async def _insert_quote(db, m: dict, number: str, document_type: str, status: str, specs, **extra) -> tuple:
    """Devis (ou BPU, avenant) de lignes à quantité 1 ; rend (id du devis, ids des lignes)."""
    quote_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, document_type, status, issue_date, "
            "contract_id, is_avenant) VALUES (:id, :oid, :cid, :number, :dtype, :status, :day, :ctid, :avenant)"
        ),
        {
            "id": quote_id, "oid": m["org_id"], "cid": m["client_id"], "number": number,
            "dtype": document_type, "status": status, "day": date.today(),
            "ctid": extra.get("contract_id"), "avenant": extra.get("is_avenant", False),
        },
    )
    line_ids = []
    for position, (description, price, rate) in enumerate(specs):
        line_id = str(uuid4())
        await db.execute(
            text(
                "INSERT INTO quote_lines (id, quote_id, position, description, quantity, unit_price, "
                "vat_rate, discount_percent, total_ht, total_vat) "
                "VALUES (:id, :qid, :pos, :desc, 1, :price, :rate, 0, :price, :vat)"
            ),
            {
                "id": line_id, "qid": quote_id, "pos": position, "desc": description, "price": price,
                "rate": rate, "vat": str(_round(D(price) * D(rate) / 100)),
            },
        )
        line_ids.append(line_id)
    await db.commit()
    return quote_id, line_ids


@pytest_asyncio.fixture
async def market(db) -> dict:
    """Installation terminée, propriétaire, client, BPU accepté de trois lignes, contrat qui le porte."""
    user_id, org_id, client_id, contract_id = uuid4(), str(uuid4()), str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, 'chantier@example.test', false)"),
        {"id": str(user_id)},
    )
    await db.execute(
        text("INSERT INTO organizations (id, name) VALUES (:id, 'Entreprise Cumul')"), {"id": org_id}
    )
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Maître d''ouvrage')"),
        {"id": client_id, "oid": org_id},
    )
    await db.commit()
    m = {
        "user_id": user_id,
        "org_id": org_id,
        "client_id": client_id,
        "contract_id": contract_id,
        "headers": {**auth_header(user_id, "chantier@example.test"), "X-Organization-Id": org_id},
    }
    m["bpu_id"], m["line_ids"] = await _insert_quote(db, m, "DV-CUMUL-BPU", "bpu", "accepted", MARKET)
    await db.execute(
        text(
            "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, "
            "bpu_quote_id, created_by) VALUES (:id, :oid, :cid, 'progress_billing', 'CT-CUMUL-0001', :bpu, :uid)"
        ),
        {"id": contract_id, "oid": org_id, "cid": client_id, "bpu": m["bpu_id"], "uid": str(user_id)},
    )
    await db.commit()
    return m


# ── Appels HTTP ─────────────────────────────────────────────────────────────


async def _from_contract(main_client, m: dict) -> str:
    response = await main_client.post(
        f"{EXECUTIONS}/from-contract/{m['contract_id']}", json={"exec_type": "progress"}, headers=m["headers"]
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def _detail_lines(main_client, m: dict, exec_id: str) -> list[dict]:
    response = await main_client.get(f"{EXECUTIONS}/{exec_id}", headers=m["headers"])
    assert response.status_code == 200, response.text
    return response.json()["lines"]


def _body(lines: list[dict], pcts, **extra) -> list[dict]:
    """Lignes à envoyer, relues par GET : jamais de previous_pct ni de previously_invoiced (sauf `extra`)."""
    return [
        {
            "position": ln["position"],
            "description": ln["description"],
            "vat_rate": str(ln["vat_rate"]),
            "total_contract": str(ln["total_contract"]),
            "current_pct": pct,
            "source_line_id": ln["source_line_id"],
            "source_quote_id": ln["source_quote_id"],
            **extra,
        }
        for ln, pct in zip(lines, pcts, strict=True)
    ]


async def _patch_lines(main_client, m: dict, exec_id: str, lines: list[dict]):
    return await main_client.patch(f"{EXECUTIONS}/{exec_id}", json={"lines": lines}, headers=m["headers"])


async def _set_pcts(main_client, m: dict, exec_id: str, pcts, **extra) -> None:
    lines = await _detail_lines(main_client, m, exec_id)
    response = await _patch_lines(main_client, m, exec_id, _body(lines, pcts, **extra))
    assert response.status_code == 200, response.text


async def _post_situation(main_client, m: dict, lines: list[dict]):
    return await main_client.post(
        EXECUTIONS,
        json={
            "exec_type": "progress",
            "client_id": m["client_id"],
            "contract_id": m["contract_id"],
            "source_quote_id": m["bpu_id"],
            "lines": lines,
        },
        headers=m["headers"],
    )


async def _validate(main_client, m: dict, exec_id: str) -> None:
    response = await main_client.post(f"{EXECUTIONS}/{exec_id}/validate", headers=m["headers"])
    assert response.status_code == 200, response.text


async def _invoice(main_client, m: dict, exec_id: str) -> str:
    response = await main_client.post(
        f"{EXECUTIONS}/{exec_id}/invoice", json={"grouping_mode": "global"}, headers=m["headers"]
    )
    assert response.status_code == 200, response.text
    return response.json()["invoices"][0]["invoice_id"]


async def _situation(main_client, m: dict, pcts, *, invoice: bool = True) -> str:
    """Situation `from-contract`, lignes aux % donnés, validée, facturée si demandé."""
    exec_id = await _from_contract(main_client, m)
    await _set_pcts(main_client, m, exec_id, pcts)
    await _validate(main_client, m, exec_id)
    if invoice:
        await _invoice(main_client, m, exec_id)
    return exec_id


# ── Lectures en base ────────────────────────────────────────────────────────


async def _progress_lines(db, exec_id: str) -> list[tuple]:
    return await _rows(
        db,
        "SELECT previous_pct, current_pct, cumulative_amount, previously_invoiced, line_invoice_amount, "
        "total_ht, total_vat FROM execution_lines WHERE execution_document_id = :id ORDER BY position",
        {"id": exec_id},
    )


async def _totals(db, exec_id: str) -> tuple:
    rows = await _rows(
        db, "SELECT subtotal_ht, total_vat, total_ttc FROM execution_documents WHERE id = :id", {"id": exec_id}
    )
    return rows[0]


async def _state(db, exec_id: str) -> tuple:
    """Tout ce qu'un refus ne doit pas changer : compteurs, en-tête, lignes."""
    counts = await _rows(
        db, "SELECT (SELECT COUNT(*) FROM execution_documents), (SELECT COUNT(*) FROM invoices)"
    )
    doc = await _rows(
        db,
        "SELECT status, subtotal_ht, total_vat, total_ttc, invoice_id FROM execution_documents WHERE id = :id",
        {"id": exec_id},
    )
    lines = await _rows(
        db,
        "SELECT position, description, source_line_id::text, total_contract, previous_pct, current_pct, "
        "cumulative_amount, previously_invoiced, line_invoice_amount, total_ht, total_vat "
        "FROM execution_lines WHERE execution_document_id = :id ORDER BY position",
        {"id": exec_id},
    )
    return counts, doc, lines


async def _invoice_ids(db, exec_id: str) -> list[str]:
    rows = await _rows(
        db, "SELECT id::text FROM invoices WHERE execution_document_id = :id ORDER BY created_at", {"id": exec_id}
    )
    return [row[0] for row in rows]


async def _invoice_snapshot(db, invoice_id: str) -> tuple:
    head = await _rows(
        db,
        "SELECT number, status, subtotal_ht, total_vat, total_ttc FROM invoices WHERE id = :id",
        {"id": invoice_id},
    )
    lines = await _rows(
        db,
        "SELECT position, description, quantity, unit_price, vat_rate, discount_percent, total_ht, total_vat "
        "FROM invoice_lines WHERE invoice_id = :id ORDER BY position",
        {"id": invoice_id},
    )
    return head, lines


async def _by_rate(db, sql: str, exec_id: str) -> dict:
    return {rate: (ht, vat) for rate, ht, vat in await _rows(db, sql, {"id": exec_id})}


async def _total_invoiced(db, m: dict) -> Decimal:
    rows = await _rows(db, "SELECT total_invoiced FROM contracts WHERE id = :id", {"id": m["contract_id"]})
    return rows[0][0]


async def _scenario(main_client, db, m: dict) -> dict:
    """Parcours du CA1 : trois situations from-contract, PATCH, validation, facturation ;
    facture de S1 validée avant S2. Relevés intermédiaires pour CA1.4 à CA1.6."""
    run: dict = {"ids": {}, "invoices": {}, "before_patch": {}, "total_invoiced": {}}
    for k in (1, 2, 3):
        exec_id = await _from_contract(main_client, m)
        run["ids"][k] = exec_id
        run["before_patch"][k] = (await _progress_lines(db, exec_id), await _totals(db, exec_id))
        await _set_pcts(main_client, m, exec_id, PCTS[k])
        await _validate(main_client, m, exec_id)
        run["invoices"][k] = await _invoice(main_client, m, exec_id)
        run["total_invoiced"][k] = await _total_invoiced(db, m)
        if k == 1:
            response = await main_client.post(f"{INVOICES}/{run['invoices'][1]}/validate", headers=m["headers"])
            assert response.status_code == 200, response.text
            run["s1_invoice_validated"] = await _invoice_snapshot(db, run["invoices"][1])
    return run


async def _insert_validated_situation(db, org_id: str, client_id: str, m: dict, number: str, lines) -> str:
    """Situation insérée au statut validated (validée maintenant), sur le contrat et les lignes du marché de `m`.
    `lines` : (ligne du marché, % cumulé) ; précédents à 0, tout le cumul à facturer (code d'avant le sujet)."""
    exec_id = str(uuid4())
    rows = []
    for position, (index, pct) in enumerate(lines):
        _, price, rate = MARKET[index]
        cumulative = _round(D(price) * D(pct) / 100)
        rows.append((position, index, pct, rate, price, cumulative, _round(cumulative * D(rate) / 100)))
    ht = sum((row[5] for row in rows), D("0"))
    vat = sum((row[6] for row in rows), D("0"))
    await db.execute(
        text(
            "INSERT INTO execution_documents (id, organization_id, exec_type, number, client_id, source_quote_id, "
            "contract_id, status, subtotal_ht, total_vat, total_ttc, validated_at) "
            "VALUES (:id, :oid, 'progress', :number, :cid, :bpu, :ctid, 'validated', :ht, :vat, :ttc, now())"
        ),
        {
            "id": exec_id, "oid": org_id, "number": number, "cid": client_id, "bpu": m["bpu_id"],
            "ctid": m["contract_id"], "ht": str(ht), "vat": str(vat), "ttc": str(ht + vat),
        },
    )
    for position, index, pct, rate, price, cumulative, line_vat in rows:
        await db.execute(
            text(
                "INSERT INTO execution_lines (id, execution_document_id, source_line_id, source_quote_id, position, "
                "description, vat_rate, total_contract, previous_pct, current_pct, cumulative_amount, "
                "previously_invoiced, line_invoice_amount, total_ht, total_vat) "
                "VALUES (:id, :eid, :slid, :bpu, :pos, :desc, :rate, :price, 0, :pct, :cum, 0, :cum, :cum, :vat)"
            ),
            {
                "id": str(uuid4()), "eid": exec_id, "slid": m["line_ids"][index], "bpu": m["bpu_id"],
                "pos": position, "desc": MARKET[index][0], "rate": rate, "price": price, "pct": pct,
                "cum": str(cumulative), "vat": str(line_vat),
            },
        )
    await db.commit()
    return exec_id


# ── CA1 : trois situations sur un marché à trois taux ───────────────────────


@pytest.mark.asyncio
async def test_lignes_des_trois_situations_au_centime(main_client, db, market):
    # CA1.1
    run = await _scenario(main_client, db, market)

    for k in (1, 2, 3):
        assert (k, await _progress_lines(db, run["ids"][k])) == (k, EXPECTED_LINES[k])


@pytest.mark.asyncio
async def test_totaux_de_chaque_situation_egaux_a_sa_facture_et_par_taux(main_client, db, market):
    # CA1.2
    run = await _scenario(main_client, db, market)

    for k in (1, 2, 3):
        exec_id = run["ids"][k]
        head, _ = await _invoice_snapshot(db, run["invoices"][k])
        assert (k, await _totals(db, exec_id), head[0][2:]) == (k, EXPECTED_TOTALS[k], EXPECTED_TOTALS[k])
        situation_by_rate = await _by_rate(
            db,
            "SELECT vat_rate, SUM(total_ht), SUM(total_vat) FROM execution_lines "
            "WHERE execution_document_id = :id GROUP BY vat_rate",
            exec_id,
        )
        invoice_by_rate = await _by_rate(
            db,
            "SELECT il.vat_rate, SUM(il.total_ht), SUM(il.total_vat) FROM invoice_lines il "
            "JOIN invoices i ON i.id = il.invoice_id WHERE i.execution_document_id = :id GROUP BY il.vat_rate",
            exec_id,
        )
        assert (k, invoice_by_rate) == (k, situation_by_rate)


@pytest.mark.asyncio
async def test_somme_des_factures_egale_le_marche_par_ligne(main_client, db, market):
    # CA1.3
    run = await _scenario(main_client, db, market)

    per_position: dict[int, Decimal] = {}
    subtotal = D("0")
    for k in (1, 2, 3):
        head, lines = await _invoice_snapshot(db, run["invoices"][k])
        subtotal += head[0][2]
        for position, *_, total_ht, _vat in lines:
            per_position[position] = per_position.get(position, D("0")) + total_ht
    cumulative_s3 = sum((line[2] for line in await _progress_lines(db, run["ids"][3])), D("0"))

    assert per_position == {0: D("10000.00"), 1: D("3333.33"), 2: D("1234.57")}
    assert subtotal == cumulative_s3 == D("14567.90")


@pytest.mark.asyncio
async def test_situation_suivante_pre_remplie_avec_le_precedent(main_client, db, market):
    # CA1.4
    run = await _scenario(main_client, db, market)

    for k in (2, 3):
        lines, totals = run["before_patch"][k]
        # Précédent = % de la situation précédente ; déjà facturé = son déjà facturé + son à facturer
        expected = [(p[1], p[1], p[2], p[3] + p[4], D("0.00")) for p in EXPECTED_LINES[k - 1]]
        assert (k, [line[:5] for line in lines], totals) == (k, expected, ZERO_TOTALS)


@pytest.mark.asyncio
async def test_total_facture_du_contrat_apres_chaque_situation(main_client, db, market):
    # CA1.5
    run = await _scenario(main_client, db, market)

    assert run["total_invoiced"] == {1: D("4728.29"), 2: D("9339.62"), 3: D("14567.90")}


@pytest.mark.asyncio
async def test_facture_validee_de_la_premiere_situation_inchangee(main_client, db, market):
    # CA1.6
    run = await _scenario(main_client, db, market)

    head, lines = run["s1_invoice_validated"]
    assert head[0][1] == "validated" and head[0][0] is not None and lines
    assert await _invoice_snapshot(db, run["invoices"][1]) == run["s1_invoice_validated"]


# ── CA2 : corriger un brouillon sans fausser le cumul ───────────────────────


def _previous(lines: list[tuple]) -> list[tuple]:
    return [(line[0], line[3]) for line in lines]


@pytest.mark.asyncio
async def test_deux_patch_d_un_brouillon_gardent_le_precedent(main_client, db, market):
    # CA2.1
    await _situation(main_client, market, PCTS[1])
    s2 = await _from_contract(main_client, market)

    await _set_pcts(main_client, market, s2, ("70", "70", "60"))
    after_first = await _progress_lines(db, s2)
    await _set_pcts(main_client, market, s2, PCTS[2])
    after_second = await _progress_lines(db, s2)

    assert (after_second, await _totals(db, s2)) == (EXPECTED_LINES[2], EXPECTED_TOTALS[2])
    assert _previous(after_first) == _previous(after_second)


@pytest.mark.asyncio
async def test_precedent_envoye_par_le_client_ignore(main_client, db, market):
    # CA2.2
    await _situation(main_client, market, PCTS[1])
    s2 = await _from_contract(main_client, market)

    await _set_pcts(main_client, market, s2, PCTS[2], previous_pct="0", previously_invoiced="0")

    assert (await _progress_lines(db, s2), await _totals(db, s2)) == (EXPECTED_LINES[2], EXPECTED_TOTALS[2])


@pytest.mark.asyncio
async def test_patch_sans_lignes_ne_change_ni_lignes_ni_totaux(main_client, db, market):
    # CA2.3
    await _situation(main_client, market, PCTS[1])
    s2 = await _from_contract(main_client, market)
    await _set_pcts(main_client, market, s2, PCTS[2])
    before = await _state(db, s2)

    response = await main_client.patch(
        f"{EXECUTIONS}/{s2}", json={"period_label": "Juin"}, headers=market["headers"]
    )

    assert response.status_code == 200, response.text
    assert await _state(db, s2) == before


@pytest.mark.asyncio
async def test_situation_validee_ou_facturee_non_modifiable(main_client, db, market):
    # CA2.4
    s1 = await _situation(main_client, market, PCTS[1], invoice=False)
    lines = await _detail_lines(main_client, market, s1)
    before = await _state(db, s1)

    for status in ("validated", "invoiced"):
        if status == "invoiced":
            await _invoice(main_client, market, s1)
            before = await _state(db, s1)
        patched = await _patch_lines(main_client, market, s1, _body(lines, ("90", "90", "90")))
        deleted = await main_client.delete(f"{EXECUTIONS}/{s1}", headers=market["headers"])

        assert (status, patched.status_code, deleted.status_code) == (status, 409, 409)
        assert await _state(db, s1) == before


# ── CA3 : refus avec un message clair ───────────────────────────────────────


async def _second_draft(main_client, market) -> tuple[str, list[dict]]:
    await _situation(main_client, market, PCTS[1])
    s2 = await _from_contract(main_client, market)
    return s2, await _detail_lines(main_client, market, s2)


@pytest.mark.asyncio
async def test_refus_pourcentage_inferieur_au_precedent(main_client, db, market):
    # CA3.1
    s2, lines = await _second_draft(main_client, market)
    before = await _state(db, s2)

    response = await _patch_lines(main_client, market, s2, _body(lines, ("20", "66.67", "50")))

    assert response.status_code == 422, response.text
    detail = response.json()["detail"]
    assert detail.startswith("Ligne 1 : le pourcentage cumulé (")
    assert "ne peut pas être inférieur à celui des situations précédentes (" in detail
    assert await _state(db, s2) == before


@pytest.mark.asyncio
async def test_refus_pourcentage_au_dela_de_100_par_patch(main_client, db, market):
    # CA3.2 (PATCH d'une situation)
    s2, lines = await _second_draft(main_client, market)
    before = await _state(db, s2)

    response = await _patch_lines(main_client, market, s2, _body(lines, ("120", "66.67", "50")))

    assert response.status_code == 422, response.text
    assert MSG_OVER_100 in response.json()["detail"]
    assert await _state(db, s2) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("exec_type", ["progress", "order"])
async def test_refus_pourcentage_au_dela_de_100_par_creation(main_client, db, market, exec_type):
    # CA3.2 (POST /executions, situation et commande)
    line = {
        "position": 0, "description": "Lot", "vat_rate": "20", "quantity": "1", "unit_price": "100.00",
        "total_contract": "100.00", "current_pct": "120",
    }

    response = await main_client.post(
        EXECUTIONS,
        json={"exec_type": exec_type, "client_id": market["client_id"], "lines": [line]},
        headers=market["headers"],
    )

    assert response.status_code == 422, response.text
    assert MSG_OVER_100 in response.json()["detail"]
    assert await _rows(db, "SELECT COUNT(*) FROM execution_documents") == [(0,)]


@pytest.mark.asyncio
async def test_refus_creation_directe_sous_le_precedent(main_client, db, market):
    # CA3.3
    s1 = await _situation(main_client, market, PCTS[1], invoice=False)
    lines = await _detail_lines(main_client, market, s1)
    before = await _state(db, s1)

    response = await _post_situation(main_client, market, _body(lines, ("20", "33.33", "50")))

    assert response.status_code == 422, response.text
    assert response.json()["detail"].startswith("Ligne 1 : le pourcentage cumulé (")
    assert await _state(db, s1) == before


@pytest.mark.asyncio
async def test_refus_montant_cumule_inferieur_au_deja_facture(main_client, db, market):
    # CA3.4
    s2, lines = await _second_draft(main_client, market)
    before = await _state(db, s2)
    body = _body(lines, PCTS[2])
    body[0]["total_contract"] = "2000.00"

    response = await _patch_lines(main_client, market, s2, body)

    assert response.status_code == 422, response.text
    detail = response.json()["detail"]
    assert detail.startswith("Ligne 1 : le montant cumulé (")
    assert "est inférieur au déjà facturé (" in detail
    assert await _state(db, s2) == before


@pytest.mark.asyncio
async def test_refus_ligne_du_marche_en_double(main_client, db, market):
    # CA3.5
    s1 = await _from_contract(main_client, market)
    first = (await _detail_lines(main_client, market, s1))[0]
    before = await _state(db, s1)
    body = _body([first, first], ("30", "10"))
    body[1]["position"] = 1

    response = await _patch_lines(main_client, market, s1, body)

    assert response.status_code == 422, response.text
    assert response.json()["detail"] == "Ligne 2 : cette ligne du marché figure déjà dans la situation."
    assert await _state(db, s1) == before


# ── CA4 : cas limites ───────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_premiere_situation_du_contrat_sans_precedent(main_client, db, market):
    # CA4.1 (première situation)
    s1 = await _situation(main_client, market, PCTS[1], invoice=False)

    assert await _progress_lines(db, s1) == EXPECTED_LINES[1]


@pytest.mark.asyncio
async def test_situations_d_un_devis_sans_contrat(main_client, db, market):
    # CA4.1 (engagement = devis)
    quote_id, _ = await _insert_quote(db, market, "DV-CUMUL-0001", "devis", "accepted", MARKET)
    from_quote = f"{EXECUTIONS}/from-quote/{quote_id}"

    first = await main_client.post(from_quote, json={"exec_type": "progress"}, headers=market["headers"])
    assert first.status_code == 201, first.text
    first_id = first.json()["id"]
    assert _previous(await _progress_lines(db, first_id)) == [(D("0"), D("0"))] * 3
    await _set_pcts(main_client, market, first_id, PCTS[1])
    await _validate(main_client, market, first_id)
    second = await main_client.post(from_quote, json={"exec_type": "progress"}, headers=market["headers"])
    assert second.status_code == 201, second.text

    assert _previous(await _progress_lines(db, second.json()["id"])) == [
        (line[1], line[4]) for line in EXPECTED_LINES[1]
    ]


@pytest.mark.asyncio
async def test_situation_a_100_d_emblee_puis_suivante_a_zero(main_client, db, market):
    # CA4.2
    s1 = await _situation(main_client, market, PCTS[3])
    assert [line[4:] for line in await _progress_lines(db, s1)] == [
        (D("10000.00"), D("10000.00"), D("2000.00")),
        (D("3333.33"), D("3333.33"), D("333.33")),
        (D("1234.57"), D("1234.57"), D("67.90")),
    ]
    assert await _totals(db, s1) == (D("14567.90"), D("2401.23"), D("16969.13"))

    s2 = await _from_contract(main_client, market)
    assert ([line[4] for line in await _progress_lines(db, s2)], await _totals(db, s2)) == (
        [D("0.00")] * 3,
        ZERO_TOTALS,
    )
    await _set_pcts(main_client, market, s2, PCTS[3])
    assert await _totals(db, s2) == ZERO_TOTALS
    lines = await _detail_lines(main_client, market, s2)
    refused = await _patch_lines(main_client, market, s2, _body(lines, ("100.01", "100", "100")))
    assert refused.status_code == 422, refused.text
    assert MSG_OVER_100 in refused.json()["detail"]


@pytest.mark.asyncio
async def test_situation_sans_avancement_facturee_a_zero(main_client, db, market):
    # CA4.3
    s1 = await _from_contract(main_client, market)
    await _set_pcts(main_client, market, s1, ("0", "0", "0"))
    assert await _totals(db, s1) == ZERO_TOTALS
    await _validate(main_client, market, s1)

    invoice_id = await _invoice(main_client, market, s1)

    head, _ = await _invoice_snapshot(db, invoice_id)
    assert (head[0][1], head[0][2:]) == ("draft", ZERO_TOTALS)


@pytest.mark.asyncio
async def test_ligne_ajoutee_par_avenant_entre_deux_situations(main_client, db, market):
    # CA4.4
    await _situation(main_client, market, PCTS[1])
    await _insert_quote(
        db, market, "DV-CUMUL-AV1", "devis", "accepted", [("Extension", "2000.00", "20")],
        contract_id=market["contract_id"], is_avenant=True,
    )
    s2 = await _from_contract(main_client, market)

    before = await _progress_lines(db, s2)
    assert _previous(before) == [(line[1], line[4]) for line in EXPECTED_LINES[1]] + [(D("0"), D("0"))]
    await _set_pcts(main_client, market, s2, (*PCTS[2], "50"))
    lines = await _progress_lines(db, s2)
    assert lines[:3] == EXPECTED_LINES[2]
    assert lines[3] == _line("0", "50", "1000.00", "0.00", "1000.00", "200.00")
    assert await _totals(db, s2) == (D("5611.33"), D("1011.13"), D("6622.46"))


@pytest.mark.asyncio
async def test_demi_centime_sur_un_cumul(main_client, db, market):
    # CA4.5
    run = await _scenario(main_client, db, market)

    l3 = [(await _progress_lines(db, run["ids"][k]))[2][4] for k in (1, 2, 3)]
    assert l3 == [D("617.29"), D("0.00"), D("617.28")]
    assert sum(l3, D("0")) == D("1234.57")


@pytest.mark.asyncio
async def test_situation_supprimee_au_milieu(main_client, db, market):
    # CA4.6
    s1 = await _situation(main_client, market, PCTS[1])
    s2 = await _from_contract(main_client, market)
    await _set_pcts(main_client, market, s2, PCTS[2])
    deleted = await main_client.delete(f"{EXECUTIONS}/{s2}", headers=market["headers"])
    assert deleted.status_code == 200, deleted.text

    s3 = await _from_contract(main_client, market)
    assert _previous(await _progress_lines(db, s3)) == [(line[1], line[4]) for line in EXPECTED_LINES[1]]
    await _set_pcts(main_client, market, s3, PCTS[3])

    assert [line[4:] for line in await _progress_lines(db, s3)] == [
        (D("7000.00"), D("7000.00"), D("1400.00")),
        (D("2222.33"), D("2222.33"), D("222.23")),
        (D("617.28"), D("617.28"), D("33.95")),
    ]
    assert await _totals(db, s3) == (D("9839.61"), D("1656.18"), D("11495.79"))
    assert (await _totals(db, s1))[0] + (await _totals(db, s3))[0] == D("14567.90")


@pytest.mark.asyncio
async def test_precedent_change_entre_deux_brouillons(main_client, db, market):
    # CA4.7
    s1 = await _situation(main_client, market, PCTS[1], invoice=False)
    draft_a = await _from_contract(main_client, market)
    await _set_pcts(main_client, market, draft_a, PCTS[2])
    created = await _post_situation(
        main_client, market, _body(await _detail_lines(main_client, market, s1), PCTS[2])
    )
    assert created.status_code == 201, created.text
    draft_b = created.json()["id"]
    await _validate(main_client, market, draft_a)
    before = await _state(db, draft_b)

    refused = await main_client.post(f"{EXECUTIONS}/{draft_b}/validate", headers=market["headers"])

    assert refused.status_code == 409, refused.text
    assert refused.json()["detail"] == MSG_VALIDATE_STALE
    assert await _state(db, draft_b) == before
    await _set_pcts(main_client, market, draft_b, PCTS[2])
    assert [(line[0], line[3], line[4]) for line in await _progress_lines(db, draft_b)] == [
        (D("65"), D("6500.00"), D("0.00")),
        (D("66.67"), D("2222.33"), D("0.00")),
        (D("50"), D("617.29"), D("0.00")),
    ]
    await _validate(main_client, market, draft_b)


@pytest.mark.asyncio
async def test_situation_suivante_facturee_avant_la_precedente(main_client, db, market):
    # CA4.8
    s1 = await _situation(main_client, market, PCTS[1], invoice=False)
    s2 = await _situation(main_client, market, PCTS[2])

    await _invoice(main_client, market, s1)

    subtotal = D("0")
    for exec_id in (s1, s2):
        for invoice_id in await _invoice_ids(db, exec_id):
            subtotal += (await _invoice_snapshot(db, invoice_id))[0][0][2]
    cumulative_s2 = sum((line[2] for line in await _progress_lines(db, s2)), D("0"))
    assert subtotal == cumulative_s2 == D("9339.62")


@pytest.mark.asyncio
async def test_duplication_d_une_situation_garde_l_origine_des_lignes(main_client, db, market):
    # CA4.9
    s1 = await _situation(main_client, market, PCTS[1], invoice=False)

    response = await main_client.post(f"{EXECUTIONS}/{s1}/duplicate", headers=market["headers"])

    assert response.status_code == 201, response.text
    copy_id = response.json()["id"]
    head = await _rows(
        db, "SELECT status, contract_id::text FROM execution_documents WHERE id = :id", {"id": copy_id}
    )
    assert head == [("draft", market["contract_id"])]
    lines = await _progress_lines(db, copy_id)
    assert [(line[0], line[3], line[4]) for line in lines] == [
        (line[1], line[4], D("0.00")) for line in EXPECTED_LINES[1]
    ]
    sources = await _rows(
        db,
        "SELECT source_line_id::text FROM execution_lines WHERE execution_document_id = :id ORDER BY position",
        {"id": copy_id},
    )
    assert [row[0] for row in sources] == market["line_ids"]


@pytest.mark.asyncio
async def test_situations_autonomes_sans_precedent(main_client, db, market):
    # CA4.10
    line = {"position": 0, "description": "Lot", "vat_rate": "20", "total_contract": "1000.00", "current_pct": "50"}
    ids = []
    for _ in range(2):
        response = await main_client.post(
            EXECUTIONS,
            json={"exec_type": "progress", "client_id": market["client_id"], "lines": [line]},
            headers=market["headers"],
        )
        assert response.status_code == 201, response.text
        ids.append(response.json()["id"])
        await _validate(main_client, market, ids[-1])

    for exec_id in ids:
        assert await _progress_lines(db, exec_id) == [
            _line("0", "50", "500.00", "0.00", "500.00", "100.00")
        ]


@pytest.mark.asyncio
async def test_situation_d_une_autre_organisation_ignoree(main_client, db, market):
    # CA4.11
    other_org, other_client = str(uuid4()), str(uuid4())
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, 'Autre entreprise')"), {"id": other_org})
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Autre client')"),
        {"id": other_client, "oid": other_org},
    )
    await db.commit()
    await _situation(main_client, market, PCTS[1])
    await _insert_validated_situation(
        db, other_org, other_client, market, "SA-AUTRE-0001", [(0, "80"), (1, "80"), (2, "80")]
    )

    s2 = await _from_contract(main_client, market)
    await _set_pcts(main_client, market, s2, PCTS[2])

    assert (await _progress_lines(db, s2), await _totals(db, s2)) == (EXPECTED_LINES[2], EXPECTED_TOTALS[2])


@pytest.mark.asyncio
async def test_situation_enregistree_avec_un_deja_facture_faux_non_facturable(main_client, db, market):
    # CA4.12
    await _situation(main_client, market, PCTS[1])
    s2 = await _insert_validated_situation(
        db, market["org_id"], market["client_id"], market, "SA-ANCIEN-0002", [(0, "65"), (1, "66.67"), (2, "50")]
    )
    before = await _state(db, s2)

    response = await main_client.post(
        f"{EXECUTIONS}/{s2}/invoice", json={"grouping_mode": "global"}, headers=market["headers"]
    )

    assert response.status_code == 409, response.text
    assert response.json()["detail"] == MSG_INVOICE_STALE
    assert await _invoice_ids(db, s2) == []
    assert await _state(db, s2) == before
