# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Statuts « Expiré », « En retard » et « Partiel » calculés à la lecture
(spec statuts-derives, CA1 à CA4).

A (« aujourd'hui ») est lue à la même source et par la même expression que le service :
`(now() AT TIME ZONE 'Europe/Paris')::date` sur la base. Les documents sont insérés en base
(aucun chemin de l'application ne pose un paiement partiel), puis lus par les routes HTTP.
"""

import time
from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text

from tests.conftest import auth_header

D = Decimal
QUOTES = "/api/v1/quotes"
INVOICES = "/api/v1/invoices"
CONTRACTS = "/api/v1/contracts"
PARIS_TODAY = "SELECT (now() AT TIME ZONE 'Europe/Paris')::date"


async def _paris_today(db) -> date:
    value = (await db.execute(text(PARIS_TODAY))).scalar_one()
    await db.commit()
    return value


@pytest_asyncio.fixture
async def today(db) -> date:
    """A, relue en fin de test : un passage de minuit à Paris fait échouer le test explicitement."""
    value = await _paris_today(db)
    yield value
    if await _paris_today(db) != value:
        pytest.fail("test exécuté au passage de minuit à Paris : relancer")


@pytest_asyncio.fixture
async def org(db) -> dict:
    """Installation terminée ; organisation interrogée (membre propriétaire, client) et une autre
    organisation avec son client, sans membre."""
    user_id, org_id, client_id = uuid4(), str(uuid4()), str(uuid4())
    other_org_id, other_client_id = str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO platform_config (id, setup_completed, setup_step) VALUES (:id, true, 3)"),
        {"id": str(uuid4())},
    )
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, 'suivi@example.test', false)"),
        {"id": str(user_id)},
    )
    for oid, name in ((org_id, "Atelier Suivi"), (other_org_id, "Autre Atelier")):
        await db.execute(text("INSERT INTO organizations (id, name) VALUES (:id, :name)"), {"id": oid, "name": name})
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_id},
    )
    for cid, oid in ((client_id, org_id), (other_client_id, other_org_id)):
        await db.execute(
            text("INSERT INTO clients (id, organization_id, type, name) VALUES (:id, :oid, 'company', 'Client Suivi')"),
            {"id": cid, "oid": oid},
        )
    await db.commit()
    return {
        "user_id": str(user_id),
        "org_id": org_id,
        "client_id": client_id,
        "other": {"user_id": str(user_id), "org_id": other_org_id, "client_id": other_client_id},
        "headers": {**auth_header(user_id, "suivi@example.test"), "X-Organization-Id": org_id},
    }


def _day(today: date, offset: int | None) -> date | None:
    return None if offset is None else today + timedelta(days=offset)


async def _quote(
    db, owner: dict, today: date, column: str, expiry: int | None,
    *, with_line: bool = True, contract_id: str | None = None,
) -> str:
    """Devis inséré avec sa colonne `status`, sa validité à A + `expiry` jours et `assigned_to`."""
    quote_id = str(uuid4())
    totals = ("100.00", "20.00", "120.00") if with_line else ("0", "0", "0")
    await db.execute(
        text(
            "INSERT INTO quotes (id, organization_id, client_id, number, issue_date, status, expiry_date, "
            "assigned_to, contract_id, subtotal_ht, total_vat, total_ttc) "
            "VALUES (:id, :oid, :cid, :number, :issue, :status, :expiry, :uid, :ctid, :ht, :vat, :ttc)"
        ),
        {
            "id": quote_id, "oid": owner["org_id"], "cid": owner["client_id"],
            "number": f"DV-T-{uuid4().hex[:12]}", "issue": today - timedelta(days=30),
            "status": column, "expiry": _day(today, expiry), "uid": owner["user_id"], "ctid": contract_id,
            "ht": totals[0], "vat": totals[1], "ttc": totals[2],
        },
    )
    if with_line:
        await db.execute(
            text(
                "INSERT INTO quote_lines (id, quote_id, position, description, quantity, unit_price, "
                "vat_rate, discount_percent, total_ht, total_vat) "
                "VALUES (:id, :qid, 0, 'Prestation', 1, 100.00, 20, 0, 100.00, 20.00)"
            ),
            {"id": str(uuid4()), "qid": quote_id},
        )
    await db.commit()
    return quote_id


async def _invoice(
    db, owner: dict, today: date, column: str, due: int | None,
    total_ttc: str = "120.00", paid: str = "0", *, credit_note: bool = False, archived: bool = False,
) -> str:
    """Facture insérée avec sa colonne `status`, son échéance à A + `due` jours, T et P."""
    invoice_id = str(uuid4())
    ttc = D(total_ttc)
    ht = (ttc / D("1.2")).quantize(D("0.01"))
    await db.execute(
        text(
            "INSERT INTO invoices (id, organization_id, client_id, number, issue_date, status, due_date, "
            "subtotal_ht, total_vat, total_ttc, amount_paid, is_credit_note, is_archived, assigned_to) "
            "VALUES (:id, :oid, :cid, :number, :issue, :status, :due, :ht, :vat, :ttc, :paid, :cn, :arch, :uid)"
        ),
        {
            "id": invoice_id, "oid": owner["org_id"], "cid": owner["client_id"],
            "number": f"FA-T-{uuid4().hex[:12]}", "issue": today - timedelta(days=30),
            "status": column, "due": _day(today, due), "ht": str(ht), "vat": str(ttc - ht),
            "ttc": total_ttc, "paid": paid, "cn": credit_note, "arch": archived, "uid": owner["user_id"],
        },
    )
    if ttc != 0:
        await db.execute(
            text(
                "INSERT INTO invoice_lines (id, invoice_id, position, description, quantity, unit_price, "
                "vat_rate, discount_percent, total_ht, total_vat) "
                "VALUES (:id, :iid, 0, 'Prestation', 1, :ht, 20, 0, :ht, :vat)"
            ),
            {"id": str(uuid4()), "iid": invoice_id, "ht": str(ht), "vat": str(ttc - ht)},
        )
    await db.commit()
    return invoice_id


async def _contract(db, owner: dict) -> str:
    contract_id = str(uuid4())
    await db.execute(
        text(
            "INSERT INTO contracts (id, organization_id, client_id, contract_type, reference, created_by) "
            "VALUES (:id, :oid, :cid, 'progress_billing', :ref, :uid)"
        ),
        {
            "id": contract_id, "oid": owner["org_id"], "cid": owner["client_id"],
            "ref": f"CT-T-{uuid4().hex[:12]}", "uid": owner["user_id"],
        },
    )
    await db.commit()
    return contract_id


async def _get(main_client, org: dict, url: str, **params) -> dict | list:
    response = await main_client.get(url, params=params, headers=org["headers"])
    assert response.status_code == 200, response.text
    return response.json()


async def _listed_status(main_client, org: dict, url: str, doc_id: str, **params) -> str | None:
    items = (await _get(main_client, org, url, page_size=100, **params))["items"]
    return next((item["status"] for item in items if item["id"] == doc_id), None)


async def _filtered(main_client, org: dict, url: str, **params) -> tuple[set[str], int]:
    body = await _get(main_client, org, url, page_size=100, **params)
    return {item["id"] for item in body["items"]}, body["total"]


# ── CA1.1 à CA1.4 : statut affiché d'un devis ───────────────────────────────

QUOTE_CASES = [
    pytest.param("sent", -1, True, "expired", id="ca1_1_envoye_validite_hier"),
    pytest.param("sent", 0, True, "sent", id="ca1_2_envoye_validite_aujourd_hui"),
    pytest.param("sent", 1, True, "sent", id="ca1_2_envoye_validite_demain"),
    pytest.param("sent", None, True, "sent", id="ca1_2_envoye_sans_validite"),
    pytest.param("sent", -1, False, "expired", id="ca1_3_envoye_sans_ligne_validite_hier"),
    pytest.param("draft", -10, True, "draft", id="ca1_4_brouillon_validite_passee"),
    pytest.param("accepted", -10, True, "accepted", id="ca1_4_accepte_validite_passee"),
    pytest.param("refused", -10, True, "refused", id="ca1_4_refuse_validite_passee"),
]


@pytest.mark.asyncio
@pytest.mark.parametrize(("column", "expiry", "with_line", "expected"), QUOTE_CASES)
async def test_statut_affiche_du_devis(main_client, db, org, today, column, expiry, with_line, expected):
    quote_id = await _quote(db, org, today, column, expiry, with_line=with_line)

    listed = await _listed_status(main_client, org, QUOTES, quote_id)
    detail = (await _get(main_client, org, f"{QUOTES}/{quote_id}"))["status"]

    assert (listed, detail) == (expected, expected)


# ── CA1.5 : filtre et total des devis ───────────────────────────────────────


@pytest.mark.asyncio
async def test_filtre_des_devis_sur_le_statut_affiche(main_client, db, org, today):
    expired = {
        await _quote(db, org, today, "sent", -1),
        await _quote(db, org, today, "sent", -1, with_line=False),
    }
    sent = {
        await _quote(db, org, today, "sent", 0),
        await _quote(db, org, today, "sent", 1),
        await _quote(db, org, today, "sent", None),
    }
    for column in ("draft", "accepted", "refused"):
        await _quote(db, org, today, column, -10)

    expired_ids, expired_total = await _filtered(main_client, org, QUOTES, status="expired")
    sent_ids, sent_total = await _filtered(main_client, org, QUOTES, status="sent")

    assert (expired_ids, expired_total) == (expired, len(expired))
    assert (sent_ids, sent_total) == (sent, len(sent))
    assert expired_total + sent_total == len(expired) + len(sent)


# ── CA1.6 : devis du contrat et recherche de lignes de l'import ─────────────


@pytest.mark.asyncio
async def test_devis_du_contrat_avec_le_statut_affiche(main_client, db, org, today):
    contract_id = await _contract(db, org)
    expected = {
        await _quote(db, org, today, "sent", -1, contract_id=contract_id): "expired",
        await _quote(db, org, today, "sent", 1, contract_id=contract_id): "sent",
        await _quote(db, org, today, "accepted", -10, contract_id=contract_id): "accepted",
    }

    body = await _get(main_client, org, f"{CONTRACTS}/{contract_id}/quotes")

    assert {item["id"]: item["status"] for item in body} == expected


@pytest.mark.asyncio
async def test_lignes_de_devis_envoyes_et_expires_avec_le_statut_affiche(main_client, db, org, today):
    expired_id = await _quote(db, org, today, "sent", -1)
    sent_id = await _quote(db, org, today, "sent", 1)
    await _quote(db, org, today, "draft", -10)

    body = await _get(main_client, org, f"{QUOTES}/lines", status="sent,expired", page_size=100)

    assert {item["quote_id"]: item["quote_status"] for item in body["items"]} == {
        expired_id: "expired",
        sent_id: "sent",
    }


@pytest.mark.asyncio
async def test_lignes_de_devis_envoyes_excluent_le_devis_expire(main_client, db, org, today):
    await _quote(db, org, today, "sent", -1)
    sent_id = await _quote(db, org, today, "sent", 1)

    body = await _get(main_client, org, f"{QUOTES}/lines", status="sent", page_size=100)

    assert {item["quote_id"]: item["quote_status"] for item in body["items"]} == {sent_id: "sent"}


# ── CA1.7 : un devis expiré garde ses actions ───────────────────────────────


async def _expired_quote(main_client, db, org: dict, today: date) -> str:
    quote_id = await _quote(db, org, today, "sent", -1)
    assert (await _get(main_client, org, f"{QUOTES}/{quote_id}"))["status"] == "expired"
    return quote_id


@pytest.mark.asyncio
async def test_devis_expire_reporte_redevient_envoye(main_client, db, org, today):
    quote_id = await _expired_quote(main_client, db, org, today)

    response = await main_client.patch(
        f"{QUOTES}/{quote_id}",
        json={"expiry_date": (today + timedelta(days=10)).isoformat()},
        headers=org["headers"],
    )

    assert response.status_code == 200, response.text
    assert (await _get(main_client, org, f"{QUOTES}/{quote_id}"))["status"] == "sent"


@pytest.mark.asyncio
async def test_devis_expire_accepte(main_client, db, org, today):
    quote_id = await _expired_quote(main_client, db, org, today)

    response = await main_client.post(f"{QUOTES}/{quote_id}/accept", headers=org["headers"])

    assert response.status_code == 200, response.text
    assert (await _get(main_client, org, f"{QUOTES}/{quote_id}"))["status"] == "accepted"


@pytest.mark.asyncio
async def test_devis_expire_refuse(main_client, db, org, today):
    quote_id = await _expired_quote(main_client, db, org, today)

    response = await main_client.post(f"{QUOTES}/{quote_id}/refuse", headers=org["headers"])

    assert response.status_code == 200, response.text
    assert (await _get(main_client, org, f"{QUOTES}/{quote_id}"))["status"] == "refused"


# ── CA2.1 à CA2.7 : statut affiché d'une facture ────────────────────────────

INVOICE_CASES = [
    pytest.param("sent", -1, "120.00", "0", False, "overdue", id="ca2_1_echue_hier"),
    pytest.param("sent", 0, "120.00", "0", False, "sent", id="ca2_2_echeance_aujourd_hui"),
    pytest.param("sent", None, "120.00", "0", False, "sent", id="ca2_2_sans_echeance"),
    pytest.param("sent", 5, "120.00", "0", False, "sent", id="ca2_2_echeance_dans_5_jours"),
    pytest.param("sent", 5, "120.00", "0.01", False, "partial", id="ca2_3_paye_un_centime"),
    pytest.param("sent", 5, "120.00", "119.99", False, "partial", id="ca2_3_reste_un_centime"),
    pytest.param("sent", 5, "120.00", "120.00", False, "sent", id="ca2_3_paye_en_entier"),
    pytest.param("sent", 5, "120.00", "130.00", False, "sent", id="ca2_3_trop_paye"),
    pytest.param("sent", -1, "120.00", "50.00", False, "overdue", id="ca2_4_echue_payee_en_partie"),
    pytest.param("sent", -1, "120.00", "120.00", False, "sent", id="ca2_4_echue_payee_en_entier"),
    pytest.param("sent", -1, "0.00", "0", False, "sent", id="ca2_5_montant_nul_echue"),
    pytest.param("draft", -1, "120.00", "0", False, "draft", id="ca2_6_brouillon_echu"),
    pytest.param("validated", -1, "120.00", "0", False, "validated", id="ca2_6_validee_echue"),
    pytest.param("paid", -1, "120.00", "120.00", False, "paid", id="ca2_6_payee_echue"),
    pytest.param("cancelled", -1, "120.00", "0", False, "cancelled", id="ca2_6_annulee_echue"),
    pytest.param("sent", -1, "-120.00", "0", True, "sent", id="ca2_6_avoir_envoye_echu"),
    pytest.param("overdue", 5, "120.00", "0", False, "sent", id="ca2_7_colonne_overdue_non_echue"),
    pytest.param("partial", 5, "120.00", "0", False, "sent", id="ca2_7_colonne_partial_sans_paiement"),
]


@pytest.mark.asyncio
@pytest.mark.parametrize(("column", "due", "total_ttc", "paid", "credit_note", "expected"), INVOICE_CASES)
async def test_statut_affiche_de_la_facture(
    main_client, db, org, today, column, due, total_ttc, paid, credit_note, expected
):
    invoice_id = await _invoice(db, org, today, column, due, total_ttc, paid, credit_note=credit_note)

    listed = await _listed_status(main_client, org, INVOICES, invoice_id)
    detail = (await _get(main_client, org, f"{INVOICES}/{invoice_id}"))["status"]

    assert (listed, detail) == (expected, expected)


# ── CA2.8 : filtres et totaux des factures ──────────────────────────────────

# (colonne, échéance, T, P, avoir, archivée, statut affiché)
INVOICE_SET = [
    ("sent", -1, "120.00", "0", False, False, "overdue"),
    ("sent", -1, "120.00", "50.00", False, False, "overdue"),
    ("sent", 5, "120.00", "50.00", False, False, "partial"),
    ("sent", 5, "120.00", "0", False, False, "sent"),
    ("sent", None, "120.00", "0", False, False, "sent"),
    ("overdue", 5, "120.00", "0", False, False, "sent"),
    ("partial", 5, "120.00", "0", False, False, "sent"),
    ("sent", -1, "-120.00", "0", True, False, "sent"),
    ("paid", -1, "120.00", "120.00", False, False, "paid"),
    ("draft", -1, "120.00", "0", False, False, "draft"),
    ("sent", -1, "120.00", "0", False, True, "overdue"),
    ("sent", 5, "120.00", "0.01", False, True, "partial"),
    ("sent", 0, "120.00", "0", False, True, "sent"),
    ("overdue", 5, "120.00", "0", False, True, "sent"),
]


async def _invoice_set(db, org: dict, today: date) -> list[tuple]:
    """Factures de INVOICE_SET : (id, colonne, avoir, archivée, statut affiché)."""
    rows = []
    for column, due, ttc, paid, credit_note, archived, expected in INVOICE_SET:
        invoice_id = await _invoice(
            db, org, today, column, due, ttc, paid, credit_note=credit_note, archived=archived
        )
        rows.append((invoice_id, column, credit_note, archived, expected))
    return rows


@pytest.mark.asyncio
@pytest.mark.parametrize("archived", [False, True], ids=["non_archivees", "archivees"])
async def test_filtre_des_factures_sur_le_statut_affiche(main_client, db, org, today, archived):
    rows = [row for row in await _invoice_set(db, org, today) if row[3] == archived]
    params = {"archived": "true"} if archived else {}
    receivable = [row for row in rows if not row[2] and row[1] in ("sent", "partial", "overdue")]

    found = {}
    for status in ("overdue", "partial", "sent"):
        found[status] = await _filtered(main_client, org, INVOICES, status=status, **params)
    not_credit_totals = [
        (await _filtered(main_client, org, INVOICES, status=status, is_credit_note="false", **params))[1]
        for status in ("overdue", "partial", "sent")
    ]

    expected = {}
    for status in ("overdue", "partial", "sent"):
        ids = {row[0] for row in rows if row[4] == status}
        expected[status] = (ids, len(ids))
    assert found == expected
    assert sum(not_credit_totals) == len(receivable)


# ── CA2.9 : « Marquer payée » ───────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("due", "paid"), [(-1, "0"), (5, "50.00")], ids=["echue_hier", "payee_en_partie"]
)
async def test_marquer_payee_une_facture_en_retard_ou_partielle(main_client, db, org, today, due, paid):
    invoice_id = await _invoice(db, org, today, "sent", due, "120.00", paid)

    response = await main_client.post(f"{INVOICES}/{invoice_id}/mark-paid", headers=org["headers"])

    assert response.status_code == 200, response.text
    row = (
        await db.execute(
            text("SELECT status, amount_paid, total_ttc FROM invoices WHERE id = :id"), {"id": invoice_id}
        )
    ).one()
    await db.commit()
    assert (row.status, row.amount_paid) == ("paid", row.total_ttc)
    assert row.total_ttc == D("120.00")


# ── CA3.1 : les lectures n'écrivent rien ────────────────────────────────────


async def _snapshot(db) -> dict:
    queries = {
        "quotes": "SELECT id::text, status, updated_at, subtotal_ht, total_vat, total_ttc, number "
        "FROM quotes ORDER BY id",
        "quote_lines": "SELECT id::text, quote_id::text, quantity, unit_price, vat_rate, "
        "discount_percent, total_ht, total_vat FROM quote_lines ORDER BY id",
        "invoices": "SELECT id::text, status, updated_at, subtotal_ht, total_vat, total_ttc, amount_paid, "
        "number FROM invoices ORDER BY id",
        "invoice_lines": "SELECT id::text, invoice_id::text, quantity, unit_price, vat_rate, "
        "discount_percent, total_ht, total_vat FROM invoice_lines ORDER BY id",
    }
    snapshot = {name: [tuple(r) for r in (await db.execute(text(sql))).all()] for name, sql in queries.items()}
    await db.commit()
    return snapshot


@pytest.mark.asyncio
async def test_les_lectures_ne_modifient_aucun_document(main_client, db, org, today):
    contract_id = await _contract(db, org)
    quote_ids = [
        await _quote(db, org, today, column, expiry, with_line=with_line, contract_id=contract_id)
        for column, expiry, with_line, _ in (case.values for case in QUOTE_CASES)
    ]
    invoice_ids = [
        await _invoice(db, org, today, column, due, ttc, paid, credit_note=credit_note)
        for column, due, ttc, paid, credit_note, _ in (case.values for case in INVOICE_CASES)
    ]
    invoice_ids += [row[0] for row in await _invoice_set(db, org, today)]
    before = await _snapshot(db)

    for status in (None, "sent", "expired", "draft", "accepted", "refused"):
        await _get(main_client, org, QUOTES, page_size=100, **({"status": status} if status else {}))
    for quote_id in quote_ids:
        await _get(main_client, org, f"{QUOTES}/{quote_id}")
    await _get(main_client, org, f"{CONTRACTS}/{contract_id}/quotes")
    await _get(main_client, org, f"{QUOTES}/lines", status="sent,expired", page_size=100)
    await _get(main_client, org, f"{QUOTES}/lines", status="sent", page_size=100)
    for archived in (None, "true"):
        for status in (None, "sent", "overdue", "partial", "paid", "draft"):
            params = {"status": status} if status else {}
            if archived:
                params["archived"] = archived
            await _get(main_client, org, INVOICES, page_size=100, **params)
    for invoice_id in invoice_ids:
        await _get(main_client, org, f"{INVOICES}/{invoice_id}")

    assert await _snapshot(db) == before


# ── CA4.1 : isolation entre organisations ───────────────────────────────────


@pytest.mark.asyncio
async def test_documents_d_une_autre_organisation_jamais_visibles(main_client, db, org, today):
    other = org["other"]
    other_quote = await _quote(db, other, today, "sent", -1)
    other_invoice = await _invoice(db, other, today, "sent", -1, "120.00", "0")
    own_quote = await _quote(db, org, today, "sent", 1)
    own_invoice = await _invoice(db, org, today, "sent", 5, "120.00", "0")

    assert await _filtered(main_client, org, QUOTES, status="expired") == (set(), 0)
    assert await _filtered(main_client, org, INVOICES, status="overdue") == (set(), 0)
    assert (await _filtered(main_client, org, QUOTES))[0] == {own_quote}
    assert (await _filtered(main_client, org, INVOICES))[0] == {own_invoice}
    for url in (f"{QUOTES}/{other_quote}", f"{INVOICES}/{other_invoice}"):
        response = await main_client.get(url, headers=org["headers"])
        assert response.status_code == 404, response.text


# ── CA1.8 : la date du jour est celle de Paris, quel que soit le fuseau ─────


@pytest.mark.asyncio
@pytest.mark.parametrize("zone", ["Pacific/Kiritimati", "Etc/GMT+12"], ids=["utc_plus_14", "utc_moins_12"])
async def test_date_du_jour_a_paris_quel_que_soit_le_fuseau(main_client, db, org, today, monkeypatch, zone):
    from app.core.database import engine

    expected_quotes = {
        await _quote(db, org, today, "sent", -1): "expired",
        await _quote(db, org, today, "sent", 0): "sent",
    }
    expected_invoices = {
        await _invoice(db, org, today, "sent", -1, "120.00", "0"): "overdue",
        await _invoice(db, org, today, "sent", 0, "120.00", "0"): "sent",
    }
    database = (await db.execute(text("SELECT current_database()"))).scalar_one()
    await db.execute(text(f"ALTER DATABASE \"{database}\" SET timezone TO '{zone}'"))
    await db.commit()
    monkeypatch.setenv("TZ", zone)
    time.tzset()
    # Les connexions de l'application prennent le fuseau de la base à leur ouverture.
    await engine.dispose()
    try:
        quotes = (await _get(main_client, org, QUOTES, page_size=100))["items"]
        invoices = (await _get(main_client, org, INVOICES, page_size=100))["items"]
    finally:
        await db.execute(text(f"ALTER DATABASE \"{database}\" RESET timezone"))
        await db.commit()
        monkeypatch.undo()
        time.tzset()
        await engine.dispose()

    assert {item["id"]: item["status"] for item in quotes} == expected_quotes
    assert {item["id"]: item["status"] for item in invoices} == expected_invoices
