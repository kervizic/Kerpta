# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Numérotation dans une seule organisation (spec numerotation-verrou, CA4.1 et CA4.2)."""

from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import text

from app.services.executions import _next_number
from app.services.numbering import generate_number


async def _insert_org(db) -> str:
    org_id = str(uuid4())
    await db.execute(
        text("INSERT INTO organizations (id, name) VALUES (:id, 'Atelier Numérotation')"),
        {"id": org_id},
    )
    await db.commit()
    return org_id


async def _insert_quote(db, org_id: str, number: str) -> None:
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, number, issue_date) "
            "VALUES (:id, :org, :number, :day)"
        ),
        {"id": str(uuid4()), "org": org_id, "number": number, "day": date.today()},
    )
    await db.commit()


async def _insert_invoice(db, org_id: str, number: str) -> None:
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, number, issue_date) "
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
    await _insert_quote(db, org_id, first)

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
    await _insert_invoice(db, org_id, f"FA-{year}-0001")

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
