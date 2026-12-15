# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests Factur-X (docs/usine/facturx-tva-zero/spec.md), non collectés.

Validateur Mustang-CLI (jar fourni par le job `backend`, variable MUSTANG_CLI_JAR), organisation de
test, documents de référence R1 à R6 construits par les vraies routes, production du HTML, du XML
et du PDF réel d'un document, neutralisation de l'année des numéros.
"""

import json
import os
import re
import subprocess
from dataclasses import dataclass
from datetime import date
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text

from tests.conftest import auth_header

INVOICES = "/api/v1/invoices"
QUOTES = "/api/v1/quotes"
ISSUE_DATE = "2026-12-12"
DUE_DATE = "2027-01-11"


# ── Validateur ──────────────────────────────────────────────────────────────


@dataclass
class ValidationReport:
    valid: bool
    rules: list[str]
    raw: str


def validate_facturx(document: bytes, workdir: Path, *, suffix: str = ".xml") -> ValidationReport:
    """Passe un XML (ou un PDF, suffix=".pdf") à Mustang-CLI ; valide = code 0 et aucune erreur."""
    jar = os.environ.get("MUSTANG_CLI_JAR")
    if not jar or not Path(jar).is_file():
        pytest.fail(f"Validateur Mustang-CLI introuvable (MUSTANG_CLI_JAR={jar!r})")
    source = workdir / f"document-{uuid4().hex}{suffix}"
    source.write_bytes(document)
    try:
        done = subprocess.run(
            ["java", "-jar", jar, "--action", "validate", "--no-notices", "--source", str(source)],
            cwd=workdir,
            capture_output=True,
            text=True,
            timeout=180,
        )
    except FileNotFoundError:
        pytest.fail("java introuvable : le validateur Mustang-CLI ne peut pas tourner")
    raw = f"code de sortie {done.returncode}\n{done.stdout}{done.stderr}"
    errors = " ".join(re.findall(r"<error\b.*?</error>", raw, re.DOTALL))
    rules = list(dict.fromkeys(re.findall(r"\b[A-Z]{2,}(?:-[A-Z0-9]+)*-\d+\b", errors)))
    valid = done.returncode == 0 and re.search(r"<error\b", raw) is None  # pas <errorMessage> de veraPDF
    return ValidationReport(valid=valid, rules=rules, raw=raw)


def assert_valid(xml: bytes, workdir: Path) -> None:
    report = validate_facturx(xml, workdir)
    assert report.valid, f"Factur-X refusé par le validateur : {report.rules}\n{report.raw[-4000:]}"


# ── Organisation de test ────────────────────────────────────────────────────

SELLER = {
    "name": "Atelier Facturx",
    "siren": "732829320",
    "vat_number": "FR44732829320",
    "address": {"voie": "1 rue de la Paix", "code_postal": "75002", "commune": "Paris"},
    "email": "vendeur@example.test",
}
BUYER = {
    "name": "Client Facturx",
    "siren": "552100554",
    "vat_number": "FR03552100554",
    "address": {"voie": "2 avenue de Lyon", "code_postal": "69001", "commune": "Lyon"},
    "email": "client@example.test",
    "country_code": "FR",
}


@pytest_asyncio.fixture
async def facturx_org(db) -> dict:
    """Installation terminée, un propriétaire, une structure au régime normal et un client FR."""
    user_id, org_id, client_id = uuid4(), str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, 'facturx@example.test', false)"),
        {"id": str(user_id)},
    )
    await db.execute(
        text(
            "INSERT INTO organizations (id, name, siren, vat_number, address, email, vat_regime) "
            "VALUES (:id, :name, :siren, :vat, CAST(:address AS jsonb), :email, 'monthly')"
        ),
        {
            "id": org_id,
            "name": SELLER["name"],
            "siren": SELLER["siren"],
            "vat": SELLER["vat_number"],
            "address": json.dumps(SELLER["address"]),
            "email": SELLER["email"],
        },
    )
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_id},
    )
    await db.execute(
        text(
            "INSERT INTO clients (id, organization_id, type, name, company_siren, vat_number, email, "
            "billing_address, country_code) "
            "VALUES (:id, :oid, 'company', :name, :siren, :vat, :email, CAST(:address AS jsonb), :country)"
        ),
        {
            "id": client_id,
            "oid": org_id,
            "name": BUYER["name"],
            "siren": BUYER["siren"],
            "vat": BUYER["vat_number"],
            "email": BUYER["email"],
            "address": json.dumps(BUYER["address"]),
            "country": BUYER["country_code"],
        },
    )
    await db.commit()
    return {
        "org_id": org_id,
        "client_id": client_id,
        "headers": {**auth_header(user_id, "facturx@example.test"), "X-Organization-Id": org_id},
    }


# ── Documents de référence (CA2) ────────────────────────────────────────────

R1_LINES = [("2", "450.00", "20")]
R2_LINES = [("1", "100.00", "20"), ("1", "50.00", "10"), ("1", "30.00", "5.5")]
R6_LINES = [  # (quantité, prix, taux, HT, TVA)
    ("1", "100.00", "20", "100.00", "20.00"),
    ("1", "1000.00", "0", "1000.00", "0.00"),
]
REFERENCES = ["R1", "R2", "R3", "R4", "R5", "R6"]


def _lines(lines: list[tuple]) -> list[dict]:
    return [
        {
            "position": i,
            "description": f"Ligne {i + 1}",
            "quantity": quantity,
            "unit_price": price,
            "vat_rate": rate,
            "discount_percent": "0",
        }
        for i, (quantity, price, rate, *_) in enumerate(lines)
    ]


async def _call(main_client, org: dict, method: str, url: str, body: dict | None, status: int) -> dict:
    response = await main_client.request(method, url, json=body, headers=org["headers"])
    assert response.status_code == status, response.text
    return response.json()


async def _invoice(main_client, org: dict, lines: list[tuple], **extra) -> str:
    body = {
        "client_id": org["client_id"],
        "issue_date": ISSUE_DATE,
        "due_date": DUE_DATE,
        "lines": _lines(lines),
        **extra,
    }
    return (await _call(main_client, org, "POST", INVOICES, body, 201))["id"]


async def _validated(main_client, org: dict, lines: list[tuple], **extra) -> str:
    invoice_id = await _invoice(main_client, org, lines, **extra)
    await _call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/validate", None, 200)
    return invoice_id


async def _old_invoice_with_zero_rate(db, org: dict) -> str:
    """R6 : facture validée avant le sujet, ligne à 0 %, sans motif, insérée avec les seules colonnes existantes."""
    invoice_id = str(uuid4())
    seller = {**{k: None for k in ("siret", "legal_form", "rcs_city", "capital", "ape_code", "phone", "website")}, **SELLER}
    buyer = {**BUYER, "siret": None}
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, client_name, number, is_credit_note, status, "
            "issue_date, due_date, currency, subtotal_ht, total_vat, total_ttc, amount_paid, discount_type, "
            "discount_value, payment_terms, client_snapshot, seller_snapshot, validated_at, created_at, updated_at) "
            "VALUES (:id, :oid, :cid, :cname, 'FA-2026-0001', false, 'validated', :issue, :due, 'EUR', "
            "1100.00, 20.00, 1120.00, 0, 'none', 0, 30, CAST(:client AS jsonb), CAST(:seller AS jsonb), "
            "now(), now(), now())"
        ),
        {
            "id": invoice_id,
            "oid": org["org_id"],
            "cid": org["client_id"],
            "cname": BUYER["name"],
            "issue": date.fromisoformat(ISSUE_DATE),
            "due": date.fromisoformat(DUE_DATE),
            "client": json.dumps(buyer),
            "seller": json.dumps(seller),
        },
    )
    for i, (quantity, price, rate, ht, vat) in enumerate(R6_LINES):
        await db.execute(
            text(
                "INSERT INTO invoice_lines (id, invoice_id, position, description, quantity, unit_price, vat_rate, "
                "discount_percent, total_ht, total_vat) "
                "VALUES (:id, :iid, :pos, :desc, :qty, :price, :rate, 0, :ht, :vat)"
            ),
            {
                "id": str(uuid4()),
                "iid": invoice_id,
                "pos": i,
                "desc": f"Ligne {i + 1}",
                "qty": quantity,
                "price": price,
                "rate": rate,
                "ht": ht,
                "vat": vat,
            },
        )
    await db.commit()
    return invoice_id


async def build_reference(main_client, db, org: dict, name: str) -> tuple[str, str]:
    """(url, id) du document de référence `name` (R1 à R6, spec CA2)."""
    if name == "R1":
        return INVOICES, await _validated(main_client, org, R1_LINES)
    if name == "R2":
        return INVOICES, await _validated(main_client, org, R2_LINES)
    if name == "R3":
        return INVOICES, await _validated(main_client, org, R2_LINES, discount_type="fixed", discount_value="20.00")
    if name == "R4":
        return INVOICES, await _invoice(main_client, org, R2_LINES)
    if name == "R5":
        body = {
            "client_id": org["client_id"],
            "issue_date": ISSUE_DATE,
            "expiry_date": DUE_DATE,
            "lines": _lines(R2_LINES),
        }
        return QUOTES, (await _call(main_client, org, "POST", QUOTES, body, 201))["id"]
    if name == "R6":
        return INVOICES, await _old_invoice_with_zero_rate(db, org)
    raise ValueError(name)


# ── Production d'un document ────────────────────────────────────────────────


async def produce(main_client, org: dict, url: str, doc_id: str, monkeypatch) -> tuple[bytes, bytes, bytes]:
    """(HTML, XML, PDF) de GET <url>/<id>/pdf : HTML du vrai gabarit, PDF réel, XML extrait du PDF."""
    from facturx import get_xml_from_pdf

    from app.services import pdf as pdf_module

    original = getattr(pdf_module._render_pdf, "original", pdf_module._render_pdf)
    pages: list[str] = []

    def render(template_name: str, context: dict) -> bytes:
        pages.append(pdf_module._jinja_env.get_template(template_name).render(**context))
        return original(template_name, context)

    render.original = original
    monkeypatch.setattr(pdf_module, "_render_pdf", render)
    response = await main_client.get(f"{url}/{doc_id}/pdf", headers=org["headers"])
    assert response.status_code == 200, response.text
    assert len(pages) == 1, "rendu non capturé"
    _, xml = get_xml_from_pdf(BytesIO(response.content), check_xsd=False)
    if not xml:
        pytest.fail("XML Factur-X absent du PDF")
    return pages[0].encode("utf-8"), xml, response.content


def neutralize(data: bytes) -> bytes:
    """Parties variables d'une exécution à l'autre : année des numéros (date du jour de generate_number)
    et adresse mémoire que le gabarit imprime pour `cl.values` (méthode dict.values, défaut au tableau)."""
    data = re.sub(rb"\b(FA|PF|AV|DV)-20\d\d-", rb"\1-AAAA-", data)
    return re.sub(rb"at 0x[0-9a-f]+", rb"at 0xADRESSE", data)
