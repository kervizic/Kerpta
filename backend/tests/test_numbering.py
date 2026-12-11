# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Numérotation dans une seule organisation et clé de son verrou
(spec numerotation-verrou, CA3 et CA4)."""

import json
import os
import subprocess
import sys
from datetime import date
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text

from app.services.executions import _next_number
from app.services.numbering import generate_number, sequence_lock_key
from app.setup.service import SETUP_LOCK_KEY
from tests.conftest import BACKEND_DIR

ORG_ID = "6f1c2a4e-8d3b-4c7a-9e15-2b0d4f6a8c31"
OTHER_ORG_ID = "0b7e9d52-3f1a-4c86-a2d4-7e5c1b9f0a63"


async def _insert_org(db) -> str:
    org_id = str(uuid4())
    await db.execute(
        text("INSERT INTO organizations (id, name) VALUES (:id, 'Atelier Numérotation')"),
        {"id": org_id},
    )
    await db.commit()
    return org_id


async def _insert_document(db, table: str, org_id: str, number: str) -> None:
    await db.execute(
        text(
            f"INSERT INTO {table} (id, organization_id, number, issue_date) "
            "VALUES (:id, :org, :number, :day)"
        ),
        {"id": str(uuid4()), "org": org_id, "number": number, "day": date.today()},
    )
    await db.commit()


async def _insert_execution(db, org_id: str, exec_type: str, number: str) -> None:
    await db.execute(
        text(
            "INSERT INTO execution_documents (organization_id, exec_type, number) "
            "VALUES (:org, :exec_type, :number)"
        ),
        {"org": org_id, "exec_type": exec_type, "number": number},
    )
    await db.commit()


@pytest.mark.asyncio
async def test_devis_premier_de_l_annee_puis_suivant(db):
    org_id = await _insert_org(db)
    year = date.today().year

    first = await generate_number("quote", org_id, db)
    assert first == f"DV-{year}-0001"
    await _insert_document(db, "quotes", org_id, first)

    assert await generate_number("quote", org_id, db) == f"DV-{year}-0002"
    await db.rollback()


@pytest.mark.asyncio
async def test_commande_premiere_de_l_annee_puis_suivante(db):
    org_id = await _insert_org(db)
    year = date.today().year

    first = await _next_number(org_id, "order", db)
    assert first == f"BC-{year}-0001"
    await _insert_execution(db, org_id, "order", first)

    assert await _next_number(org_id, "order", db) == f"BC-{year}-0002"
    await db.rollback()


@pytest.mark.asyncio
async def test_facture_ne_fait_pas_avancer_les_avoirs(db):
    org_id = await _insert_org(db)
    year = date.today().year
    await _insert_document(db, "invoices", org_id, f"FA-{year}-0001")

    assert await generate_number("credit_note", org_id, db) == f"AV-{year}-0001"
    assert await generate_number("invoice", org_id, db) == f"FA-{year}-0002"
    await db.rollback()


@pytest.mark.asyncio
async def test_commande_ne_fait_pas_avancer_les_bons_de_livraison(db):
    org_id = await _insert_org(db)
    year = date.today().year
    await _insert_execution(db, org_id, "order", f"BC-{year}-0001")

    assert await _next_number(org_id, "delivery", db) == f"BL-{year}-0001"
    assert await _next_number(org_id, "order", db) == f"BC-{year}-0002"
    await db.rollback()


def _key_and_hash_in_process(hash_seed: str) -> tuple[list[int], int]:
    """Clé de verrou et hash() Python calculés dans un processus neuf, à graine fixée."""
    code = (
        "import json\n"
        "from app.services.numbering import sequence_lock_key\n"
        f"print(json.dumps([list(sequence_lock_key({ORG_ID!r}, 'FA', 2026)), hash(('a', 'b'))]))"
    )
    done = subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND_DIR,
        env={**os.environ, "PYTHONHASHSEED": hash_seed},
        capture_output=True,
        text=True,
        check=True,
    )
    key, python_hash = json.loads(done.stdout)
    return key, python_hash


def test_cle_de_verrou_identique_dans_deux_processus():
    key_1, hash_1 = _key_and_hash_in_process("1")
    key_2, hash_2 = _key_and_hash_in_process("2")

    assert hash_1 != hash_2, "les deux graines devraient donner deux hash() différents"
    assert key_1 == key_2
    assert key_1 == list(sequence_lock_key(ORG_ID, "FA", 2026))


def test_cle_de_verrou_differe_par_organisation_sequence_et_annee():
    reference = sequence_lock_key(ORG_ID, "FA", 2026)

    assert sequence_lock_key(OTHER_ORG_ID, "FA", 2026) != reference
    assert sequence_lock_key(ORG_ID, "AV", 2026) != reference
    assert sequence_lock_key(ORG_ID, "FA", 2027) != reference
    assert sequence_lock_key(ORG_ID, "BC", 2026) != sequence_lock_key(ORG_ID, "BL", 2026)
    assert sequence_lock_key(UUID(ORG_ID), "FA", 2026) == reference
    assert sequence_lock_key(ORG_ID.upper(), "FA", 2026) == reference


async def _advisory_locks(db) -> list[tuple[int, int, int]]:
    result = await db.execute(
        text(
            "SELECT classid, objid, objsubid FROM pg_locks "
            "WHERE locktype = 'advisory' AND pid = pg_backend_pid() "
            "ORDER BY objsubid"
        )
    )
    return [tuple(row) for row in result.fetchall()]


def _as_lock_row(key: tuple[int, int]) -> tuple[int, int, int]:
    """Ligne de pg_locks d'un verrou à deux clés : clés lues en non signé, objsubid 2."""
    return (key[0] & 0xFFFFFFFF, key[1] & 0xFFFFFFFF, 2)


@pytest.mark.asyncio
async def test_verrou_de_facture_a_deux_cles_hors_de_l_espace_de_setup(db):
    year = date.today().year

    await generate_number("invoice", ORG_ID, db)
    numbering_lock = _as_lock_row(sequence_lock_key(ORG_ID, "FA", year))
    assert await _advisory_locks(db) == [numbering_lock]

    await db.execute(
        text("SELECT pg_advisory_xact_lock(CAST(:key AS bigint))"), {"key": SETUP_LOCK_KEY}
    )
    locks = await _advisory_locks(db)
    assert len(locks) == 2
    assert locks[0][2] == 1, "le verrou de /setup est à une clé"
    assert locks[1] == numbering_lock
    await db.rollback()


@pytest.mark.asyncio
async def test_verrou_de_commande_a_deux_cles(db):
    year = date.today().year

    await _next_number(ORG_ID, "order", db)
    assert await _advisory_locks(db) == [_as_lock_row(sequence_lock_key(ORG_ID, "BC", year))]
    await db.rollback()
