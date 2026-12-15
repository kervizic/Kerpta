# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests Factur-X (docs/usine/facturx-tva-zero/spec.md), non collectés.

Validateur Mustang-CLI (jar fourni par le job `backend`, variable MUSTANG_CLI_JAR), organisation de
test, documents de référence R1 à R6 construits par les vraies routes, production du HTML, du XML
et du PDF réel d'un document, neutralisation des parties variables, cas du motif de la TVA à 0 %
(M1 à M5) et lecture du XML et du HTML produits.
"""

import json
import os
import re
import subprocess
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
import pytest_asyncio
from lxml import etree
from lxml import html as lxml_html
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


_FAILURE_TAG = re.compile(r"<(?:error|fatal|exception)\b")  # pas <errorMessage> de veraPDF
_FAILURE_ELEMENT = re.compile(r"<(error|fatal|exception)\b[^>]*?(?:/>|>.*?</\1\s*>)", re.DOTALL)
_SUMMARY = re.compile(r"<summary\b[^>]*>")
_RULE_ID = re.compile(r"\b(?!B[GT]-\d)[A-Z]{2,}(?:-[A-Z0-9]+)*-[A-Z]?\d+\b")  # BT-n, BG-n : termes, pas règles


def validate_facturx(document: bytes, workdir: Path, *, suffix: str = ".xml") -> ValidationReport:
    """Passe un XML (ou un PDF, suffix=".pdf") à Mustang-CLI.

    Valide seulement si les trois conditions tiennent ensemble : code de sortie 0, dernier élément
    `<summary` du rapport à `status="valid"` (absent = non valide), aucun élément `<error`, `<fatal`
    ni `<exception`. `rules` : identifiants de règles (BR-S-05...) lus dans ces seuls éléments.

    Le verdict global de Mustang ne compte pas le PDF/A : sur un PDF, `valid` ne prouve que le
    Factur-X embarqué ; la conformité PDF/A se lit à part dans `raw` (veraPDF, spec CA1.3, R-FX9)."""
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
    failures = " ".join(match.group(0) for match in _FAILURE_ELEMENT.finditer(raw))
    rules = list(dict.fromkeys(_RULE_ID.findall(failures)))
    summaries = _SUMMARY.findall(raw)
    summary_valid = bool(summaries) and re.search(r'\bstatus="valid"', summaries[-1]) is not None
    valid = done.returncode == 0 and summary_valid and _FAILURE_TAG.search(raw) is None
    return ValidationReport(valid=valid, rules=rules, raw=raw)


def assert_valid(xml: bytes, workdir: Path) -> None:
    report = validate_facturx(xml, workdir)
    assert report.valid, f"Factur-X refusé par le validateur : {report.rules}\n{report.raw[:6000]}"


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


# ── Motif de la TVA à 0 % (CA4, CA5) ────────────────────────────────────────

D = Decimal

MISSING = "Indiquez le motif de la TVA à 0 % avant de valider la facture."
REFERENCE_MISSING = "Indiquez la référence de l'exonération avant de valider la facture."
SELLER_VAT_REQUIRED = (
    "Le numéro de TVA intracommunautaire de votre structure est obligatoire pour ce motif "
    "(à renseigner dans Ma structure)."
)
SELLER_ID_REQUIRED = (
    "Le SIREN ou le numéro de TVA de votre structure est obligatoire pour ce motif (à renseigner dans Ma structure)."
)
BUYER_VAT_REQUIRED = "Le numéro de TVA intracommunautaire du client est obligatoire pour ce motif."
INTRA_EU_CLIENT_IN_FRANCE = (
    "Une livraison intracommunautaire suppose un client établi dans un autre pays de l'Union européenne."
)
EXPORT_CLIENT_IN_FRANCE = "Une exportation suppose un client établi hors de France."

AUTOLIQUIDATION = "Autoliquidation"
FRANCHISE = "TVA non applicable, article 293 B du CGI"
INTRA_EU = "Exonération de TVA, article 262 ter, I du CGI"
EXPORT = "Exonération de TVA, article 262, I du CGI"
EXEMPT_REFERENCE = "Exonération de TVA, article 261, 4, 4° du CGI"

FRANCHISE_SELLER = {"vat_regime": "none"}
GERMAN_BUYER = {
    "country_code": "DE",
    "vat_number": "DE123456789",
    "company_siren": None,
    "billing_address": {"voie": "Unter den Linden 1", "code_postal": "10117", "commune": "Berlin"},
}
SWISS_BUYER = {
    "country_code": "CH",
    "vat_number": None,
    "company_siren": None,
    "billing_address": {"voie": "Bahnhofstrasse 1", "code_postal": "8001", "commune": "Zürich"},
}


@dataclass(frozen=True)
class ExemptionCase:
    """Cas de CA4 : variante des données, lignes, motif envoyé, puis ce que la facture doit porter."""

    lines: list[tuple]
    reason: str | None  # motif envoyé dans le corps
    effective: str  # motif effectif figé
    category: str  # BT-151 / BT-118 des lignes à 0 %
    code: str | None  # BT-121
    mention: str  # BT-120 et ligne « TVA à 0 % : »
    totals: tuple  # BT-106, BT-107 (None sans remise), BT-109, BT-110, BT-112
    zero_base: Decimal  # BT-116 de la BG-23 à 0 %
    reference: str | None = None  # référence saisie (exempt)
    seller: dict = field(default_factory=dict)  # UPDATE organizations
    buyer: dict = field(default_factory=dict)  # UPDATE clients
    discount: tuple[str, str] = ("none", "0")
    positive: tuple = ()  # BG-23 des taux positifs : (taux, base, TVA)
    allowances: tuple = ()  # BG-20 : (taux, catégorie, montant)


CASES = {
    "M1": ExemptionCase(
        [("1", "1000.00", "0")], "reverse_charge", "reverse_charge", "AE", "VATEX-EU-AE", AUTOLIQUIDATION,
        (D("1000.00"), None, D("1000.00"), D("0.00"), D("1000.00")), D("1000.00"),
    ),
    "M1b": ExemptionCase(
        [("1", "100.00", "20"), ("1", "1000.00", "0")], "reverse_charge", "reverse_charge", "AE", "VATEX-EU-AE",
        AUTOLIQUIDATION, (D("1100.00"), D("110.00"), D("990.00"), D("18.00"), D("1008.00")), D("900.00"),
        discount=("percent", "10"),
        positive=((D("20"), D("90.00"), D("18.00")),),
        allowances=((D("20"), "S", D("10.00")), (D("0"), "AE", D("100.00"))),
    ),
    "M2": ExemptionCase(
        [("1", "500.00", "0")], None, "franchise", "E", "VATEX-FR-FRANCHISE", FRANCHISE,
        (D("500.00"), None, D("500.00"), D("0.00"), D("500.00")), D("500.00"), seller=FRANCHISE_SELLER,
    ),
    "M2b": ExemptionCase(
        [("1", "500.00", "0")], "reverse_charge", "franchise", "E", "VATEX-FR-FRANCHISE", FRANCHISE,
        (D("500.00"), None, D("500.00"), D("0.00"), D("500.00")), D("500.00"),
        seller={**FRANCHISE_SELLER, "vat_number": None},
    ),
    "M3": ExemptionCase(
        [("10", "25.00", "0")], "intra_eu_goods", "intra_eu_goods", "K", "VATEX-EU-IC", INTRA_EU,
        (D("250.00"), None, D("250.00"), D("0.00"), D("250.00")), D("250.00"), buyer=GERMAN_BUYER,
    ),
    "M4": ExemptionCase(
        [("1", "800.00", "0")], "export_goods", "export_goods", "G", "VATEX-EU-G", EXPORT,
        (D("800.00"), None, D("800.00"), D("0.00"), D("800.00")), D("800.00"), buyer=SWISS_BUYER,
    ),
    "M5": ExemptionCase(
        [("1", "300.00", "0")], "exempt", "exempt", "E", None, EXEMPT_REFERENCE,
        (D("300.00"), None, D("300.00"), D("0.00"), D("300.00")), D("300.00"), reference=EXEMPT_REFERENCE,
    ),
}

_SELLER_COLUMNS = {"vat_regime", "vat_number", "siren"}
_BUYER_COLUMNS = {"country_code", "vat_number", "company_siren", "billing_address"}


async def _update(db, table: str, allowed: set[str], row_id: str, values: dict) -> None:
    if not values:
        return
    assert set(values) <= allowed, set(values) - allowed
    sets = ", ".join(
        f"{col} = CAST(:{col} AS jsonb)" if col == "billing_address" else f"{col} = :{col}" for col in values
    )
    params = {col: json.dumps(v) if col == "billing_address" else v for col, v in values.items()}
    await db.execute(text(f"UPDATE {table} SET {sets} WHERE id = :id"), {**params, "id": row_id})
    await db.commit()


async def apply_variant(db, org: dict, *, seller: dict | None = None, buyer: dict | None = None) -> None:
    """Variante de la structure (régime, TVA, SIREN) et du client (pays, TVA, SIREN, adresse)."""
    await _update(db, "organizations", _SELLER_COLUMNS, org["org_id"], seller or {})
    await _update(db, "clients", _BUYER_COLUMNS, org["client_id"], buyer or {})


def exemption_body(reason: str | None, reference: str | None = None) -> dict:
    """Motif envoyé dans le corps (ignoré par le serveur d'avant le sujet)."""
    body = {}
    if reason is not None:
        body["vat_exemption_reason"] = reason
    if reference is not None:
        body["vat_exemption_text"] = reference
    return body


async def case_invoice(main_client, db, org: dict, case: ExemptionCase, *, validate: bool = True) -> str:
    """Facture du cas (variante appliquée, motif envoyé), validée par l'API sauf `validate` faux."""
    await apply_variant(db, org, seller=case.seller, buyer=case.buyer)
    discount_type, discount_value = case.discount
    extra = {"discount_type": discount_type, "discount_value": discount_value, **exemption_body(case.reason, case.reference)}
    if validate:
        return await _validated(main_client, org, case.lines, **extra)
    return await _invoice(main_client, org, case.lines, **extra)


async def get_invoice(main_client, org: dict, invoice_id: str) -> dict:
    return await _call(main_client, org, "GET", f"{INVOICES}/{invoice_id}", None, 200)


def frozen_exemption(invoice: dict) -> tuple:
    """(motif, texte) rendus par l'API ; absents = None (serveur d'avant le sujet)."""
    return invoice.get("vat_exemption_reason"), invoice.get("vat_exemption_text")


# ── Lecture du Factur-X ─────────────────────────────────────────────────────

XML_NS = {
    "rsm": "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100",
    "ram": "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100",
    "udt": "urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100",
    "qdt": "urn:un:unece:uncefact:data:standard:QualifiedDataType:100",
}


def _text_at(node, path: str) -> str | None:
    found = node.find(path, XML_NS)
    return None if found is None else found.text


def _dec_at(node, path: str) -> Decimal | None:
    value = _text_at(node, path)
    return None if value is None else D(value)


def read_document(xml: bytes) -> dict:
    """Ce que les critères du sujet lisent dans le XML CII."""
    root = etree.fromstring(xml)
    settlement = root.find(".//ram:ApplicableHeaderTradeSettlement", XML_NS)
    summation = settlement.find("ram:SpecifiedTradeSettlementHeaderMonetarySummation", XML_NS)
    line_tax = "ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/"
    seller_tax = root.findall(".//ram:SellerTradeParty/ram:SpecifiedTaxRegistration/ram:ID", XML_NS)
    referenced = settlement.find("ram:InvoiceReferencedDocument", XML_NS)
    return {
        "type": _text_at(root, "rsm:ExchangedDocument/ram:TypeCode"),
        "lines": [  # (BT-129, BT-152, BT-151, BT-131)
            (
                _dec_at(item, "ram:SpecifiedLineTradeDelivery/ram:BilledQuantity"),
                _dec_at(item, line_tax + "ram:RateApplicablePercent"),
                _text_at(item, line_tax + "ram:CategoryCode"),
                _dec_at(item, "ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeSettlementLineMonetarySummation/ram:LineTotalAmount"),
            )
            for item in root.iterfind(".//ram:IncludedSupplyChainTradeLineItem", XML_NS)
        ],
        "allowances": [  # BG-20 : (BT-96, BT-95, BT-92)
            (
                _dec_at(a, "ram:CategoryTradeTax/ram:RateApplicablePercent"),
                _text_at(a, "ram:CategoryTradeTax/ram:CategoryCode"),
                _dec_at(a, "ram:ActualAmount"),
            )
            for a in settlement.iterfind("ram:SpecifiedTradeAllowanceCharge", XML_NS)
        ],
        "taxes": [  # BG-23 : (BT-119, BT-116, BT-117, BT-118, BT-120, BT-121)
            (
                _dec_at(t, "ram:RateApplicablePercent"),
                _dec_at(t, "ram:BasisAmount"),
                _dec_at(t, "ram:CalculatedAmount"),
                _text_at(t, "ram:CategoryCode"),
                _text_at(t, "ram:ExemptionReason"),
                _text_at(t, "ram:ExemptionReasonCode"),
            )
            for t in settlement.iterfind("ram:ApplicableTradeTax", XML_NS)
        ],
        "summation": {etree.QName(child).localname: D(child.text) for child in summation},
        "BT-32 FC": [node.text for node in seller_tax if node.get("schemeID") == "FC"],
        "BT-80": _text_at(root, ".//ram:ApplicableHeaderTradeDelivery/ram:ShipToTradeParty/ram:PostalTradeAddress/ram:CountryID"),
        "BT-25": None if referenced is None else _text_at(referenced, "ram:IssuerAssignedID"),
        "BT-26": None if referenced is None else _text_at(referenced, "ram:FormattedIssueDateTime/qdt:DateTimeString"),
    }


def exemption_view(doc: dict) -> dict:
    """Vue de CA4.2 : catégorie par ligne, BG-20, BG-23, totaux, BT-80, BT-32 FC."""
    s = doc["summation"]
    return {
        "lignes (taux, catégorie)": [(rate, category) for _, rate, category, _ in doc["lines"]],
        "BG-20": doc["allowances"],
        "BG-23": doc["taxes"],
        "totaux": tuple(s.get(k) for k in ("LineTotalAmount", "AllowanceTotalAmount", "TaxBasisTotalAmount", "TaxTotalAmount", "GrandTotalAmount")),
        "BT-80": doc["BT-80"],
        "BT-32 FC": doc["BT-32 FC"],
    }


def expected_exemption_view(case: ExemptionCase) -> dict:
    """Vue attendue : lignes à 0 % dans la catégorie du motif, taux positifs en `S`, une BG-23 à 0 % en
    dernier avec le motif, BT-80 pour `K`, BT-32 `FC` = SIREN pour `E` sans numéro de TVA."""
    seller_vat = case.seller.get("vat_number", SELLER["vat_number"])
    return {
        "lignes (taux, catégorie)": [(D(rate), "S" if D(rate) > 0 else case.category) for _, _, rate in case.lines],
        "BG-20": list(case.allowances),
        "BG-23": [
            *[(rate, base, vat, "S", None, None) for rate, base, vat in case.positive],
            (D("0"), case.zero_base, D("0.00"), case.category, case.mention, case.code),
        ],
        "totaux": case.totals,
        "BT-80": case.buyer["country_code"] if case.category == "K" else None,
        "BT-32 FC": [SELLER["siren"]] if case.category == "E" and seller_vat is None else [],
    }


# ── Lecture du HTML ─────────────────────────────────────────────────────────


def marked_lines(page: str, prefix: str) -> list[str]:
    """Textes (espaces normalisés) des plus petits éléments qui commencent par `prefix` et le complètent."""
    def qualifies(element) -> bool:
        content = " ".join(element.text_content().split())
        return content.startswith(prefix) and len(content) > len(prefix)

    found = []
    for element in lxml_html.fromstring(page).iter():
        if not isinstance(element.tag, str) or not qualifies(element):
            continue
        if not any(qualifies(child) for child in element.iterdescendants() if isinstance(child.tag, str)):
            found.append(" ".join(element.text_content().split()))
    return found
