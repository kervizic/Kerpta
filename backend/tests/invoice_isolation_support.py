# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests d'isolation des factures, des avoirs et des profils de facturation
(docs/usine/isolation-factures/spec.md), non collectés.

S'appuie sur `isolation_support.py` (sociétés A et B, comparaisons) sans le modifier : ajoute à
chaque société un compte bancaire rattaché à son profil par défaut, des mentions légales, un
document d'exécution, et pour B un brouillon et une facture validée. IBAN fictifs, invalides par
construction (`FR00TEST...`).
"""

from datetime import date
from uuid import uuid4

import pytest_asyncio
from sqlalchemy import text

from tests.isolation_support import (
    INVOICES,
    assert_no_trace,
    call,
    create_execution,
    numbers,
    rows,
    snapshot,
)

PROFILES = "/api/v1/billing/profiles"

BANKS = {
    "a": {
        "label": "Compte A",
        "iban": "FR00TESTA00000000000000000",
        "bic": "TESTAAAA001",
        "bank_name": "Banque A",
        "mentions": "Mentions A",
    },
    "b": {
        "label": "Compte B secret",
        "iban": "FR00TESTSECRETB0000000000",
        "bic": "TESTSECRB01",
        "bank_name": "Banque B secrète",
        "mentions": "Mentions B secrètes",
    },
}
# Ce qu'une facture ou une réponse faite à A ne doit jamais contenir du compte de B
B_BANK = (BANKS["b"]["iban"], BANKS["b"]["bic"], BANKS["b"]["bank_name"])
BANK_KEYS = ("bank_account_id", "bank_account_label", "bank_account_iban", "bank_account_bic", "bank_account_bank_name")


# ── Corps de requête et créations par l'API ─────────────────────────────────


def invoice_line(**fields) -> dict:
    """Ligne 2 x 100.00 à TVA 20 % (montants distincts de ceux de B)."""
    return {"position": 0, "description": "Ligne facture", "quantity": "2", "unit_price": "100.00", "vat_rate": "20", **fields}


B_LINE = invoice_line(description="Facture B secrète", quantity="3", unit_price="777.77")


def invoice_body(org: dict, lines: list[dict] | None = None, **fields) -> dict:
    """Corps de `POST /invoices` : client de la société, date du jour, sans `bank_details`."""
    return {
        "client_id": org["client_id"],
        "issue_date": date.today().isoformat(),
        "lines": lines or [invoice_line()],
        **fields,
    }


def with_field(body: dict, field: str, value: str | None) -> dict:
    """`body` où `field` (ou `lines.<champ>` de la première ligne) vaut `value`."""
    if field.startswith("lines."):
        return {**body, "lines": [{**body["lines"][0], field.removeprefix("lines."): value}]}
    return {**body, field: value}


async def create_invoice(main_client, org: dict, lines: list[dict] | None = None, **fields) -> str:
    """Brouillon créé par `POST /invoices` ; rend son identifiant."""
    return (await call(main_client, org, "POST", INVOICES, invoice_body(org, lines, **fields), 201))["id"]


async def validated_invoice(main_client, org: dict, lines: list[dict] | None = None, **fields) -> str:
    invoice_id = await create_invoice(main_client, org, lines, **fields)
    await call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/validate")
    return invoice_id


async def line_ids(db, invoice_id: str) -> list[str]:
    found = await rows(db, "SELECT id::text FROM invoice_lines WHERE invoice_id = :id ORDER BY position, id", {"id": invoice_id})
    return [line_id for (line_id,) in found]


# ── Sociétés ────────────────────────────────────────────────────────────────


async def _add_bank_account(db, org: dict, key: str) -> str:
    """Compte bancaire de la société, rattaché à son profil par défaut avec ses mentions légales."""
    bank, account_id = BANKS[key], str(uuid4())
    await db.execute(
        text(
            "INSERT INTO bank_accounts (id, organization_id, label, iban, bic, bank_name) "
            "VALUES (:id, :oid, :label, :iban, :bic, :bank_name)"
        ),
        {"id": account_id, "oid": org["org_id"], **{k: bank[k] for k in ("label", "iban", "bic", "bank_name")}},
    )
    await db.execute(
        text("UPDATE billing_profiles SET bank_account_id = :ba, legal_mentions = :mentions WHERE id = :id"),
        {"ba": account_id, "mentions": bank["mentions"], "id": org["billing_profile_id"]},
    )
    await db.commit()
    return account_id


@pytest_asyncio.fixture
async def invoice_orgs(db, main_client, two_orgs) -> dict:
    """A et B de `two_orgs`, chacune avec `bank_account_id` et `doc_id` (document d'exécution
    brouillon) ; B avec en plus `draft_id` (facture brouillon) et `validated_id` (facture validée).
    Le module de test importe aussi `two_orgs`."""
    orgs = {}
    for key in ("a", "b"):
        org = two_orgs[key]
        orgs[key] = {
            **org,
            "bank_account_id": await _add_bank_account(db, org, key),
            "doc_id": await create_execution(main_client, org),
        }
    b = orgs["b"]
    b["draft_id"] = await create_invoice(main_client, b, [B_LINE])
    b["validated_id"] = await validated_invoice(main_client, b, [B_LINE])
    return orgs


# ── Relectures en base ──────────────────────────────────────────────────────

INVOICE_SNAPSHOT_SQL = {
    "invoice_lines": (
        "SELECT il.* FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id "
        "WHERE i.organization_id = :oid ORDER BY il.id"
    ),
    "billing_profiles": "SELECT * FROM billing_profiles WHERE organization_id = :oid ORDER BY id",
    "bank_accounts": "SELECT * FROM bank_accounts WHERE organization_id = :oid ORDER BY id",
    "clients": "SELECT * FROM clients WHERE organization_id = :oid ORDER BY id",
}


async def invoice_snapshot(db, org: dict) -> dict:
    """`snapshot` (factures, devis, contrats, documents d'exécution) plus lignes de facture, profils,
    comptes bancaires et clients de la société, `updated_at` compris (CA3.2)."""
    params = {"oid": org["org_id"]}
    return {**await snapshot(db, org), **{t: await rows(db, sql, params) for t, sql in INVOICE_SNAPSHOT_SQL.items()}}


async def invoice_numbers(db, org: dict) -> tuple:
    """`numbers` plus les numéros PF et FA ou AV de toutes les factures et avoirs de la société."""
    invoices = await rows(
        db,
        "SELECT proforma_number, number FROM invoices WHERE organization_id = :oid ORDER BY proforma_number",
        {"oid": org["org_id"]},
    )
    return (*await numbers(db, org), invoices)


async def invoice_count(db, org: dict) -> int:
    return (await rows(db, "SELECT COUNT(*) FROM invoices WHERE organization_id = :oid", {"oid": org["org_id"]}))[0][0]


async def invoice_state(db, invoice_id: str) -> tuple:
    """En-tête et lignes enregistrés d'une facture."""
    head = await rows(db, "SELECT * FROM invoices WHERE id = :id", {"id": invoice_id})
    lines = await rows(db, "SELECT * FROM invoice_lines WHERE invoice_id = :id ORDER BY id", {"id": invoice_id})
    return head, lines


async def stored_bank(db, org: dict) -> str:
    """`bank_details` et `billing_profile_name` de toutes les factures de la société, en un texte."""
    found = await rows(
        db,
        "SELECT COALESCE(bank_details::text, ''), COALESCE(billing_profile_name, '') FROM invoices "
        "WHERE organization_id = :oid ORDER BY id",
        {"oid": org["org_id"]},
    )
    return " | ".join(" ".join(row) for row in found)


def assert_no_b_bank(body: str, where: str) -> None:
    """Ni l'IBAN, ni le BIC, ni la banque de B dans `body` (l'IBAN cité en premier)."""
    for value in B_BANK:
        assert value not in body, f"{value} de B dans {where} : {body}"


def assert_no_trace_but_client(body: str, b: dict) -> None:
    """`assert_no_trace` en tolérant le seul `client_id` enregistré de la facture (D4)."""
    assert_no_trace(body.replace(b["client_id"], ""), b)
