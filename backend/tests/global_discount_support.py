# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests de la remise globale (docs/usine/remise-globale/spec.md), non collectés.

Valeurs attendues lues dans le fichier partagé avec vitest, organisation de test, appels HTTP,
relectures en base, règle de calcul de la spec écrite ici (aucun import de `app.services`),
format français des montants, capture du HTML et du XML produits par la génération du PDF.
"""

import json
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from uuid import uuid4

import pytest_asyncio
from lxml import etree
from lxml import html as lxml_html
from sqlalchemy import text

from tests.conftest import auth_header

D = Decimal
CENT = D("0.01")
QUOTES = "/api/v1/quotes"
INVOICES = "/api/v1/invoices"
EXECUTIONS = "/api/v1/executions"

CASES_FILE = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "globalDiscount.cases.json"
CASES = {case["id"]: case for case in json.loads(CASES_FILE.read_text(encoding="utf-8"))["cases"]}
REFUSED = ["R1", "B12b", "R2", "B11", "B12"]

FIXED_ON_PROGRESS = (
    "Une remise globale en montant n'est pas acceptée sur une situation : elle serait déduite à chaque situation."
)
NOT_SPLITTABLE = "Une remise globale ne peut pas être répartie sur plusieurs factures."
EXEMPT_REFERENCE = "Exonération de TVA, article 261, 4, 4° du CGI"
SELLER_SIREN = "732829320"


# ── Organisation de test ────────────────────────────────────────────────────


@pytest_asyncio.fixture
async def discount_org(db) -> dict:
    """Installation terminée, un membre propriétaire, un client et deux devis minimaux."""
    user_id, org_id, client_id = uuid4(), str(uuid4()), str(uuid4())
    quote_a, quote_b = str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, 'remise@example.test', false)"),
        {"id": str(user_id)},
    )
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, 'Atelier Remise')"), {"id": org_id})
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client Remise')"),
        {"id": client_id, "oid": org_id},
    )
    for quote_id, number in ((quote_a, "DV-TEST-0001"), (quote_b, "DV-TEST-0002")):
        await db.execute(
            text("INSERT INTO quotes (id, organization_id, number, issue_date) VALUES (:id, :oid, :number, :day)"),
            {"id": quote_id, "oid": org_id, "number": number, "day": date.today()},
        )
    await db.commit()
    return {
        "user_id": user_id,
        "org_id": org_id,
        "client_id": client_id,
        "quotes": (quote_a, quote_b),
        "db": db,
        "headers": {**auth_header(user_id, "remise@example.test"), "X-Organization-Id": org_id},
    }


# ── Corps de requête et appels HTTP ─────────────────────────────────────────


def lines_body(lines: list[dict]) -> list[dict]:
    return [{"position": i, "description": f"Ligne {i + 1}", **line} for i, line in enumerate(lines)]


def document_body(org: dict, case: dict, **overrides) -> dict:
    """Corps de POST /quotes ou /invoices pour les lignes et la remise d'un cas."""
    return {
        "client_id": org["client_id"],
        "issue_date": date.today().isoformat(),
        "discount_type": case["discount_type"],
        "discount_value": case["discount_value"],
        "lines": lines_body(case["lines"]),
        **overrides,
    }


async def call(main_client, org: dict, method: str, url: str, body: dict | None = None, status: int = 200):
    response = await main_client.request(method, url, json=body, headers=org["headers"])
    assert response.status_code == status, response.text
    return response.json()


async def create_document(main_client, org: dict, url: str, case: dict, **overrides) -> str:
    """Devis (QUOTES) ou facture (INVOICES) créé par l'API avec les lignes et la remise d'un cas."""
    return (await call(main_client, org, "POST", url, document_body(org, case, **overrides), 201))["id"]


async def validated_invoice(main_client, org: dict, case: dict, **overrides) -> str:
    """Facture validée. Ligne à 0 % : motif `exempt` et SIREN de la structure, sans quoi elle ne se
    valide plus (docs/usine/facturx-tva-zero/spec.md, CA6.3, écart E4) ; le serveur d'avant ignore le motif."""
    if any(D(line["vat_rate"]) == 0 for line in overrides.get("lines", case["lines"])):
        overrides = {"vat_exemption_reason": "exempt", "vat_exemption_text": EXEMPT_REFERENCE, **overrides}
        await org["db"].execute(
            text("UPDATE organizations SET siren = :siren WHERE id = :id"), {"siren": SELLER_SIREN, "id": org["org_id"]}
        )
        await org["db"].commit()
    invoice_id = await create_document(main_client, org, INVOICES, case, **overrides)
    await call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/validate")
    return invoice_id


async def credit_note(main_client, org: dict, case: dict, **overrides) -> tuple[str, str]:
    """Facture validée puis son avoir brouillon ; rend (facture, avoir)."""
    invoice_id = await validated_invoice(main_client, org, case, **overrides)
    credit_id = (await call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/credit-note"))["id"]
    return invoice_id, credit_id


# ── Relectures en base ──────────────────────────────────────────────────────

LINES_TABLE = {"quotes": ("quote_lines", "quote_id"), "invoices": ("invoice_lines", "invoice_id")}


async def rows(db, sql: str, params: dict | None = None) -> list[tuple]:
    result = (await db.execute(text(sql), params or {})).all()
    await db.commit()
    return [tuple(row) for row in result]


async def count(db, table: str) -> int:
    return (await rows(db, f"SELECT COUNT(*) FROM {table}"))[0][0]


async def stored_totals(db, table: str, doc_id: str) -> tuple:
    return (await rows(db, f"SELECT subtotal_ht, total_vat, total_ttc FROM {table} WHERE id = :id", {"id": doc_id}))[0]


async def stored_lines(db, table: str, doc_id: str) -> list[tuple]:
    """(taux, HT, TVA) des lignes enregistrées d'un devis, d'une facture ou d'un document d'exécution."""
    lines_table, key = LINES_TABLE.get(table, ("execution_lines", "execution_document_id"))
    return await rows(
        db,
        f"SELECT vat_rate, total_ht, total_vat FROM {lines_table} WHERE {key} = :id ORDER BY position",
        {"id": doc_id},
    )


async def stored_document(db, table: str, doc_id: str) -> dict:
    """Totaux, remise, montant payé (factures) et lignes enregistrés."""
    paid = ", amount_paid" if table == "invoices" else ""
    head = await rows(
        db,
        f"SELECT subtotal_ht, total_vat, total_ttc, discount_type, discount_value{paid} FROM {table} WHERE id = :id",
        {"id": doc_id},
    )
    return {"head": head[0], "lines": await stored_lines(db, table, doc_id)}


async def stored_rule(db, table: str, doc_id: str) -> dict:
    """Règle de la spec appliquée aux lignes et à la remise enregistrées du document."""
    discount_type, discount_value = (
        await rows(db, f"SELECT discount_type, discount_value FROM {table} WHERE id = :id", {"id": doc_id})
    )[0]
    result = rule(await stored_lines(db, table, doc_id), discount_type, discount_value)
    # Facture à ligne à 0 % des tests (motif `exempt`, E4) ou son avoir, qui recopie le motif ;
    # un devis n'a pas de motif. Lu par `discounted_rows` seulement.
    result["zero_rate_motif"] = table == "invoices" and any(t == 0 for t in result["rates"])
    return result


# ── Règle de calcul de la spec (règles 2 à 6), écrite dans le test ──────────


def r2(value) -> Decimal:
    return D(value).quantize(CENT, rounding=ROUND_HALF_UP)


def rule(lines: list[tuple], discount_type: str, discount_value) -> dict:
    """Totaux d'un document depuis les montants de ses lignes (taux, HT, TVA).

    `rates` : taux -> (base nette, TVA du taux, remise du taux ou None sans remise)."""
    value = D(str(discount_value))
    gross_by_rate: dict[Decimal, Decimal] = {}
    vat_by_rate: dict[Decimal, Decimal] = {}
    for rate, ht, vat in lines:
        rate = D(str(rate))
        gross_by_rate[rate] = gross_by_rate.get(rate, D("0")) + D(str(ht))
        vat_by_rate[rate] = vat_by_rate.get(rate, D("0")) + D(str(vat))
    gross = sum(gross_by_rate.values(), D("0"))
    applies = discount_type in ("percent", "fixed") and value != 0
    if not applies:
        rates = {t: (gross_by_rate[t], vat_by_rate[t], None) for t in gross_by_rate}
    else:
        if discount_type == "percent":
            discounts = {t: r2(b * value / 100) for t, b in gross_by_rate.items()}
        else:
            sign = -1 if gross < 0 else 1
            remainder = max(gross_by_rate, key=lambda t: (abs(gross_by_rate[t]), t))
            # Calcul sur le document de signe positif, puis inversion (avoir)
            discounts = {
                t: r2(value * b / gross) * sign if gross else D("0")
                for t, b in gross_by_rate.items()
                if t != remainder
            }
            discounts[remainder] = value * sign - sum(discounts.values(), D("0"))
        rates = {}
        for t, b in gross_by_rate.items():
            base = b - discounts[t]
            rates[t] = (base, r2(base * t / 100), discounts[t])
    subtotal = sum((base for base, _, _ in rates.values()), D("0"))
    vat = sum((v for _, v, _ in rates.values()), D("0"))
    discount = sum((d for _, _, d in rates.values() if d is not None), D("0"))
    return {
        "applies": applies,
        "gross_ht": gross,
        "discount": discount,
        "totals": (subtotal, vat, subtotal + vat),
        "rates": rates,
    }


def expected_totals(case_id: str) -> tuple:
    e = CASES[case_id]["expected"]
    return (D(e["subtotal_ht"]), D(e["total_vat"]), D(e["total_ttc"]))


def expected_rates(case_id: str) -> dict:
    """Ventilation attendue du fichier partagé, sous la forme de `rule(...)["rates"]`."""
    return {
        D(r["rate"]): (D(r["base"]), D(r["vat"]), D(r["discount"]) if "discount" in r else None)
        for r in CASES[case_id]["expected"]["rates"]
    }


def negated(rates: dict) -> dict:
    return {t: (-b, -v, None if d is None else -d) for t, (b, v, d) in rates.items()}


def opposite(result: dict) -> dict:
    """Règle d'un avoir telle que son Factur-X la déclare : opposé de chaque montant enregistré
    (docs/usine/facturx-tva-zero/spec.md, CA6.3, écart E1 du plan)."""
    subtotal, vat, ttc = result["totals"]
    return {
        **result,
        "gross_ht": -result["gross_ht"],
        "discount": -result["discount"],
        "totals": (-subtotal, -vat, -ttc),
        "rates": negated(result["rates"]),
    }


# ── PDF : capture et bloc des totaux ────────────────────────────────────────


@dataclass
class PdfCapture:
    html: list[str] = field(default_factory=list)
    xml: list[bytes] = field(default_factory=list)


def capture_pdf(monkeypatch) -> PdfCapture:
    """Remplace le passage du HTML au PDF : le vrai gabarit est rendu et gardé, le XML aussi."""
    from app.services import pdf as pdf_module

    capture = PdfCapture()

    def render(template_name: str, context: dict) -> bytes:
        capture.html.append(pdf_module._jinja_env.get_template(template_name).render(**context))
        return b"%PDF-1.7 capture"

    def embed(pdf_bytes: bytes, xml_bytes: bytes, *, level: str = "en16931") -> bytes:
        capture.xml.append(xml_bytes)
        return pdf_bytes

    monkeypatch.setattr(pdf_module, "_render_pdf", render)
    monkeypatch.setattr(pdf_module, "_embed_facturx", embed)
    return capture


async def generated(main_client, org: dict, url: str, doc_id: str, capture: PdfCapture) -> tuple[str, bytes]:
    """HTML et XML produits par GET <url>/<id>/pdf (vrai chemin HTTP)."""
    capture.html.clear()
    capture.xml.clear()
    response = await main_client.get(f"{url}/{doc_id}/pdf", headers=org["headers"])
    assert response.status_code == 200, response.text
    assert (len(capture.html), len(capture.xml)) == (1, 1), "rendu ou XML non capturé"
    return capture.html[0], capture.xml[0]


def _text(cells: list) -> str | None:
    return " ".join(cells[0].text_content().split()) if cells else None


def totals_rows(page: str) -> list[tuple]:
    """(libellé, montant) de chaque ligne du bloc des totaux, espaces insécables lus comme des espaces."""
    tree = lxml_html.fromstring(page)
    found = tree.xpath(
        '//table[contains(concat(" ", @class, " "), " totals-table ")]'
        '//tr[contains(concat(" ", @class, " "), " totals-row ")]'
    )
    return [
        (_text(row.xpath('./td[contains(@class, "totals-label")]')), _text(row.xpath('./td[contains(@class, "totals-value")]')))
        for row in found
    ]


def fr_amount(value) -> str:
    """1080 -> « 1 080,00 € » ; -19.33 -> « -19,33 € »."""
    amount = r2(value)
    whole, cents = f"{abs(amount):.2f}".split(".")
    grouped = f"{int(whole):,}".replace(",", " ")
    return f"{'-' if amount < 0 else ''}{grouped},{cents} €"


def fr_number(value) -> str:
    """Taux ou pourcentage sans zéros inutiles : 20.00 -> « 20 », 5.50 -> « 5,5 »."""
    return format(D(str(value)).normalize(), "f").replace(".", ",")


def parse_amount(printed: str) -> Decimal:
    return D(printed.replace("€", "").replace(" ", "").replace(",", "."))


def discounted_rows(result: dict, stored: tuple, discount_type: str, discount_value) -> list[tuple]:
    """Bloc des totaux d'un document remisé : B, remise, HT, TVA de chaque taux positif sur sa base,
    puis TVA 0 % sur sa base si le document a un motif (montant « 0,00 € », jamais « -0,00 € »), TTC."""
    label = f"Remise globale ({fr_number(discount_value)} %)" if discount_type == "percent" else "Remise globale"
    zero = [] if not result.get("zero_rate_motif") else [
        (f"TVA 0 % sur {fr_amount(base)}", fr_amount(0)) for t, (base, _, _) in result["rates"].items() if t == 0
    ]
    return [
        ("Total HT avant remise", fr_amount(result["gross_ht"])),
        (label, fr_amount(-result["discount"])),
        ("Total HT", fr_amount(stored[0])),
        *[
            (f"TVA {fr_number(t)} % sur {fr_amount(base)}", fr_amount(vat))
            for t, (base, vat, _) in sorted(result["rates"].items(), reverse=True)
            if t > 0
        ],
        *zero,
        ("Total TTC", fr_amount(stored[2])),
    ]


def plain_rows(result: dict, stored: tuple) -> list[tuple]:
    """Bloc des totaux d'un document sans remise, inchangé : taux tel qu'enregistré (« TVA 20.00% »)."""
    return [
        ("Total HT", fr_amount(stored[0])),
        *[(f"TVA {r2(t)}%", fr_amount(vat)) for t, (_, vat, _) in sorted(result["rates"].items(), reverse=True) if t > 0],
        ("Total TTC", fr_amount(stored[2])),
    ]


# ── Factur-X (XML CII) ──────────────────────────────────────────────────────

NS = {
    "rsm": "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100",
    "ram": "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100",
    "udt": "urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100",
}
SETTLEMENT_ORDER = [
    "ApplicableTradeTax",
    "SpecifiedTradeAllowanceCharge",
    "SpecifiedTradePaymentTerms",
    "SpecifiedTradeSettlementHeaderMonetarySummation",
]


def _value(node, path: str):
    found = node.find(path, NS)
    return None if found is None else found.text


def _dec(node, path: str):
    found = _value(node, path)
    return None if found is None else D(found)


def read_facturx(xml_bytes: bytes) -> dict:
    root = etree.fromstring(xml_bytes)
    settlement = root.find(".//ram:ApplicableHeaderTradeSettlement", NS)
    summation = settlement.find("ram:SpecifiedTradeSettlementHeaderMonetarySummation", NS)
    return {
        "lines": [  # (BT-152, BT-131, BT-151)
            (
                _dec(item, "ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/ram:RateApplicablePercent"),
                _dec(item, "ram:SpecifiedLineTradeSettlement/ram:SpecifiedTradeSettlementLineMonetarySummation/ram:LineTotalAmount"),
                _value(item, "ram:SpecifiedLineTradeSettlement/ram:ApplicableTradeTax/ram:CategoryCode"),
            )
            for item in root.iterfind(".//ram:IncludedSupplyChainTradeLineItem", NS)
        ],
        "allowances": [  # BG-20
            {
                "indicator": _value(a, "ram:ChargeIndicator/udt:Indicator"),
                "amount": _dec(a, "ram:ActualAmount"),
                "reason": _value(a, "ram:Reason"),
                "type": _value(a, "ram:CategoryTradeTax/ram:TypeCode"),
                "category": _value(a, "ram:CategoryTradeTax/ram:CategoryCode"),
                "rate": _dec(a, "ram:CategoryTradeTax/ram:RateApplicablePercent"),
                "BT-94": _value(a, "ram:CalculationPercent"),
                "BT-93": _value(a, "ram:BasisAmount"),
            }
            for a in settlement.iterfind("ram:SpecifiedTradeAllowanceCharge", NS)
        ],
        "taxes": [  # BG-23 : (BT-119, BT-116, BT-117, BT-118)
            (_dec(t, "ram:RateApplicablePercent"), _dec(t, "ram:BasisAmount"), _dec(t, "ram:CalculatedAmount"), _value(t, "ram:CategoryCode"))
            for t in settlement.iterfind("ram:ApplicableTradeTax", NS)
        ],
        "summation": [(etree.QName(child).localname, D(child.text)) for child in summation],
        "settlement": [etree.QName(child).localname for child in settlement],
    }


def facturx_views(x: dict, result: dict, stored: tuple, amount_paid, *, full: bool = True) -> tuple[dict, dict]:
    """CA6.2 : (lu, attendu) ; totaux recalculés depuis le XML lui-même, égaux à la règle et aux
    totaux enregistrés. `full` faux (ligne à 0 %, RB1) : ni la BG-23 ni ses sommes ne sont comparées."""
    s = dict(x["summation"])
    line_sum = sum((amount for _, amount, _ in x["lines"]), D("0"))
    allowance_sum = sum((a["amount"] or 0 for a in x["allowances"]), D("0"))
    categories = {rate: category for rate, _, category in x["lines"]}
    subtotal, vat, ttc = stored
    actual = {
        "BT-106": s.get("LineTotalAmount"),
        "somme des BT-131": line_sum,
        "BT-107": s.get("AllowanceTotalAmount"),
        "somme des BT-92": allowance_sum,
        "BT-109": s.get("TaxBasisTotalAmount"),
        "BT-106 - BT-107": (s.get("LineTotalAmount") or 0) - (s.get("AllowanceTotalAmount") or 0),
        "BT-110": s.get("TaxTotalAmount"),
        "BT-112": s.get("GrandTotalAmount"),
        "BT-109 + BT-110": (s.get("TaxBasisTotalAmount") or 0) + (s.get("TaxTotalAmount") or 0),
        "BT-115": s.get("DuePayableAmount"),
        "BG-20": sorted(x["allowances"], key=lambda a: -(a["rate"] or 0)),
        "ordre des totaux": [name for name, _ in x["summation"]],
        "ordre du règlement": [name for name in x["settlement"] if name in SETTLEMENT_ORDER],
    }
    present = [name for name in x["settlement"] if name in SETTLEMENT_ORDER]
    wanted = {
        "BT-106": result["gross_ht"],
        "somme des BT-131": result["gross_ht"],
        "BT-107": result["discount"] if result["applies"] else None,
        "somme des BT-92": result["discount"],
        "BT-109": subtotal,
        "BT-106 - BT-107": subtotal,
        "BT-110": vat,
        "BT-112": ttc,
        "BT-109 + BT-110": ttc,
        "BT-115": ttc - D(str(amount_paid)),
        "BG-20": [
            {
                "indicator": "false",
                "amount": d,
                "reason": "Remise globale",
                "type": "VAT",
                "category": categories.get(t),
                "rate": t,
                "BT-94": None,
                "BT-93": None,
            }
            for t, (_, _, d) in sorted(result["rates"].items(), reverse=True)
            if d is not None and d != 0
        ],
        "ordre des totaux": [
            "LineTotalAmount",
            *(["AllowanceTotalAmount"] if result["applies"] else []),
            "TaxBasisTotalAmount",
            "TaxTotalAmount",
            "GrandTotalAmount",
            "DuePayableAmount",
        ],
        "ordre du règlement": sorted(present, key=SETTLEMENT_ORDER.index),
    }
    if full:
        by_rate = {}
        for rate, amount, _ in x["lines"]:
            by_rate[rate] = by_rate.get(rate, D("0")) + amount
        for a in x["allowances"]:
            by_rate[a["rate"]] = by_rate.get(a["rate"], D("0")) - (a["amount"] or 0)
        actual["BG-23"] = [(t, base, calc, cat) for t, base, calc, cat in x["taxes"]]
        actual["BT-116 recalculé"] = [by_rate.get(t) for t, _, _, _ in x["taxes"]]
        actual["somme des BT-116"] = sum((base or 0 for _, base, _, _ in x["taxes"]), D("0"))
        actual["somme des BT-117"] = sum((calc or 0 for _, _, calc, _ in x["taxes"]), D("0"))
        positive = [(t, b, v) for t, (b, v, _) in sorted(result["rates"].items(), reverse=True) if t > 0]
        wanted["BG-23"] = [(t, b, v, "S") for t, b, v in positive]
        wanted["BT-116 recalculé"] = [b for _, b, _ in positive]
        wanted["somme des BT-116"] = subtotal
        wanted["somme des BT-117"] = vat
        if result["applies"]:
            actual["BT-117 recalculé"] = [r2((base or 0) * t / 100) for t, base, _, _ in x["taxes"]]
            wanted["BT-117 recalculé"] = [v for _, _, v in positive]
    return actual, wanted
