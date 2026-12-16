# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests de la remise en pourcentage sur les situations
(docs/usine/remise-pourcentage-situations/spec.md), non collectés.

Valeurs attendues lues dans le fichier partagé avec vitest ; devis, contrat et avenant d'un marché de ce
fichier ; situations insérées telles quelles (chantiers commencés avant le sujet). Le parcours et les
relectures sont ceux de `progress_discount_support.py`, importés sans modification.
"""

import json
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

from sqlalchemy import text

from tests.global_discount_support import call, rows
from tests.progress_discount_support import QUOTES, quote_lines

CASES_FILE = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "progressPercentDiscount.cases.json"
CASES = json.loads(CASES_FILE.read_text(encoding="utf-8"))
MARKETS = CASES["markets"]
SCENARIOS = CASES["scenarios"]

PERCENT_IN_LINES = (
    "Ce marché porte une remise en pourcentage, déduite par les lignes Remise : "
    "une situation de ce chantier ne peut pas porter aussi une remise globale."
)


async def create_quote(main_client, org: dict, market_id: str, *, document_type: str = "devis",
                       contract_id: str | None = None, is_avenant: bool = False) -> dict:
    """Devis du marché `market_id` (remise du fichier de cas) créé par l'API, puis accepté en base."""
    market = MARKETS[market_id]
    body = {
        "client_id": org["client_id"],
        "issue_date": date.today().isoformat(),
        "document_type": document_type,
        "contract_id": contract_id,
        "is_avenant": is_avenant,
        "discount_type": market["discount_type"],
        "discount_value": market["discount_value"],
        "lines": quote_lines(market),
    }
    quote_id = (await call(main_client, org, "POST", QUOTES, body, 201))["id"]
    db = org["db"]
    await db.execute(
        text("UPDATE quotes SET status = 'accepted', accepted_at = now(), contract_id = :ctid WHERE id = :id"),
        {"id": quote_id, "ctid": contract_id},
    )
    await db.commit()
    number = (await rows(db, "SELECT number FROM quotes WHERE id = :id", {"id": quote_id}))[0][0]
    return {"id": quote_id, "number": number}


async def create_contract(main_client, org: dict, market_id: str) -> dict:
    """Contrat de facturation à l'avancement dont le BPU (accepté, rattaché) est le devis du marché."""
    db = org["db"]
    contract_id = str(uuid4())
    bpu = await create_quote(main_client, org, market_id, document_type="bpu")
    await db.execute(
        text(
            "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, bpu_quote_id, created_by) "
            "VALUES (:id, :oid, :cid, 'progress_billing', :ref, :bpu, :uid)"
        ),
        {
            "id": contract_id, "oid": org["org_id"], "cid": org["client_id"], "ref": f"CT-TEST-{contract_id[:4]}",
            "bpu": bpu["id"], "uid": org["user_id"],
        },
    )
    await db.execute(text("UPDATE quotes SET contract_id = :ctid WHERE id = :id"), {"ctid": contract_id, "id": bpu["id"]})
    await db.commit()
    return {"contract_id": contract_id, "quote": bpu}


async def add_avenant(main_client, org: dict, market: dict, market_id: str) -> dict:
    return await create_quote(
        main_client, org, market_id, document_type="devis", contract_id=market["contract_id"], is_avenant=True
    )


async def market_for(main_client, org: dict, market_id: str, via: str = "contract") -> dict:
    """Marché prêt : contrat dont le BPU est le devis, ou devis seul (`via` = "quote")."""
    if via == "contract":
        return await create_contract(main_client, org, market_id)
    return {"contract_id": None, "quote": await create_quote(main_client, org, market_id)}


async def insert_situation(db, org: dict, market: dict, line: dict, *, status: str, number: str,
                           discount: tuple[str, str] = ("none", "0"), totals: tuple = ()) -> str:
    """Situation insérée telle quelle, comme avant ce sujet : une ligne du marché (la première ligne du devis),
    sans ligne Remise, remise de document `discount`. `line` : ligne du fichier de cas."""
    exec_id = str(uuid4())
    [(quote_line_id,)] = await rows(
        db, "SELECT id::text FROM quote_lines WHERE quote_id = :qid ORDER BY position LIMIT 1", {"qid": market["quote"]["id"]}
    )
    subtotal, vat, ttc = totals or (line["to_invoice"], line["vat"], str(Decimal(line["to_invoice"]) + Decimal(line["vat"])))
    await db.execute(
        text(
            "INSERT INTO execution_documents (id, organization_id, exec_type, number, client_id, source_quote_id, "
            "contract_id, status, discount_type, discount_value, subtotal_ht, total_vat, total_ttc, validated_at) "
            "VALUES (:id, :oid, 'progress', :number, :cid, :qid, :ctid, :status, :dtype, :dvalue, :ht, :vat, :ttc, :validated)"
        ),
        {
            "id": exec_id, "oid": org["org_id"], "number": number, "cid": org["client_id"], "qid": market["quote"]["id"],
            "ctid": market["contract_id"], "status": status, "dtype": discount[0], "dvalue": Decimal(discount[1]),
            "ht": Decimal(subtotal), "vat": Decimal(vat), "ttc": Decimal(ttc),
            "validated": None if status == "draft" else datetime.now(timezone.utc),
        },
    )
    await db.execute(
        text(
            "INSERT INTO execution_lines (id, execution_document_id, source_line_id, source_quote_id, position, "
            "description, vat_rate, total_contract, previous_pct, current_pct, cumulative_amount, "
            "previously_invoiced, line_invoice_amount, total_ht, total_vat) "
            "VALUES (:id, :eid, :slid, :qid, 0, :description, :rate, :contract, :previous, :pct, :cumulative, "
            ":invoiced, :amount, :amount, :vat)"
        ),
        {
            "id": str(uuid4()), "eid": exec_id, "slid": quote_line_id, "qid": market["quote"]["id"],
            "description": line["description"], "rate": Decimal(line["vat_rate"]),
            "contract": Decimal(line["total_contract"]), "previous": Decimal(line["previous_pct"]),
            "pct": Decimal(line["current_pct"]), "cumulative": Decimal(line["cumulative"]),
            "invoiced": Decimal(line["previously_invoiced"]), "amount": Decimal(line["to_invoice"]),
            "vat": Decimal(line["vat"]),
        },
    )
    await db.commit()
    return exec_id


async def discounts(db, table: str, doc_id: str) -> tuple:
    """(type, valeur) de la remise de document."""
    return (await rows(db, f"SELECT discount_type, discount_value FROM {table} WHERE id = :id", {"id": doc_id}))[0]
