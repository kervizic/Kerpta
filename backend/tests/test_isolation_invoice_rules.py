# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Regles d'isolation des factures, des avoirs et des profils de facturation
(docs/usine/isolation-factures/spec.md) : cas du plan, en complement de `test_isolation_invoices.py` (CA1, fige)."""

from uuid import UUID

import pytest
from fastapi import HTTPException

from app.services import executions, ownership
from tests.invoice_isolation_support import invoice_orgs  # noqa: F401 (fixture)
from tests.isolation_support import missing, two_orgs  # noqa: F401 (fixture)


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
