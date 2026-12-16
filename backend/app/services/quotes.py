# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

"""Service métier — devis (DEV/BPU/Attachements/Avenants)."""

import uuid
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.quotes import QuoteCreate, QuoteLineIn, QuoteUpdate
from app.services.display_status import QUOTE_DISPLAY_STATUS
from app.services.invoices import (
    check_global_discount,
    compute_document_totals,
    page_count,
    updated_document_totals,
)
from app.services.numbering import generate_number
from app.services.ownership import assert_owned


def _calc_line(line: QuoteLineIn) -> dict:
    """Calcule total_ht et total_vat d'une ligne de devis."""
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


# Un client d'une autre societe se lit comme absent (client_name nul, jamais trouve par client_search)
QUOTE_CLIENT_JOIN = "LEFT JOIN clients c ON c.id = q.client_id AND c.organization_id = q.organization_id"


def _display_status_condition(status: str | None, params: dict) -> str | None:
    """Condition sur une liste de statuts affiches separes par des virgules (ex: "accepted,sent")."""
    statuses = [s.strip() for s in (status or "").split(",") if s.strip()]
    if len(statuses) == 1:
        params["status"] = statuses[0]
        return f"{QUOTE_DISPLAY_STATUS} = :status"
    if statuses:
        placeholders = ", ".join(f":st_{i}" for i in range(len(statuses)))
        for i, s in enumerate(statuses):
            params[f"st_{i}"] = s
        return f"{QUOTE_DISPLAY_STATUS} IN ({placeholders})"
    return None


async def search_quote_lines(
    org_id: uuid.UUID,
    db: AsyncSession,
    *,
    client_id: str | None = None,
    search: str | None = None,
    status: str | None = None,
    page_size: int = 20,
) -> dict:
    """Recherche des lignes de devis d'un client pour le mapping d'import."""
    conditions = ["q.organization_id = :org_id", "q.is_archived = false"]
    params: dict = {"org_id": str(org_id)}

    if client_id:
        conditions.append("q.client_id = :client_id")
        params["client_id"] = client_id

    status_condition = _display_status_condition(status, params)
    if status_condition:
        conditions.append(status_condition)

    if search:
        conditions.append(
            "(ql.description ILIKE :search OR ql.reference ILIKE :search "
            "OR q.number ILIKE :search)"
        )
        params["search"] = f"%{search}%"

    where = " AND ".join(conditions)
    params["limit"] = page_size

    result = await db.execute(
        text(f"""
            SELECT ql.id::text AS line_id, ql.position, ql.reference,
                   ql.description, ql.quantity, ql.unit,
                   ql.unit_price, ql.vat_rate, ql.discount_percent,
                   ql.total_ht, ql.product_id::text,
                   q.id::text AS quote_id, q.number AS quote_number,
                   {QUOTE_DISPLAY_STATUS} AS quote_status
            FROM quote_lines ql
            JOIN quotes q ON q.id = ql.quote_id
            WHERE {where}
            ORDER BY q.issue_date DESC, q.number DESC, ql.position
            LIMIT :limit
        """),
        params,
    )
    rows = [dict(r._mapping) for r in result.fetchall()]
    return {"items": rows}


async def list_quotes(
    org_id: uuid.UUID,
    db: AsyncSession,
    *,
    status: str | None = None,
    document_type: str | None = None,
    contract_id: str | None = None,
    client_id: str | None = None,
    search: str | None = None,
    client_search: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    archived: bool | None = None,
    page: int = 1,
    page_size: int = 25,
) -> dict:
    """Liste paginée des devis (les devis sans client ne sont ni rendus ni comptés)."""
    conditions = ["q.organization_id = :org_id", "q.client_id IS NOT NULL"]
    params: dict = {"org_id": str(org_id)}

    # Par défaut : non archivés uniquement
    if archived is not None:
        conditions.append("q.is_archived = :archived")
        params["archived"] = archived
    else:
        conditions.append("q.is_archived = false")

    status_condition = _display_status_condition(status, params)
    if status_condition:
        conditions.append(status_condition)
    if document_type:
        conditions.append("q.document_type = :doc_type")
        params["doc_type"] = document_type
    if contract_id:
        conditions.append("q.contract_id = :contract_id")
        params["contract_id"] = contract_id
    if client_id:
        conditions.append("q.client_id = :client_id")
        params["client_id"] = client_id
    if search:
        conditions.append("q.number ILIKE :search")
        params["search"] = f"%{search}%"
    if client_search:
        conditions.append("c.name ILIKE :client_search")
        params["client_search"] = f"%{client_search}%"
    if date_from:
        conditions.append("q.issue_date >= :date_from")
        params["date_from"] = date_from
    if date_to:
        conditions.append("q.issue_date <= :date_to")
        params["date_to"] = date_to

    where = " AND ".join(conditions)

    count_result = await db.execute(
        text(f"SELECT COUNT(*) FROM quotes q {QUOTE_CLIENT_JOIN} WHERE {where}"), params
    )
    total = count_result.scalar() or 0

    offset = (page - 1) * page_size
    params["limit"] = page_size
    params["offset"] = offset

    result = await db.execute(
        text(f"""
            SELECT q.id::text, q.number, q.client_id::text, c.name AS client_name,
                   q.document_type, q.show_quantity, q.contract_id::text,
                   q.is_avenant, q.avenant_number, q.bpu_source_id::text,
                   q.billing_profile_id::text,
                   {QUOTE_DISPLAY_STATUS} AS status, q.issue_date, q.expiry_date,
                   q.subtotal_ht, q.total_vat, q.total_ttc,
                   q.discount_type, q.discount_value,
                   q.notes, q.footer, q.pdf_url,
                   q.sent_at, q.accepted_at, q.signature_status,
                   q.created_at, q.updated_at
            FROM quotes q
            {QUOTE_CLIENT_JOIN}
            WHERE {where}
            ORDER BY q.created_at DESC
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


async def create_quote(
    org_id: uuid.UUID, user_id: uuid.UUID, data: QuoteCreate, db: AsyncSession
) -> dict:
    """Crée un devis en brouillon avec ses lignes."""
    await assert_owned(
        org_id, db,
        ("clients", data.client_id),
        ("contracts", data.contract_id),
        ("quotes", data.bpu_source_id),
        ("billing_profiles", data.billing_profile_id),
    )
    calcs = [_calc_line(line) for line in data.lines]
    totals = compute_document_totals(
        ((line.vat_rate, calc["total_ht"], calc["total_vat"]) for line, calc in zip(data.lines, calcs)),
        data.discount_type,
        data.discount_value,
    )
    check_global_discount(data.discount_type, data.discount_value, totals.gross_ht)

    quote_id = uuid.uuid4()
    number = await generate_number("quote", org_id, db)

    # Profil de facturation : celui fourni ou le profil par défaut
    billing_profile_id = data.billing_profile_id
    if not billing_profile_id:
        default_bp = await db.execute(
            text("SELECT id::text FROM billing_profiles WHERE organization_id = :org_id AND is_default = true LIMIT 1"),
            {"org_id": str(org_id)},
        )
        row = default_bp.fetchone()
        if row:
            billing_profile_id = row[0]

    # Gérer avenant_number auto-incrémenté
    avenant_number = None
    if data.is_avenant and data.contract_id:
        result = await db.execute(
            text("""
                SELECT COALESCE(MAX(avenant_number), 0) + 1
                FROM quotes
                WHERE organization_id = :org_id AND contract_id = :cid AND is_avenant = true
            """),
            {"cid": data.contract_id, "org_id": str(org_id)},
        )
        avenant_number = result.scalar()

    await db.execute(
        text("""
            INSERT INTO quotes (
                id, organization_id, client_id, number, document_type,
                show_quantity, contract_id, is_avenant, avenant_number,
                bpu_source_id, billing_profile_id, status, issue_date, expiry_date,
                currency, subtotal_ht, total_vat, total_ttc,
                discount_type, discount_value, notes, footer,
                signature_status, assigned_to, created_at, updated_at
            ) VALUES (
                :id, :org_id, :client_id, :number, :doc_type,
                :show_qty, :contract_id, :is_avenant, :avenant_number,
                :bpu_source_id, :billing_profile_id, 'draft', :issue_date, :expiry_date,
                'EUR', :subtotal_ht, :total_vat, :total_ttc,
                :discount_type, :discount_value, :notes, :footer,
                'none', :assigned_to, now(), now()
            )
        """),
        {
            "id": str(quote_id),
            "org_id": str(org_id),
            "client_id": data.client_id,
            "number": number,
            "doc_type": data.document_type,
            "show_qty": data.show_quantity,
            "contract_id": data.contract_id,
            "is_avenant": data.is_avenant,
            "avenant_number": avenant_number,
            "bpu_source_id": data.bpu_source_id,
            "billing_profile_id": billing_profile_id,
            "issue_date": data.issue_date,
            "expiry_date": data.expiry_date,
            "subtotal_ht": str(totals.subtotal_ht),
            "total_vat": str(totals.total_vat),
            "total_ttc": str(totals.total_ttc),
            "discount_type": data.discount_type,
            "discount_value": str(data.discount_value),
            "notes": data.notes,
            "footer": data.footer,
            "assigned_to": str(user_id),
        },
    )

    # Insérer les lignes
    for i, (line, calc) in enumerate(zip(data.lines, calcs)):
        line_id = uuid.uuid4()
        await db.execute(
            text("""
                INSERT INTO quote_lines (
                    id, quote_id, product_id, client_product_variant_id,
                    position, reference, description, quantity, unit,
                    unit_price, vat_rate, discount_percent, total_ht, total_vat
                ) VALUES (
                    :id, :qid, :pid, :vid,
                    :pos, :ref, :desc, :qty, :unit,
                    :price, :vat, :disc, :ht, :vat_amt
                )
            """),
            {
                "id": str(line_id),
                "qid": str(quote_id),
                "pid": line.product_id,
                "vid": line.client_product_variant_id,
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
            },
        )

    await db.commit()
    return {"id": str(quote_id), "number": number}


async def get_quote(
    org_id: uuid.UUID, quote_id: str, db: AsyncSession
) -> dict:
    """Détail d'un devis avec ses lignes."""
    result = await db.execute(
        text(f"""
            SELECT q.id::text, q.number, q.client_id::text, c.name AS client_name,
                   q.document_type, q.show_quantity, q.contract_id::text,
                   q.is_avenant, q.avenant_number, q.bpu_source_id::text,
                   q.billing_profile_id::text,
                   {QUOTE_DISPLAY_STATUS} AS status, q.issue_date, q.expiry_date,
                   q.subtotal_ht, q.total_vat, q.total_ttc,
                   q.discount_type, q.discount_value,
                   q.notes, q.footer, q.pdf_url,
                   q.sent_at, q.accepted_at, q.signature_status,
                   q.created_at, q.updated_at
            FROM quotes q
            JOIN clients c ON c.id = q.client_id
            WHERE q.id = :qid AND q.organization_id = :org_id
        """),
        {"qid": quote_id, "org_id": str(org_id)},
    )
    row = result.fetchone()
    if row is None:
        raise HTTPException(404, "Devis introuvable")
    quote = dict(row._mapping)

    lines_result = await db.execute(
        text("""
            SELECT ql.id::text, ql.product_id::text, ql.position,
                   ql.reference, ql.description, ql.quantity, ql.unit,
                   ql.unit_price, ql.vat_rate, ql.discount_percent,
                   ql.total_ht, ql.total_vat
            FROM quote_lines ql
            WHERE ql.quote_id = :qid
            ORDER BY ql.position
        """),
        {"qid": quote_id},
    )
    quote["lines"] = [dict(r._mapping) for r in lines_result.fetchall()]
    return quote


async def update_quote(
    org_id: uuid.UUID, quote_id: str, data: QuoteUpdate, db: AsyncSession
) -> dict:
    """Met à jour un devis (draft ou envoyé — éditable tant que non validé)."""
    # Vérifier statut
    status_result = await db.execute(
        text("SELECT status, discount_type, discount_value FROM quotes WHERE id = :qid AND organization_id = :org_id"),
        {"qid": quote_id, "org_id": str(org_id)},
    )
    row = status_result.fetchone()
    if row is None:
        raise HTTPException(404, "Devis introuvable")
    if row[0] not in ("draft", "sent"):
        raise HTTPException(409, "Les devis validés ou refusés ne peuvent plus être modifiés")
    await assert_owned(org_id, db, ("clients", data.client_id), ("billing_profiles", data.billing_profile_id))

    # Totaux contrôlés et calculés avant toute écriture
    calcs = [_calc_line(line) for line in data.lines] if data.lines is not None else None
    totals = await updated_document_totals(
        db,
        data,
        (row[1], row[2]),
        None if calcs is None else [(line.vat_rate, c["total_ht"], c["total_vat"]) for line, c in zip(data.lines, calcs)],
        "quote_lines",
        "quote_id",
        quote_id,
    )

    updates = data.model_dump(exclude_unset=True, exclude={"lines"})
    if updates:
        set_parts = []
        params: dict = {"qid": quote_id, "org_id": str(org_id)}
        for key, value in updates.items():
            set_parts.append(f"{key} = :{key}")
            params[key] = str(value) if isinstance(value, Decimal) else value
        set_parts.append("updated_at = now()")

        await db.execute(
            text(f"UPDATE quotes SET {', '.join(set_parts)} WHERE id = :qid AND organization_id = :org_id"),
            params,
        )

    # Recréer les lignes si fournies
    if data.lines is not None:
        await db.execute(
            text("DELETE FROM quote_lines WHERE quote_id = :qid"),
            {"qid": quote_id},
        )
        for i, (line, calc) in enumerate(zip(data.lines, calcs)):
            line_id = uuid.uuid4()
            await db.execute(
                text("""
                    INSERT INTO quote_lines (
                        id, quote_id, product_id, client_product_variant_id,
                        position, reference, description, quantity, unit,
                        unit_price, vat_rate, discount_percent, total_ht, total_vat
                    ) VALUES (
                        :id, :qid, :pid, :vid,
                        :pos, :ref, :desc, :qty, :unit,
                        :price, :vat, :disc, :ht, :vat_amt
                    )
                """),
                {
                    "id": str(line_id),
                    "qid": quote_id,
                    "pid": line.product_id,
                    "vid": line.client_product_variant_id,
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
                },
            )

    if totals is not None:
        await db.execute(
            text("""
                UPDATE quotes SET subtotal_ht = :ht, total_vat = :vat, total_ttc = :ttc, updated_at = now()
                WHERE id = :qid AND organization_id = :org_id
            """),
            {
                "ht": str(totals.subtotal_ht),
                "vat": str(totals.total_vat),
                "ttc": str(totals.total_ttc),
                "qid": quote_id,
                "org_id": str(org_id),
            },
        )

    await db.commit()
    return {"status": "updated"}


async def send_quote(
    org_id: uuid.UUID, quote_id: str, db: AsyncSession
) -> dict:
    """Marque un devis comme envoyé."""
    result = await db.execute(
        text("""
            UPDATE quotes SET status = 'sent', sent_at = now(), updated_at = now()
            WHERE id = :qid AND organization_id = :org_id AND status = 'draft'
        """),
        {"qid": quote_id, "org_id": str(org_id)},
    )
    if result.rowcount == 0:
        raise HTTPException(409, "Le devis ne peut pas être envoyé (statut invalide)")
    await db.commit()
    return {"status": "sent"}


async def accept_quote(
    org_id: uuid.UUID,
    quote_id: str,
    db: AsyncSession,
    *,
    client_reference: str | None = None,
    create_execution: bool = True,
    exec_type: str = "order",
) -> dict:
    """Marque un devis comme accepte et cree un document d'execution.

    Args:
        client_reference: reference BC du client (optionnel).
        create_execution: si True (defaut), cree un doc d'execution lie au devis.
        exec_type: type de doc d'execution a creer (order par defaut).
    """
    result = await db.execute(
        text("""
            UPDATE quotes SET status = 'accepted', accepted_at = now(), updated_at = now()
            WHERE id = :qid AND organization_id = :org_id AND status IN ('sent', 'draft')
            RETURNING contract_id::text
        """),
        {"qid": quote_id, "org_id": str(org_id)},
    )
    row = result.fetchone()
    if row is None:
        raise HTTPException(409, "Le devis ne peut pas etre accepte (statut invalide)")

    # Recalculer le budget du contrat si lie
    contract_id = row[0]
    if contract_id:
        await _update_contract_budget(org_id, contract_id, db)

    # Creer un document d'execution (tracabilite)
    execution_id = None
    if create_execution:
        from app.services.executions import create_from_quote
        from app.schemas.execution import ExecutionFromQuote

        # Obtenir user_id depuis le devis (assigned_to ou un UUID par defaut)
        user_result = await db.execute(
            text("SELECT assigned_to::text FROM quotes WHERE id = :qid AND organization_id = :org_id"),
            {"qid": quote_id, "org_id": str(org_id)},
        )
        user_row = user_result.fetchone()
        user_id = uuid.UUID(user_row[0]) if user_row and user_row[0] else uuid.UUID(int=0)

        exec_data = ExecutionFromQuote(
            exec_type=exec_type,
            client_reference=client_reference,
        )
        exec_result = await create_from_quote(org_id, user_id, quote_id, exec_data, db)
        execution_id = exec_result.get("id")

    await db.commit()
    return {"status": "accepted", "execution_id": execution_id}


async def invoice_quote(
    org_id: uuid.UUID,
    quote_id: str,
    db: AsyncSession,
    *,
    client_reference: str | None = None,
) -> dict:
    """Accepte le devis, cree un document d'execution et le facture.

    Retourne l'ID de la facture creee pour redirection frontend.
    """
    from app.services.executions import invoice_execution, validate_execution
    from app.schemas.execution import ExecutionInvoiceRequest

    # 1. Accepter le devis + creer le document d'execution
    result = await accept_quote(
        org_id, quote_id, db,
        client_reference=client_reference,
        create_execution=True,
    )
    execution_id = result.get("execution_id")
    if not execution_id:
        raise HTTPException(500, "Le document d'execution n'a pas ete cree")

    # 2. Valider le document d'execution
    await validate_execution(org_id, execution_id, uuid.UUID(int=0), db)

    # 3. Facturer le document d'execution
    invoice_result = await invoice_execution(
        org_id, execution_id, uuid.UUID(int=0), ExecutionInvoiceRequest(), db
    )

    return {
        "status": "invoiced",
        "execution_id": execution_id,
        "invoice_id": invoice_result["invoices"][0]["invoice_id"],
    }


async def refuse_quote(
    org_id: uuid.UUID, quote_id: str, db: AsyncSession
) -> dict:
    """Marque un devis comme refusé."""
    result = await db.execute(
        text("""
            UPDATE quotes SET status = 'refused', updated_at = now()
            WHERE id = :qid AND organization_id = :org_id AND status IN ('sent', 'draft')
        """),
        {"qid": quote_id, "org_id": str(org_id)},
    )
    if result.rowcount == 0:
        raise HTTPException(409, "Le devis ne peut pas être refusé (statut invalide)")
    await db.commit()
    return {"status": "refused"}


async def duplicate_quote(
    org_id: uuid.UUID, quote_id: str, db: AsyncSession
) -> dict:
    """Duplique un devis existant en brouillon."""
    quote = await get_quote(org_id, quote_id, db)
    totals = compute_document_totals(
        ((line["vat_rate"], line["total_ht"], line["total_vat"]) for line in quote["lines"]),
        quote["discount_type"],
        quote["discount_value"],
    )
    new_id = uuid.uuid4()
    new_number = await generate_number("quote", org_id, db)

    await db.execute(
        text("""
            INSERT INTO quotes (
                id, organization_id, client_id, number, document_type,
                show_quantity, billing_profile_id, status, issue_date, expiry_date,
                currency, subtotal_ht, total_vat, total_ttc,
                discount_type, discount_value, notes, footer,
                signature_status, created_at, updated_at
            )
            SELECT :new_id, organization_id, client_id, :new_number, document_type,
                   show_quantity, billing_profile_id, 'draft', CURRENT_DATE, expiry_date,
                   currency, :ht, :vat, :ttc,
                   discount_type, discount_value, notes, footer,
                   'none', now(), now()
            FROM quotes WHERE id = :qid
        """),
        {
            "new_id": str(new_id),
            "new_number": new_number,
            "qid": quote_id,
            "ht": str(totals.subtotal_ht),
            "vat": str(totals.total_vat),
            "ttc": str(totals.total_ttc),
        },
    )

    # Copier les lignes
    for line in quote.get("lines", []):
        line_id = uuid.uuid4()
        await db.execute(
            text("""
                INSERT INTO quote_lines (
                    id, quote_id, product_id, position, reference,
                    description, quantity, unit, unit_price, vat_rate,
                    discount_percent, total_ht, total_vat
                ) VALUES (
                    :id, :qid, :pid, :pos, :ref,
                    :desc, :qty, :unit, :price, :vat,
                    :disc, :ht, :vat_amt
                )
            """),
            {
                "id": str(line_id),
                "qid": str(new_id),
                "pid": line.get("product_id"),
                "pos": line["position"],
                "ref": line.get("reference"),
                "desc": line.get("description"),
                "qty": str(line["quantity"]),
                "unit": line.get("unit"),
                "price": str(line["unit_price"]),
                "vat": str(line["vat_rate"]),
                "disc": str(line["discount_percent"]),
                "ht": str(line["total_ht"]),
                "vat_amt": str(line["total_vat"]),
            },
        )

    await db.commit()
    return {"id": str(new_id), "number": new_number}


async def convert_to_contract(
    org_id: uuid.UUID, user_id: uuid.UUID, quote_id: str, db: AsyncSession
) -> dict:
    """Crée un contrat depuis un devis (BPU → progress_billing, sinon fixed_price)."""
    from app.services.contracts import create_contract_from_quote

    return await create_contract_from_quote(org_id, user_id, quote_id, db)


async def batch_archive(
    org_id: uuid.UUID, ids: list[str], archive: bool, db: AsyncSession
) -> dict:
    """Archive ou désarchive un lot de devis."""
    if not ids:
        return {"count": 0}
    placeholders = ", ".join(f":id_{i}" for i in range(len(ids)))
    params: dict = {"org_id": str(org_id), "archive": archive}
    for i, qid in enumerate(ids):
        params[f"id_{i}"] = qid
    result = await db.execute(
        text(f"""
            UPDATE quotes SET is_archived = :archive, updated_at = now()
            WHERE organization_id = :org_id AND id::text IN ({placeholders})
        """),
        params,
    )
    await db.commit()
    return {"count": result.rowcount}


async def _is_module_enabled(
    org_id: uuid.UUID, column: str, db: AsyncSession
) -> bool:
    """Verifie si un module est active pour l'organisation."""
    row = (await db.execute(
        text(f"SELECT {column} FROM organizations WHERE id = :org_id"),
        {"org_id": str(org_id)},
    )).scalar()
    return bool(row)


async def _create_invoice_from_quote(
    org_id: uuid.UUID, quote_id: str, client_reference: str | None, db: AsyncSession
) -> str:
    """Cree une facture directement depuis un devis (sans passer par une commande)."""
    from app.services.invoices import create_invoice
    from app.schemas.invoices import InvoiceCreate, InvoiceLineIn
    from datetime import date

    # Charger le devis
    q = (await db.execute(
        text("""
            SELECT client_id::text, contract_id::text, billing_profile_id::text,
                   discount_type, discount_value
            FROM quotes WHERE id = :qid AND organization_id = :org_id
        """),
        {"qid": quote_id, "org_id": str(org_id)},
    )).mappings().first()
    if not q:
        raise HTTPException(404, "Devis introuvable")

    # Charger les lignes du devis
    lines_rows = (await db.execute(
        text("""
            SELECT product_id::text, position, reference, description,
                   quantity, unit, unit_price, vat_rate, discount_percent
            FROM quote_lines WHERE quote_id = :qid ORDER BY position
        """),
        {"qid": quote_id},
    )).mappings().all()

    invoice_lines = [
        InvoiceLineIn(
            product_id=ln["product_id"],
            position=ln["position"],
            reference=ln.get("reference"),
            description=ln.get("description"),
            quantity=ln["quantity"],
            unit=ln.get("unit"),
            unit_price=ln["unit_price"],
            vat_rate=ln["vat_rate"],
            discount_percent=ln.get("discount_percent", 0),
        )
        for ln in lines_rows
    ]

    invoice_data = InvoiceCreate(
        client_id=q["client_id"],
        quote_id=quote_id,
        contract_id=q["contract_id"],
        issue_date=date.today(),
        discount_type=q.get("discount_type", "none"),
        discount_value=q.get("discount_value", 0),
        purchase_order_number=client_reference,
        lines=invoice_lines,
    )

    result = await create_invoice(org_id, uuid.UUID(int=0), invoice_data, db)
    return result["id"]


async def _update_contract_budget(org_id: uuid.UUID, contract_id: str, db: AsyncSession) -> None:
    """Recalcule total_budget du contrat de la société depuis ses seuls devis acceptés."""
    await db.execute(
        text("""
            UPDATE contracts SET total_budget = (
                SELECT COALESCE(SUM(subtotal_ht), 0)
                FROM quotes
                WHERE organization_id = :org_id AND contract_id = :cid AND status = 'accepted'
            ), updated_at = now()
            WHERE id = :cid AND organization_id = :org_id
        """),
        {"cid": contract_id, "org_id": str(org_id)},
    )
