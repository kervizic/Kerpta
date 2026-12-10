# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

"""Tests unitaires — service factures."""

from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.services.invoices import mark_paid


def _db_sans_situations() -> MagicMock:
    """Session simulée au schéma post-migration 0030 : plus de table
    `situations` ni de colonne `invoices.situation_id`, toute requête qui
    les cite échoue comme dans PostgreSQL."""

    async def execute(statement, params=None):
        if "situation" in str(statement):
            raise RuntimeError("UndefinedColumnError: situation_id n'existe plus")
        result = MagicMock()
        result.rowcount = 1
        return result

    db = MagicMock()
    db.execute = AsyncMock(side_effect=execute)
    db.commit = AsyncMock()
    return db


@pytest.mark.asyncio
async def test_marquer_payee_ne_touche_que_la_facture():
    """Spec 01 : le marquage passe la facture à `paid` et ne modifie aucun
    autre document ; il ne lit plus l'ancienne situation liée."""
    db = _db_sans_situations()

    result = await mark_paid(uuid.uuid4(), str(uuid.uuid4()), db)

    assert result == {"status": "paid"}
    assert db.execute.await_count == 1
    assert "UPDATE invoices" in str(db.execute.await_args.args[0])
    db.commit.assert_awaited_once()
