# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Regles d'isolation des factures, des avoirs et des profils de facturation
(docs/usine/isolation-factures/spec.md) : cas du plan, en complement de `test_isolation_invoices.py` (CA1, fige)."""

from uuid import UUID

import pytest
from fastapi import HTTPException

from app.services import executions, ownership
from tests.invoice_isolation_support import PROFILES, invoice_orgs  # noqa: F401 (fixture)
from tests.isolation_support import missing, outcome, rows, two_orgs  # noqa: F401 (fixture)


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
