# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Routes IA réservées aux membres de l'organisation de l'en-tête (spec recherche-organisations, CA2.9 et CA2.10)."""

from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text

from app.services import ai as ai_service
from tests.conftest import auth_header

LITELLM_REPLY = {
    "choices": [
        {
            "message": {
                "content": '{"suggested_account": "606400", "account_label": "Fournitures", "confidence": 0.9}'
            }
        }
    ],
    "usage": {"prompt_tokens": 10, "completion_tokens": 5},
}


@pytest_asyncio.fixture
async def setup(db, monkeypatch) -> dict:
    """IA active sur la plateforme avec un modèle Instruct ; compte membre de A seulement ; B sans IA."""
    user_id, org_a, org_b = uuid4(), str(uuid4()), str(uuid4())
    provider_id, model_id = str(uuid4()), str(uuid4())
    await db.execute(
        text("INSERT INTO users (id, email, is_platform_admin) VALUES (:id, 'membre@example.test', false)"),
        {"id": str(user_id)},
    )
    await db.execute(
        text(
            "INSERT INTO organizations (id, name, siren, module_ai_enabled) VALUES "
            "(:a, 'Structure A', '111111111', true), (:b, 'Structure B', '222222222', false)"
        ),
        {"a": org_a, "b": org_b},
    )
    await db.execute(
        text(
            "INSERT INTO organization_memberships (id, user_id, organization_id, role, joined_at) "
            "VALUES (:id, :uid, :oid, 'owner', now())"
        ),
        {"id": str(uuid4()), "uid": str(user_id), "oid": org_a},
    )
    await db.execute(
        text("INSERT INTO ai_providers (id, name, type) VALUES (:id, 'Fournisseur de test', 'openai')"),
        {"id": provider_id},
    )
    await db.execute(
        text(
            "INSERT INTO ai_models (id, provider_id, model_id, display_name) "
            "VALUES (:id, :pid, 'modele-test', 'Modèle de test')"
        ),
        {"id": model_id, "pid": provider_id},
    )
    await db.execute(
        text(
            "INSERT INTO platform_config (id, ai_enabled, ai_litellm_base_url, ai_role_instruct_model_id) "
            "VALUES (:id, true, 'http://litellm.invalid', :mid)"
        ),
        {"id": str(uuid4()), "mid": model_id},
    )
    await db.commit()

    litellm = AsyncMock(return_value=LITELLM_REPLY)
    monkeypatch.setattr(ai_service, "_call_litellm", litellm)
    headers = auth_header(user_id, "membre@example.test")
    return {"org_a": org_a, "org_b": org_b, "headers": headers, "litellm": litellm}


ROUTES = [
    ("POST", "/api/v1/ai/categorize", {"label": "Ramette de papier", "amount": "12.50"}),
    ("POST", "/api/v1/ai/chat", {"messages": [{"role": "user", "content": "Bonjour"}]}),
    ("POST", "/api/v1/ai/generate", {"prompt": "Rédige une relance courtoise"}),
    ("GET", "/api/v1/ai/status", None),
]


async def _usage_count(db) -> int:
    return (await db.execute(text("SELECT COUNT(*) FROM ai_usage_logs"))).scalar_one()


@pytest.mark.asyncio
@pytest.mark.parametrize(("method", "path", "body"), ROUTES)
async def test_route_ia_refusee_a_un_non_membre(client, db, setup, method, path, body):
    usage_before = await _usage_count(db)

    response = await client.request(
        method,
        path,
        json=body,
        headers={**setup["headers"], "X-Organization-Id": setup["org_b"]},
    )

    assert response.status_code == 403
    assert await _usage_count(db) == usage_before
    module_ai_enabled = (
        await db.execute(
            text("SELECT module_ai_enabled FROM organizations WHERE id = :id"),
            {"id": setup["org_b"]},
        )
    ).scalar_one()
    assert module_ai_enabled is False
    setup["litellm"].assert_not_awaited()


@pytest.mark.asyncio
async def test_statut_ia_inchange_pour_un_membre(client, setup):
    response = await client.get(
        "/api/v1/ai/status",
        headers={**setup["headers"], "X-Organization-Id": setup["org_a"]},
    )

    assert response.status_code == 200
    assert set(response.json()) == {"ai_enabled", "module_ai_enabled", "available_roles", "features"}
