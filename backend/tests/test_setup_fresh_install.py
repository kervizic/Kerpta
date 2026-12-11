# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Assistant /setup d'une installation neuve : parcours, jeton vérifié, routes de diagnostic
retirées (spec setup-securite, CA4 et CA5).

Chaque requête passe par l'application réelle de main.py (middleware compris).
"""

from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import text

from app.core.config import settings
from tests.conftest import (
    ADMIN_EMAIL,
    NOT_FOUND,
    PASSWORD_MARKER,
    auth_header,
    bearer,
    db_form,
    db_json,
    jwt_token,
    token_claims,
    users_rows,
)

FINALIZE = "/setup/api/finalize"
INVALID_TOKEN = {"ok": False, "error": "Jeton de connexion invalide"}


async def _config(db) -> tuple[int, bool]:
    row = (await db.execute(text("SELECT setup_step, setup_completed FROM platform_config"))).one()
    await db.commit()
    return row[0], row[1]


async def _setup_completed(db) -> bool:
    value = (
        await db.execute(text("SELECT EXISTS (SELECT 1 FROM platform_config WHERE setup_completed)"))
    ).scalar_one()
    await db.commit()
    return value


async def _is_admin(db, user_id) -> bool | None:
    value = (
        await db.execute(
            text("SELECT is_platform_admin FROM users WHERE id = :id"), {"id": str(user_id)}
        )
    ).scalar_one_or_none()
    await db.commit()
    return value


@pytest.mark.asyncio
async def test_parcours_installation_neuve_jusqu_a_finalize(main_client, db, setup_state, setup_sandbox):
    await setup_state("neuve")

    page = await main_client.get("/setup/")
    assert page.status_code == 200

    response = await main_client.post("/setup/dbb", data=db_form())
    assert response.status_code == 303
    assert response.headers["location"] == "/setup/"
    assert await _config(db) == (2, False)
    assert "DATABASE_URL=" in setup_sandbox.env_file.read_text(encoding="utf-8")

    response = await main_client.post(
        "/setup/oauth",
        data={
            "base_url": "http://kerpta.test",
            "auth_url": "http://auth.kerpta.test",
            "google_enabled": "on",
            "google_client_id": "client-parcours",
            "google_client_secret": "secret-parcours",
        },
    )
    assert response.status_code == 303
    assert await _config(db) == (3, False)
    env = setup_sandbox.env_file.read_text(encoding="utf-8")
    assert "GOTRUE_EXTERNAL_GOOGLE_ENABLED=true" in env
    assert "GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=client-parcours" in env
    assert setup_sandbox.restart_done.wait(timeout=5)
    assert len(setup_sandbox.restart_calls) == 1

    admin_id = uuid4()
    response = await main_client.post(FINALIZE, headers=auth_header(admin_id, ADMIN_EMAIL))
    assert response.status_code == 200
    assert response.json() == {"ok": True, "redirect": "/"}
    assert await _is_admin(db, admin_id) is True
    assert await _setup_completed(db) is True


def _invalid_token(case: str) -> str:
    secret = settings.SUPABASE_JWT_SECRET
    claims = token_claims(uuid4(), "intrus@example.test")
    if case == "autre_cle":
        return jwt_token(claims, "une-autre-cle")
    if case == "sans_signature":
        return jwt_token(claims, "", alg="none")
    if case == "expire":
        return jwt_token(
            token_claims(uuid4(), "intrus@example.test", expires_in=timedelta(hours=-1)), secret
        )
    claims.pop("sub" if case == "sans_sub" else "email")
    return jwt_token(claims, secret)


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["autre_cle", "sans_signature", "expire", "sans_sub", "sans_email"])
async def test_finalize_refuse_un_jeton_invalide(main_client, db, setup_state, setup_sandbox, case):
    await setup_state("neuve")

    response = await main_client.post(FINALIZE, headers=bearer(_invalid_token(case)))

    assert response.status_code == 401
    assert response.json() == INVALID_TOKEN
    assert await users_rows(db) == []
    assert await _setup_completed(db) is False


@pytest.mark.asyncio
async def test_finalize_refuse_sans_secret_d_authentification(
    main_client, db, setup_state, setup_sandbox, monkeypatch
):
    await setup_state("neuve")
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")
    token = jwt_token(token_claims(uuid4(), "intrus@example.test"), "")

    response = await main_client.post(FINALIZE, headers=bearer(token))

    assert response.status_code == 503
    assert response.json() == {
        "ok": False,
        "error": "Secret d'authentification absent : compléter le .env",
    }
    assert await users_rows(db) == []
    assert await _setup_completed(db) is False


@pytest.mark.asyncio
async def test_page_installation_sans_mot_de_passe_de_la_base(main_client, setup_state, setup_sandbox):
    await setup_state("neuve")

    response = await main_client.get("/setup/")

    assert response.status_code == 200
    assert PASSWORD_MARKER not in response.text
    assert "/setup/api/test-db" not in response.text


@pytest.mark.asyncio
async def test_page_erreur_base_sans_mot_de_passe_de_la_base(main_client, setup_state, setup_sandbox):
    await setup_state("neuve")

    response = await main_client.post("/setup/dbb", data=db_form(password="mot-de-passe-faux"))

    assert response.status_code == 422
    assert PASSWORD_MARKER not in response.text


@pytest.mark.asyncio
async def test_second_finalize_refuse_pour_un_autre_compte(main_client, db, setup_state, setup_sandbox):
    await setup_state("neuve")
    first = await main_client.post(FINALIZE, headers=auth_header(uuid4(), ADMIN_EMAIL))
    assert first.status_code == 200
    other_id = uuid4()

    response = await main_client.post(FINALIZE, headers=auth_header(other_id, "second@example.test"))

    assert response.status_code == 404
    assert response.json() == NOT_FOUND
    assert not await _is_admin(db, other_id)


@pytest.mark.asyncio
async def test_setup_ferme_apres_finalize(main_client, setup_state, setup_sandbox):
    await setup_state("neuve")
    headers = auth_header(uuid4(), ADMIN_EMAIL)
    first = await main_client.post(FINALIZE, headers=headers)
    assert first.status_code == 200

    page = await main_client.get("/setup/")
    assert page.status_code == 404
    assert page.json() == NOT_FOUND
    again = await main_client.post(FINALIZE, headers=headers)
    assert again.status_code == 404
    assert again.json() == NOT_FOUND


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/setup/api/debug-auth"),
        ("POST", "/setup/api/test-db"),
        ("GET", "/setup/api/status"),
        ("GET", "/setup/api/auth-health"),
        ("GET", "/setup/oauth"),
        ("GET", "/setup/admin"),
    ],
)
async def test_route_de_diagnostic_retiree(main_client, setup_state, setup_sandbox, method, path):
    await setup_state("neuve")
    kwargs = {"json": db_json()} if path == "/setup/api/test-db" else {}

    response = await main_client.request(method, path, **kwargs)

    assert response.status_code == 404
    assert response.json() == NOT_FOUND
