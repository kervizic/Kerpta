# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Document d'exécution source d'une facture, rendu par `GET /invoices` et `GET /invoices/{id}`
(spec source-facture, CA1 à CA4). Préparation par l'API, sauf les liens incohérents et les devis,
posés en base."""

from datetime import date
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text

from tests.conftest import auth_header

EXECUTIONS = "/api/v1/executions"
INVOICES = "/api/v1/invoices"
SOURCE_KEYS = ("execution_document_id", "execution_document_type", "execution_document_number")
NO_SOURCE = dict.fromkeys(SOURCE_KEYS)
EXEC_TYPES = ("order", "delivery", "work_report", "progress")


async def _rows(db, sql: str, params: dict | None = None) -> list[tuple]:
    rows = (await db.execute(text(sql), params or {})).all()
    await db.commit()
    return [tuple(row) for row in rows]


async def _insert_member_org(db, name: str, email: str) -> dict:
    """Organisation, son membre propriétaire et son client."""
    user_id, org_id, client_id = uuid4(), str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, :email, false)"),
        {"id": str(user_id), "email": email},
    )
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, :name)"), {"id": org_id, "name": name})
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client Source')"),
        {"id": client_id, "oid": org_id},
    )
    await db.commit()
    return {
        "org_id": org_id,
        "client_id": client_id,
        "headers": {**auth_header(user_id, email), "X-Organization-Id": org_id},
    }


@pytest_asyncio.fixture
async def orgs(db) -> dict:
    """Installation terminée ; organisations A et B, chacune avec son membre et son client."""
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.commit()
    return {
        "a": await _insert_member_org(db, "Entreprise A", "source-a@example.test"),
        "b": await _insert_member_org(db, "Entreprise B", "source-b@example.test"),
    }


async def _insert_quote(db, m: dict, number: str) -> str:
    """Devis accepté de l'organisation, sans ligne : seule cible des `source_quote_id` des lignes."""
    quote_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, document_type, status, issue_date) "
            "VALUES (:id, :oid, :cid, :number, 'devis', 'accepted', :day)"
        ),
        {"id": quote_id, "oid": m["org_id"], "cid": m["client_id"], "number": number, "day": date.today()},
    )
    await db.commit()
    return quote_id


# ── Appels HTTP ─────────────────────────────────────────────────────────────


def _line(exec_type: str, position: int = 0, source_quote_id: str | None = None) -> dict:
    """Ligne facturable : situation à 30 % d'un marché de 1000, sinon 2 x 100, TVA 20 %."""
    if exec_type == "progress":
        line = {"total_contract": "1000.00", "current_pct": "30"}
    else:
        line = {"quantity": "2", "unit_price": "100.00"}
    return {
        "position": position,
        "description": f"Ligne {position + 1}",
        "vat_rate": "20",
        "source_quote_id": source_quote_id,
        **line,
    }


async def _create_execution(main_client, m: dict, exec_type: str, lines: list[dict] | None = None) -> str:
    response = await main_client.post(
        EXECUTIONS,
        json={"exec_type": exec_type, "client_id": m["client_id"], "lines": lines or [_line(exec_type)]},
        headers=m["headers"],
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def _validate_execution(main_client, m: dict, exec_id: str) -> None:
    response = await main_client.post(f"{EXECUTIONS}/{exec_id}/validate", headers=m["headers"])
    assert response.status_code == 200, response.text


async def _invoice_execution(main_client, m: dict, exec_id: str, mode: str = "global") -> list[str]:
    response = await main_client.post(
        f"{EXECUTIONS}/{exec_id}/invoice", json={"grouping_mode": mode}, headers=m["headers"]
    )
    assert response.status_code == 200, response.text
    return [inv["invoice_id"] for inv in response.json()["invoices"]]


async def _execution(main_client, m: dict, exec_id: str) -> dict:
    response = await main_client.get(f"{EXECUTIONS}/{exec_id}", headers=m["headers"])
    assert response.status_code == 200, response.text
    return response.json()


async def _expected_source(main_client, m: dict, exec_id: str) -> dict:
    """Les trois valeurs attendues, identifiant, type et numéro relus par `GET /executions/{id}`."""
    doc = await _execution(main_client, m, exec_id)
    return {
        "execution_document_id": exec_id,
        "execution_document_type": doc["exec_type"],
        "execution_document_number": doc["number"],
    }


async def _invoiced_execution(main_client, m: dict, exec_type: str = "order") -> tuple[str, str]:
    """Document créé, validé, facturé en `global` ; rend (document, facture)."""
    exec_id = await _create_execution(main_client, m, exec_type)
    await _validate_execution(main_client, m, exec_id)
    [invoice_id] = await _invoice_execution(main_client, m, exec_id)
    return exec_id, invoice_id


async def _direct_invoice(main_client, m: dict) -> str:
    """Facture saisie à l'écran : le corps de `buildInvoicePayload`, sans `execution_document_id`."""
    response = await main_client.post(
        INVOICES,
        json={
            "client_id": m["client_id"],
            "issue_date": date.today().isoformat(),
            "payment_terms": 30,
            "discount_type": "none",
            "discount_value": "0",
            "lines": [
                {"position": 0, "description": "Prestation", "quantity": "1", "unit_price": "50.00", "vat_rate": "20"}
            ],
        },
        headers=m["headers"],
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def _invoice_detail(main_client, m: dict, invoice_id: str):
    return await main_client.get(f"{INVOICES}/{invoice_id}", headers=m["headers"])


async def _invoice_list(main_client, m: dict):
    return await main_client.get(INVOICES, params={"page_size": 100}, headers=m["headers"])


def _item(list_response, invoice_id: str) -> dict:
    assert list_response.status_code == 200, list_response.text
    [item] = [it for it in list_response.json()["items"] if it["id"] == invoice_id]
    return item


def _assert_source(body: dict, expected: dict) -> None:
    """Les trois clés présentes, et égales aux valeurs attendues."""
    missing = [key for key in SOURCE_KEYS if key not in body]
    assert not missing, f"clés absentes de la réponse : {missing}"
    assert {key: body[key] for key in SOURCE_KEYS} == expected


async def _assert_invoice_source(main_client, m: dict, invoice_id: str, expected: dict) -> None:
    """Même source dans `GET /invoices/{id}` et dans l'élément de la facture de `GET /invoices`."""
    detail = await _invoice_detail(main_client, m, invoice_id)
    assert detail.status_code == 200, detail.text
    _assert_source(detail.json(), expected)
    _assert_source(_item(await _invoice_list(main_client, m), invoice_id), expected)


async def _sent_invoice(main_client, m: dict) -> tuple[str, str]:
    """Facture d'une commande, validée puis envoyée ; rend (document, facture)."""
    exec_id, invoice_id = await _invoiced_execution(main_client, m)
    for action in ("validate", "send"):
        response = await main_client.post(f"{INVOICES}/{invoice_id}/{action}", headers=m["headers"])
        assert response.status_code == 200, response.text
    return exec_id, invoice_id


async def _invoice_state(db, invoice_id: str) -> tuple:
    """Toutes les colonnes de la facture et de ses lignes."""
    head = await _rows(db, "SELECT * FROM invoices WHERE id = :id", {"id": invoice_id})
    lines = await _rows(
        db, "SELECT * FROM invoice_lines WHERE invoice_id = :id ORDER BY position, id", {"id": invoice_id}
    )
    return head, lines


async def _cross_org_link(main_client, db, orgs: dict) -> dict:
    """Préparation du CA3 : document de A facturé, facture de B liée en base au document de A."""
    a, b = orgs["a"], orgs["b"]
    a_exec_id, a_invoice_id = await _invoiced_execution(main_client, a)
    b_invoice_id = await _direct_invoice(main_client, b)
    await db.execute(
        text("UPDATE invoices SET execution_document_id = :eid WHERE id = :iid"),
        {"eid": a_exec_id, "iid": b_invoice_id},
    )
    await db.commit()
    return {
        "a_exec_id": a_exec_id,
        "a_number": (await _execution(main_client, a, a_exec_id))["number"],
        "a_invoice_id": a_invoice_id,
        "b_invoice_id": b_invoice_id,
    }


# ── CA1 : facture issue d'un document d'exécution ───────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("exec_type", EXEC_TYPES)
async def test_facture_rend_son_document_source_pour_chaque_type(main_client, orgs, exec_type):
    # CA1.1
    a = orgs["a"]
    exec_id, invoice_id = await _invoiced_execution(main_client, a, exec_type)

    await _assert_invoice_source(main_client, a, invoice_id, await _expected_source(main_client, a, exec_id))


@pytest.mark.asyncio
async def test_facture_validee_puis_envoyee_rend_toujours_sa_source(main_client, orgs):
    # CA1.2
    a = orgs["a"]
    exec_id, invoice_id = await _sent_invoice(main_client, a)

    await _assert_invoice_source(main_client, a, invoice_id, await _expected_source(main_client, a, exec_id))


@pytest.mark.asyncio
async def test_facturation_par_origine_deux_factures_meme_source(main_client, db, orgs):
    # CA1.3
    a = orgs["a"]
    quote_1 = await _insert_quote(db, a, "DV-SOURCE-0001")
    quote_2 = await _insert_quote(db, a, "DV-SOURCE-0002")
    exec_id = await _create_execution(
        main_client, a, "order", [_line("order", 0, quote_1), _line("order", 1, quote_2)]
    )
    await _validate_execution(main_client, a, exec_id)
    invoice_ids = await _invoice_execution(main_client, a, exec_id, "by_origin")
    assert len(invoice_ids) == 2

    expected = await _expected_source(main_client, a, exec_id)
    for invoice_id in invoice_ids:
        await _assert_invoice_source(main_client, a, invoice_id, expected)


@pytest.mark.asyncio
async def test_facturation_par_lot_une_facture_avec_sa_source(main_client, orgs):
    # CA1.4
    a = orgs["a"]
    exec_id = await _create_execution(main_client, a, "order", [_line("order", 0), _line("order", 1)])
    await _validate_execution(main_client, a, exec_id)
    invoice_ids = await _invoice_execution(main_client, a, exec_id, "by_lot")
    assert len(invoice_ids) == 1

    await _assert_invoice_source(main_client, a, invoice_ids[0], await _expected_source(main_client, a, exec_id))


@pytest.mark.asyncio
async def test_document_tire_d_un_autre_la_facture_rend_le_document_facture(main_client, orgs):
    # CA1.5
    a = orgs["a"]
    source_id = await _create_execution(main_client, a, "order")
    await _validate_execution(main_client, a, source_id)
    response = await main_client.post(
        f"{EXECUTIONS}/from-execution/{source_id}", json={"exec_type": "delivery"}, headers=a["headers"]
    )
    assert response.status_code == 201, response.text
    derived_id = response.json()["id"]
    await _validate_execution(main_client, a, derived_id)
    [invoice_id] = await _invoice_execution(main_client, a, derived_id)

    expected = await _expected_source(main_client, a, derived_id)
    assert expected["execution_document_id"] != source_id
    await _assert_invoice_source(main_client, a, invoice_id, expected)


# ── CA2 : factures sans document source ─────────────────────────────────────


@pytest.mark.asyncio
async def test_facture_saisie_directement_sans_source(main_client, orgs):
    # CA2.1
    a = orgs["a"]
    invoice_id = await _direct_invoice(main_client, a)

    await _assert_invoice_source(main_client, a, invoice_id, NO_SOURCE)


@pytest.mark.asyncio
async def test_avoir_sans_source_et_facture_d_origine_avec_sa_source(main_client, orgs):
    # CA2.2
    a = orgs["a"]
    exec_id, invoice_id = await _sent_invoice(main_client, a)
    response = await main_client.post(f"{INVOICES}/{invoice_id}/credit-note", headers=a["headers"])
    assert response.status_code == 200, response.text
    credit_note_id = response.json()["id"]

    await _assert_invoice_source(main_client, a, credit_note_id, NO_SOURCE)
    await _assert_invoice_source(main_client, a, invoice_id, await _expected_source(main_client, a, exec_id))


@pytest.mark.asyncio
async def test_source_supprimee_facture_sans_source_lignes_et_totaux_inchanges(main_client, db, orgs):
    # CA2.3
    a = orgs["a"]
    exec_id = await _create_execution(main_client, a, "order")
    invoice_id = await _direct_invoice(main_client, a)
    await db.execute(
        text("UPDATE invoices SET execution_document_id = :eid WHERE id = :iid"),
        {"eid": exec_id, "iid": invoice_id},
    )
    await db.commit()
    totals_sql = "SELECT subtotal_ht, total_vat, total_ttc FROM invoices WHERE id = :id"
    lines_sql = "SELECT * FROM invoice_lines WHERE invoice_id = :id ORDER BY position, id"
    before = (await _rows(db, totals_sql, {"id": invoice_id}), await _rows(db, lines_sql, {"id": invoice_id}))

    response = await main_client.delete(f"{EXECUTIONS}/{exec_id}", headers=a["headers"])
    assert response.status_code == 200, response.text

    await _assert_invoice_source(main_client, a, invoice_id, NO_SOURCE)
    assert (await _rows(db, totals_sql, {"id": invoice_id}), await _rows(db, lines_sql, {"id": invoice_id})) == before


# ── CA3 : isolation entre organisations ─────────────────────────────────────


@pytest.mark.asyncio
async def test_detail_facture_de_b_liee_au_document_de_a_sans_source(main_client, db, orgs):
    # CA3.1
    link = await _cross_org_link(main_client, db, orgs)

    detail = await _invoice_detail(main_client, orgs["b"], link["b_invoice_id"])

    assert detail.status_code == 200, detail.text
    _assert_source(detail.json(), NO_SOURCE)


@pytest.mark.asyncio
async def test_liste_facture_de_b_liee_au_document_de_a_sans_source(main_client, db, orgs):
    # CA3.2
    link = await _cross_org_link(main_client, db, orgs)

    _assert_source(_item(await _invoice_list(main_client, orgs["b"]), link["b_invoice_id"]), NO_SOURCE)


@pytest.mark.asyncio
async def test_reponses_de_b_ne_contiennent_rien_du_document_de_a(main_client, db, orgs):
    # CA3.3
    link = await _cross_org_link(main_client, db, orgs)
    b = orgs["b"]

    detail = await _invoice_detail(main_client, b, link["b_invoice_id"])
    listing = await _invoice_list(main_client, b)

    for response in (detail, listing):
        assert response.status_code == 200, response.text
        assert link["a_exec_id"] not in response.text
        assert link["a_number"] not in response.text


@pytest.mark.asyncio
async def test_isolation_membre_de_a_voit_sa_source(main_client, db, orgs):
    # CA3.4, première moitié
    link = await _cross_org_link(main_client, db, orgs)
    a = orgs["a"]

    await _assert_invoice_source(
        main_client, a, link["a_invoice_id"], await _expected_source(main_client, a, link["a_exec_id"])
    )


@pytest.mark.asyncio
async def test_isolation_membre_de_b_recoit_404_sur_la_facture_de_a(main_client, db, orgs):
    # CA3.4, seconde moitié
    link = await _cross_org_link(main_client, db, orgs)

    detail = await _invoice_detail(main_client, orgs["b"], link["a_invoice_id"])

    assert detail.status_code == 404, detail.text


# ── CA4 : données existantes ────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_lectures_ne_modifient_pas_la_facture_validee(main_client, db, orgs):
    # CA4.1
    a = orgs["a"]
    _, invoice_id = await _sent_invoice(main_client, a)
    before = await _invoice_state(db, invoice_id)
    assert before[0] and before[1]

    for _ in range(2):
        assert (await _invoice_detail(main_client, a, invoice_id)).status_code == 200
        assert (await _invoice_list(main_client, a)).status_code == 200

    assert await _invoice_state(db, invoice_id) == before
