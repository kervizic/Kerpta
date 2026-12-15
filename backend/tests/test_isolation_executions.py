# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Isolation entre sociétés des situations et des documents d'exécution
(docs/usine/isolation-situations/spec.md, CA1 et CA2.2). Deux sociétés A et B, préparées par l'API
avec leurs propres identifiants ; chaque lien entre sociétés est posé en base par le test."""

from datetime import date
from decimal import Decimal as D

import pytest

from tests.isolation_support import (
    CONTRACTS,
    EXECUTIONS,
    INVOICES,
    ORGS,
    QUOTES,
    accept_in_db,
    assert_no_trace,
    call,
    create_execution,
    create_quote,
    detail,
    document_state,
    from_contract,
    link_in_db,
    missing,
    numbers,
    order_line,
    outcome,
    progress_line,
    quote_body,
    read,
    rows,
    same_as_missing,
    same_response,
    set_in_db,
    snapshot,
    two_orgs,  # noqa: F401 (fixture)
    validate,
)

A_BPU_LINES = [("Ligne A 1", D("1000.00")), ("Ligne A 2", D("200.00"))]
NO_BPU = (422, {"detail": "Le contrat n'a pas de BPU rattache"})
NOT_FOUND_DOC = "Document d'execution introuvable"


def with_value(body: dict, field: str, value: str) -> dict:
    """`body` où `field` (ou `lines.<champ>` de la première ligne) vaut `value`."""
    if field.startswith("lines."):
        return {**body, "lines": [{**body["lines"][0], field.removeprefix("lines."): value}]}
    return {**body, field: value}


def line_summary(lines: list[dict]) -> list[tuple]:
    return [(line["description"], D(line["total_contract"])) for line in lines]


# ── CA1.1 : contrat ─────────────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "method, field, b_key, detail_text",
    [
        ("POST", "bpu_quote_id", "bpu_id", "Devis introuvable"),
        ("POST", "client_id", "client_id", "Client introuvable"),
        ("PATCH", "bpu_quote_id", "bpu_id", "Devis introuvable"),
    ],
    ids=["post-bpu_quote_id", "post-client_id", "patch-bpu_quote_id"],
)
async def test_contrat_identifiant_autre_societe(main_client, db, two_orgs, method, field, b_key, detail_text):
    a, b = two_orgs["a"], two_orgs["b"]
    contract_sql = "SELECT * FROM contracts WHERE id = :id"
    before = (await snapshot(db, b), await numbers(db, a), await rows(db, contract_sql, {"id": a["contract_id"]}))
    if method == "POST":
        url = CONTRACTS
        body = {"contract_type": "progress_billing", "client_id": a["client_id"], "bpu_quote_id": a["bpu_id"]}
    else:
        url, body = f"{CONTRACTS}/{a['contract_id']}", {}

    await same_as_missing(
        main_client, a, method,
        url, with_value(body, field, b[b_key]),
        url, with_value(body, field, missing()),
        detail_text,
    )

    assert (await snapshot(db, b), await numbers(db, a), await rows(db, contract_sql, {"id": a["contract_id"]})) == before


# ── CA1.2 et CA1.3 : BPU et avenants d'une autre société ────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("exec_type", ["progress", "order"])
async def test_from_contract_bpu_autre_societe(main_client, db, two_orgs, exec_type):
    a, b = two_orgs["a"], two_orgs["b"]
    without_bpu = await call(
        main_client, a, "POST", CONTRACTS, {"contract_type": "progress_billing", "client_id": a["client_id"]}, 201
    )
    await set_in_db(db, "contracts", a["contract_id"], bpu_quote_id=b["bpu_id"])
    before = (await snapshot(db, b), await numbers(db, a))
    reference = await main_client.post(
        f"{EXECUTIONS}/from-contract/{without_bpu['id']}", json={"exec_type": exec_type}, headers=a["headers"]
    )
    assert outcome(reference) == NO_BPU

    response = await main_client.post(
        f"{EXECUTIONS}/from-contract/{a['contract_id']}", json={"exec_type": exec_type}, headers=a["headers"]
    )

    assert outcome(response) == NO_BPU, "BPU de B accepté par from-contract de A"
    assert_no_trace(response.text, b)
    assert (await snapshot(db, b), await numbers(db, a)) == before


@pytest.mark.asyncio
async def test_from_contract_ignore_avenant_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    avenant = await create_quote(
        main_client, b, [("Avenant B secret", "2", "777.77")], contract_id=b["contract_id"], is_avenant=True
    )
    await accept_in_db(db, avenant["id"])
    await set_in_db(db, "quotes", avenant["id"], contract_id=a["contract_id"])
    before_b = await snapshot(db, b)

    exec_id = await from_contract(main_client, a, a["contract_id"])
    response = await read(main_client, a, f"{EXECUTIONS}/{exec_id}")

    assert line_summary(response.json()["lines"]) == A_BPU_LINES, "lignes de l'avenant de B reprises"
    assert_no_trace(response.text, b, avenant["id"])
    assert await snapshot(db, b) == before_b


@pytest.mark.asyncio
async def test_avenant_sur_contrat_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    before = (await snapshot(db, a), await numbers(db, b))
    body = quote_body(b, ORGS["b"]["quote"], is_avenant=True)

    await same_as_missing(
        main_client, b, "POST",
        QUOTES, {**body, "contract_id": a["contract_id"]},
        QUOTES, {**body, "contract_id": missing()},
        "Contrat introuvable",
    )

    assert (await snapshot(db, a), await numbers(db, b)) == before


# ── CA1.4 : situations d'une autre société sur le même contrat ──────────────


@pytest.mark.asyncio
async def test_from_contract_ignore_brouillon_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    draft = await create_execution(main_client, b, "progress", [progress_line("Situation B secrète", "777.77", "10")])
    await set_in_db(db, "execution_documents", draft, contract_id=a["contract_id"])
    before_b = await snapshot(db, b)

    response = await main_client.post(
        f"{EXECUTIONS}/from-contract/{a['contract_id']}", json={"exec_type": "progress"}, headers=a["headers"]
    )

    assert response.status_code == 201, f"brouillon de B compté pour le contrat de A : {response.text}"
    situation = await read(main_client, a, f"{EXECUTIONS}/{response.json()['id']}")
    assert situation.json()["situation_number"] == 1
    assert_no_trace(situation.text, b, draft)
    assert await snapshot(db, b) == before_b


@pytest.mark.asyncio
async def test_numero_de_situation_par_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    validated = await create_execution(main_client, b, "progress", [progress_line("Situation B secrète", "777.77", "10")])
    await validate(main_client, b, validated)
    await set_in_db(db, "execution_documents", validated, contract_id=a["contract_id"], situation_number=5)
    before_b = await snapshot(db, b)

    exec_id = await from_contract(main_client, a, a["contract_id"])
    situation = await read(main_client, a, f"{EXECUTIONS}/{exec_id}")

    assert situation.json()["situation_number"] == 1, "situation de B comptée dans le numéro de A"
    assert_no_trace(situation.text, b, validated)
    assert await snapshot(db, b) == before_b


# ── CA1.5 : identifiants passés à POST et PATCH /executions ─────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "exec_type, field, b_key, detail_text",
    [
        ("order", "client_id", "client_id", "Client introuvable"),
        ("order", "source_quote_id", "quote_id", "Devis introuvable"),
        ("order", "contract_id", "contract_id", "Contrat introuvable"),
        ("order", "billing_profile_id", "billing_profile_id", "Profil introuvable"),
        ("order", "lines.source_quote_id", "quote_id", "Devis introuvable"),
        ("order", "lines.product_id", "product_id", "Article introuvable"),
        ("progress", "contract_id", "contract_id", "Contrat introuvable"),
    ],
    ids=[
        "client_id", "source_quote_id", "contract_id", "billing_profile_id",
        "ligne-source_quote_id", "ligne-product_id", "situation-contract_id",
    ],
)
async def test_creation_document_identifiant_autre_societe(main_client, db, two_orgs, exec_type, field, b_key, detail_text):
    a, b = two_orgs["a"], two_orgs["b"]
    line = progress_line() if exec_type == "progress" else order_line()
    body = {"exec_type": exec_type, "client_id": a["client_id"], "lines": [line]}
    before = (await snapshot(db, b), await numbers(db, a))

    await same_as_missing(
        main_client, a, "POST",
        EXECUTIONS, with_value(body, field, b[b_key]),
        EXECUTIONS, with_value(body, field, missing()),
        detail_text,
    )

    assert (await snapshot(db, b), await numbers(db, a)) == before


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "field, b_key, detail_text",
    [
        ("client_id", "client_id", "Client introuvable"),
        ("billing_profile_id", "billing_profile_id", "Profil introuvable"),
        ("lines.source_quote_id", "quote_id", "Devis introuvable"),
        ("lines.product_id", "product_id", "Article introuvable"),
    ],
    ids=["client_id", "billing_profile_id", "ligne-source_quote_id", "ligne-product_id"],
)
async def test_modification_brouillon_identifiant_autre_societe(main_client, db, two_orgs, field, b_key, detail_text):
    a, b = two_orgs["a"], two_orgs["b"]
    draft = await create_execution(main_client, a)
    body = {"lines": [order_line()]} if field.startswith("lines.") else {}
    url = f"{EXECUTIONS}/{draft}"
    before = (await snapshot(db, b), await document_state(db, draft))

    await same_as_missing(
        main_client, a, "PATCH",
        url, with_value(body, field, b[b_key]),
        url, with_value(body, field, missing()),
        detail_text,
    )

    assert (await snapshot(db, b), await document_state(db, draft)) == before


# ── CA1.6 : devis ───────────────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "method, field, b_key, detail_text",
    [
        ("POST", "client_id", "client_id", "Client introuvable"),
        ("POST", "bpu_source_id", "bpu_id", "Devis introuvable"),
        ("POST", "billing_profile_id", "billing_profile_id", "Profil introuvable"),
        ("PATCH", "client_id", "client_id", "Client introuvable"),
        ("PATCH", "billing_profile_id", "billing_profile_id", "Profil introuvable"),
    ],
    ids=["post-client_id", "post-bpu_source_id", "post-billing_profile_id", "patch-client_id", "patch-billing_profile_id"],
)
async def test_devis_identifiant_autre_societe(main_client, db, two_orgs, method, field, b_key, detail_text):
    a, b = two_orgs["a"], two_orgs["b"]
    if method == "POST":
        url, body = QUOTES, quote_body(a, ORGS["a"]["quote"])
    else:
        url, body = f"{QUOTES}/{a['quote_id']}", {}
    before = (await snapshot(db, b), await snapshot(db, a))

    await same_as_missing(
        main_client, a, method,
        url, with_value(body, field, b[b_key]),
        url, with_value(body, field, missing()),
        detail_text,
    )

    assert (await snapshot(db, b), await snapshot(db, a)) == before


# ── CA1.7 : liens entre documents ───────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("side", ["execution_b_id", "chemin"])
async def test_lien_vers_autre_societe_refuse(main_client, db, two_orgs, side):
    a, b = two_orgs["a"], two_orgs["b"]
    a_doc = await create_execution(main_client, a)
    b_doc = await create_execution(main_client, b, lines=[order_line("Commande B secrète", "3", "777.77")])
    if side == "execution_b_id":
        other = (f"{EXECUTIONS}/{a_doc}/links", {"execution_b_id": b_doc, "link_type": "fulfills"})
        absent = (f"{EXECUTIONS}/{a_doc}/links", {"execution_b_id": missing(), "link_type": "fulfills"})
    else:
        body = {"execution_b_id": a_doc, "link_type": "fulfills"}
        other, absent = (f"{EXECUTIONS}/{b_doc}/links", body), (f"{EXECUTIONS}/{missing()}/links", body)
    links_sql = "SELECT * FROM execution_links ORDER BY id"
    before = (await snapshot(db, b), await rows(db, links_sql))

    await same_as_missing(main_client, a, "POST", *other, *absent, NOT_FOUND_DOC)

    assert (await snapshot(db, b), await rows(db, links_sql)) == before


@pytest.mark.asyncio
async def test_liens_d_un_document_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    b_doc = await create_execution(main_client, b, lines=[order_line("Commande B secrète", "3", "777.77")])
    b_other = await create_execution(main_client, b, lines=[order_line("Livraison B secrète", "7", "313.13")])
    await call(main_client, b, "POST", f"{EXECUTIONS}/{b_doc}/links", {"execution_b_id": b_other, "link_type": "fulfills"}, 201)
    before_b = await snapshot(db, b)

    await same_as_missing(
        main_client, a, "GET", f"{EXECUTIONS}/{b_doc}/links", None, f"{EXECUTIONS}/{missing()}/links", None, NOT_FOUND_DOC
    )

    assert await snapshot(db, b) == before_b


@pytest.mark.asyncio
async def test_lien_enregistre_vers_autre_societe_invisible(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    a_doc = await create_execution(main_client, a)
    b_doc = await create_execution(main_client, b, lines=[order_line("Commande B secrète", "3", "777.77")])
    await link_in_db(db, a_doc, b_doc)
    before_b = await snapshot(db, b)

    links = await read(main_client, a, f"{EXECUTIONS}/{a_doc}/links")
    document = await read(main_client, a, f"{EXECUTIONS}/{a_doc}")

    assert links.json() == [], "document de B rendu par les liens de A"
    assert document.json()["linked_documents"] == []
    for response in (links, document):
        assert_no_trace(response.text, b, b_doc)
    assert await snapshot(db, b) == before_b


# ── CA1.8 : quantités livrées ───────────────────────────────────────────────


@pytest.mark.asyncio
async def test_bl_autre_societe_ne_compte_pas(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    order = await create_execution(main_client, a, lines=[order_line("Commande A", "10", "20.00")])
    await validate(main_client, a, order)
    [order_line_row] = (await detail(main_client, a, order))["lines"]
    delivery = await create_execution(main_client, b, "delivery", [order_line("Livraison B secrète", "4", "777.77")])
    await validate(main_client, b, delivery)
    [delivery_line_row] = (await detail(main_client, b, delivery))["lines"]
    await set_in_db(db, "execution_lines", delivery_line_row["id"], source_line_id=order_line_row["id"])
    await link_in_db(db, order, delivery)
    before_b = await snapshot(db, b)

    bl = await call(main_client, a, "POST", f"{EXECUTIONS}/from-execution/{order}", {"exec_type": "delivery"}, 201)
    response = await read(main_client, a, f"{EXECUTIONS}/{bl['id']}")

    assert [D(line["quantity"]) for line in response.json()["lines"]] == [D("10")], "BL de B compté dans le livré"
    assert_no_trace(response.text, b, delivery)
    assert await snapshot(db, b) == before_b


# ── CA1.9 : aucune écriture chez l'autre société ────────────────────────────


@pytest.mark.asyncio
async def test_facturation_n_ecrit_pas_chez_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    situation = await create_execution(main_client, a, "progress", [progress_line("Situation A", "1000.00", "30")])
    await validate(main_client, a, situation)
    await set_in_db(db, "execution_documents", situation, contract_id=b["contract_id"])
    contract_sql = "SELECT total_budget, total_invoiced, updated_at FROM contracts WHERE id = :id"
    before = (await rows(db, contract_sql, {"id": b["contract_id"]}), await snapshot(db, b))

    result = await call(main_client, a, "POST", f"{EXECUTIONS}/{situation}/invoice", {"grouping_mode": "global"})

    assert await rows(db, contract_sql, {"id": b["contract_id"]}) == before[0], "contrat de B réécrit"
    [invoice] = result["invoices"]
    assert await rows(db, "SELECT contract_id FROM invoices WHERE id = :id", {"id": invoice["invoice_id"]}) == [(None,)]
    assert await snapshot(db, b) == before[1]


@pytest.mark.asyncio
async def test_acceptation_n_ecrit_pas_chez_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    await set_in_db(db, "quotes", b["quote_id"], contract_id=a["contract_id"])
    contract_sql = "SELECT * FROM contracts WHERE id = :id"
    before = (await rows(db, contract_sql, {"id": a["contract_id"]}), await snapshot(db, a))

    await call(main_client, b, "POST", f"{QUOTES}/{b['quote_id']}/accept", {})

    assert await rows(db, contract_sql, {"id": a["contract_id"]}) == before[0], "contrat de A réécrit"
    assert await snapshot(db, a) == before[1]


# ── CA1.10 : lectures ───────────────────────────────────────────────────────

DETAIL_LINKS = (
    "client_id", "client_name", "source_quote_id", "source_quote_number",
    "contract_id", "contract_reference", "invoice_id", "invoice_number",
)
LIST_LINKS = ("client_id", "client_name", "source_quote_id", "contract_id", "invoice_id")


@pytest.mark.asyncio
async def test_lectures_sans_donnees_autre_societe(main_client, db, two_orgs):
    a, b = two_orgs["a"], two_orgs["b"]
    invoice = await call(
        main_client, b, "POST", INVOICES,
        {
            "client_id": b["client_id"],
            "issue_date": date.today().isoformat(),
            "payment_terms": 30,
            "discount_type": "none",
            "discount_value": "0",
            "lines": [{"position": 0, "description": "Facture B secrète", "quantity": "1", "unit_price": "777.77", "vat_rate": "20"}],
        },
        201,
    )
    await call(main_client, b, "POST", f"{INVOICES}/{invoice['id']}/validate")
    doc = await create_execution(main_client, a)
    await set_in_db(
        db, "execution_documents", doc,
        client_id=b["client_id"], source_quote_id=b["quote_id"], contract_id=b["contract_id"], invoice_id=invoice["id"],
    )
    before_b = await snapshot(db, b)

    document = await read(main_client, a, f"{EXECUTIONS}/{doc}")
    listing = await read(main_client, a, EXECUTIONS, page_size=100)
    chain = await read(main_client, a, f"{EXECUTIONS}/{doc}/chain")

    assert {key: document.json()[key] for key in DETAIL_LINKS} == dict.fromkeys(DETAIL_LINKS)
    [item] = [it for it in listing.json()["items"] if it["id"] == doc]
    assert {key: item[key] for key in LIST_LINKS} == dict.fromkeys(LIST_LINKS)
    assert (chain.json()["quote"], chain.json()["invoice"]) == (None, None)
    for response in (document, listing, chain):
        assert_no_trace(response.text, b, invoice["id"])
    assert await snapshot(db, b) == before_b


# ── CA2.2 : une société seule, avec ses propres identifiants ────────────────


@pytest.mark.asyncio
async def test_parcours_societe_seule_contrat_et_situations(main_client, two_orgs):
    a = two_orgs["a"]
    avenant = await create_quote(
        main_client, a, [("Avenant A", "1", "300.00")], contract_id=a["contract_id"], is_avenant=True
    )
    await call(main_client, a, "POST", f"{QUOTES}/{avenant['id']}/accept", {})
    contract = await call(main_client, a, "GET", f"{CONTRACTS}/{a['contract_id']}")
    assert D(contract["total_budget"]) == D("300.00")

    first = await detail(main_client, a, await from_contract(main_client, a, a["contract_id"]))
    assert first["situation_number"] == 1
    assert line_summary(first["lines"]) == [*A_BPU_LINES, ("Avenant A", D("300.00"))]
    assert (first["client_id"], first["client_name"]) == (a["client_id"], "Client A")
    assert (first["source_quote_id"], first["source_quote_number"]) == (a["bpu_id"], a["bpu_number"])
    assert (first["contract_id"], first["contract_reference"]) == (a["contract_id"], a["contract_reference"])
    await validate(main_client, a, first["id"])

    second = await detail(main_client, a, await from_contract(main_client, a, a["contract_id"]))
    assert second["situation_number"] == 2
    assert line_summary(second["lines"]) == line_summary(first["lines"])


@pytest.mark.asyncio
async def test_parcours_societe_seule_avenants_numerotes(main_client, two_orgs):
    a = two_orgs["a"]
    found = []
    for _ in range(2):
        avenant = await create_quote(
            main_client, a, [("Avenant A", "1", "300.00")], contract_id=a["contract_id"], is_avenant=True
        )
        found.append((await call(main_client, a, "GET", f"{QUOTES}/{avenant['id']}"))["avenant_number"])
    assert found == [1, 2]


@pytest.mark.asyncio
async def test_parcours_societe_seule_creation_et_modification_document(main_client, two_orgs):
    a = two_orgs["a"]
    own_line = {"source_quote_id": a["quote_id"], "product_id": a["product_id"]}
    doc_id = await create_execution(
        main_client, a, "order", [order_line(**own_line)],
        source_quote_id=a["quote_id"], contract_id=a["contract_id"], billing_profile_id=a["billing_profile_id"],
    )

    doc = await detail(main_client, a, doc_id)
    assert (doc["client_id"], doc["client_name"], doc["billing_profile_id"]) == (
        a["client_id"], "Client A", a["billing_profile_id"]
    )
    assert (doc["source_quote_id"], doc["source_quote_number"]) == (a["quote_id"], a["quote_number"])
    assert (doc["contract_id"], doc["contract_reference"]) == (a["contract_id"], a["contract_reference"])
    assert [(line["source_quote_id"], line["product_id"]) for line in doc["lines"]] == [
        (a["quote_id"], a["product_id"])
    ]

    patch = {
        "client_id": a["client_id"],
        "billing_profile_id": a["billing_profile_id"],
        "lines": [order_line("Ligne modifiée", "3", **own_line)],
    }
    await call(main_client, a, "PATCH", f"{EXECUTIONS}/{doc_id}", patch)
    doc = await detail(main_client, a, doc_id)
    assert [(line["description"], D(line["quantity"]), line["source_quote_id"], line["product_id"]) for line in doc["lines"]] == [
        ("Ligne modifiée", D("3"), a["quote_id"], a["product_id"])
    ]
    assert (doc["client_id"], doc["billing_profile_id"]) == (a["client_id"], a["billing_profile_id"])

    situation = await create_execution(main_client, a, "progress", contract_id=a["contract_id"])
    assert (await detail(main_client, a, situation))["contract_id"] == a["contract_id"]


@pytest.mark.asyncio
async def test_parcours_societe_seule_liens(main_client, two_orgs):
    a = two_orgs["a"]
    first, second = await create_execution(main_client, a), await create_execution(main_client, a)

    await call(main_client, a, "POST", f"{EXECUTIONS}/{first}/links", {"execution_b_id": second, "link_type": "fulfills"}, 201)

    links = await call(main_client, a, "GET", f"{EXECUTIONS}/{first}/links")
    assert [(link["other_execution"]["id"], link["other_execution"]["client_name"]) for link in links] == [
        (second, "Client A")
    ]
    linked = (await detail(main_client, a, second))["linked_documents"]
    assert [link["other_execution"]["id"] for link in linked] == [first]


@pytest.mark.asyncio
async def test_parcours_societe_seule_bl_restant(main_client, two_orgs):
    a = two_orgs["a"]
    order = await create_execution(main_client, a, lines=[order_line("Commande A", "10", "20.00")])
    await validate(main_client, a, order)
    url = f"{EXECUTIONS}/from-execution/{order}"

    first = await detail(main_client, a, (await call(main_client, a, "POST", url, {"exec_type": "delivery"}, 201))["id"])
    assert [D(line["quantity"]) for line in first["lines"]] == [D("10")]
    sent = [
        {
            **{key: line[key] for key in ("position", "description", "source_line_id", "source_quote_id", "product_id")},
            "quantity": "4",
            "unit_price": str(line["unit_price"]),
            "vat_rate": str(line["vat_rate"]),
        }
        for line in first["lines"]
    ]
    await call(main_client, a, "PATCH", f"{EXECUTIONS}/{first['id']}", {"lines": sent})
    await validate(main_client, a, first["id"])

    second = await detail(main_client, a, (await call(main_client, a, "POST", url, {"exec_type": "delivery"}, 201))["id"])
    assert [D(line["quantity"]) for line in second["lines"]] == [D("6")]


@pytest.mark.asyncio
async def test_parcours_societe_seule_facturation_met_a_jour_contrat(main_client, db, two_orgs):
    a = two_orgs["a"]
    situation = await detail(main_client, a, await from_contract(main_client, a, a["contract_id"]))
    sent = [
        {
            **{key: line[key] for key in ("position", "description", "source_line_id", "source_quote_id", "product_id")},
            "vat_rate": str(line["vat_rate"]),
            "total_contract": str(line["total_contract"]),
            "current_pct": "30",
        }
        for line in situation["lines"]
    ]
    await call(main_client, a, "PATCH", f"{EXECUTIONS}/{situation['id']}", {"lines": sent})
    await validate(main_client, a, situation["id"])

    result = await call(main_client, a, "POST", f"{EXECUTIONS}/{situation['id']}/invoice", {"grouping_mode": "global"})

    contract = await call(main_client, a, "GET", f"{CONTRACTS}/{a['contract_id']}")
    assert D(contract["total_invoiced"]) == D("360.00")
    [invoice] = result["invoices"]
    assert await rows(db, "SELECT contract_id::text FROM invoices WHERE id = :id", {"id": invoice["invoice_id"]}) == [
        (a["contract_id"],)
    ]


# ── CA2.2, non-régression : routes qui filtrent déjà par société ────────────

GUARDS = {
    "get": ("GET", lambda i: (f"{EXECUTIONS}/{i['doc']}", None), 404),
    "patch": ("PATCH", lambda i: (f"{EXECUTIONS}/{i['doc']}", {"notes": "garde"}), 404),
    "delete": ("DELETE", lambda i: (f"{EXECUTIONS}/{i['doc']}", None), 409),
    "validate": ("POST", lambda i: (f"{EXECUTIONS}/{i['doc']}/validate", None), 409),
    "invoice": ("POST", lambda i: (f"{EXECUTIONS}/{i['doc']}/invoice", {"grouping_mode": "global"}), 404),
    "duplicate": ("POST", lambda i: (f"{EXECUTIONS}/{i['doc']}/duplicate", None), 404),
    "chain": ("GET", lambda i: (f"{EXECUTIONS}/{i['doc']}/chain", None), 404),
    "from-quote": ("POST", lambda i: (f"{EXECUTIONS}/from-quote/{i['quote']}", {"exec_type": "order"}), 404),
    "from-execution": ("POST", lambda i: (f"{EXECUTIONS}/from-execution/{i['doc']}", {"exec_type": "delivery"}), 404),
    "from-contract": ("POST", lambda i: (f"{EXECUTIONS}/from-contract/{i['contract']}", {"exec_type": "progress"}), 404),
    "contrat-get": ("GET", lambda i: (f"{CONTRACTS}/{i['contract']}", None), 404),
    "contrat-patch": ("PATCH", lambda i: (f"{CONTRACTS}/{i['contract']}", {"title": "garde"}), 404),
    "contrat-budget": ("GET", lambda i: (f"{CONTRACTS}/{i['contract']}/budget", None), 404),
    "devis-get": ("GET", lambda i: (f"{QUOTES}/{i['quote']}", None), 404),
    "devis-patch": ("PATCH", lambda i: (f"{QUOTES}/{i['quote']}", {"notes": "garde"}), 404),
    "devis-accept": ("POST", lambda i: (f"{QUOTES}/{i['quote']}/accept", {}), 409),
    "devis-convert-to-contract": ("POST", lambda i: (f"{QUOTES}/{i['quote']}/convert-to-contract", None), 404),
    "archive": ("POST", lambda i: (f"{EXECUTIONS}/batch/archive", {"ids": [i["doc"]], "archive": True}), 200),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("guard", list(GUARDS))
async def test_gardes_existantes(main_client, db, two_orgs, guard):
    a, b = two_orgs["a"], two_orgs["b"]
    b_doc = await create_execution(main_client, b, lines=[order_line("Commande B secrète", "3", "777.77")])
    method, request, status = GUARDS[guard]
    before_b = await snapshot(db, b)

    await same_response(
        main_client, a, method,
        request({"doc": b_doc, "quote": b["quote_id"], "contract": b["contract_id"]}),
        request({"doc": missing(), "quote": missing(), "contract": missing()}),
        status,
    )

    assert await snapshot(db, b) == before_b
