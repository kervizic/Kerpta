# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Numérotation propre à chaque société (spec numerotation-par-societe, CA1.1 et CA1.2) : deux sociétés
créent chacune leur première facture, leur premier devis et leur premier contrat de l'année par les services,
sur la base jetable. Chaque refus de la base est noté avec son texte PostgreSQL, puis le test continue."""

from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.schemas.contracts import ContractCreate
from app.schemas.invoices import InvoiceCreate, InvoiceLineIn
from app.schemas.quotes import QuoteCreate, QuoteLineIn
from app.services.contracts import create_contract
from app.services.invoices import create_invoice, validate_invoice
from app.services.quotes import create_quote

# Document -> (table, colonne du numéro, préfixe)
DOCUMENTS = {
    "facture": ("invoices", "number", "FA"),
    "devis": ("quotes", "number", "DV"),
    "contrat": ("contracts", "reference", "CT"),
}


async def _insert_org(db, name: str, email: str) -> dict:
    """Société, son membre propriétaire et son client."""
    user_id, org_id, client_id = uuid4(), uuid4(), str(uuid4())
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, :email, false)"),
        {"id": str(user_id), "email": email},
    )
    await db.execute(
        text("INSERT INTO organizations (id, name) VALUES (:id, :name)"), {"id": str(org_id), "name": name}
    )
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": str(org_id)},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client')"),
        {"id": client_id, "oid": str(org_id)},
    )
    await db.commit()
    return {"org_id": org_id, "user_id": user_id, "client_id": client_id}


async def _invoice(db, m: dict) -> tuple[str, str]:
    line = InvoiceLineIn(quantity=Decimal("1"), unit_price=Decimal("100.00"), vat_rate=Decimal("20"))
    data = InvoiceCreate(client_id=m["client_id"], issue_date=date.today(), lines=[line])
    created = await create_invoice(m["org_id"], m["user_id"], data, db)
    validated = await validate_invoice(m["org_id"], created["id"], db)
    return created["id"], validated["number"]


async def _quote(db, m: dict) -> tuple[str, str]:
    line = QuoteLineIn(quantity=Decimal("1"), unit_price=Decimal("100.00"), vat_rate=Decimal("20"))
    data = QuoteCreate(client_id=m["client_id"], issue_date=date.today(), lines=[line])
    created = await create_quote(m["org_id"], m["user_id"], data, db)
    return created["id"], created["number"]


async def _contract(db, m: dict) -> tuple[str, str]:
    data = ContractCreate(client_id=m["client_id"], contract_type="fixed_price")
    created = await create_contract(m["org_id"], m["user_id"], data, db)
    return created["id"], created["reference"]


CREATORS = {"facture": _invoice, "devis": _quote, "contrat": _contract}


async def _stored(db, document: str, doc_id: str) -> tuple[str, UUID]:
    """Numéro et société du document relus en base par son identifiant."""
    table, column, _ = DOCUMENTS[document]
    row = (
        await db.execute(text(f"SELECT {column}, organization_id FROM {table} WHERE id = :id"), {"id": doc_id})
    ).one()
    await db.commit()
    return row[0], row[1]


@pytest.mark.asyncio
async def test_deux_societes_ont_chacune_leur_premier_numero(db):
    orgs = {
        "A": await _insert_org(db, "Entreprise A", "numerotation-a@example.test"),
        "B": await _insert_org(db, "Entreprise B", "numerotation-b@example.test"),
    }
    created: dict[tuple[str, str], str] = {}
    errors: list[str] = []
    for label, m in orgs.items():
        for document, creator in CREATORS.items():
            try:
                created[(label, document)], _ = await creator(db, m)
            except IntegrityError as exc:
                await db.rollback()
                errors.append(f"société {label}, {document} : {exc.orig}")

    assert not errors, "Refus de la base :\n" + "\n".join(errors)

    year = date.today().year
    stored = {key: await _stored(db, key[1], doc_id) for key, doc_id in created.items()}
    expected = {
        (label, document): (f"{DOCUMENTS[document][2]}-{year}-0001", m["org_id"])
        for label, m in orgs.items()
        for document in DOCUMENTS
    }
    assert stored == expected
