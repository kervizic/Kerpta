# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests de la remise en montant sur les situations (docs/usine/remise-situations/spec.md),
non collectés.

Valeurs attendues lues dans le fichier partagé avec vitest, marché (devis par l'API, contrat),
parcours de situations par l'API, relectures en base des lignes et des totaux.
"""

import json
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest_asyncio
from sqlalchemy import text

from tests.facturx_support import facturx_org  # noqa: F401 (fixture)
from tests.global_discount_support import call, rows

D = Decimal
QUOTES = "/api/v1/quotes"
INVOICES = "/api/v1/invoices"
EXECUTIONS = "/api/v1/executions"

CASES_FILE = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "progressDiscount.cases.json"
CASES = json.loads(CASES_FILE.read_text(encoding="utf-8"))
MARKETS = CASES["markets"]
SCENARIOS = CASES["scenarios"]
REFUSALS = {case["id"]: case for case in CASES["refusals"]}


def dec(values) -> tuple:
    return tuple(D(v) for v in values)


# ── Organisation et marché ──────────────────────────────────────────────────


@pytest_asyncio.fixture
async def situation_org(db, facturx_org) -> dict:  # noqa: F811
    """Structure et client complets (Factur-X valide), avec l'utilisateur propriétaire."""
    found = await rows(
        db, "SELECT user_id::text FROM organization_memberships WHERE organization_id = :oid", {"oid": facturx_org["org_id"]}
    )
    return {**facturx_org, "user_id": found[0][0], "db": db}


def quote_lines(market: dict) -> list[dict]:
    return [{"position": i, **line} for i, line in enumerate(market["lines"])]


async def create_quote(main_client, org: dict, market_id: str, *, document_type: str = "devis",
                       contract_id: str | None = None, is_avenant: bool = False, discount_type: str | None = None,
                       discount_value: str | None = None) -> dict:
    """Devis du marché créé par l'API (totaux calculés par le serveur), puis accepté en base.
    Remise du marché en montant, sauf `discount_type` / `discount_value` donnés."""
    market = MARKETS[market_id]
    if discount_type is None:
        discount_type = "fixed" if D(market["discount"]) else "none"
    if discount_value is None:
        discount_value = market["discount"] if discount_type != "none" else "0"
    body = {
        "client_id": org["client_id"],
        "issue_date": date.today().isoformat(),
        "document_type": document_type,
        "contract_id": contract_id,
        "is_avenant": is_avenant,
        "discount_type": discount_type,
        "discount_value": discount_value,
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


async def create_contract(main_client, org: dict, market_id: str, **quote_options) -> dict:
    """Contrat de facturation à l'avancement dont le BPU (accepté, rattaché) est le devis du marché."""
    db = org["db"]
    contract_id = str(uuid4())
    bpu = await create_quote(main_client, org, market_id, document_type="bpu", **quote_options)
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


# ── Situations par l'API ────────────────────────────────────────────────────


async def from_contract(main_client, org: dict, market: dict) -> str:
    body = {"exec_type": "progress"}
    return (await call(main_client, org, "POST", f"{EXECUTIONS}/from-contract/{market['contract_id']}", body, 201))["id"]


async def from_quote(main_client, org: dict, quote_id: str) -> str:
    body = {"exec_type": "progress"}
    return (await call(main_client, org, "POST", f"{EXECUTIONS}/from-quote/{quote_id}", body, 201))["id"]


async def new_situation(main_client, org: dict, market: dict) -> str:
    """Situation créée depuis le contrat du marché, sinon depuis son devis."""
    if market.get("contract_id"):
        return await from_contract(main_client, org, market)
    return await from_quote(main_client, org, market["quote"]["id"])


async def detail_lines(main_client, org: dict, exec_id: str) -> list[dict]:
    return (await call(main_client, org, "GET", f"{EXECUTIONS}/{exec_id}"))["lines"]


def is_discount(line: dict) -> bool:
    return line.get("is_discount") is True


def remise_lines(lines: list[dict], expected: int = 1) -> list[dict]:
    """Lignes Remise rendues par GET, en nombre attendu."""
    found = [line for line in lines if is_discount(line)]
    assert len(found) == expected, f"lignes Remise renvoyées par le serveur : {found}"
    return found


def sent_line(line: dict, pct) -> dict:
    """Ligne relue par GET, renvoyée telle quelle avec son % (None : sans pourcentage)."""
    return {
        "position": line["position"],
        "description": line["description"],
        "vat_rate": str(line["vat_rate"]),
        "total_contract": str(line["total_contract"]),
        "current_pct": pct,
        "source_line_id": line["source_line_id"],
        "source_quote_id": line["source_quote_id"],
        "is_discount": is_discount(line),
    }


def lines_body(lines: list[dict], pcts, remise_pcts) -> list[dict]:
    """Lignes du marché aux % de `pcts`, puis lignes Remise : None = non envoyée, "" = envoyée sans %."""
    market_lines = [line for line in lines if not is_discount(line)]
    remises = [line for line in lines if is_discount(line)]
    body = [sent_line(line, pct) for line, pct in zip(market_lines, pcts, strict=True)]
    if any(pct is not None for pct in remise_pcts):
        assert len(remises) == len(remise_pcts), f"lignes Remise renvoyées par le serveur : {remises}"
        body += [sent_line(line, pct or None) for line, pct in zip(remises, remise_pcts) if pct is not None]
    return body


async def patch_lines(main_client, org: dict, exec_id: str, body: list[dict]):
    return await main_client.patch(f"{EXECUTIONS}/{exec_id}", json={"lines": body}, headers=org["headers"])


async def set_pcts(main_client, org: dict, exec_id: str, pcts, remise_pcts) -> None:
    body = lines_body(await detail_lines(main_client, org, exec_id), pcts, remise_pcts)
    response = await patch_lines(main_client, org, exec_id, body)
    assert response.status_code == 200, response.text


async def validate(main_client, org: dict, exec_id: str) -> None:
    await call(main_client, org, "POST", f"{EXECUTIONS}/{exec_id}/validate")


async def invoice(main_client, org: dict, exec_id: str, mode: str = "global") -> list[str]:
    result = await call(main_client, org, "POST", f"{EXECUTIONS}/{exec_id}/invoice", {"grouping_mode": mode})
    return [item["invoice_id"] for item in result["invoices"]]


async def run_steps(main_client, org: dict, market: dict, steps: list[dict]) -> list[dict]:
    """Situations successives : création, lignes aux % du pas, validation, facture globale validée."""
    done = []
    for step in steps:
        exec_id = await new_situation(main_client, org, market)
        await set_pcts(main_client, org, exec_id, step["pcts"], step["remise_pcts"])
        await validate(main_client, org, exec_id)
        [invoice_id] = await invoice(main_client, org, exec_id)
        await call(main_client, org, "POST", f"{INVOICES}/{invoice_id}/validate")
        done.append({"exec_id": exec_id, "invoice_id": invoice_id})
    return done


async def market_for(main_client, org: dict, market_id: str, via: str = "contract") -> dict:
    """Marché prêt : contrat dont le BPU est le devis, ou devis seul (`via` = "quote")."""
    if via == "contract":
        return await create_contract(main_client, org, market_id)
    return {"contract_id": None, "quote": await create_quote(main_client, org, market_id)}


# ── Relectures en base ──────────────────────────────────────────────────────

LINE_COLUMNS = (
    "description, vat_rate, total_contract, previous_pct, current_pct, cumulative_amount, "
    "previously_invoiced, line_invoice_amount, total_vat"
)


async def stored_lines(db, exec_id: str) -> list[tuple]:
    return await rows(
        db, f"SELECT {LINE_COLUMNS} FROM execution_lines WHERE execution_document_id = :id ORDER BY position", {"id": exec_id}
    )


def expected_line(line: dict, labels: dict | None = None) -> tuple:
    """Ligne attendue du fichier partagé, sous la forme de `stored_lines` ; `labels` remplace un libellé."""
    description = (labels or {}).get(line["description"], line["description"])
    keys = ("vat_rate", "total_contract", "previous_pct", "current_pct", "cumulative", "previously_invoiced", "to_invoice", "vat")
    return (description, *(D(line[key]) for key in keys))


def expected_lines(step: dict, labels: dict | None = None) -> list[tuple]:
    return [expected_line(line, labels) for line in step["lines"]]


async def totals(db, table: str, doc_id: str) -> tuple:
    return (await rows(db, f"SELECT subtotal_ht, total_vat, total_ttc FROM {table} WHERE id = :id", {"id": doc_id}))[0]


async def rates(db, table: str, doc_id: str) -> dict:
    lines_table, key = ("invoice_lines", "invoice_id") if table == "invoices" else ("execution_lines", "execution_document_id")
    found = await rows(
        db,
        f"SELECT vat_rate, SUM(total_ht), SUM(total_vat) FROM {lines_table} WHERE {key} = :id GROUP BY vat_rate",
        {"id": doc_id},
    )
    return {rate: (ht, vat) for rate, ht, vat in found}


def expected_rates(step: dict) -> dict:
    return {D(rate): dec(values) for rate, values in step["rates"].items()}


async def invoice_lines(db, invoice_id: str) -> list[tuple]:
    """(libellé, quantité, prix, taux, HT, TVA) des lignes d'une facture."""
    return await rows(
        db,
        "SELECT description, quantity, unit_price, vat_rate, total_ht, total_vat FROM invoice_lines "
        "WHERE invoice_id = :id ORDER BY position",
        {"id": invoice_id},
    )


def expected_invoice_amounts(step: dict) -> list[tuple]:
    """Lignes de la facture issue (règle 7) : ligne du marché à quantité 1 ; Remise non nulle à quantité -1,
    prix positif ; Remise nulle absente. (quantité, prix, taux, HT, TVA)."""
    found = []
    for line in step["lines"]:
        amount, rate, vat = D(line["to_invoice"]), D(line["vat_rate"]), D(line["vat"])
        if not line["is_discount"]:
            found.append((D("1"), amount, rate, amount, vat))
        elif amount != 0:
            found.append((D("-1"), -amount, rate, amount, vat))
    return found


async def state(db, exec_id: str) -> tuple:
    """Ce qu'un refus ne doit pas changer : compteurs, dernier numéro, en-tête et lignes du brouillon."""
    counts = await rows(
        db,
        "SELECT (SELECT COUNT(*) FROM execution_documents), (SELECT COUNT(*) FROM execution_lines), "
        "(SELECT COUNT(*) FROM invoices), (SELECT MAX(number) FROM execution_documents)",
    )
    head = await rows(
        db, "SELECT status, subtotal_ht, total_vat, total_ttc FROM execution_documents WHERE id = :id", {"id": exec_id}
    )
    return counts, head, await stored_lines(db, exec_id)
