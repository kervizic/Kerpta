# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Fixtures des tests qui utilisent la base jetable de la CI.

Aucune n'est `autouse` : seuls les tests qui demandent `db` ou `client` touchent la base.
Ces fixtures vident la base : elles refusent toute base qui n'est pas une base de test.
"""

import _socket
import asyncio
import base64
import hashlib
import hmac
import json
import os
import socket
import subprocess
import sys
import threading
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID, uuid4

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


ALEMBIC_TIMEOUT = 180  # secondes : une attente de verrou devient un échec, pas un job bloqué


def alembic_run(*args: str) -> subprocess.CompletedProcess:
    """Alembic sur la base acceptée par la garde, sans lever sur un code de retour non nul."""
    assert_disposable_database(settings.DATABASE_URL, settings.APP_ENV)
    # Sous-processus : env.py appelle asyncio.run et fileConfig, hors de la boucle de pytest.
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        # Alembic vise la base que la garde a acceptée, quel que soit l'environnement hérité.
        env={
            **os.environ,
            "DATABASE_URL": settings.DATABASE_URL,
            "APP_ENV": settings.APP_ENV,
            "PYTHONIOENCODING": "utf-8",
        },
        capture_output=True,
        encoding="utf-8",
        timeout=ALEMBIC_TIMEOUT,
    )


def _alembic(*args: str) -> None:
    result = alembic_run(*args)
    if result.returncode != 0:
        raise RuntimeError(
            f"alembic {' '.join(args)} a échoué :\n{result.stdout}\n{result.stderr}"
        )


def build_schema() -> None:
    """Base vide puis schéma créé par les migrations du dépôt."""
    assert_disposable_database(settings.DATABASE_URL, settings.APP_ENV)
    asyncio.run(_reset_schema())
    _alembic("upgrade", "0001")
    # 0002 à 0005 ajoutent ce que 0001 (consolidée) contient déjà : on les marque passées.
    _alembic("stamp", "0005")
    _alembic("upgrade", "head")


@pytest.fixture(scope="session")
def migrated_database() -> None:
    build_schema()


async def truncate_tables(session: AsyncSession) -> None:
    """Vide toutes les tables du schéma sauf alembic_version."""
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


@pytest_asyncio.fixture
async def db(migrated_database: None):
    """Session sur la base migrée, toutes les tables vidées sauf alembic_version."""
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    async with AsyncSession(engine, expire_on_commit=False) as session:
        await truncate_tables(session)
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


# ── Assistant d'installation /setup (spec setup-securite) ────────────────────

DOCKER_SOCKET = "/var/run/docker.sock"
PASSWORD_MARKER = "repere-mot-de-passe-7c41"
CLIENT_ID_MARKER = "repere-client-id-3e9b.apps.example"
NOT_FOUND = {"detail": "Not Found"}


@pytest_asyncio.fixture
async def main_client(db: AsyncSession):
    """Client HTTP de l'application réelle de main.py (middleware compris), sans lifespan.

    ASGITransport n'envoie pas les événements lifespan : l'Alembic du démarrage ne tourne pas.
    Une exception de route devient une réponse 500, donc un échec d'assertion.
    """
    from app.core.database import engine
    from app.main import app

    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    await engine.dispose()


@dataclass
class SetupSandbox:
    """Effets de bord de l'assistant, enregistrés au lieu d'être exécutés."""

    env_file: Path
    alembic_calls: list[tuple] = field(default_factory=list)
    restart_calls: list[tuple] = field(default_factory=list)
    restart_done: threading.Event = field(default_factory=threading.Event)
    db_hosts: list[str] = field(default_factory=list)
    docker_calls: list[str] = field(default_factory=list)


@pytest.fixture
def setup_sandbox(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> SetupSandbox:
    """.env temporaire, doublures d'Alembic et du redémarrage de l'authentification, socket Docker refusé."""
    from app.setup import service

    env_file = tmp_path / ".env"
    env_file.write_text(
        f"# Fichier repère du test\nGOTRUE_EXTERNAL_GOOGLE_CLIENT_ID={CLIENT_ID_MARKER}\n",
        encoding="utf-8",
    )
    sandbox = SetupSandbox(env_file=env_file)
    monkeypatch.setattr(service, "ENV_FILE", env_file)
    monkeypatch.setattr(service, "_run_alembic_upgrade", lambda *a: sandbox.alembic_calls.append(a))

    def fake_restart(*args) -> None:
        sandbox.restart_calls.append(args)
        sandbox.restart_done.set()

    monkeypatch.setattr(service, "restart_auth_service", fake_restart)

    real_test_connection = service.test_database_connection

    async def spy_test_connection(**kwargs):
        sandbox.db_hosts.append(kwargs["host"])
        return await real_test_connection(**kwargs)

    monkeypatch.setattr(service, "test_database_connection", spy_test_connection)

    def guarded_connect(sock, address):
        if address == DOCKER_SOCKET:
            sandbox.docker_calls.append(address)
            raise ConnectionRefusedError("socket Docker refusé par le test")
        return _socket.socket.connect(sock, address)

    monkeypatch.setattr(socket.socket, "connect", guarded_connect)
    monkeypatch.setenv("POSTGRES_PASSWORD", PASSWORD_MARKER)
    monkeypatch.setenv("GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID", CLIENT_ID_MARKER)
    monkeypatch.delenv("GOTRUE_INTERNAL_URL", raising=False)
    return sandbox


@dataclass
class SetupState:
    member_id: UUID
    admin_id: UUID | None
    table: str = "platform_config"


MEMBER_EMAIL = "membre@example.test"
ADMIN_EMAIL = "admin@example.test"


@pytest_asyncio.fixture
async def setup_state(db: AsyncSession):
    """Prépare et valide l'un des états : neuve, neuve_etape_3 (ligne platform_config non terminée
    à l'étape 3, aucun utilisateur), terminee, terminee_sans_admin, admin_sans_completed, illisible
    (table platform_config renommée, rétablie au démontage)."""
    hidden = False

    async def prepare(state: str) -> SetupState:
        nonlocal hidden
        member_id = uuid4()
        if state == "neuve":
            return SetupState(member_id=member_id, admin_id=None)
        if state == "neuve_etape_3":
            await db.execute(
                text(
                    "INSERT INTO platform_config (id, setup_completed, setup_step) "
                    "VALUES (:id, false, 3)"
                ),
                {"id": str(uuid4())},
            )
            await db.commit()
            return SetupState(member_id=member_id, admin_id=None)
        completed, with_admin = {
            "terminee": (True, True),
            "terminee_sans_admin": (True, False),
            "admin_sans_completed": (False, True),
            "illisible": (False, False),
        }[state]
        await db.execute(
            text(
                "INSERT INTO users (id, email, full_name, is_platform_admin) "
                "VALUES (:id, :email, 'Membre existant', false)"
            ),
            {"id": str(member_id), "email": MEMBER_EMAIL},
        )
        admin_id = uuid4() if with_admin else None
        if admin_id:
            await db.execute(
                text(
                    "INSERT INTO users (id, email, full_name, is_platform_admin) "
                    "VALUES (:id, :email, 'Admin existant', true)"
                ),
                {"id": str(admin_id), "email": ADMIN_EMAIL},
            )
        await db.execute(
            text(
                "INSERT INTO platform_config (id, setup_completed, setup_step) "
                "VALUES (:id, :completed, :step)"
            ),
            {"id": str(uuid4()), "completed": completed, "step": 3 if completed else 2},
        )
        await db.commit()
        result = SetupState(member_id=member_id, admin_id=admin_id)
        if state == "illisible":
            await db.execute(text("ALTER TABLE platform_config RENAME TO platform_config_masquee"))
            await db.commit()
            hidden = True
            result.table = "platform_config_masquee"
        return result

    yield prepare
    if hidden:
        await db.rollback()
        await db.execute(text("SET LOCAL lock_timeout = '10s'"))
        await db.execute(text("ALTER TABLE platform_config_masquee RENAME TO platform_config"))
        await db.commit()


def db_form(password: str | None = None) -> dict[str, str]:
    """Champs de POST /setup/dbb vers la base jetable, tirés de settings.DATABASE_URL."""
    url = make_url(settings.DATABASE_URL)
    return {
        "db_host": url.host or "",
        "db_port": str(url.port or 5432),
        "db_name": url.database or "",
        "db_user": url.username or "",
        "db_password": url.password if password is None else password,
    }


def db_json() -> dict:
    """Corps JSON de POST /setup/api/test-db vers la base jetable."""
    form = db_form()
    return {
        "host": form["db_host"],
        "port": form["db_port"],
        "database": form["db_name"],
        "user": form["db_user"],
        "password": form["db_password"],
    }


def jwt_token(claims: dict, key: str, alg: str = "HS256") -> str:
    """JWT construit à la main (HS256 ou `none`), sans passer par les refus de PyJWT."""

    def b64(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

    header = b64(json.dumps({"alg": alg, "typ": "JWT"}).encode())
    signing_input = f"{header}.{b64(json.dumps(claims).encode())}"
    signature = (
        "" if alg == "none"
        else b64(hmac.new(key.encode(), signing_input.encode(), hashlib.sha256).digest())
    )
    return f"{signing_input}.{signature}"


def token_claims(user_id: UUID, email: str, expires_in: timedelta = timedelta(hours=1)) -> dict:
    return {
        "sub": str(user_id),
        "email": email,
        "exp": int((datetime.now(timezone.utc) + expires_in).timestamp()),
    }


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def users_rows(db: AsyncSession) -> list[tuple]:
    rows = (
        await db.execute(text("SELECT id, email, full_name, is_platform_admin FROM users ORDER BY id"))
    ).all()
    await db.commit()
    return [tuple(row) for row in rows]


async def platform_rows(db: AsyncSession, table: str = "platform_config") -> list[tuple]:
    rows = (await db.execute(text(f"SELECT * FROM {table} ORDER BY id"))).all()
    await db.commit()
    return [tuple(row) for row in rows]
