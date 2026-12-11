# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Fixtures des tests qui utilisent la base jetable de la CI.

Aucune n'est `autouse` : seuls les tests qui demandent `db` ou `client` touchent la base.
Ces fixtures vident la base : elles refusent toute base qui n'est pas une base de test.
"""

import asyncio
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

import httpx
import jwt
import pytest
import pytest_asyncio
from fastapi import FastAPI
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings

BACKEND_DIR = Path(__file__).resolve().parent.parent


def assert_disposable_database(url: str, app_env: str) -> None:
    """Lève RuntimeError sauf si APP_ENV vaut `test` et si la base s'appelle `*_test`."""
    database = make_url(url).database if url else ""
    if app_env != "test" or not (database or "").endswith("_test"):
        raise RuntimeError(
            "Tests sur base refusés : il faut APP_ENV=test et une base dont le nom finit "
            f"par _test (APP_ENV={app_env!r}, base={database!r})"
        )


async def _reset_schema() -> None:
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    async with engine.begin() as conn:
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
        await conn.execute(text("DROP SCHEMA IF EXISTS auth CASCADE"))
    await engine.dispose()


def _alembic(*args: str) -> None:
    # Sous-processus : env.py appelle asyncio.run et fileConfig, hors de la boucle de pytest.
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        # Alembic vise la base que la garde a acceptée, quel que soit l'environnement hérité.
        env={**os.environ, "DATABASE_URL": settings.DATABASE_URL, "APP_ENV": settings.APP_ENV},
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(
            f"alembic {' '.join(args)} a échoué :\n{result.stdout}\n{result.stderr}"
        )


@pytest.fixture(scope="session")
def migrated_database() -> None:
    """Base vide puis schéma créé par les migrations du dépôt."""
    assert_disposable_database(settings.DATABASE_URL, settings.APP_ENV)
    asyncio.run(_reset_schema())
    _alembic("upgrade", "0001")
    # 0002 à 0005 ajoutent ce que 0001 (consolidée) contient déjà : on les marque passées.
    _alembic("stamp", "0005")
    _alembic("upgrade", "head")


@pytest_asyncio.fixture
async def db(migrated_database: None):
    """Session sur la base migrée, toutes les tables vidées sauf alembic_version."""
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    async with AsyncSession(engine, expire_on_commit=False) as session:
        tables = (
            await session.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                )
            )
        ).scalars().all()
        if tables:
            names = ", ".join(f'"{name}"' for name in tables)
            await session.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
            await session.commit()
        yield session
    await engine.dispose()


@pytest_asyncio.fixture
async def client(db: AsyncSession):
    """Client HTTP d'une application de test qui monte les routeurs réels."""
    from app.api.routes.ai import router as ai_router
    from app.core.database import engine
    from app.organizations.router import router as organizations_router

    app = FastAPI()
    app.include_router(organizations_router)
    app.include_router(ai_router)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    # Le pool de l'application ne doit pas survivre à la boucle du test.
    await engine.dispose()


def auth_header(user_id: UUID, email: str) -> dict[str, str]:
    """En-tête Authorization avec un JWT signé comme ceux de Supabase."""
    token = jwt.encode(
        {
            "sub": str(user_id),
            "email": email,
            "exp": datetime.now(timezone.utc) + timedelta(hours=1),
        },
        settings.SUPABASE_JWT_SECRET,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}
