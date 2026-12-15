# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Outils des tests d'isolation entre sociétés (docs/usine/isolation-situations/spec.md), non collectés.

Deux sociétés A et B complètes, créées par l'API avec leurs propres identifiants ; liens entre
sociétés posés en base ; comparaison « autre société = inexistant » ; photographie des lignes
d'une société ; numéros ; recherche de traces de B dans une réponse faite à A.
"""

from datetime import date
from uuid import uuid4

import pytest_asyncio
from sqlalchemy import text

from tests.conftest import auth_header
from tests.global_discount_support import call, rows

QUOTES = "/api/v1/quotes"
CONTRACTS = "/api/v1/contracts"
EXECUTIONS = "/api/v1/executions"
INVOICES = "/api/v1/invoices"

ORGS = {
    "a": {
        "name": "Entreprise A",
        "email": "isolation-a@example.test",
        "client": "Client A",
        "product": ("Article A", "12.50"),
        "bpu": [("Ligne A 1", "10", "100.00"), ("Ligne A 2", "5", "40.00")],
        "quote": [("Devis A", "2", "50.00")],
    },
    "b": {
        "name": "Entreprise B",
        "email": "isolation-b@example.test",
        "client": "Client B secret",
        "product": ("Article B secret", "555.55"),
        "bpu": [("Ligne B secrète 1", "3", "777.77"), ("Ligne B secrète 2", "7", "313.13")],
        "quote": [("Devis B secret", "4", "777.77")],
    },
}
# Montants de B : prix, totaux de ligne (3 x 777.77, 7 x 313.13, 4 x 777.77) et total HT du BPU
B_AMOUNTS = ("777.77", "313.13", "555.55", "2333.31", "2191.91", "3111.08", "4525.22")
ID_KEYS = ("org_id", "client_id", "billing_profile_id", "product_id", "bpu_id", "quote_id", "contract_id")


def missing() -> str:
    """Identifiant qui n'existe nulle part : jamais inséré."""
    return str(uuid4())


# ── Sociétés ────────────────────────────────────────────────────────────────


def quote_body(org: dict, lines: list[tuple[str, str, str]], **fields) -> dict:
    """Corps de `POST /quotes` : client de la société, lignes (libellé, quantité, prix) à TVA 20 %."""
    return {
        "client_id": org["client_id"],
        "issue_date": date.today().isoformat(),
        "document_type": "devis",
        "lines": [
            {"position": i, "description": d, "quantity": q, "unit_price": p, "vat_rate": "20"}
            for i, (d, q, p) in enumerate(lines)
        ],
        **fields,
    }


async def create_quote(main_client, org: dict, lines: list[tuple[str, str, str]], **fields) -> dict:
    """Devis créé par l'API ; rend {"id", "number"}."""
    return await call(main_client, org, "POST", QUOTES, quote_body(org, lines, **fields), 201)


async def accept_in_db(db, quote_id: str) -> None:
    await db.execute(
        text("UPDATE quotes SET status = 'accepted', accepted_at = now() WHERE id = :id"), {"id": quote_id}
    )
    await db.commit()


async def _insert_org(db, key: str) -> dict:
    """Membre propriétaire, société, client, profil de facturation par défaut et article."""
    data = ORGS[key]
    user_id, org_id, client_id, profile_id, product_id = (str(uuid4()) for _ in range(5))
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, :email, false)"),
        {"id": user_id, "email": data["email"]},
    )
    await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, :name)"), {"id": org_id, "name": data["name"]})
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": user_id, "oid": org_id},
    )
    await db.execute(
        text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', :name)"),
        {"id": client_id, "oid": org_id, "name": data["client"]},
    )
    await db.execute(
        text("INSERT INTO billing_profiles (id, organization_id, name, is_default) VALUES (:id, :oid, :name, true)"),
        {"id": profile_id, "oid": org_id, "name": f"Profil {data['client']}"},
    )
    name, price = data["product"]
    await db.execute(
        text(
            "INSERT INTO products (id, organization_id, name, vat_rate, unit_price) "
            "VALUES (:id, :oid, :name, 20, :price)"
        ),
        {"id": product_id, "oid": org_id, "name": name, "price": price},
    )
    await db.commit()
    return {
        "key": key,
        "db": db,
        "user_id": user_id,
        "org_id": org_id,
        "client_id": client_id,
        "billing_profile_id": profile_id,
        "product_id": product_id,
        "headers": {**auth_header(user_id, data["email"]), "X-Organization-Id": org_id},
    }


async def _complete_org(main_client, db, key: str) -> dict:
    """Société avec, par l'API et ses propres identifiants : BPU accepté, devis brouillon, contrat
    à l'avancement sur son client et son BPU."""
    org = await _insert_org(db, key)
    bpu = await create_quote(main_client, org, ORGS[key]["bpu"], document_type="bpu")
    await accept_in_db(db, bpu["id"])
    quote = await create_quote(main_client, org, ORGS[key]["quote"])
    contract = await call(
        main_client, org, "POST", CONTRACTS,
        {"contract_type": "progress_billing", "client_id": org["client_id"], "bpu_quote_id": bpu["id"]}, 201,
    )
    return {
        **org,
        "bpu_id": bpu["id"],
        "bpu_number": bpu["number"],
        "quote_id": quote["id"],
        "quote_number": quote["number"],
        "contract_id": contract["id"],
        "contract_reference": contract["reference"],
    }


@pytest_asyncio.fixture
async def two_orgs(db, main_client) -> dict:
    """Installation terminée ; sociétés A et B complètes (voir `_complete_org`)."""
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.commit()
    return {"a": await _complete_org(main_client, db, "a"), "b": await _complete_org(main_client, db, "b")}


# ── Documents d'exécution ───────────────────────────────────────────────────


def order_line(description: str = "Ligne commande", quantity: str = "2", price: str = "100.00", **fields) -> dict:
    return {"position": 0, "description": description, "quantity": quantity, "unit_price": price, "vat_rate": "20", **fields}


def progress_line(description: str = "Ligne situation", total: str = "1000.00", pct: str = "30", **fields) -> dict:
    return {"position": 0, "description": description, "total_contract": total, "current_pct": pct, "vat_rate": "20", **fields}


async def create_execution(main_client, org: dict, exec_type: str = "order", lines: list[dict] | None = None, **fields) -> str:
    """Document créé par `POST /executions` avec le client de la société, sauf champ donné."""
    default = progress_line() if exec_type == "progress" else order_line()
    body = {"exec_type": exec_type, "client_id": org["client_id"], "lines": lines or [default], **fields}
    return (await call(main_client, org, "POST", EXECUTIONS, body, 201))["id"]


async def validate(main_client, org: dict, exec_id: str) -> None:
    await call(main_client, org, "POST", f"{EXECUTIONS}/{exec_id}/validate")


async def from_contract(main_client, org: dict, contract_id: str, exec_type: str = "progress") -> str:
    return (await call(main_client, org, "POST", f"{EXECUTIONS}/from-contract/{contract_id}", {"exec_type": exec_type}, 201))["id"]


async def detail(main_client, org: dict, exec_id: str) -> dict:
    return await call(main_client, org, "GET", f"{EXECUTIONS}/{exec_id}")


async def read(main_client, org: dict, url: str, **params):
    """Réponse 200 d'un `GET` (texte compris, pour `assert_no_trace`)."""
    response = await main_client.get(url, params=params, headers=org["headers"])
    assert response.status_code == 200, response.text
    return response


# ── Liens posés en base ─────────────────────────────────────────────────────


async def set_in_db(db, table: str, row_id: str, **values) -> None:
    """Écrit en base ce que l'API refuse ou refusera (table et colonnes choisies par le test)."""
    assignments = ", ".join(f"{column} = :{column}" for column in values)
    await db.execute(text(f"UPDATE {table} SET {assignments} WHERE id = :row_id"), {**values, "row_id": row_id})
    await db.commit()


async def link_in_db(db, a_id: str, b_id: str) -> None:
    await db.execute(
        text(
            "INSERT INTO execution_links (id, execution_a_id, execution_b_id, link_type) "
            "VALUES (:id, :a, :b, 'fulfills')"
        ),
        {"id": str(uuid4()), "a": a_id, "b": b_id},
    )
    await db.commit()


# ── Comparaisons ────────────────────────────────────────────────────────────


def outcome(response) -> tuple:
    """(statut, corps JSON) ; le texte si le corps n'est pas du JSON (erreur 500)."""
    try:
        return response.status_code, response.json()
    except ValueError:
        return response.status_code, response.text


async def same_as_missing(
    main_client, org: dict, method: str, url_other: str, body_other: dict | None,
    url_missing: str, body_missing: dict | None, detail_text: str,
) -> None:
    """Règle I1 : l'appel sur un identifiant d'une autre société puis le même sur un inexistant
    répondent tous deux `404 {"detail": detail_text}`. L'autre société est vérifiée d'abord."""
    expected = (404, {"detail": detail_text})
    other = await main_client.request(method, url_other, json=body_other, headers=org["headers"])
    assert outcome(other) == expected, f"identifiant d'une autre société : {outcome(other)}"
    absent = await main_client.request(method, url_missing, json=body_missing, headers=org["headers"])
    assert outcome(absent) == expected, f"identifiant inexistant : {outcome(absent)}"


async def same_response(main_client, org: dict, method: str, other: tuple, absent: tuple, status: int) -> None:
    """Garde existante : `other` et `absent`, chacun (url, corps), sur un identifiant d'une autre société
    et sur un inexistant ; même statut attendu et même corps."""
    found = [
        outcome(await main_client.request(method, url, json=body, headers=org["headers"])) for url, body in (other, absent)
    ]
    assert found[0][0] == status, found[0]
    assert found[0] == found[1]


SNAPSHOT_SQL = {
    "quotes": "SELECT * FROM quotes WHERE organization_id = :oid ORDER BY id",
    "quote_lines": (
        "SELECT ql.* FROM quote_lines ql JOIN quotes q ON q.id = ql.quote_id "
        "WHERE q.organization_id = :oid ORDER BY ql.id"
    ),
    "contracts": "SELECT * FROM contracts WHERE organization_id = :oid ORDER BY id",
    "execution_documents": "SELECT * FROM execution_documents WHERE organization_id = :oid ORDER BY id",
    "execution_lines": (
        "SELECT el.* FROM execution_lines el JOIN execution_documents ed ON ed.id = el.execution_document_id "
        "WHERE ed.organization_id = :oid ORDER BY el.id"
    ),
    "execution_links": (
        "SELECT lk.* FROM execution_links lk WHERE EXISTS (SELECT 1 FROM execution_documents ed "
        "WHERE ed.organization_id = :oid AND ed.id IN (lk.execution_a_id, lk.execution_b_id)) ORDER BY lk.id"
    ),
    "invoices": "SELECT * FROM invoices WHERE organization_id = :oid ORDER BY id",
}


async def snapshot(db, org: dict) -> dict:
    """Lignes de la société, `updated_at` compris (CA3.2)."""
    return {table: await rows(db, sql, {"oid": org["org_id"]}) for table, sql in SNAPSHOT_SQL.items()}


async def numbers(db, org: dict) -> tuple:
    """Numéros CT, DV, BC, SA... de la société. La numérotation est MAX + 1 : numéros égaux avant et
    après une tentative = prochain numéro inchangé."""
    params = {"oid": org["org_id"]}
    return (
        await rows(db, "SELECT reference FROM contracts WHERE organization_id = :oid ORDER BY reference", params),
        await rows(db, "SELECT number FROM quotes WHERE organization_id = :oid ORDER BY number", params),
        await rows(db, "SELECT number FROM execution_documents WHERE organization_id = :oid ORDER BY number", params),
    )


async def document_state(db, exec_id: str) -> tuple:
    """En-tête et lignes enregistrés d'un document d'exécution."""
    head = await rows(db, "SELECT * FROM execution_documents WHERE id = :id", {"id": exec_id})
    lines = await rows(db, "SELECT * FROM execution_lines WHERE execution_document_id = :id ORDER BY id", {"id": exec_id})
    return head, lines


def assert_no_trace(body: str, b: dict, *ids: str) -> None:
    """Aucun identifiant de B (ceux de la société et `ids`), aucun libellé « secret » ou « secrète »,
    aucun montant de B dans le texte d'une réponse."""
    for value in (*(b[key] for key in ID_KEYS), *ids):
        assert value not in body, f"identifiant de B dans la réponse : {value}"
    assert "secr" not in body.lower(), "libellé de B dans la réponse"
    for amount in B_AMOUNTS:
        assert amount not in body, f"montant de B dans la réponse : {amount}"
