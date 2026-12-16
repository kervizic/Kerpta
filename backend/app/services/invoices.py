# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

"""Service métier — factures et avoirs."""

import json
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.invoices import InvoiceCreate, InvoiceLineIn, InvoiceUpdate
from app.schemas.quotes import QuoteUpdate
from app.services.display_status import INVOICE_DISPLAY_STATUS
from app.services.numbering import generate_number
from app.services.ownership import assert_owned

ZERO = Decimal("0")
CENT = Decimal("0.01")

DISCOUNT_NEGATIVE = "La remise globale ne peut pas être négative."
DISCOUNT_DECIMALS = "La remise globale a au plus 2 décimales."
DISCOUNT_PERCENT_RANGE = "La remise globale en pourcentage doit être comprise entre 0 et 100."
DISCOUNT_ABOVE_LINES = "La remise globale ne peut pas dépasser le total HT des lignes."
DISCOUNT_FIXED_ON_PROGRESS = (
    "Une remise globale en montant n'est pas acceptée sur une situation : elle serait déduite à chaque situation."
)
DISCOUNT_NOT_SPLITTABLE = "Une remise globale ne peut pas être répartie sur plusieurs factures."

# Motif de la TVA à 0 % (docs/usine/facturx-tva-zero/spec.md, « Les motifs ») :
# motif -> (catégorie BT-151 / BT-118, code BT-121, mention BT-120 ; None = référence saisie)
VAT_EXEMPTION_RULES: dict[str, tuple[str, str | None, str | None]] = {
    "reverse_charge": ("AE", "VATEX-EU-AE", "Autoliquidation"),
    "franchise": ("E", "VATEX-FR-FRANCHISE", "TVA non applicable, article 293 B du CGI"),
    "intra_eu_goods": ("K", "VATEX-EU-IC", "Exonération de TVA, article 262 ter, I du CGI"),
    "export_goods": ("G", "VATEX-EU-G", "Exonération de TVA, article 262, I du CGI"),
    "exempt": ("E", None, None),
}
EXEMPTION_MISSING = "Indiquez le motif de la TVA à 0 % avant de valider la facture."
EXEMPTION_REFERENCE_MISSING = "Indiquez la référence de l'exonération avant de valider la facture."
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


@dataclass(frozen=True)
class RateTotals:
    rate: Decimal
    gross_base: Decimal  # B_t, somme des HT de ligne du taux
    discount: Decimal  # R_t, 0 sans remise
    base: Decimal  # N_t = B_t - R_t
    vat: Decimal  # T_t avec remise, somme des TVA de ligne sans remise


@dataclass(frozen=True)
class DocumentTotals:
    gross_ht: Decimal
    discount: Decimal
    subtotal_ht: Decimal
    total_vat: Decimal
    total_ttc: Decimal
    has_discount: bool
    rates: tuple[RateTotals, ...]  # taux décroissants


def _round(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _split_discount(gross_by_rate: dict[Decimal, Decimal], gross: Decimal, discount_type: str, value: Decimal) -> dict:
    """Remise R_t de chaque taux (règles 4 et 5 de la spec remise-globale)."""
    if discount_type == "percent":
        return {rate: _round(base * value / 100) for rate, base in gross_by_rate.items()}
    # Montant fixe : prorata des bases, le taux de reliquat (plus grande base en valeur absolue,
    # puis taux le plus élevé) reçoit le reste. Avoir (B < 0) : calcul sur le document de signe
    # opposé puis inversion, d'où le signe appliqué après l'arrondi.
    sign = -1 if gross < 0 else 1
    remainder = max(gross_by_rate, key=lambda rate: (abs(gross_by_rate[rate]), rate))
    shares = {
        rate: _round(value * base / gross) * sign if gross else ZERO
        for rate, base in gross_by_rate.items()
        if rate != remainder
    }
    shares[remainder] = value * sign - sum(shares.values(), ZERO)
    return shares


def compute_document_totals(
    lines: Iterable[tuple[Decimal, Decimal, Decimal]],
    discount_type: str,
    discount_value: Decimal,
) -> DocumentTotals:
    """Totaux d'un document depuis (taux, HT, TVA) de ses lignes et sa remise globale.

    Règles 2 à 6 de docs/usine/remise-globale/spec.md : la remise réduit la base de chaque
    taux, la TVA du taux est calculée ensuite sur la base remisée."""
    gross_by_rate: dict[Decimal, Decimal] = {}
    vat_by_rate: dict[Decimal, Decimal] = {}
    for rate, ht, vat in lines:
        rate = Decimal(str(rate))
        gross_by_rate[rate] = gross_by_rate.get(rate, ZERO) + Decimal(str(ht))
        vat_by_rate[rate] = vat_by_rate.get(rate, ZERO) + Decimal(str(vat))
    gross = sum(gross_by_rate.values(), ZERO)
    value = Decimal(str(discount_value))
    has_discount = discount_type in ("percent", "fixed") and value != 0

    rates = []
    if has_discount and gross_by_rate:
        discounts = _split_discount(gross_by_rate, gross, discount_type, value)
        for rate in sorted(gross_by_rate, reverse=True):
            base = gross_by_rate[rate] - discounts[rate]
            rates.append(RateTotals(rate, gross_by_rate[rate], discounts[rate], base, _round(base * rate / 100)))
    else:
        for rate in sorted(gross_by_rate, reverse=True):
            rates.append(RateTotals(rate, gross_by_rate[rate], ZERO, gross_by_rate[rate], vat_by_rate[rate]))

    subtotal_ht = sum((r.base for r in rates), ZERO)
    total_vat = sum((r.vat for r in rates), ZERO)
    return DocumentTotals(
        gross_ht=gross,
        discount=sum((r.discount for r in rates), ZERO),
        subtotal_ht=subtotal_ht,
        total_vat=total_vat,
        total_ttc=subtotal_ht + total_vat,
        has_discount=has_discount,
        rates=tuple(rates),
    )


def check_global_discount(discount_type: str, discount_value: Decimal, gross_ht: Decimal) -> None:
    """Refuse (422) une remise globale hors bornes ; premier refus seulement, type `none` non contrôlé."""
    if discount_type not in ("percent", "fixed"):
        return
    value = Decimal(str(discount_value))
    if value < 0:
        raise HTTPException(422, DISCOUNT_NEGATIVE)
    if value != value.quantize(CENT):
        raise HTTPException(422, DISCOUNT_DECIMALS)
    if discount_type == "percent" and value > 100:
        raise HTTPException(422, DISCOUNT_PERCENT_RANGE)
    if discount_type == "fixed" and value > abs(gross_ht):
        raise HTTPException(422, DISCOUNT_ABOVE_LINES)


async def updated_document_totals(
    db: AsyncSession,
    data: InvoiceUpdate | QuoteUpdate,
    stored_discount: tuple[str, Decimal],
    sent_lines: list[tuple[Decimal, Decimal, Decimal]] | None,
    lines_table: str,
    parent_key: str,
    doc_id: str,
) -> DocumentTotals | None:
    """Totaux contrôlés d'un brouillon modifié, ou None si ni ses lignes ni sa remise ne changent.

    Lignes envoyées, sinon lignes enregistrées ; remise envoyée, sinon remise enregistrée.
    `doc_id` a déjà été lu avec le filtre de son organisation."""
    if sent_lines is None and not {"discount_type", "discount_value"} & data.model_fields_set:
        return None
    if sent_lines is None:
        sent_lines = (
            await db.execute(
                text(f"SELECT vat_rate, total_ht, total_vat FROM {lines_table} WHERE {parent_key} = :id"),
                {"id": doc_id},
            )
        ).all()
    discount_type = data.discount_type or stored_discount[0]
    discount_value = stored_discount[1] if data.discount_value is None else data.discount_value
    totals = compute_document_totals(sent_lines, discount_type, discount_value)
    check_global_discount(discount_type, discount_value, totals.gross_ht)
    return totals


@dataclass(frozen=True)
class VatExemption:
    reason: str  # valeur d'API
    category: str  # BT-151 / BT-118 : AE, E, K, G
    code: str | None  # BT-121, None pour exempt
    text: str  # BT-120 = mention imprimée après « TVA à 0 % : »


def draft_vat_exemption(reason: str | None, reference: str | None, franchise: bool) -> VatExemption | None:
    """Motif effectif d'un brouillon : franchise si la structure l'est, sinon le motif enregistré ; mention du
    tableau, référence saisie pour `exempt`. None sans motif, ou `exempt` sans référence (brouillon incomplet)."""
    effective = "franchise" if franchise else reason
    if effective is None:
        return None
    category, code, mention = VAT_EXEMPTION_RULES[effective]
    if mention is None:
        mention = (reference or "").strip()
        if not mention:
            return None
    return VatExemption(effective, category, code, mention)


def frozen_vat_exemption(reason: str | None, text: str | None) -> VatExemption | None:
    """Motif figé à la validation, relu tel quel (texte enregistré, jamais celui du tableau) ; None si colonnes nulles."""
    if reason is None or text is None:
        return None
    category, code, _ = VAT_EXEMPTION_RULES[reason]
    return VatExemption(reason, category, code, text)


def check_vat_exemption(
    reason: str | None,
    reference: str | None,
    *,
    franchise: bool,
    seller_vat: str | None,
    seller_siren: str | None,
    buyer_vat: str | None,
    buyer_country: str,
) -> VatExemption:
    """Motif effectif d'un document à ligne à 0 % ; 422 au premier refus, dans l'ordre de la règle 2 de « Valider »."""
    exemption = draft_vat_exemption(reason, reference, franchise)
    if exemption is None:
        raise HTTPException(422, EXEMPTION_MISSING if not (franchise or reason) else EXEMPTION_REFERENCE_MISSING)
    effective = exemption.reason
    if effective in ("reverse_charge", "intra_eu_goods", "export_goods") and not seller_vat:
        raise HTTPException(422, SELLER_VAT_REQUIRED)
    if effective in ("franchise", "exempt") and not (seller_vat or seller_siren):
        raise HTTPException(422, SELLER_ID_REQUIRED)
    if effective in ("reverse_charge", "intra_eu_goods") and not buyer_vat:
        raise HTTPException(422, BUYER_VAT_REQUIRED)
    if effective == "intra_eu_goods" and buyer_country == "FR":
        raise HTTPException(422, INTRA_EU_CLIENT_IN_FRANCE)
    if effective == "export_goods" and buyer_country == "FR":
        raise HTTPException(422, EXPORT_CLIENT_IN_FRANCE)
    return exemption


async def _vat_exemption_to_freeze(
    org_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> tuple[str | None, str | None]:
    """(motif effectif, mention) à figer à la validation ; (None, None) sans ligne à 0 %. Refus 422 avant toute écriture."""
    row = (
        await db.execute(
            text("""
                SELECT EXISTS (SELECT 1 FROM invoice_lines l WHERE l.invoice_id = i.id AND l.vat_rate = 0),
                       i.vat_exemption_reason, i.vat_exemption_text,
                       o.vat_regime, o.vat_number, o.siren,
                       c.vat_number, c.country_code
                FROM invoices i
                JOIN organizations o ON o.id = i.organization_id
                LEFT JOIN clients c ON c.id = i.client_id AND c.organization_id = i.organization_id
                WHERE i.id = :iid AND i.organization_id = :org_id
            """),
            {"iid": invoice_id, "org_id": str(org_id)},
        )
    ).fetchone()
    if not row[0]:
        return None, None
    exemption = check_vat_exemption(
        row[1],
        row[2],
        franchise=row[3] == "none",
        seller_vat=row[4],
        seller_siren=row[5],
        buyer_vat=row[6],
        buyer_country=row[7] or "FR",
    )
    return exemption.reason, exemption.text

# Document d'exécution source, lu à la demande et filtré par l'organisation de la facture :
# absent, supprimé ou d'une autre organisation = trois null.
EXECUTION_SOURCE_COLUMNS = (
    "ed.id::text AS execution_document_id, "
    "ed.exec_type AS execution_document_type, "
    "ed.number AS execution_document_number"
)
EXECUTION_SOURCE_JOIN = (
    "LEFT JOIN execution_documents ed "
    "ON ed.id = i.execution_document_id AND ed.organization_id = i.organization_id"
)


# Regle F2 : un lien d'une facture vers une autre societe se lit comme absent ; client_id rendu tel
# qu'enregistre (D4), rien d'autre du client
INVOICE_LINK_JOINS = """
    LEFT JOIN clients c ON c.id = i.client_id AND c.organization_id = i.organization_id
    LEFT JOIN quotes q ON q.id = i.quote_id AND q.organization_id = i.organization_id
    LEFT JOIN contracts ct ON ct.id = i.contract_id AND ct.organization_id = i.organization_id
"""
INVOICE_LINK_COLUMNS = (
    "COALESCE(i.client_name, c.name) AS client_name, q.id::text AS quote_id, ct.id::text AS contract_id"
)


def page_count(total: int, page_size: int) -> int:
    """Nombre de pages d'une liste paginee, 0 si elle est vide."""
    return (total + page_size - 1) // page_size if total > 0 else 0


def _calc_invoice_line(line: InvoiceLineIn) -> dict:
    """Calcule total_ht et total_vat d'une ligne de facture."""
    qty = Decimal(str(line.quantity))
    price = Decimal(str(line.unit_price))
    discount = Decimal(str(line.discount_percent)) / Decimal("100")
    total_ht = (qty * price * (Decimal("1") - discount)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    total_vat = (total_ht * Decimal(str(line.vat_rate)) / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    return {"total_ht": total_ht, "total_vat": total_vat}


async def list_invoices(
    org_id: uuid.UUID,
    db: AsyncSession,
    *,
    status: str | None = None,
    client_id: str | None = None,
    contract_id: str | None = None,
    is_credit_note: bool | None = None,
    search: str | None = None,
    client_search: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    archived: bool | None = None,
    page: int = 1,
    page_size: int = 25,
) -> dict:
    """Liste paginée des factures."""
    conditions = ["i.organization_id = :org_id"]
    params: dict = {"org_id": str(org_id)}

    # Par défaut : non archivées
    if archived is not None:
        conditions.append("i.is_archived = :archived")
        params["archived"] = archived
    else:
        conditions.append("i.is_archived = false")

    if status:
        conditions.append(f"{INVOICE_DISPLAY_STATUS} = :status")
        params["status"] = status
    if client_id:
        conditions.append("i.client_id = :client_id")
        params["client_id"] = client_id
    if contract_id:
        conditions.append("i.contract_id = :contract_id")
        params["contract_id"] = contract_id
    if is_credit_note is not None:
        conditions.append("i.is_credit_note = :is_cn")
        params["is_cn"] = is_credit_note
    if search:
        conditions.append(
            "(i.number ILIKE :search OR i.proforma_number ILIKE :search)"
        )
        params["search"] = f"%{search}%"
    if client_search:
        conditions.append(
            "(COALESCE(i.client_name, c.name) ILIKE :client_search)"
        )
        params["client_search"] = f"%{client_search}%"
    if date_from:
        conditions.append("i.issue_date >= :date_from")
        params["date_from"] = date_from
    if date_to:
        conditions.append("i.issue_date <= :date_to")
        params["date_to"] = date_to

    where = " AND ".join(conditions)

    count_result = await db.execute(
        text(f"SELECT COUNT(*) FROM invoices i {INVOICE_LINK_JOINS} WHERE {where}"), params
    )
    total = count_result.scalar() or 0

    offset = (page - 1) * page_size
    params["limit"] = page_size
    params["offset"] = offset

    result = await db.execute(
        text(f"""
            SELECT i.id::text, i.number, i.proforma_number,
                   i.client_id::text,
                   {INVOICE_LINK_COLUMNS}, {EXECUTION_SOURCE_COLUMNS},
                   i.is_situation, i.situation_number,
                   i.is_credit_note, i.credit_note_for::text,
                   {INVOICE_DISPLAY_STATUS} AS status, i.issue_date, i.due_date,
                   i.subtotal_ht, i.total_vat, i.total_ttc,
                   i.amount_paid, i.discount_type, i.discount_value,
                   i.payment_terms, i.payment_method,
                   i.customer_reference, i.purchase_order_number,
                   i.notes, i.pdf_url, i.sent_at, i.paid_at,
                   i.vat_exemption_reason, i.vat_exemption_text,
                   i.created_at, i.updated_at
            FROM invoices i
            {INVOICE_LINK_JOINS}
            {EXECUTION_SOURCE_JOIN}
            WHERE {where}
            ORDER BY i.created_at DESC
            LIMIT :limit OFFSET :offset
        """),
        params,
    )
    items = [dict(row._mapping) for row in result.fetchall()]

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": page_count(total, page_size),
    }


async def create_invoice(
    org_id: uuid.UUID, user_id: uuid.UUID, data: InvoiceCreate, db: AsyncSession
) -> dict:
    """Crée une facture brouillon avec ses lignes.

    Le numéro définitif FA-YYYY-NNNN est attribué à la validation.
    En attendant, un numéro proforma PF-YYYY-NNNN est généré.
    """
    await assert_owned(
        org_id, db,
        ("clients", data.client_id),
        ("quotes", data.quote_id),
        ("contracts", data.contract_id),
        ("execution_documents", data.execution_document_id),
        ("billing_profiles", data.billing_profile_id),
        *(("products", line.product_id) for line in data.lines),
    )
    calcs = [_calc_invoice_line(line) for line in data.lines]
    totals = compute_document_totals(
        ((line.vat_rate, calc["total_ht"], calc["total_vat"]) for line, calc in zip(data.lines, calcs)),
        data.discount_type,
        data.discount_value,
    )
    check_global_discount(data.discount_type, data.discount_value, totals.gross_ht)

    invoice_id = uuid.uuid4()
    proforma_number = await generate_number("proforma", org_id, db)

    # Copier le nom du client en dur
    client_name_result = await db.execute(
        text("SELECT name FROM clients WHERE id = :cid AND organization_id = :org_id"),
        {"cid": data.client_id, "org_id": str(org_id)},
    )
    client_name_row = client_name_result.fetchone()
    client_name = client_name_row[0] if client_name_row else None

    # Profil de facturation : celui fourni ou le profil par défaut
    billing_profile_id = data.billing_profile_id
    billing_profile_name = None
    if not billing_profile_id:
        default_bp = await db.execute(
            text("SELECT id::text, name FROM billing_profiles WHERE organization_id = :org_id AND is_default = true LIMIT 1"),
            {"org_id": str(org_id)},
        )
        bp_row = default_bp.fetchone()
        if bp_row:
            billing_profile_id = bp_row[0]
            billing_profile_name = bp_row[1]
    if billing_profile_id and not billing_profile_name:
        bp_name_result = await db.execute(
            text("SELECT name FROM billing_profiles WHERE id = :bpid AND organization_id = :org_id"),
            {"bpid": billing_profile_id, "org_id": str(org_id)},
        )
        bp_name_row = bp_name_result.fetchone()
        if bp_name_row:
            billing_profile_name = bp_name_row[0]

    # RIB : fourni par le frontend, sinon charge depuis le profil de facturation
    bank_details = data.bank_details
    if not bank_details and billing_profile_id:
        bank_result = await db.execute(
            text("""
                SELECT ba.iban, ba.bic, ba.bank_name
                FROM billing_profiles bp
                JOIN bank_accounts ba ON ba.id = bp.bank_account_id AND ba.organization_id = bp.organization_id
                WHERE bp.id = :bpid AND bp.organization_id = :org_id
            """),
            {"bpid": billing_profile_id, "org_id": str(org_id)},
        )
        bank_row = bank_result.fetchone()
        if bank_row:
            bank_details = {"iban": bank_row[0], "bic": bank_row[1], "bank_name": bank_row[2]}
    bank_json = json.dumps(bank_details) if bank_details else None

    await db.execute(
        text("""
            INSERT INTO invoices (
                id, organization_id, client_id, client_name,
                proforma_number,
                quote_id, contract_id, execution_document_id,
                is_situation, situation_number,
                billing_profile_id, billing_profile_name,
                customer_reference, purchase_order_number,
                is_credit_note, status, issue_date, due_date,
                currency, subtotal_ht, total_vat, total_ttc,
                amount_paid, discount_type, discount_value,
                payment_terms, payment_method, bank_details,
                notes, footer, vat_exemption_reason, vat_exemption_text,
                assigned_to, created_at, updated_at
            ) VALUES (
                :id, :org_id, :client_id, :client_name,
                :proforma_number,
                :quote_id, :contract_id, :execution_document_id,
                :is_situation, :situation_number,
                :billing_profile_id, :billing_profile_name,
                :customer_reference, :purchase_order_number,
                false, 'draft', :issue_date, :due_date,
                'EUR', :ht, :vat, :ttc,
                0, :disc_type, :disc_val,
                :terms, :method, CAST(:bank AS jsonb),
                :notes, :footer, :vx_reason, :vx_text,
                :assigned_to, now(), now()
            )
        """),
        {
            "id": str(invoice_id),
            "org_id": str(org_id),
            "client_id": data.client_id,
            "client_name": client_name,
            "proforma_number": proforma_number,
            "quote_id": data.quote_id,
            "contract_id": data.contract_id,
            "execution_document_id": getattr(data, "execution_document_id", None),
            "is_situation": getattr(data, "is_situation", False),
            "situation_number": getattr(data, "situation_number", None),
            "billing_profile_id": billing_profile_id,
            "billing_profile_name": billing_profile_name,
            "issue_date": data.issue_date,
            "due_date": data.due_date,
            "ht": str(totals.subtotal_ht),
            "vat": str(totals.total_vat),
            "ttc": str(totals.total_ttc),
            "disc_type": data.discount_type,
            "disc_val": str(data.discount_value),
            "terms": data.payment_terms,
            "method": data.payment_method,
            "bank": bank_json,
            "customer_reference": data.customer_reference,
            "purchase_order_number": data.purchase_order_number,
            "notes": data.notes,
            "footer": data.footer,
            "vx_reason": data.vat_exemption_reason,
            "vx_text": data.vat_exemption_text,
            "assigned_to": str(user_id),
        },
    )

    for i, (line, calc) in enumerate(zip(data.lines, calcs)):
        line_id = uuid.uuid4()
        await db.execute(
            text("""
                INSERT INTO invoice_lines (
                    id, invoice_id, product_id, position,
                    reference, description, quantity, unit, unit_price,
                    vat_rate, discount_percent, total_ht, total_vat,
                    account_code
                ) VALUES (
                    :id, :iid, :pid, :pos,
                    :ref, :desc, :qty, :unit, :price,
                    :vat, :disc, :ht, :vat_amt,
                    :acct
                )
            """),
            {
                "id": str(line_id),
                "iid": str(invoice_id),
                "pid": line.product_id,
                "pos": line.position or i,
                "ref": line.reference,
                "desc": line.description,
                "qty": str(line.quantity),
                "unit": line.unit,
                "price": str(line.unit_price),
                "vat": str(line.vat_rate),
                "disc": str(line.discount_percent),
                "ht": str(calc["total_ht"]),
                "vat_amt": str(calc["total_vat"]),
                "acct": line.account_code,
            },
        )

    await db.commit()
    return {"id": str(invoice_id), "proforma_number": proforma_number}


async def get_invoice(
    org_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> dict:
    """Détail d'une facture avec ses lignes."""
    result = await db.execute(
        text(f"""
            SELECT i.id::text, i.number, i.proforma_number,
                   i.client_id::text,
                   {INVOICE_LINK_COLUMNS}, {EXECUTION_SOURCE_COLUMNS},
                   i.billing_profile_id::text,
                   i.billing_profile_name,
                   i.is_situation, i.situation_number,
                   i.is_credit_note, i.credit_note_for::text,
                   {INVOICE_DISPLAY_STATUS} AS status, i.issue_date, i.due_date,
                   i.subtotal_ht, i.total_vat, i.total_ttc,
                   i.amount_paid, i.discount_type, i.discount_value,
                   i.payment_terms, i.payment_method,
                   i.customer_reference, i.purchase_order_number,
                   i.bank_details, i.notes, i.footer,
                   i.legal_mentions, i.client_snapshot, i.seller_snapshot,
                   i.vat_exemption_reason, i.vat_exemption_text,
                   i.pdf_url, i.sent_at, i.paid_at,
                   i.created_at, i.updated_at
            FROM invoices i
            {INVOICE_LINK_JOINS}
            {EXECUTION_SOURCE_JOIN}
            WHERE i.id = :iid AND i.organization_id = :org_id
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    row = result.fetchone()
    if row is None:
        raise HTTPException(404, "Facture introuvable")
    invoice = dict(row._mapping)

    lines_result = await db.execute(
        text("""
            SELECT il.id::text, p.id::text AS product_id, il.position,
                   il.reference, il.description, il.quantity, il.unit, il.unit_price,
                   il.vat_rate, il.discount_percent, il.total_ht,
                   il.total_vat, il.account_code
            FROM invoice_lines il
            LEFT JOIN products p ON p.id = il.product_id AND p.organization_id = :org_id
            WHERE il.invoice_id = :iid
            ORDER BY il.position
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    invoice["lines"] = [dict(r._mapping) for r in lines_result.fetchall()]
    return invoice


async def update_invoice(
    org_id: uuid.UUID, invoice_id: str, data: InvoiceUpdate, db: AsyncSession
) -> dict:
    """Met à jour une facture draft."""
    status_result = await db.execute(
        text("SELECT status, discount_type, discount_value FROM invoices WHERE id = :iid AND organization_id = :org_id"),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    row = status_result.fetchone()
    if row is None:
        raise HTTPException(404, "Facture introuvable")
    current_status = row[0]
    if current_status not in ("draft", "validated"):
        raise HTTPException(409, "Seules les factures en brouillon ou validées peuvent être modifiées")

    # En statut validé, seuls certains champs sont modifiables (loi française)
    VALIDATED_EDITABLE = {"notes", "payment_method", "bank_details"}
    updates = data.model_dump(exclude_unset=True, exclude={"lines", "bank_details"})
    if current_status == "validated":
        forbidden = set(updates.keys()) - VALIDATED_EDITABLE
        if forbidden:
            raise HTTPException(
                409,
                f"Champs non modifiables après validation : {', '.join(sorted(forbidden))}",
            )
        if data.lines is not None:
            raise HTTPException(409, "Les lignes ne peuvent pas être modifiées après validation")
    if data.bank_details is not None:
        updates["bank_details"] = None  # handled separately
    await assert_owned(
        org_id, db,
        ("clients", data.client_id),
        ("billing_profiles", data.billing_profile_id),
        *(("products", line.product_id) for line in data.lines or []),
    )

    # Totaux contrôlés et calculés avant toute écriture (une facture validée n'arrive pas ici
    # avec des lignes ou une remise : refus 409 ci-dessus)
    calcs = [_calc_invoice_line(line) for line in data.lines] if data.lines is not None else None
    totals = await updated_document_totals(
        db,
        data,
        (row[1], row[2]),
        None if calcs is None else [(line.vat_rate, c["total_ht"], c["total_vat"]) for line, c in zip(data.lines, calcs)],
        "invoice_lines",
        "invoice_id",
        invoice_id,
    )

    if updates:
        set_parts = []
        params: dict = {"iid": invoice_id, "org_id": str(org_id)}
        for key, value in updates.items():
            if key == "bank_details":
                continue
            set_parts.append(f"{key} = :{key}")
            params[key] = str(value) if isinstance(value, Decimal) else value
        if data.bank_details is not None:
            set_parts.append("bank_details = CAST(:bank AS jsonb)")
            params["bank"] = json.dumps(data.bank_details)
        set_parts.append("updated_at = now()")

        if set_parts:
            await db.execute(
                text(f"UPDATE invoices SET {', '.join(set_parts)} WHERE id = :iid AND organization_id = :org_id"),
                params,
            )

    if data.lines is not None:
        await db.execute(
            text("DELETE FROM invoice_lines WHERE invoice_id = :iid"),
            {"iid": invoice_id},
        )
        for i, (line, calc) in enumerate(zip(data.lines, calcs)):
            line_id = uuid.uuid4()
            await db.execute(
                text("""
                    INSERT INTO invoice_lines (
                        id, invoice_id, product_id, position,
                        reference, description, quantity, unit, unit_price,
                        vat_rate, discount_percent, total_ht, total_vat,
                        account_code
                    ) VALUES (
                        :id, :iid, :pid, :pos,
                        :ref, :desc, :qty, :unit, :price,
                        :vat, :disc, :ht, :vat_amt,
                        :acct
                    )
                """),
                {
                    "id": str(line_id),
                    "iid": invoice_id,
                    "pid": line.product_id,
                    "pos": line.position or i,
                    "ref": line.reference,
                    "desc": line.description,
                    "qty": str(line.quantity),
                    "unit": line.unit,
                    "price": str(line.unit_price),
                    "vat": str(line.vat_rate),
                    "disc": str(line.discount_percent),
                    "ht": str(calc["total_ht"]),
                    "vat_amt": str(calc["total_vat"]),
                    "acct": line.account_code,
                },
            )

    if totals is not None:
        await db.execute(
            text("""
                UPDATE invoices SET subtotal_ht = :ht, total_vat = :vat, total_ttc = :ttc, updated_at = now()
                WHERE id = :iid AND organization_id = :org_id
            """),
            {
                "ht": str(totals.subtotal_ht),
                "vat": str(totals.total_vat),
                "ttc": str(totals.total_ttc),
                "iid": invoice_id,
                "org_id": str(org_id),
            },
        )

    await db.commit()
    return {"status": "updated"}


async def _build_snapshots(
    org_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> tuple[str | None, str | None, str | None]:
    """Construit les snapshots client, vendeur et mentions légales pour figer la facture."""
    # Snapshot client
    client_result = await db.execute(
        text("""
            SELECT c.name, c.siret, c.vat_number, c.billing_address,
                   c.email, c.company_siren, c.country_code
            FROM invoices i
            JOIN clients c ON c.id = i.client_id AND c.organization_id = i.organization_id
            WHERE i.id = :iid AND i.organization_id = :org_id
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    c_row = client_result.fetchone()
    client_snap = None
    if c_row:
        client_snap = json.dumps({
            "name": c_row[0],
            "siret": c_row[1],
            "vat_number": c_row[2],
            "address": c_row[3],
            "email": c_row[4],
            "siren": c_row[5],
            "country_code": c_row[6] or "FR",
        })

    # Snapshot vendeur (organisation)
    seller_result = await db.execute(
        text("""
            SELECT name, siret, siren, vat_number, address,
                   legal_form, rcs_city, capital, ape_code,
                   email, phone, website
            FROM organizations WHERE id = :org_id
        """),
        {"org_id": str(org_id)},
    )
    s_row = seller_result.fetchone()
    seller_snap = None
    if s_row:
        seller_snap = json.dumps({
            "name": s_row[0],
            "siret": s_row[1],
            "siren": s_row[2],
            "vat_number": s_row[3],
            "address": s_row[4] if isinstance(s_row[4], dict) else None,
            "legal_form": s_row[5],
            "rcs_city": s_row[6],
            "capital": str(s_row[7]) if s_row[7] else None,
            "ape_code": s_row[8],
            "email": s_row[9],
            "phone": s_row[10],
            "website": s_row[11],
        })

    # Mentions légales depuis le profil de facturation ; profil d'une autre société = aucune (D6)
    mentions_result = await db.execute(
        text("""
            SELECT bp.legal_mentions
            FROM invoices i
            LEFT JOIN billing_profiles bp ON bp.id = i.billing_profile_id AND bp.organization_id = i.organization_id
            WHERE i.id = :iid AND i.organization_id = :org_id
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    m_row = mentions_result.fetchone()
    legal_mentions = m_row[0] if m_row else None

    return client_snap, seller_snap, legal_mentions


async def validate_invoice(
    org_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> dict:
    """Valide une facture : attribue le numéro définitif FA/AV, fige les snapshots."""
    status_check = await db.execute(
        text(
            "SELECT status, is_credit_note, client_id::text FROM invoices "
            "WHERE id = :iid AND organization_id = :org_id"
        ),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    row = status_check.fetchone()
    if row is None:
        raise HTTPException(404, "Facture introuvable")
    if row[0] != "draft":
        raise HTTPException(409, "Seules les factures en brouillon peuvent être validées")
    # Client enregistré d'une autre société refusé avant tout numéro (D5) ; brouillon sans client accepté
    await assert_owned(org_id, db, ("clients", row[2]))

    # Motif de la TVA à 0 % contrôlé avant de prendre un numéro (refus = rien d'écrit)
    vx_reason, vx_text = await _vat_exemption_to_freeze(org_id, invoice_id, db)

    # Générer le numéro définitif (FA pour facture, AV pour avoir)
    doc_type = "credit_note" if row[1] else "invoice"
    number = await generate_number(doc_type, org_id, db)

    # Figer les snapshots au moment de la validation
    client_snap, seller_snap, legal_mentions = await _build_snapshots(org_id, invoice_id, db)

    await db.execute(
        text("""
            UPDATE invoices SET
                number = :number,
                status = 'validated',
                validated_at = now(),
                updated_at = now(),
                client_snapshot = CAST(:client_snap AS jsonb),
                seller_snapshot = CAST(:seller_snap AS jsonb),
                legal_mentions = COALESCE(:legal_mentions, legal_mentions),
                vat_exemption_reason = :vx_reason,
                vat_exemption_text = :vx_text
            WHERE id = :iid AND organization_id = :org_id
        """),
        {
            "iid": invoice_id,
            "org_id": str(org_id),
            "number": number,
            "client_snap": client_snap,
            "seller_snap": seller_snap,
            "legal_mentions": legal_mentions,
            "vx_reason": vx_reason,
            "vx_text": vx_text,
        },
    )
    await db.commit()
    return {"status": "validated", "number": number}


async def send_invoice(
    org_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> dict:
    """Marque une facture comme envoyée. Accepte draft ou validated."""
    status_check = await db.execute(
        text(
            "SELECT status, is_credit_note, number, client_id::text FROM invoices "
            "WHERE id = :iid AND organization_id = :org_id"
        ),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    row = status_check.fetchone()
    if row is None:
        raise HTTPException(404, "Facture introuvable")
    if row[0] not in ("draft", "validated"):
        raise HTTPException(409, "La facture ne peut pas être envoyée (statut invalide)")

    set_parts = ["status = 'sent'", "sent_at = now()", "updated_at = now()"]
    params: dict = {"iid": invoice_id, "org_id": str(org_id)}

    # Si on envoie depuis draft, générer le numéro définitif + figer les snapshots
    if row[0] == "draft":
        await assert_owned(org_id, db, ("clients", row[3]))
        vx_reason, vx_text = await _vat_exemption_to_freeze(org_id, invoice_id, db)
        set_parts.append("vat_exemption_reason = :vx_reason, vat_exemption_text = :vx_text")
        params["vx_reason"] = vx_reason
        params["vx_text"] = vx_text

        doc_type = "credit_note" if row[1] else "invoice"
        number = await generate_number(doc_type, org_id, db)
        set_parts.append("number = :number")
        params["number"] = number

        client_snap, seller_snap, legal_mentions = await _build_snapshots(org_id, invoice_id, db)
        set_parts.append("client_snapshot = CAST(:client_snap AS jsonb)")
        params["client_snap"] = client_snap
        set_parts.append("seller_snapshot = CAST(:seller_snap AS jsonb)")
        params["seller_snap"] = seller_snap
        set_parts.append("legal_mentions = COALESCE(:legal_mentions, legal_mentions)")
        params["legal_mentions"] = legal_mentions
    elif row[2] is None:
        # Validée mais pas encore de numéro définitif (cas improbable mais sécurité)
        doc_type = "credit_note" if row[1] else "invoice"
        number = await generate_number(doc_type, org_id, db)
        set_parts.append("number = :number")
        params["number"] = number

    await db.execute(
        text(f"UPDATE invoices SET {', '.join(set_parts)} WHERE id = :iid AND organization_id = :org_id"),
        params,
    )
    await db.commit()
    return {"status": "sent"}


async def mark_paid(
    org_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> dict:
    """Marque une facture comme payée."""
    result = await db.execute(
        text("""
            UPDATE invoices SET
                status = 'paid',
                amount_paid = total_ttc,
                paid_at = now(),
                updated_at = now()
            WHERE id = :iid AND organization_id = :org_id
              AND status IN ('sent', 'partial', 'overdue')
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    if result.rowcount == 0:
        raise HTTPException(409, "La facture ne peut pas être marquée comme payée")

    await db.commit()
    return {"status": "paid"}


async def create_credit_note(
    org_id: uuid.UUID, user_id: uuid.UUID, invoice_id: str, db: AsyncSession
) -> dict:
    """Crée un avoir (credit note) à partir d'une facture."""
    # Récupérer la facture originale
    inv_result = await db.execute(
        text("""
            SELECT i.id::text, i.client_id::text, ct.id::text AS contract_id,
                   i.subtotal_ht, i.total_vat, i.total_ttc, i.status, i.client_name,
                   i.discount_type, i.discount_value, i.vat_exemption_reason, i.vat_exemption_text
            FROM invoices i
            LEFT JOIN contracts ct ON ct.id = i.contract_id AND ct.organization_id = i.organization_id
            WHERE i.id = :iid AND i.organization_id = :org_id
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    inv = inv_result.fetchone()
    if inv is None:
        raise HTTPException(404, "Facture introuvable")
    if inv[6] in ("draft", "cancelled"):
        raise HTTPException(409, "Impossible de créer un avoir pour cette facture")
    # Client d'une autre société refusé avant tout numéro, origine non annulée (D7)
    await assert_owned(org_id, db, ("clients", inv[1]))

    credit_id = uuid.uuid4()
    proforma_number = await generate_number("proforma", org_id, db)

    ht = Decimal(str(inv[3]))
    vat = Decimal(str(inv[4]))
    ttc = Decimal(str(inv[5]))

    await db.execute(
        text("""
            INSERT INTO invoices (
                id, organization_id, client_id, client_name,
                proforma_number,
                contract_id, is_credit_note, credit_note_for,
                status, issue_date, currency,
                subtotal_ht, total_vat, total_ttc,
                amount_paid, discount_type, discount_value,
                payment_terms, notes, vat_exemption_reason, vat_exemption_text,
                created_at, updated_at
            ) VALUES (
                :id, :org_id, :client_id, :client_name,
                :proforma_number,
                :contract_id, true, :cn_for,
                'draft', CURRENT_DATE, 'EUR',
                :ht, :vat, :ttc,
                0, :disc_type, :disc_val,
                0, :notes, :vx_reason, :vx_text,
                now(), now()
            )
        """),
        {
            "id": str(credit_id),
            "org_id": str(org_id),
            "client_id": inv[1],
            "client_name": inv[7],
            "proforma_number": proforma_number,
            "contract_id": inv[2],
            "cn_for": invoice_id,
            "ht": str(-ht),
            "vat": str(-vat),
            "ttc": str(-ttc),
            # Remise recopiée telle quelle (valeur positive) : la règle en inverse le signe
            "disc_type": inv[8],
            "disc_val": str(inv[9]),
            "notes": f"Avoir pour facture {invoice_id}",
            "vx_reason": inv[10],
            "vx_text": inv[11],
        },
    )

    # Copier les lignes en négatif
    lines_result = await db.execute(
        text("""
            SELECT p.id::text, il.position, il.reference, il.description, il.quantity,
                   il.unit, il.unit_price, il.vat_rate, il.discount_percent,
                   il.total_ht, il.total_vat, il.account_code
            FROM invoice_lines il
            LEFT JOIN products p ON p.id = il.product_id AND p.organization_id = :org_id
            WHERE il.invoice_id = :iid ORDER BY il.position
        """),
        {"iid": invoice_id, "org_id": str(org_id)},
    )
    for line in lines_result.fetchall():
        line_id = uuid.uuid4()
        await db.execute(
            text("""
                INSERT INTO invoice_lines (
                    id, invoice_id, product_id, position,
                    reference, description, quantity, unit, unit_price,
                    vat_rate, discount_percent, total_ht, total_vat,
                    account_code
                ) VALUES (
                    :id, :iid, :pid, :pos,
                    :ref, :desc, :qty, :unit, :price,
                    :vat, :disc, :ht, :vat_amt,
                    :acct
                )
            """),
            {
                "id": str(line_id),
                "iid": str(credit_id),
                "pid": line[0],
                "pos": line[1],
                "ref": line[2],
                "desc": line[3],
                "qty": str(-Decimal(str(line[4]))),
                "unit": line[5],
                "price": str(line[6]),
                "vat": str(line[7]),
                "disc": str(line[8]),
                "ht": str(-Decimal(str(line[9]))),
                "vat_amt": str(-Decimal(str(line[10]))),
                "acct": line[11],
            },
        )

    # Annuler la facture originale
    await db.execute(
        text(
            "UPDATE invoices SET status = 'cancelled', updated_at = now() "
            "WHERE id = :iid AND organization_id = :org_id"
        ),
        {"iid": invoice_id, "org_id": str(org_id)},
    )

    await db.commit()
    return {"id": str(credit_id), "proforma_number": proforma_number}


async def batch_archive(
    org_id: uuid.UUID, ids: list[str], archive: bool, db: AsyncSession
) -> dict:
    """Archive ou désarchive un lot de factures."""
    if not ids:
        return {"count": 0}
    placeholders = ", ".join(f":id_{i}" for i in range(len(ids)))
    params: dict = {"org_id": str(org_id), "archive": archive}
    for i, inv_id in enumerate(ids):
        params[f"id_{i}"] = inv_id
    result = await db.execute(
        text(f"""
            UPDATE invoices SET is_archived = :archive, updated_at = now()
            WHERE organization_id = :org_id AND id::text IN ({placeholders})
        """),
        params,
    )
    await db.commit()
    return {"count": result.rowcount}
