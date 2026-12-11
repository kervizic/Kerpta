# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Assistant /setup fermé une fois l'installation terminée (spec setup-securite, CA3).

Chaque requête passe par l'application réelle de main.py (middleware compris).
"""

from uuid import uuid4

import pytest

from app.core.config import settings
from tests.conftest import (
    ADMIN_EMAIL,
    CLIENT_ID_MARKER,
    MEMBER_EMAIL,
    NOT_FOUND,
    PASSWORD_MARKER,
    auth_header,
    bearer,
    db_form,
    db_json,
    jwt_token,
    platform_rows,
    token_claims,
    users_rows,
)

CLOSED_STATES = ["terminee", "terminee_sans_admin", "admin_sans_completed", "illisible"]
SETUP_PATHS = [
    "/setup",
    "/setup/",
    "/setup/dbb",
    "/setup/oauth",
    "/setup/admin",
    "/setup/api/status",
    "/setup/api/auth-health",
    "/setup/api/test-db",
    "/setup/api/debug-auth",
    "/setup/api/finalize",
    "/setup/chemin-inconnu",
]
API_KEYS = "/api/v1/config/api-keys"


async def _assert_not_found(main_client, response) -> None:
    """404 identique à celui d'un chemin inexistant hors /setup de la même application."""
    assert response.status_code == 404
    reference = await main_client.get("/health/chemin-inconnu")
    assert reference.status_code == 404
    assert reference.json() == NOT_FOUND
    assert response.content == reference.content


def _assert_no_leak(response) -> None:
    for marker in (PASSWORD_MARKER, settings.DATABASE_URL, CLIENT_ID_MARKER, "GOTRUE_EXTERNAL_"):
        assert marker not in response.text


@pytest.mark.asyncio
@pytest.mark.parametrize("method", ["GET", "POST"])
@pytest.mark.parametrize("path", SETUP_PATHS)
@pytest.mark.parametrize("state", CLOSED_STATES)
async def test_setup_introuvable_installation_terminee(
    main_client, setup_state, setup_sandbox, state, path, method
):
    await setup_state(state)

    response = await main_client.request(method, path)

    await _assert_not_found(main_client, response)
    _assert_no_leak(response)
    assert setup_sandbox.docker_calls == []


def _write_request(case: str) -> tuple[str, dict]:
    if case == "dbb_valide":
        return "/setup/dbb", {"data": db_form()}
    if case == "dbb_vide":
        return "/setup/dbb", {}
    if case == "oauth":
        return "/setup/oauth", {
            "data": {
                "base_url": "http://kerpta.test",
                "auth_url": "http://auth.kerpta.test",
                "google_enabled": "on",
                "google_client_id": "client-intrus",
                "google_client_secret": "secret-intrus",
            }
        }
    return "/setup/api/test-db", {"json": db_json()}


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["dbb_valide", "dbb_vide", "oauth", "test_db"])
@pytest.mark.parametrize("state", CLOSED_STATES)
async def test_setup_termine_n_ecrit_ni_n_appelle_rien(
    main_client, db, setup_state, setup_sandbox, state, case
):
    prepared = await setup_state(state)
    env_before = setup_sandbox.env_file.read_bytes()
    config_before = await platform_rows(db, prepared.table)
    path, kwargs = _write_request(case)

    response = await main_client.post(path, **kwargs)

    await _assert_not_found(main_client, response)
    _assert_no_leak(response)
    assert setup_sandbox.env_file.read_bytes() == env_before
    assert await platform_rows(db, prepared.table) == config_before
    assert setup_sandbox.alembic_calls == []
    assert setup_sandbox.restart_calls == []
    assert setup_sandbox.db_hosts == []
    assert setup_sandbox.docker_calls == []


def _finalize_token(case: str, member_id) -> str:
    if case == "valide_compte_existant":
        return jwt_token(token_claims(member_id, MEMBER_EMAIL), settings.SUPABASE_JWT_SECRET)
    if case == "valide_compte_inconnu":
        return jwt_token(token_claims(uuid4(), "inconnu@example.test"), settings.SUPABASE_JWT_SECRET)
    forged = token_claims(member_id, "pirate@example.test")
    if case == "autre_cle":
        return jwt_token(forged, "une-autre-cle")
    return jwt_token(forged, "", alg="none")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "token_case", ["valide_compte_existant", "valide_compte_inconnu", "autre_cle", "sans_signature"]
)
@pytest.mark.parametrize("state", CLOSED_STATES)
async def test_finalize_refuse_installation_terminee(
    main_client, db, setup_state, setup_sandbox, state, token_case
):
    prepared = await setup_state(state)
    users_before = await users_rows(db)
    config_before = await platform_rows(db, prepared.table)

    response = await main_client.post(
        "/setup/api/finalize", headers=bearer(_finalize_token(token_case, prepared.member_id))
    )

    await _assert_not_found(main_client, response)
    assert await users_rows(db) == users_before
    assert await platform_rows(db, prepared.table) == config_before


@pytest.mark.asyncio
@pytest.mark.parametrize("account", ["membre_existant", "compte_inconnu"])
async def test_bootstrap_super_admin_refuse(main_client, db, setup_state, account):
    prepared = await setup_state("terminee_sans_admin")
    if account == "membre_existant":
        headers = auth_header(prepared.member_id, MEMBER_EMAIL)
    else:
        headers = auth_header(uuid4(), "inconnu@example.test")
    users_before = await users_rows(db)

    response = await main_client.get(API_KEYS, headers=headers)

    assert response.status_code == 403
    assert response.json() == {"detail": "Accès réservé aux administrateurs plateforme"}
    assert await users_rows(db) == users_before


@pytest.mark.asyncio
async def test_super_admin_existant_garde_la_configuration(main_client, setup_state):
    prepared = await setup_state("terminee")

    response = await main_client.get(API_KEYS, headers=auth_header(prepared.admin_id, ADMIN_EMAIL))

    assert response.status_code == 200
