# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Regles d'isolation des factures, des avoirs et des profils de facturation
(docs/usine/isolation-factures/spec.md) : cas du plan, en complement de `test_isolation_invoices.py` (CA1, fige)."""

import json
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.services import executions, ownership
from tests.global_discount_support import call, capture_pdf, generated
from tests.invoice_isolation_support import (
    BANKS,
    PROFILES,
    assert_no_b_bank,
    create_invoice,
    invoice_body,
    invoice_count,
    invoice_line,
    invoice_numbers,
    invoice_orgs,  # noqa: F401 (fixture)
    line_ids,
    validated_invoice,
)
from tests.isolation_support import INVOICES, QUOTES, missing, outcome, read, rows, set_in_db, two_orgs  # noqa: F401 (fixture)


# ── T1 : controle commun dans services/ownership.py ─────────────────────────


def test_assert_owned_importable_depuis_executions():
    assert executions.assert_owned is ownership.assert_owned


@pytest.mark.asyncio
async def test_compte_bancaire_de_la_societe_accepte_autre_ou_inexistant_refuse(db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    org_a = UUID(a["org_id"])

    await ownership.assert_owned(org_a, db, ("bank_accounts", a["bank_account_id"]))

    refusals = []
    for account_id in (b["bank_account_id"], missing()):
        with pytest.raises(HTTPException) as refused:
            await ownership.assert_owned(org_a, db, ("bank_accounts", account_id))
        refusals.append((refused.value.status_code, refused.value.detail))
    assert refusals == [(404, "Compte bancaire introuvable")] * 2


# ── T2 : compte bancaire des profils de facturation ─────────────────────────


async def _profile(db, profile_id: str) -> tuple:
    return (await rows(db, "SELECT bank_account_id::text, is_default FROM billing_profiles WHERE id = :id", {"id": profile_id}))[0]


@pytest.mark.asyncio
async def test_profil_compte_bancaire_vide_ignore(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]

    response = await main_client.patch(f"{PROFILES}/{a['billing_profile_id']}", json={"bank_account_id": None}, headers=a["headers"])

    assert outcome(response) == (200, {"status": "updated"})
    assert await _profile(db, a["billing_profile_id"]) == (None, True)


@pytest.mark.asyncio
async def test_profil_modification_sans_champ_refusee_avant_controle(main_client, invoice_orgs):
    a = invoice_orgs["a"]

    response = await main_client.patch(f"{PROFILES}/{a['billing_profile_id']}", json={}, headers=a["headers"])

    assert outcome(response) == (422, {"detail": "Aucun champ à mettre à jour"})


@pytest.mark.asyncio
async def test_profil_autre_societe_compte_controle_avant_profil(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    url = f"{PROFILES}/{b['billing_profile_id']}"
    before = await _profile(db, b["billing_profile_id"])

    with_b_account = await main_client.patch(url, json={"bank_account_id": b["bank_account_id"]}, headers=a["headers"])
    with_a_account = await main_client.patch(url, json={"bank_account_id": a["bank_account_id"]}, headers=a["headers"])

    assert outcome(with_b_account) == (404, {"detail": "Compte bancaire introuvable"})
    assert outcome(with_a_account) == (404, {"detail": "Profil introuvable"})
    assert await _profile(db, b["billing_profile_id"]) == before


@pytest.mark.asyncio
async def test_profil_par_defaut_compte_autre_societe_refuse_sans_ecriture(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    body = {"name": "Profil A bis", "is_default": True, "bank_account_id": b["bank_account_id"]}

    response = await main_client.post(PROFILES, json=body, headers=a["headers"])

    assert outcome(response) == (404, {"detail": "Compte bancaire introuvable"})
    assert await _profile(db, a["billing_profile_id"]) == (a["bank_account_id"], True)
    assert await rows(db, "SELECT COUNT(*) FROM billing_profiles WHERE organization_id = :oid", {"oid": a["org_id"]}) == [(1,)]


# ── T3 : identifiants recus par POST et PATCH /invoices ─────────────────────


@pytest.mark.asyncio
async def test_creation_facture_client_controle_avant_profil(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    before = (await invoice_count(db, a), await invoice_numbers(db, a))
    body = invoice_body(a, client_id=missing(), billing_profile_id=b["billing_profile_id"])

    response = await main_client.post(INVOICES, json=body, headers=a["headers"])

    assert outcome(response) == (404, {"detail": "Client introuvable"})
    assert (await invoice_count(db, a), await invoice_numbers(db, a)) == before


@pytest.mark.asyncio
async def test_creation_facture_article_de_la_seconde_ligne_controle(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]
    before = (await invoice_count(db, a), await invoice_numbers(db, a))
    lines = [invoice_line(product_id=a["product_id"]), invoice_line(position=1, product_id=missing())]

    response = await main_client.post(INVOICES, json=invoice_body(a, lines), headers=a["headers"])

    assert outcome(response) == (404, {"detail": "Article introuvable"})
    assert (await invoice_count(db, a), await invoice_numbers(db, a)) == before


@pytest.mark.asyncio
async def test_modification_facture_validee_client_autre_societe_409(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    invoice_id = await validated_invoice(main_client, a)

    response = await main_client.patch(f"{INVOICES}/{invoice_id}", json={"client_id": b["client_id"]}, headers=a["headers"])

    assert outcome(response) == (409, {"detail": "Champs non modifiables après validation : client_id"})
    assert await rows(db, "SELECT client_id::text FROM invoices WHERE id = :id", {"id": invoice_id}) == [(a["client_id"],)]


@pytest.mark.asyncio
async def test_creation_facture_rib_saisi_enregistre_tel_quel(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    await set_in_db(db, "billing_profiles", a["billing_profile_id"], bank_account_id=b["bank_account_id"])
    typed = {"iban": "FR00TESTSAISIA00000000000", "bic": "TESTSAIS001", "bank_name": "Banque saisie A"}

    response = await main_client.post(INVOICES, json=invoice_body(a, bank_details=typed), headers=a["headers"])

    assert response.status_code == 201, response.text
    [(stored,)] = await rows(db, "SELECT bank_details::text FROM invoices WHERE id = :id", {"id": response.json()["id"]})
    assert json.loads(stored) == typed


# ── T4 : compte bancaire imprime sur le PDF ────────────────────────────────


@pytest.mark.asyncio
async def test_pdf_facture_profil_au_compte_autre_societe_repli_sur_profil_par_defaut(main_client, db, invoice_orgs, monkeypatch):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    second_profile = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO billing_profiles (id, organization_id, name, is_default, bank_account_id) "
            "VALUES (:id, :oid, 'Profil A second', false, :ba)"
        ),
        {"id": second_profile, "oid": a["org_id"], "ba": b["bank_account_id"]},
    )
    await db.commit()
    invoice_id = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", invoice_id, bank_details=None, billing_profile_id=second_profile)

    html, _ = await generated(main_client, a, INVOICES, invoice_id, capture_pdf(monkeypatch))

    assert_no_b_bank(html, "le PDF de la facture de A")
    assert BANKS["a"]["iban"] in html


@pytest.mark.asyncio
async def test_pdf_devis_profil_par_defaut_au_compte_autre_societe_sans_iban(main_client, db, invoice_orgs, monkeypatch):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    await set_in_db(db, "billing_profiles", a["billing_profile_id"], bank_account_id=b["bank_account_id"])

    html, xml = await generated(main_client, a, QUOTES, a["quote_id"], capture_pdf(monkeypatch))

    assert_no_b_bank(html, "le PDF du devis de A")
    assert_no_b_bank(xml.decode(), "le XML du devis de A")


# ── T5 : liens d'une facture lus par GET /invoices et GET /invoices/{id} ────


async def _read_invoice(main_client, org: dict, invoice_id: str, reading: str) -> dict:
    if reading == "detail":
        return (await read(main_client, org, f"{INVOICES}/{invoice_id}")).json()
    items = (await read(main_client, org, INVOICES)).json()["items"]
    [found] = [item for item in items if item["id"] == invoice_id]
    return found


@pytest.mark.asyncio
@pytest.mark.parametrize("reading", ["detail", "liste"])
async def test_lecture_facture_nom_client_enregistre_garde(main_client, db, invoice_orgs, reading):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    invoice_id = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", invoice_id, client_name="Nom enregistré A", client_id=b["client_id"])

    found = await _read_invoice(main_client, a, invoice_id, reading)

    assert (found["client_name"], found["client_id"]) == ("Nom enregistré A", b["client_id"])


@pytest.mark.asyncio
@pytest.mark.parametrize("reading", ["detail", "liste"])
async def test_lecture_facture_liens_de_la_societe_rendus(main_client, db, invoice_orgs, reading):
    a = invoice_orgs["a"]
    invoice_id = await create_invoice(
        main_client, a, [invoice_line(product_id=a["product_id"])], quote_id=a["quote_id"], contract_id=a["contract_id"],
    )
    await set_in_db(db, "invoices", invoice_id, client_name=None)

    found = await _read_invoice(main_client, a, invoice_id, reading)

    assert (found["client_name"], found["quote_id"], found["contract_id"]) == ("Client A", a["quote_id"], a["contract_id"])
    if reading == "detail":
        assert [line["product_id"] for line in found["lines"]] == [a["product_id"]]


@pytest.mark.asyncio
async def test_liste_factures_filtre_contrat_inchange(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    own = await create_invoice(main_client, a, contract_id=a["contract_id"])
    foreign = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", foreign, contract_id=b["contract_id"])

    own_items = (await read(main_client, a, INVOICES, contract_id=a["contract_id"])).json()["items"]
    foreign_items = (await read(main_client, a, INVOICES, contract_id=b["contract_id"])).json()["items"]

    assert [(item["id"], item["contract_id"]) for item in own_items] == [(own, a["contract_id"])]
    assert [(item["id"], item["contract_id"]) for item in foreign_items] == [(foreign, None)]


# ── T6 : client et mentions figes a la validation et a l'envoi ──────────────


async def _head(db, invoice_id: str, columns: str) -> tuple:
    return (await rows(db, f"SELECT {columns} FROM invoices WHERE id = :id", {"id": invoice_id}))[0]


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["validate", "send"])
async def test_validation_client_autre_societe_controle_avant_motif_tva(main_client, db, invoice_orgs, action):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a, [invoice_line(vat_rate="0")])
    await set_in_db(db, "invoices", draft, client_id=b["client_id"])
    before = await invoice_numbers(db, a)

    response = await main_client.post(f"{INVOICES}/{draft}/{action}", headers=a["headers"])

    assert outcome(response) == (404, {"detail": "Client introuvable"})
    assert await _head(db, draft, "status, number") == ("draft", None)
    assert await invoice_numbers(db, a) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["validate", "send"])
async def test_validation_brouillon_sans_client_inchangee(main_client, db, invoice_orgs, action):
    a = invoice_orgs["a"]
    draft = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", draft, client_id=None)

    response = await main_client.post(f"{INVOICES}/{draft}/{action}", headers=a["headers"])

    assert response.status_code == 200, response.text
    status, number, client_snapshot = await _head(db, draft, "status, number, client_snapshot::text")
    assert (status, number is not None, client_snapshot) == ({"validate": "validated", "send": "sent"}[action], True, None)


@pytest.mark.asyncio
async def test_envoi_facture_validee_client_autre_societe_non_controle(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    invoice_id = await validated_invoice(main_client, a)
    await set_in_db(db, "invoices", invoice_id, client_id=b["client_id"])

    response = await main_client.post(f"{INVOICES}/{invoice_id}/send", headers=a["headers"])

    assert response.status_code == 200, response.text
    assert await _head(db, invoice_id, "status") == ("sent",)


@pytest.mark.asyncio
@pytest.mark.parametrize("action", ["validate", "send"])
async def test_validation_profil_autre_societe_mentions_enregistrees_gardees(main_client, db, invoice_orgs, action):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", draft, billing_profile_id=b["billing_profile_id"], legal_mentions="Mentions saisies A")

    response = await main_client.post(f"{INVOICES}/{draft}/{action}", headers=a["headers"])

    assert response.status_code == 200, response.text
    assert await _head(db, draft, "legal_mentions") == ("Mentions saisies A",)


@pytest.mark.asyncio
async def test_validation_mentions_et_client_de_la_societe_figes(main_client, db, invoice_orgs):
    a = invoice_orgs["a"]
    invoice_id = await validated_invoice(main_client, a)

    legal_mentions, client_snapshot = await _head(db, invoice_id, "legal_mentions, client_snapshot::text")

    assert legal_mentions == BANKS["a"]["mentions"]
    assert json.loads(client_snapshot)["name"] == "Client A"


# ── T7 : avoir ──────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_avoir_brouillon_client_autre_societe_statut_controle_avant_client(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    draft = await create_invoice(main_client, a)
    await set_in_db(db, "invoices", draft, client_id=b["client_id"])
    before = (await invoice_count(db, a), await invoice_numbers(db, a))

    response = await main_client.post(f"{INVOICES}/{draft}/credit-note", headers=a["headers"])

    assert outcome(response) == (409, {"detail": "Impossible de créer un avoir pour cette facture"})
    assert await _head(db, draft, "status") == ("draft",)
    assert (await invoice_count(db, a), await invoice_numbers(db, a)) == before


@pytest.mark.asyncio
async def test_avoir_garde_article_de_la_societe_et_vide_celui_d_une_autre(main_client, db, invoice_orgs):
    a, b = invoice_orgs["a"], invoice_orgs["b"]
    invoice_id = await validated_invoice(
        main_client, a,
        [
            invoice_line(product_id=a["product_id"]),
            invoice_line(position=1, product_id=a["product_id"], quantity="3", unit_price="10.50"),
        ],
    )
    await set_in_db(db, "invoice_lines", (await line_ids(db, invoice_id))[1], product_id=b["product_id"])

    credit = await call(main_client, a, "POST", f"{INVOICES}/{invoice_id}/credit-note")

    lines = await rows(
        db,
        "SELECT product_id::text, quantity, total_ht, total_vat FROM invoice_lines WHERE invoice_id = :id ORDER BY position",
        {"id": credit["id"]},
    )
    assert lines == [
        (a["product_id"], Decimal("-2"), Decimal("-200.00"), Decimal("-40.00")),
        (None, Decimal("-3"), Decimal("-31.50"), Decimal("-6.30")),
    ]
    assert await _head(db, invoice_id, "status") == ("cancelled",)
