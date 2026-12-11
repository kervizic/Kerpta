# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Tests de l'infrastructure de base jetable (garde, schéma migré, application de test)."""

from uuid import uuid4

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text

from tests.conftest import BACKEND_DIR, assert_disposable_database

URL = "postgresql+asyncpg://kerpta:secret@localhost:5432/"


def test_garde_accepte_base_de_test():
    assert_disposable_database(URL + "kerpta_test", "test")


@pytest.mark.parametrize(
    ("url", "app_env"),
    [
        (URL + "kerpta", "test"),
        (URL + "kerpta_test", "production"),
        ("", "test"),
    ],
)
def test_garde_refuse_base_non_jetable(url, app_env):
    with pytest.raises(RuntimeError):
        assert_disposable_database(url, app_env)


def _head_revision() -> str:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return ScriptDirectory.from_config(config).get_current_head()


@pytest.mark.asyncio
async def test_schema_a_la_derniere_revision(db):
    version = (await db.execute(text("SELECT version_num FROM alembic_version"))).scalar_one()
    assert version == _head_revision()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("table", "column"),
    [
        ("organizations", "module_ai_enabled"),
        ("platform_config", "ai_extraction_prompt"),
        ("organization_join_requests", "id"),
    ],
)
async def test_schema_contient_les_colonnes_utiles(db, table, column):
    found = (
        await db.execute(
            text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_schema = 'public' AND table_name = :table AND column_name = :column"
            ),
            {"table": table, "column": column},
        )
    ).scalar_one_or_none()
    assert found == 1


@pytest.mark.asyncio
async def test_application_de_test_repond(client):
    response = await client.get(
        "/api/v1/ai/status", headers={"X-Organization-Id": str(uuid4())}
    )
    assert response.status_code == 403
