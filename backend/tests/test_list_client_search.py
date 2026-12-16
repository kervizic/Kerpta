# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Recherche par client dans les listes Devis et Factures, et « Importer un devis »
(docs/usine/recherche-client-listes/spec.md, CA1 et CA2.1).

Tests attendus rouges sur le SHA rouge : la reponse brute est lue et son statut asserte d'abord, pour
que l'echec nomme le 500. Gardes (deja vraies) : par `read`, sans jamais asserter `total_pages`.
"""

from datetime import date, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.global_discount_support import call, rows
from tests.invoice_isolation_support import invoice_body
from tests.isolation_support import (
    INVOICES,
    QUOTES,
    accept_in_db,
    assert_no_trace,
    create_quote,
    missing,
    read,
    set_in_db,
    two_orgs,  # noqa: F401 (fixture)
)

QUOTE_LINE = [("Devis liste", "1", "10.00")]
IMPORT_STATUSES = "draft,sent,expired,accepted"


# --- Jeu de donnees ---------------------------------------------------------


async def _add_client(db, org: dict, name: str) -> str:
    client_id = str(uuid4())
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', :name)"),
        {"id": client_id, "oid": org["org_id"], "name": name},
    )
    await db.commit()
    return client_id


async def _quote(main_client, org: dict, **fields) -> str:
    return (await create_quote(main_client, org, QUOTE_LINE, **fields))["id"]


async def _invoice(main_client, org: dict, **fields) -> str:
    return (await call(main_client, org, "POST", INVOICES, invoice_body(org, **fields), 201))["id"]


async def _client_a_documents(main_client, db, a: dict, url: str) -> set[str]:
    """Trois documents sur « Client A » et un sur un second client de A ; rend les trois premiers.
    Devis : le BPU et le devis de `two_orgs` plus un devis cree ici."""
    other_client = await _add_client(db, a, "Durand Batiment")
    if url == QUOTES:
        await _quote(main_client, a, client_id=other_client)
        return {a["bpu_id"], a["quote_id"], await _quote(main_client, a)}
    await _invoice(main_client, a, client_id=other_client)
    return {await _invoice(main_client, a) for _ in range(3)}


async def _get(main_client, org: dict, url: str, **params) -> dict:
    """Reponse brute : le statut est asserte d'abord (500 du defaut a)."""
    response = await main_client.get(url, params=params, headers=org["headers"])
    assert response.status_code == 200, response.text
    return response.json()


def _ids(body: dict) -> set[str]:
    return {item["id"] for item in body["items"]}


async def _b_documents(main_client, b: dict, url: str) -> list[str]:
    """Documents de B : BPU et devis de `two_orgs`, ou un brouillon de facture cree ici."""
    if url == QUOTES:
        return [b["bpu_id"], b["quote_id"]]
    return [await _invoice(main_client, b)]


# --- CA1.1 et CA1.2 : recherche ---------------------------------------------


@pytest.mark.asyncio
async def test_recherche_client_factures(main_client, db, two_orgs):
    a = two_orgs["a"]
    expected = await _client_a_documents(main_client, db, a, INVOICES)

    for typed in ("client a", "CLIENT A"):
        body = await _get(main_client, a, INVOICES, client_search=typed)
        assert (_ids(body), body["total"]) == (expected, 3), typed

    body = await _get(main_client, a, INVOICES, client_search="aucun client")
    assert (body["items"], body["total"], body.get("total_pages")) == ([], 0, 0)


@pytest.mark.asyncio
async def test_recherche_client_devis(main_client, db, two_orgs):
    a = two_orgs["a"]
    expected = await _client_a_documents(main_client, db, a, QUOTES)

    body = await _get(main_client, a, QUOTES, client_search="client a")

    assert (_ids(body), body["total"]) == (expected, 3)


# --- CA1.3 : pagination avec le filtre --------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [QUOTES, INVOICES])
async def test_recherche_client_pagination(main_client, db, two_orgs, url):
    a = two_orgs["a"]
    expected = await _client_a_documents(main_client, db, a, url)

    pages = []
    for page, size in ((1, 2), (2, 1), (3, 0)):
        body = await _get(main_client, a, url, client_search="client a", page=page, page_size=2)
        assert len(body["items"]) == size, page
        assert (body["total"], body["page"], body["page_size"], body.get("total_pages")) == (3, page, 2, 2), page
        pages.append(_ids(body))
    assert pages[0].isdisjoint(pages[1])
    assert pages[0] | pages[1] == expected

    drafts = await _get(main_client, a, url, client_search="client a", status="draft")
    assert drafts["total"] == len(drafts["items"]) > 0
    assert _ids(drafts) <= expected
    assert {item["status"] for item in drafts["items"]} == {"draft"}

    target = sorted(expected)[0]
    if url == QUOTES:
        [(number,)] = await rows(db, "SELECT number FROM quotes WHERE id = :id", {"id": target})
    else:
        [(number,)] = await rows(db, "SELECT proforma_number FROM invoices WHERE id = :id", {"id": target})
    found = await _get(main_client, a, url, client_search="client a", search=number)
    assert (_ids(found), found["total"]) == ({target}, 1)


# --- CA1.4 : rien de B ------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [QUOTES, INVOICES])
async def test_recherche_nom_autre_societe_vide(main_client, two_orgs, url):
    a, b = two_orgs["a"], two_orgs["b"]
    await _b_documents(main_client, b, url)

    response = await main_client.get(url, params={"client_search": "secret"}, headers=a["headers"])

    assert response.status_code == 200, response.text
    assert (response.json()["items"], response.json()["total"]) == ([], 0)
    assert "Client B secret" not in response.text


async def _a_document_on_b_client(main_client, db, a: dict, b: dict, url: str) -> str:
    """Document de A dont le client enregistre est celui de B (donnees deja fausses)."""
    if url == QUOTES:
        await set_in_db(db, "quotes", a["quote_id"], client_id=b["client_id"])
        return a["quote_id"]
    invoice_id = await _invoice(main_client, a)
    await set_in_db(db, "invoices", invoice_id, client_id=b["client_id"], client_name=None)
    return invoice_id


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [QUOTES, INVOICES])
async def test_document_lie_au_client_de_b_jamais_trouve(main_client, db, two_orgs, url):
    a, b = two_orgs["a"], two_orgs["b"]
    await _a_document_on_b_client(main_client, db, a, b, url)

    response = await main_client.get(url, params={"client_search": "secret"}, headers=a["headers"])

    assert response.status_code == 200, response.text
    assert (response.json()["items"], response.json()["total"]) == ([], 0)
    assert "Client B secret" not in response.text


async def _listed_without_b_name(main_client, db, two_orgs, url: str) -> None:
    a, b = two_orgs["a"], two_orgs["b"]
    document_id = await _a_document_on_b_client(main_client, db, a, b, url)

    response = await read(main_client, a, url)

    [found] = [item for item in response.json()["items"] if item["id"] == document_id]
    assert (found["client_id"], found["client_name"]) == (b["client_id"], None)
    assert_no_trace(response.text.replace(b["client_id"], ""), b)


@pytest.mark.asyncio
async def test_liste_devis_client_de_b_sans_nom(main_client, db, two_orgs):
    await _listed_without_b_name(main_client, db, two_orgs, QUOTES)


@pytest.mark.asyncio
async def test_garde_liste_factures_client_de_b_sans_nom(main_client, db, two_orgs):
    await _listed_without_b_name(main_client, db, two_orgs, INVOICES)


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [QUOTES, INVOICES])
async def test_garde_documents_de_b_jamais_rendus(main_client, db, two_orgs, url):
    a, b = two_orgs["a"], two_orgs["b"]
    if url == INVOICES:
        await _invoice(main_client, a)
    b_ids = await _b_documents(main_client, b, url)
    column = "number" if url == QUOTES else "proforma_number"
    table = "quotes" if url == QUOTES else "invoices"
    [(b_number,)] = await rows(db, f"SELECT {column} FROM {table} WHERE id = :id", {"id": b_ids[-1]})

    for params in ({}, {"status": "draft"}, {"search": b_number}, {"client_id": b["client_id"]}):
        response = await read(main_client, a, url, **params)
        assert _ids(response.json()).isdisjoint(b_ids), params
        assert_no_trace(response.text, b, *b_ids)


# --- CA1.5 : total juste sans filtre ----------------------------------------


@pytest.mark.asyncio
async def test_total_devis_sans_client(main_client, db, two_orgs):
    a = two_orgs["a"]
    orphan = await _quote(main_client, a)
    await set_in_db(db, "quotes", orphan, client_id=None)

    body = await _get(main_client, a, QUOTES)

    assert _ids(body) == {a["bpu_id"], a["quote_id"]}
    assert (body["total"], body.get("total_pages")) == (2, 1)


# --- CA1.6 : « Importer un devis » ------------------------------------------


@pytest.mark.asyncio
async def test_importer_un_devis_appel_de_l_ecran(main_client, db, two_orgs):
    a = two_orgs["a"]
    client_id = await _add_client(db, a, "Client Import")
    draft, sent, expired, accepted, refused, archived = [await _quote(main_client, a, client_id=client_id) for _ in range(6)]
    today = date.today()
    await set_in_db(db, "quotes", sent, status="sent", expiry_date=today + timedelta(days=30))
    await set_in_db(db, "quotes", expired, status="sent", expiry_date=today - timedelta(days=30))
    await accept_in_db(db, accepted)
    await set_in_db(db, "quotes", refused, status="refused")
    await set_in_db(db, "quotes", archived, is_archived=True)
    [(draft_number,)] = await rows(db, "SELECT number FROM quotes WHERE id = :id", {"id": draft})
    screen = {"page_size": 10, "client_id": client_id}

    body = await _get(main_client, a, QUOTES, **screen, status=IMPORT_STATUSES)
    assert {item["id"]: item["status"] for item in body["items"]} == {
        draft: "draft", sent: "sent", expired: "expired", accepted: "accepted",
    }
    assert body["total"] == 4

    body = await _get(main_client, a, QUOTES, **screen, status=IMPORT_STATUSES, search=draft_number)
    assert (_ids(body), body["total"]) == ({draft}, 1)

    body = await _get(main_client, a, QUOTES, **screen, status="draft, sent")
    assert (_ids(body), body["total"]) == ({draft, sent}, 2)


@pytest.mark.asyncio
async def test_garde_importer_un_devis_client_de_b_ou_inexistant(main_client, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]

    found = []
    for client_id in (b["client_id"], missing()):
        response = await read(main_client, a, QUOTES, page_size=10, client_id=client_id, status=IMPORT_STATUSES)
        assert (response.json()["items"], response.json()["total"]) == ([], 0)
        assert_no_trace(response.text, b)
        found.append(response.json())
    assert found[0] == found[1]


# --- CA2.1 : rien d'autre ne change -----------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [QUOTES, INVOICES])
async def test_un_seul_statut_inchange(main_client, db, two_orgs, url):
    a = two_orgs["a"]
    await _b_documents(main_client, two_orgs["b"], url)
    if url == QUOTES:
        status, expected = "sent", a["quote_id"]
        await set_in_db(db, "quotes", expected, status="sent", expiry_date=date.today() + timedelta(days=30))
    else:
        status, expected = "draft", await _invoice(main_client, a)
        await set_in_db(db, "invoices", await _invoice(main_client, a), status="sent")

    body = (await read(main_client, a, url, status=status)).json()

    assert (_ids(body), body["total"]) == ({expected}, 1)


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [QUOTES, INVOICES])
async def test_liste_sans_filtre_inchangee(main_client, two_orgs, url):
    a = two_orgs["a"]
    await _b_documents(main_client, two_orgs["b"], url)
    if url == QUOTES:
        expected = {a["bpu_id"], a["quote_id"]}
    else:
        expected = {await _invoice(main_client, a) for _ in range(2)}

    body = (await read(main_client, a, url)).json()

    assert (_ids(body), body["total"], body["page"], body["page_size"]) == (expected, 2, 1, 25)
