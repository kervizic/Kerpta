# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db

bearer_scheme = HTTPBearer()


def decode_supabase_jwt(token: str) -> dict:
    """Décode et valide un JWT Supabase Auth."""
    try:
        payload = jwt.decode(
            token,
            settings.SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token expiré",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token invalide",
        )


def get_current_user_id(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> UUID:
    """Retourne l'UUID de l'utilisateur depuis le JWT Supabase."""
    payload = decode_supabase_jwt(credentials.credentials)
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token sans sujet",
        )
    return UUID(sub)


async def get_current_user_info(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> tuple[UUID, str]:
    """Décode le JWT et crée l'utilisateur en base si nécessaire.

    Retourne (user_id, email).
    À utiliser dans les routes qui créent des données liées à l'utilisateur
    (création d'organisation, acceptation d'invitation, demande de rattachement).
    """
    payload = decode_supabase_jwt(credentials.credentials)
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token sans sujet")
    user_id = UUID(sub)

    email = (payload.get("email") or "").strip()
    meta = payload.get("user_metadata") or {}
    if not email and isinstance(meta, dict):
        email = (meta.get("email") or "").strip()
    if not email:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email manquant dans le token")

    full_name = ""
    avatar_url = ""
    if isinstance(meta, dict):
        full_name = (meta.get("full_name") or meta.get("name") or "").strip()
        avatar_url = (meta.get("avatar_url") or meta.get("picture") or "").strip()

    await db.execute(
        text("""
            INSERT INTO users (id, email, full_name, avatar_url, last_login_at, created_at, is_platform_admin)
            VALUES (:id, :email, :name, :avatar, now(), now(), false)
            ON CONFLICT (id) DO UPDATE SET
                email      = EXCLUDED.email,
                full_name  = COALESCE(EXCLUDED.full_name, users.full_name),
                avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url),
                last_login_at = now()
        """),
        {
            "id": str(user_id),
            "email": email,
            "name": full_name or None,
            "avatar": avatar_url or None,
        },
    )
    await db.commit()
    return user_id, email


async def require_platform_admin(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> UUID:
    """Vérifie que l'utilisateur courant est administrateur de la plateforme.

    Aucune promotion automatique : un super-admin ne se crée que par l'assistant
    d'une installation neuve (ou à la main en base).
    """
    payload = decode_supabase_jwt(credentials.credentials)
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token sans sujet")
    user_id = UUID(sub)

    result = await db.execute(
        text("SELECT is_platform_admin FROM users WHERE id = :id"),
        {"id": user_id},
    )
    row = result.fetchone()
    if row is None or not row[0]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Accès réservé aux administrateurs plateforme",
        )
    return user_id
