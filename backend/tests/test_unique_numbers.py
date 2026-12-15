# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Règles d'unicité des numéros par société après la migration 0031
(docs/usine/numerotation-par-societe/spec.md, CA2.1 à CA2.7, CA3.1, CA3.7), sur la base jetable à la tête."""

import importlib.util
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy import UniqueConstraint, text
from sqlalchemy.exc import IntegrityError

from app.models.attachment import Attachment
from app.models.contract import Contract
from app.models.invoice import Invoice
from app.models.purchase import SupplierInvoice, SupplierOrder, SupplierQuote
from app.models.quote import Quote
from app.schemas.invoices import InvoiceCreate, InvoiceLineIn
from app.schemas.quotes import QuoteCreate, QuoteLineIn
from app.services.invoices import create_invoice, validate_invoice
from app.services.quotes import create_quote
from tests.numbering_support import insert_org, unique_indexes, unique_rules

MIGRATION_FILE = (
    Path(__file__).resolve().parents[1] / "migrations" / "versions" / "20261215_0031_unique_numbers_per_org.py"
)
UNIQUE_VIOLATION = "23505"

# Préfixe -> insertion d'un document de ce numéro dans la société `m`.
DOCUMENT_SQL = {
    "FA": "INSERT INTO invoices (id, organization_id, client_id, number, issue_date) "
    "VALUES (:id, :oid, :cid, :number, :day)",
    "AV": "INSERT INTO invoices (id, organization_id, client_id, number, is_credit_note, issue_date) "
    "VALUES (:id, :oid, :cid, :number, true, :day)",
    "PF": "INSERT INTO invoices (id, organization_id, client_id, proforma_number, issue_date) "
    "VALUES (:id, :oid, :cid, :number, :day)",
    "DV": "INSERT INTO quotes (id, organization_id, number, issue_date) VALUES (:id, :oid, :number, :day)",
    "CT": "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, created_by) "
    "VALUES (:id, :oid, :cid, 'fixed_price', :number, :uid)",
    "PJ": "INSERT INTO attachments (id, organization_id, reference, label, original_filename, s3_path) "
    "VALUES (:id, :oid, :number, 'Pièce', 'piece.pdf', 'pieces/piece.pdf')",
    "BC": "INSERT INTO execution_documents (id, organization_id, exec_type, number) "
    "VALUES (:id, :oid, 'order', :number)",
}
SUPPLIER_TABLES = ("supplier_quotes", "supplier_orders", "supplier_invoices")

GLOBAL_RULES = [
    ("invoices", ("number",)),
    ("quotes", ("number",)),
    ("contracts", ("reference",)),
    ("supplier_quotes", ("number",)),
    ("supplier_orders", ("number",)),
    ("supplier_invoices", ("number",)),
]
# Règles déjà présentes en 0030 sur la base jetable : gardées par la montée, sans marque.
KEPT_RULES = [
    ("invoices", ("organization_id", "number")),
    ("quotes", ("organization_id", "number")),
    ("execution_documents", ("organization_id", "number")),
]
# Règles créées par la montée : nom prévu et marque.
CREATED_RULES = {
    ("invoices", ("organization_id", "proforma_number")): "idx_invoice_proforma_number",
    ("contracts", ("organization_id", "reference")): "idx_contract_reference",
    ("attachments", ("organization_id", "reference")): "idx_attachment_reference",
    ("supplier_quotes", ("organization_id", "supplier_id", "number")): "idx_supplier_quote_number",
    ("supplier_orders", ("organization_id", "supplier_id", "number")): "idx_supplier_order_number",
    ("supplier_invoices", ("organization_id", "supplier_id", "number")): "idx_supplier_invoice_number",
}
PER_ORG_RULES = KEPT_RULES + list(CREATED_RULES)


def _migration():
    spec = importlib.util.spec_from_file_location("migration_0031", MIGRATION_FILE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


async def _insert(db, kind: str, m: dict, number: str) -> None:
    params = {
        "id": str(uuid4()), "oid": str(m["org_id"]), "cid": m["client_id"], "uid": str(m["user_id"]),
        "number": number, "day": date.today(),
    }
    await db.execute(text(DOCUMENT_SQL[kind]), params)


async def _insert_supplier_doc(db, table: str, org_id: UUID, supplier_id: str, number: str) -> None:
    await db.execute(
        text(
            f"INSERT INTO {table} (id, organization_id, supplier_id, number, issue_date) "
            "VALUES (:id, :oid, :sid, :number, :day)"
        ),
        {"id": str(uuid4()), "oid": str(org_id), "sid": supplier_id, "number": number, "day": date.today()},
    )


async def _insert_supplier(db, org_id: UUID) -> str:
    """Fiche fournisseur de même nom et de même SIREN dans chaque société qui la crée."""
    supplier_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO suppliers (id, organization_id, name, siret) "
            "VALUES (:id, :oid, 'Fournisseur commun', '12345678900011')"
        ),
        {"id": supplier_id, "oid": str(org_id)},
    )
    return supplier_id


async def _refused(db, insert) -> str | None:
    """Code SQLSTATE du refus de la base, None si l'insertion est acceptée."""
    try:
        await insert
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        return exc.orig.sqlstate
    return None


async def _count(db, table: str, org_id: UUID) -> int:
    count = (
        await db.execute(text(f"SELECT COUNT(*) FROM {table} WHERE organization_id = :oid"), {"oid": str(org_id)})
    ).scalar()
    await db.commit()
    return count


# ── CA2.1, CA2.2, CA2.3 : documents de la société ───────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", DOCUMENT_SQL)
async def test_meme_numero_meme_societe_refuse(db, kind):
    a = await insert_org(db, "Société A")
    number = f"{kind}-2026-0001"
    assert await _refused(db, _insert(db, kind, a, number)) is None
    assert await _refused(db, _insert(db, kind, a, number)) == UNIQUE_VIOLATION


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", DOCUMENT_SQL)
async def test_meme_numero_deux_societes_accepte(db, kind):
    a, b = await insert_org(db, "Société A"), await insert_org(db, "Société B")
    number = f"{kind}-2026-0001"
    assert await _refused(db, _insert(db, kind, a, number)) is None
    assert await _refused(db, _insert(db, kind, b, number)) is None


@pytest.mark.asyncio
async def test_factures_sans_numero_acceptees(db):
    a = await insert_org(db, "Société A")
    for proforma in ("PF-2026-0001", "PF-2026-0002"):
        assert await _refused(db, _insert(db, "PF", a, proforma)) is None  # number vide
    for number in ("FA-2026-0001", "FA-2026-0002"):
        assert await _refused(db, _insert(db, "FA", a, number)) is None  # proforma_number vide
    assert await _count(db, "invoices", a["org_id"]) == 4


# ── CA2.4 : documents fournisseurs ──────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("table", SUPPLIER_TABLES)
async def test_documents_fournisseurs_par_societe_et_fournisseur(db, table):
    a, b = await insert_org(db, "Société A"), await insert_org(db, "Société B")
    common_a, common_b = await _insert_supplier(db, a["org_id"]), await _insert_supplier(db, b["org_id"])
    await db.commit()

    # Même numéro, même société, deux fournisseurs : accepté.
    assert await _refused(db, _insert_supplier_doc(db, table, a["org_id"], a["supplier_id"], "F-0001")) is None
    assert await _refused(db, _insert_supplier_doc(db, table, a["org_id"], common_a, "F-0001")) is None
    # Même numéro, même société, même fournisseur : refusé.
    assert (
        await _refused(db, _insert_supplier_doc(db, table, a["org_id"], common_a, "F-0001")) == UNIQUE_VIOLATION
    )
    # Même numéro du même fournisseur dans une autre société : accepté.
    assert await _refused(db, _insert_supplier_doc(db, table, b["org_id"], common_b, "F-0001")) is None
    assert await _count(db, table, a["org_id"]) == 2


# ── CA2.5, CA2.7 : catalogue de PostgreSQL ──────────────────────────────────


@pytest.mark.asyncio
async def test_regles_globales_retirees_et_regles_par_societe_uniques(db):
    rules = await unique_rules(db)
    for table, columns in GLOBAL_RULES:
        assert [r for r in rules if r[0] == table and r[1] == columns] == [], (table, columns)
    for table, columns in PER_ORG_RULES:
        same = [r for r in rules if r[0] == table and sorted(r[1]) == sorted(columns)]
        assert len(same) == 1 and same[0][2] is None, (table, columns, same)


@pytest.mark.asyncio
async def test_marque_sur_les_seuls_index_crees(db):
    mark = _migration().CREATED_MARK
    found = {(table, tuple(sorted(cols))): (name, comment) for table, cols, _, name, comment in await unique_indexes(db)}
    for (table, columns), name in CREATED_RULES.items():
        assert found[(table, tuple(sorted(columns)))] == (name, mark)
    for table, columns in KEPT_RULES:
        assert found[(table, tuple(sorted(columns)))][1] is None, (table, columns)


# ── CA2.6 : numérotation inchangée ──────────────────────────────────────────


async def _draft_invoice(db, m: dict) -> dict:
    line = InvoiceLineIn(quantity=Decimal("1"), unit_price=Decimal("100.00"), vat_rate=Decimal("20"))
    data = InvoiceCreate(client_id=m["client_id"], issue_date=date.today(), lines=[line])
    return await create_invoice(m["org_id"], m["user_id"], data, db)


async def _validated_invoice(db, m: dict) -> str:
    created = await _draft_invoice(db, m)
    return (await validate_invoice(m["org_id"], created["id"], db))["number"]


async def _quote(db, m: dict) -> str:
    line = QuoteLineIn(quantity=Decimal("1"), unit_price=Decimal("100.00"), vat_rate=Decimal("20"))
    data = QuoteCreate(client_id=m["client_id"], issue_date=date.today(), lines=[line])
    return (await create_quote(m["org_id"], m["user_id"], data, db))["number"]


def _ids(m: dict) -> dict:
    return {**m, "org_id": UUID(m["org_id"]), "user_id": UUID(m["user_id"])}


@pytest.mark.asyncio
async def test_chaque_societe_garde_sa_sequence(db):
    a = _ids(await insert_org(db, "Société A"))
    b = _ids(await insert_org(db, "Société B"))
    year = date.today().year

    a_invoices = [await _validated_invoice(db, a) for _ in range(3)]
    a_first_quote = await _quote(db, a)
    b_invoice = await _validated_invoice(db, b)
    # B passe devant A en proformas et en devis : les suivants de A ne dépendent que de A.
    for _ in range(4):
        await _draft_invoice(db, b)
    b_quotes = [await _quote(db, b) for _ in range(3)]

    assert a_invoices == [f"FA-{year}-000{n}" for n in (1, 2, 3)]
    assert b_invoice == f"FA-{year}-0001"
    assert (await _draft_invoice(db, a))["proforma_number"] == f"PF-{year}-0004"
    assert a_first_quote == f"DV-{year}-0001"
    assert b_quotes == [f"DV-{year}-000{n}" for n in (1, 2, 3)]
    assert await _quote(db, a) == f"DV-{year}-0002"


# ── CA3.1, CA3.7 : lecture de la migration et des modèles ───────────────────


def test_migration_0031_suit_0030_et_se_descend():
    migration = _migration()
    assert (migration.revision, migration.down_revision) == ("0031", "0030")
    assert callable(migration.upgrade) and callable(migration.downgrade)


MODEL_RULES = {
    Invoice: {
        "idx_invoice_number": ("organization_id", "number"),
        "idx_invoice_proforma_number": ("organization_id", "proforma_number"),
    },
    Quote: {"idx_quote_number": ("organization_id", "number")},
    Contract: {"idx_contract_reference": ("organization_id", "reference")},
    Attachment: {"idx_attachment_reference": ("organization_id", "reference")},
    SupplierQuote: {"idx_supplier_quote_number": ("organization_id", "supplier_id", "number")},
    SupplierOrder: {"idx_supplier_order_number": ("organization_id", "supplier_id", "number")},
    SupplierInvoice: {"idx_supplier_invoice_number": ("organization_id", "supplier_id", "number")},
}


@pytest.mark.parametrize("model", MODEL_RULES, ids=lambda model: model.__tablename__)
def test_modeles_declarent_les_regles_par_societe(model):
    table = model.__table__
    number_columns = {columns[-1] for columns in MODEL_RULES[model].values()}
    for column in number_columns:
        assert not table.c[column].unique
    single = [
        c for c in table.constraints
        if isinstance(c, UniqueConstraint) and len(c.columns) == 1 and next(iter(c.columns)).name in number_columns
    ]
    assert single == []
    declared = {ix.name: tuple(col.name for col in ix.columns) for ix in table.indexes if ix.unique}
    assert {name: declared.get(name) for name in MODEL_RULES[model]} == MODEL_RULES[model]
