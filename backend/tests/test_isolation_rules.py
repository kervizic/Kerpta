# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Règles d'isolation entre sociétés (docs/usine/isolation-situations/spec.md, I1 à I3) : contrôle
d'entrée `assert_owned`, ordre des refus, liens enregistrés lus comme absents, écritures limitées à
la société. Complète `test_isolation_executions.py` (CA1, figé) sur les cas du plan."""

from uuid import UUID

import pytest
from fastapi import HTTPException

from app.services.executions import assert_owned
from tests.isolation_support import (
    EXECUTIONS,
    call,
    create_execution,
    missing,
    outcome,
    progress_line,
    rows,
    same_as_missing,
    set_in_db,
    snapshot,
    two_orgs,  # noqa: F401 (fixture)
    validate,
)

# Table -> (clé de l'identifiant dans la société, message de la règle I1)
TABLES = {
    "clients": ("client_id", "Client introuvable"),
    "quotes": ("quote_id", "Devis introuvable"),
    "contracts": ("contract_id", "Contrat introuvable"),
    "billing_profiles": ("billing_profile_id", "Profil introuvable"),
    "products": ("product_id", "Article introuvable"),
    "execution_documents": ("doc_id", "Document d'execution introuvable"),
}


async def _with_documents(main_client, two_orgs) -> tuple[dict, dict]:
    """A et B, chacune avec un document d'exécution créé par l'API (`doc_id`)."""
    a, b = two_orgs["a"], two_orgs["b"]
    return (
        {**a, "doc_id": await create_execution(main_client, a)},
        {**b, "doc_id": await create_execution(main_client, b)},
    )


async def _refusal(db, org: dict, *refs) -> tuple:
    with pytest.raises(HTTPException) as refused:
        await assert_owned(UUID(org["org_id"]), db, *refs)
    return refused.value.status_code, refused.value.detail


# ── T1 : assert_owned ───────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_identifiants_de_la_societe_acceptes_et_vides_ignores(main_client, db, two_orgs):
    a, _ = await _with_documents(main_client, two_orgs)

    await assert_owned(
        UUID(a["org_id"]), db,
        *((table, a[key]) for table, (key, _) in TABLES.items()),
        ("clients", None), ("quotes", ""),
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("table", list(TABLES))
async def test_autre_societe_et_inexistant_meme_refus(main_client, db, two_orgs, table):
    a, b = await _with_documents(main_client, two_orgs)
    key, message = TABLES[table]

    assert await _refusal(db, a, (table, b[key])) == (404, message)
    assert await _refusal(db, a, (table, missing())) == (404, message)


@pytest.mark.asyncio
async def test_premier_identifiant_faux_dans_l_ordre_donne_le_message(db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]

    assert await _refusal(
        db, a, ("clients", a["client_id"]), ("quotes", missing()), ("contracts", b["contract_id"])
    ) == (404, "Devis introuvable")
    assert await _refusal(
        db, a, ("contracts", b["contract_id"]), ("quotes", missing())
    ) == (404, "Contrat introuvable")


@pytest.mark.asyncio
async def test_identifiant_refuse_avant_le_refus_d_un_pourcentage(main_client, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    body = {"exec_type": "progress", "client_id": a["client_id"], "lines": [progress_line(pct="150")]}
    own = await main_client.post(EXECUTIONS, json={**body, "source_quote_id": a["quote_id"]}, headers=a["headers"])
    assert own.status_code == 422, own.text

    await same_as_missing(
        main_client, a, "POST",
        EXECUTIONS, {**body, "source_quote_id": b["quote_id"]},
        EXECUTIONS, {**body, "source_quote_id": missing()},
        "Devis introuvable",
    )


# ── T2 : liens enregistrés lus comme absents ────────────────────────────────

CLIENT_NOT_FOUND = (404, {"detail": "Client introuvable"})
COUNTS_SQL = "SELECT (SELECT COUNT(*) FROM execution_documents), (SELECT COUNT(*) FROM invoices)"


async def _lines(db, exec_id: str) -> list[tuple]:
    return await rows(
        db,
        "SELECT id::text, product_id::text, source_quote_id::text FROM execution_lines "
        "WHERE execution_document_id = :id ORDER BY position",
        {"id": exec_id},
    )


@pytest.mark.asyncio
async def test_duplication_sans_article_devis_ni_profil_d_une_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    doc = await create_execution(main_client, a, "progress")
    [(line_id, _, _)] = await _lines(db, doc)
    await set_in_db(db, "execution_lines", line_id, product_id=b["product_id"], source_quote_id=b["quote_id"])
    await set_in_db(db, "execution_documents", doc, billing_profile_id=b["billing_profile_id"])
    before_b = await snapshot(db, b)

    copy = await call(main_client, a, "POST", f"{EXECUTIONS}/{doc}/duplicate", None, 201)

    assert [line[1:] for line in await _lines(db, copy["id"])] == [(None, None)]
    profile = await rows(db, "SELECT billing_profile_id::text FROM execution_documents WHERE id = :id", {"id": copy["id"]})
    assert profile == [(a["billing_profile_id"],)], "profil de B recopié au lieu du profil par défaut de A"
    assert await snapshot(db, b) == before_b


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["duplicate", "invoice"])
async def test_document_au_client_d_une_autre_societe_refuse(main_client, db, two_orgs, action):
    a, b = two_orgs["a"], two_orgs["b"]
    doc = await create_execution(main_client, a)
    await validate(main_client, a, doc)
    await set_in_db(db, "execution_documents", doc, client_id=b["client_id"])
    before = (await rows(db, COUNTS_SQL), await snapshot(db, a), await snapshot(db, b))

    response = await main_client.post(f"{EXECUTIONS}/{doc}/{action}", json={"grouping_mode": "global"}, headers=a["headers"])

    assert outcome(response) == CLIENT_NOT_FOUND
    assert (await rows(db, COUNTS_SQL), await snapshot(db, a), await snapshot(db, b)) == before
