# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Isolation entre sociétés des factures, des avoirs et des profils de facturation
(docs/usine/isolation-factures/spec.md, CA1, CA2.2 et CA2.3). Deux sociétés A et B, préparées par
l'API avec leurs propres identifiants ; chaque lien entre sociétés est posé en base par le test."""

from decimal import Decimal as D

import pytest

from tests.global_discount_support import capture_pdf, generated
from tests.invoice_isolation_support import (
    BANK_KEYS,
    BANKS,
    PROFILES,
    assert_no_b_bank,
    assert_no_trace_but_client,
    create_invoice,
    invoice_body,
    invoice_count,
    invoice_line,
    invoice_numbers,
    invoice_orgs,  # noqa: F401 (fixture)
    invoice_snapshot,
    invoice_state,
    line_ids,
    stored_bank,
    validated_invoice,
    with_field,
)
from tests.isolation_support import (
    EXECUTIONS,
    INVOICES,
    call,
    missing,
    outcome,
    read,
    rows,
    same_as_missing,
    same_response,
    set_in_db,
    two_orgs,  # noqa: F401 (fixture)
    validate,
)

CLIENT_NOT_FOUND = (404, {"detail": "Client introuvable"})
ACCOUNT_NOT_FOUND = (404, {"detail": "Compte bancaire introuvable"})


async def _profiles_text(main_client, org: dict) -> str:
    return (await read(main_client, org, PROFILES)).text


async def _invoice_head(db, invoice_id: str, columns: str) -> tuple:
    return (await rows(db, f"SELECT {columns} FROM invoices WHERE id = :id", {"id": invoice_id}))[0]


# ── CA1.1 : IBAN d'une autre société par son profil ─────────────────────────


@pytest.mark.asyncio
async def test_iban_d_une_autre_societe_par_son_profil(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    before = (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b))
    body = invoice_body(a)

    response = await main_client.post(INVOICES, json={**body, "billing_profile_id": b["billing_profile_id"]}, headers=a["headers"])

    stored = await stored_bank(db, a)
    assert_no_b_bank(stored, "une facture de A")
    assert "Profil Client B secret" not in stored, f"nom du profil de B dans une facture de A : {stored}"
    assert outcome(response) == (404, {"detail": "Profil introuvable"})
    absent = await main_client.post(INVOICES, json={**body, "billing_profile_id": missing()}, headers=a["headers"])
    assert outcome(absent) == outcome(response)
    assert (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b)) == before


# ── CA1.2 : IBAN d'une autre société par le compte d'un profil ──────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("method", ["POST", "PATCH"])
async def test_compte_bancaire_d_une_autre_societe_refuse(main_client, db, invoice_orgs, method):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    url = PROFILES if method == "POST" else f"{PROFILES}/{a['billing_profile_id']}"
    body = {"name": "Profil A bis"} if method == "POST" else {}
    profiles_sql = "SELECT * FROM billing_profiles WHERE organization_id = :oid ORDER BY id"
    before = (await rows(db, profiles_sql, {"oid": a["org_id"]}), await invoice_snapshot(db, b))

    response = await main_client.request(method, url, json={**body, "bank_account_id": b["bank_account_id"]}, headers=a["headers"])

    assert_no_b_bank(await _profiles_text(main_client, a), "GET /billing/profiles de A")
    assert outcome(response) == ACCOUNT_NOT_FOUND
    absent = await main_client.request(method, url, json={**body, "bank_account_id": missing()}, headers=a["headers"])
    assert outcome(absent) == ACCOUNT_NOT_FOUND
    assert (await rows(db, profiles_sql, {"oid": a["org_id"]}), await invoice_snapshot(db, b)) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("where", ["liste", "facture", "pdf"])
async def test_compte_bancaire_enregistre_vers_autre_societe_ignore(main_client, db, invoice_orgs, monkeypatch, where):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    await set_in_db(db, "billing_profiles", a["billing_profile_id"], bank_account_id=b["bank_account_id"])
    before_b = await invoice_snapshot(db, b)

    if where == "liste":
        response = await read(main_client, a, PROFILES)
        assert_no_b_bank(response.text, "GET /billing/profiles de A")
        [profile] = [p for p in response.json() if p["id"] == a["billing_profile_id"]]
        assert [profile[key] for key in BANK_KEYS] == [None] * len(BANK_KEYS)
    else:
        invoice_id = await create_invoice(main_client, a)
        if where == "facture":
            assert_no_b_bank(await stored_bank(db, a), "la facture de A")
        else:
            html, _ = await generated(main_client, a, INVOICES, invoice_id, capture_pdf(monkeypatch))
            assert_no_b_bank(html, "le PDF de la facture de A")

    assert await invoice_snapshot(db, b) == before_b


# ── CA1.3 : autres identifiants de POST /invoices ───────────────────────────

CREATE_FIELDS = [
    ("client_id", "client_id", "Client introuvable"),
    ("quote_id", "quote_id", "Devis introuvable"),
    ("contract_id", "contract_id", "Contrat introuvable"),
    ("execution_document_id", "doc_id", "Document d'execution introuvable"),
    ("lines.product_id", "product_id", "Article introuvable"),
]


@pytest.mark.asyncio
@pytest.mark.parametrize("field, b_key, detail_text", CREATE_FIELDS, ids=[f for f, _, _ in CREATE_FIELDS])
async def test_creation_facture_identifiant_autre_societe(main_client, db, invoice_orgs, field, b_key, detail_text):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    before = (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b))
    body = invoice_body(a)

    await same_as_missing(
        main_client, a, "POST",
        INVOICES, with_field(body, field, b[b_key]),
        INVOICES, with_field(body, field, missing()),
        detail_text,
    )

    assert (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b)) == before


@pytest.mark.asyncio
async def test_creation_facture_refus_avant_remise_hors_bornes(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    body = invoice_body(a, discount_type="percent", discount_value="150")
    own = await main_client.post(INVOICES, json=body, headers=a["headers"])
    assert own.status_code == 422, own.text
    before = (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b))

    await same_as_missing(
        main_client, a, "POST",
        INVOICES, {**body, "client_id": b["client_id"]},
        INVOICES, {**body, "client_id": missing()},
        "Client introuvable",
    )

    assert (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b)) == before


# ── CA1.4 : PATCH /invoices ─────────────────────────────────────────────────

UPDATE_FIELDS = [
    ("client_id", "client_id", "Client introuvable"),
    ("billing_profile_id", "billing_profile_id", "Profil introuvable"),
    ("lines.product_id", "product_id", "Article introuvable"),
]


@pytest.mark.asyncio
@pytest.mark.parametrize("field, b_key, detail_text", UPDATE_FIELDS, ids=[f for f, _, _ in UPDATE_FIELDS])
async def test_modification_brouillon_identifiant_autre_societe(main_client, db, invoice_orgs, field, b_key, detail_text):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a)
    before = (await invoice_state(db, draft), await invoice_snapshot(db, b))
    body = {"lines": [invoice_line()]} if field.startswith("lines.") else {}
    url = f"{INVOICES}/{draft}"

    await same_as_missing(
        main_client, a, "PATCH",
        url, with_field(body, field, b[b_key]),
        url, with_field(body, field, missing()),
        detail_text,
    )

    assert (await invoice_state(db, draft), await invoice_snapshot(db, b)) == before


# ── CA1.5, CA1.6 : validation et envoi ──────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["validate", "send"])
async def test_validation_et_envoi_client_autre_societe(main_client, db, invoice_orgs, action):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", draft, client_id=b["client_id"])
    before = (await invoice_numbers(db, a), await invoice_snapshot(db, b))

    response = await main_client.post(f"{INVOICES}/{draft}/{action}", headers=a["headers"])

    assert "Client B secret" not in response.text
    assert outcome(response) == CLIENT_NOT_FOUND
    assert await _invoice_head(db, draft, "status, number, client_snapshot::text") == ("draft", None, None)
    assert (await invoice_numbers(db, a), await invoice_snapshot(db, b)) == before


@pytest.mark.asyncio
async def test_validation_profil_autre_societe_mentions_ignorees(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", draft, billing_profile_id=b["billing_profile_id"])
    before_b = await invoice_snapshot(db, b)

    await call(main_client, a, "POST", f"{INVOICES}/{draft}/validate")

    (mentions,) = await _invoice_head(db, draft, "legal_mentions")
    assert BANKS["b"]["mentions"] not in (mentions or ""), f"mentions de B figées sur la facture de A : {mentions}"
    assert await invoice_snapshot(db, b) == before_b


# ── CA1.7 : lectures ────────────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("reading", ["detail", "liste"])
async def test_lectures_facture_liens_autre_societe(main_client, db, invoice_orgs, reading):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a)
    [line_id] = await line_ids(db, draft)
    await set_in_db(
        db, "invoices", draft,
        client_name=None, client_id=b["client_id"], quote_id=b["quote_id"], contract_id=b["contract_id"],
    )
    await set_in_db(db, "invoice_lines", line_id, product_id=b["product_id"])

    if reading == "detail":
        response = await read(main_client, a, f"{INVOICES}/{draft}")
        found = response.json()
    else:
        response = await read(main_client, a, INVOICES)
        [found] = [item for item in response.json()["items"] if item["id"] == draft]

    assert (found["client_name"], found["quote_id"], found["contract_id"]) == (None, None, None)
    if reading == "detail":
        assert [line["product_id"] for line in found["lines"]] == [None]
    assert_no_trace_but_client(response.text, b)


# ── CA1.8 : avoir ───────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_avoir_facture_client_autre_societe(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    invoice_id = await validated_invoice(main_client, a)
    await set_in_db(db, "invoices", invoice_id, client_id=b["client_id"])
    before = (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b))

    response = await main_client.post(f"{INVOICES}/{invoice_id}/credit-note", headers=a["headers"])

    assert outcome(response) == CLIENT_NOT_FOUND
    assert await _invoice_head(db, invoice_id, "status") == ("validated",)
    assert (await invoice_count(db, a), await invoice_numbers(db, a), await invoice_snapshot(db, b)) == before


@pytest.mark.asyncio
async def test_avoir_ne_recopie_ni_contrat_ni_article_autre_societe(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    invoice_id = await validated_invoice(main_client, a)
    [line_id] = await line_ids(db, invoice_id)
    await set_in_db(db, "invoices", invoice_id, contract_id=b["contract_id"])
    await set_in_db(db, "invoice_lines", line_id, product_id=b["product_id"])
    before_b = await invoice_snapshot(db, b)

    credit = await call(main_client, a, "POST", f"{INVOICES}/{invoice_id}/credit-note")

    assert await _invoice_head(db, credit["id"], "contract_id::text") == (None,), "contrat de B recopié sur l'avoir"
    products = await rows(db, "SELECT product_id::text FROM invoice_lines WHERE invoice_id = :id", {"id": credit["id"]})
    assert products == [(None,)], "article de B recopié sur l'avoir"
    assert await invoice_snapshot(db, b) == before_b


# ── CA2.2 : parcours d'une société seule ────────────────────────────────────


@pytest.mark.asyncio
async def test_parcours_societe_seule_creation_avec_ses_identifiants(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]

    invoice_id = await create_invoice(
        main_client, a, [invoice_line(product_id=a["product_id"])],
        quote_id=a["quote_id"], contract_id=a["contract_id"], execution_document_id=a["doc_id"],
        billing_profile_id=a["billing_profile_id"],
    )

    head = await _invoice_head(
        db, invoice_id,
        "client_id::text, quote_id::text, contract_id::text, execution_document_id::text, billing_profile_id::text, "
        "billing_profile_name, bank_details ->> 'iban', bank_details ->> 'bic', bank_details ->> 'bank_name'",
    )
    bank = BANKS["a"]
    assert head == (
        a["client_id"], a["quote_id"], a["contract_id"], a["doc_id"], a["billing_profile_id"],
        "Profil Client A", bank["iban"], bank["bic"], bank["bank_name"],
    )
    assert await rows(db, "SELECT product_id::text FROM invoice_lines WHERE invoice_id = :id", {"id": invoice_id}) == [
        (a["product_id"],)
    ]


@pytest.mark.asyncio
async def test_parcours_societe_seule_modification_brouillon(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]
    draft = await create_invoice(main_client, a)

    await call(
        main_client, a, "PATCH", f"{INVOICES}/{draft}",
        {
            "client_id": a["client_id"],
            "billing_profile_id": a["billing_profile_id"],
            "lines": [invoice_line(product_id=a["product_id"], quantity="3")],
        },
    )

    assert await _invoice_head(db, draft, "client_id::text, billing_profile_id::text, subtotal_ht") == (
        a["client_id"], a["billing_profile_id"], D("300.00"),
    )
    assert await rows(db, "SELECT product_id::text FROM invoice_lines WHERE invoice_id = :id", {"id": draft}) == [
        (a["product_id"],)
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("action, status", [("validate", "validated"), ("send", "sent")])
async def test_parcours_societe_seule_validation_et_envoi(main_client, db, invoice_orgs, action, status):
    a = invoice_orgs["a"]
    draft = await create_invoice(main_client, a)

    await call(main_client, a, "POST", f"{INVOICES}/{draft}/{action}")

    found = await _invoice_head(db, draft, "status, number IS NOT NULL, client_snapshot ->> 'name', legal_mentions")
    assert found == (status, True, "Client A", BANKS["a"]["mentions"])


@pytest.mark.asyncio
async def test_parcours_societe_seule_avoir(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]
    invoice_id = await validated_invoice(main_client, a, [invoice_line(product_id=a["product_id"])], contract_id=a["contract_id"])

    credit = await call(main_client, a, "POST", f"{INVOICES}/{invoice_id}/credit-note")

    assert await _invoice_head(db, credit["id"], "contract_id::text, client_id::text, is_credit_note") == (
        a["contract_id"], a["client_id"], True,
    )
    assert await rows(db, "SELECT product_id::text FROM invoice_lines WHERE invoice_id = :id", {"id": credit["id"]}) == [
        (a["product_id"],)
    ]
    assert await _invoice_head(db, invoice_id, "status") == ("cancelled",)


@pytest.mark.asyncio
async def test_parcours_societe_seule_profils_et_compte(main_client, invoice_orgs):
    a = invoice_orgs["a"]

    created = await call(main_client, a, "POST", PROFILES, {"name": "Profil A bis", "bank_account_id": a["bank_account_id"]}, 201)
    await call(main_client, a, "PATCH", f"{PROFILES}/{a['billing_profile_id']}", {"bank_account_id": a["bank_account_id"]})

    profiles = {p["id"]: p for p in await call(main_client, a, "GET", PROFILES)}
    bank = BANKS["a"]
    for profile_id in (created["id"], a["billing_profile_id"]):
        found = profiles[profile_id]
        assert [found[key] for key in BANK_KEYS] == [a["bank_account_id"], bank["label"], bank["iban"], bank["bic"], bank["bank_name"]]


@pytest.mark.asyncio
async def test_parcours_societe_seule_pdf_sans_rib_enregistre(main_client, db, invoice_orgs, monkeypatch):
    a = invoice_orgs["a"]
    invoice_id = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", invoice_id, bank_details=None)

    html, _ = await generated(main_client, a, INVOICES, invoice_id, capture_pdf(monkeypatch))

    assert BANKS["a"]["iban"] in html, "IBAN de A absent du PDF"


@pytest.mark.asyncio
async def test_parcours_societe_seule_facturation_document_execution(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]
    await validate(main_client, a, a["doc_id"])

    result = await call(main_client, a, "POST", f"{EXECUTIONS}/{a['doc_id']}/invoice", {"grouping_mode": "global"})

    [invoice] = result["invoices"]
    assert await _invoice_head(db, invoice["invoice_id"], "execution_document_id::text, client_id::text") == (
        a["doc_id"], a["client_id"],
    )


# ── CA2.3 : gardes existantes ───────────────────────────────────────────────

GUARDS = {
    "get": ("GET", lambda i: (f"{INVOICES}/{i['draft']}", None), 404),
    "patch": ("PATCH", lambda i: (f"{INVOICES}/{i['draft']}", {"notes": "garde"}), 404),
    "validate": ("POST", lambda i: (f"{INVOICES}/{i['draft']}/validate", None), 404),
    "send": ("POST", lambda i: (f"{INVOICES}/{i['draft']}/send", None), 404),
    "mark-paid": ("POST", lambda i: (f"{INVOICES}/{i['validated']}/mark-paid", None), 409),
    "credit-note": ("POST", lambda i: (f"{INVOICES}/{i['validated']}/credit-note", None), 404),
    "pdf": ("GET", lambda i: (f"{INVOICES}/{i['validated']}/pdf", None), 404),
    "batch-pdf": ("POST", lambda i: (f"{INVOICES}/batch/pdf", {"ids": [i["validated"]]}), 404),
    "batch-archive": ("POST", lambda i: (f"{INVOICES}/batch/archive", {"ids": [i["validated"]], "archive": True}), 200),
    "import-data": ("GET", lambda i: (f"{INVOICES}/{i['validated']}/import-data", None), 200),
    "profil-patch": ("PATCH", lambda i: (f"{PROFILES}/{i['profile']}", {"name": "garde"}), 404),
    "profil-delete": ("DELETE", lambda i: (f"{PROFILES}/{i['profile']}", None), 404),
}


@pytest.mark.asyncio
@pytest.mark.parametrize("guard", list(GUARDS))
async def test_gardes_existantes_factures(main_client, db, invoice_orgs, guard):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    method, request, status = GUARDS[guard]
    before_b = await invoice_snapshot(db, b)

    await same_response(
        main_client, a, method,
        request({"draft": b["draft_id"], "validated": b["validated_id"], "profile": b["billing_profile_id"]}),
        request({"draft": missing(), "validated": missing(), "profile": missing()}),
        status,
    )

    assert await invoice_snapshot(db, b) == before_b
