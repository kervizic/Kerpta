# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Filtre `client_id` des listes Devis, Factures, Contrats et Suivi (docs/usine/navigation/spec.md, CA5.2).

Test de caracterisation : le serveur filtre deja par `client_id` avec `organization_id` ; l'ecran
l'envoie depuis la navigation par adresse. Vert des son premier commit, aucun code serveur modifie.
"""

from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.global_discount_support import call
from tests.invoice_isolation_support import create_invoice
from tests.isolation_support import (
    CONTRACTS,
    EXECUTIONS,
    INVOICES,
    QUOTES,
    assert_no_trace,
    create_execution,
    create_quote,
    missing,
    read,
    two_orgs,  # noqa: F401 (fixture)
)

LISTS = [QUOTES, INVOICES, CONTRACTS, EXECUTIONS]


async def _add_client(db, org: dict, name: str) -> str:
    client_id = str(uuid4())
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', :name)"),
        {"id": client_id, "oid": org["org_id"], "name": name},
    )
    await db.commit()
    return client_id


async def _create(main_client, org: dict, url: str, client_id: str) -> str:
    """Un document de la liste `url` sur le client donne de la societe."""
    if url == QUOTES:
        return (await create_quote(main_client, org, [("Devis filtre", "1", "10.00")], client_id=client_id))["id"]
    if url == INVOICES:
        return await create_invoice(main_client, org, client_id=client_id)
    if url == CONTRACTS:
        return (await call(main_client, org, "POST", CONTRACTS, {"contract_type": "fixed_price", "client_id": client_id}, 201))["id"]
    return await create_execution(main_client, org, client_id=client_id)


async def _setup(main_client, db, two_orgs: dict, url: str) -> set[str]:
    """Documents de « Client A » (ceux de `two_orgs` compris), un document d'un second client de A,
    un document de B ; rend les documents de « Client A »."""
    a, b = two_orgs["a"], two_orgs["b"]
    expected = {await _create(main_client, a, url, a["client_id"])}
    if url == QUOTES:
        expected |= {a["bpu_id"], a["quote_id"]}
    if url == CONTRACTS:
        expected.add(a["contract_id"])
    await _create(main_client, a, url, await _add_client(db, a, "Durand Batiment"))
    await _create(main_client, b, url, b["client_id"])
    return expected


def _ids(body: dict) -> set[str]:
    return {item["id"] for item in body["items"]}


@pytest.mark.asyncio
@pytest.mark.parametrize("url", LISTS)
async def test_filtre_client_rend_les_seuls_documents_du_client(main_client, db, two_orgs, url):
    a = two_orgs["a"]
    expected = await _setup(main_client, db, two_orgs, url)

    body = (await read(main_client, a, url, client_id=a["client_id"])).json()

    assert _ids(body) == expected
    assert body["total"] == len(body["items"]) == len(expected)


@pytest.mark.asyncio
@pytest.mark.parametrize("url", LISTS)
async def test_filtre_client_d_une_autre_societe_liste_vide(main_client, db, two_orgs, url):
    a, b = two_orgs["a"], two_orgs["b"]
    await _setup(main_client, db, two_orgs, url)

    response = await read(main_client, a, url, client_id=b["client_id"])

    assert (response.json()["items"], response.json()["total"]) == ([], 0)
    assert_no_trace(response.text, b)


@pytest.mark.asyncio
@pytest.mark.parametrize("url", LISTS)
async def test_filtre_client_inexistant_liste_vide(main_client, db, two_orgs, url):
    a = two_orgs["a"]
    await _setup(main_client, db, two_orgs, url)

    body = (await read(main_client, a, url, client_id=missing())).json()

    assert (body["items"], body["total"]) == ([], 0)
