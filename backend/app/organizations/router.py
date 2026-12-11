# Kerpta — Router des organisations
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

"""Routes de gestion des organisations.

Routes exposées :
  GET  /api/v1/organizations/me
      Liste les organisations de l'utilisateur connecté avec son rôle.

  POST /api/v1/organizations
      Crée une nouvelle organisation. L'utilisateur devient owner.

  GET  /api/v1/organizations/search?q={query}
      Recherche des organisations Kerpta par SIREN ou SIRET exact.

  POST /api/v1/organizations/{org_id}/join-requests
      Soumet une demande de rattachement à une organisation.

  GET  /api/v1/organizations/{org_id}/join-requests
      Liste les demandes en attente (requiert members:manage).

  POST /api/v1/organizations/{org_id}/join-requests/{req_id}/review
      Accepte ou refuse une demande de rattachement (requiert members:manage).

Authentification : Bearer JWT requis sur toutes les routes.
"""

import logging
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_id, get_current_user_info

from . import service
from .schemas import (
    JoinRequestCreate,
    JoinRequestOut,
    JoinRequestReview,
    OrgCreateOut,
    OrgCreateRequest,
    OrgDetailOut,
    OrgLogoOut,
    OrgMembershipOut,
    OrgSearchResult,
    OrgUpdateRequest,
    ShareholderCreate,
    ShareholderOut,
    ShareholderRepresentativeCreate,
    ShareholderRepresentativeOut,
    ShareholderRepresentativeUpdate,
    ShareholderUpdate,
)

_log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/organizations", tags=["organizations"])


@router.get("/me", response_model=list[OrgMembershipOut])
async def get_my_organizations(
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> list[OrgMembershipOut]:
    """Retourne les organisations auxquelles appartient l'utilisateur."""
    rows = await service.get_user_memberships(user_id, db)
    return [OrgMembershipOut(**row) for row in rows]


@router.post("", response_model=OrgCreateOut, status_code=201)
async def create_organization(
    body: OrgCreateRequest,
    user_info: tuple[UUID, str] = Depends(get_current_user_info),
    db: AsyncSession = Depends(get_db),
) -> OrgCreateOut:
    """Crée une nouvelle organisation. L'utilisateur connecté en devient owner."""
    user_id, _ = user_info
    result = await service.create_organization(user_id, body, db)
    return OrgCreateOut(**result)


@router.get("/search", response_model=list[OrgSearchResult])
async def search_organizations(
    q: str = Query(..., description="SIREN (9 chiffres) ou SIRET (14 chiffres), espaces ignorés"),
    _user: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> list[OrgSearchResult]:
    """Recherche des organisations Kerpta existantes par SIREN ou SIRET exact."""
    rows = await service.search_organizations(q, db)
    return [OrgSearchResult(**row) for row in rows]


@router.get("/{org_id}", response_model=OrgDetailOut)
async def get_organization(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> OrgDetailOut:
    """Retourne les détails d'une organisation (membres uniquement)."""
    row = await service.get_organization(org_id, user_id, db)
    return OrgDetailOut(**row)


@router.post("/{org_id}/enrich", response_model=dict)
async def enrich_organization(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Enrichit l'organisation depuis data.gouv + INPI (membres uniquement).

    Appelé automatiquement par le frontend si les données ont plus de 24h
    ou n'ont jamais été enrichies.
    """
    # Vérifier que l'utilisateur est membre
    from sqlalchemy import text as sa_text
    membership = await db.execute(
        sa_text("SELECT 1 FROM organization_memberships WHERE user_id = :uid AND organization_id = :oid"),
        {"uid": str(user_id), "oid": org_id},
    )
    if membership.fetchone() is None:
        from fastapi import HTTPException
        raise HTTPException(403, "Vous n'êtes pas membre de cette organisation")

    from app.companies.service import enrich_single_org
    updated = await enrich_single_org(org_id, db)
    return {"ok": True, "updated": updated}


@router.patch("/{org_id}", response_model=dict)
async def update_organization(
    org_id: str,
    body: OrgUpdateRequest,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Met à jour les champs modifiables d'une organisation (owner/admin)."""
    data = body.model_dump(exclude_none=True)
    return await service.update_organization(org_id, user_id, data, db)


@router.post("/{org_id}/logo", response_model=OrgLogoOut, status_code=201)
async def upload_logo(
    org_id: str,
    file: UploadFile = File(..., description="Logo PNG/JPG/WebP — max 5 MB"),
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> OrgLogoOut:
    """Uploade et traite le logo d'une organisation.
    Redimensionne automatiquement à 400×400 max, convertit en PNG, rejette si > 100 KB.
    Requiert le rôle owner ou admin.
    """
    result = await service.upload_logo(org_id, user_id, file, db)
    return OrgLogoOut(**result)


@router.get("/{org_id}/logo", response_model=OrgLogoOut)
async def get_logo(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> OrgLogoOut:
    """Retourne le logo d'une organisation (membres uniquement)."""
    result = await service.get_logo(org_id, user_id, db)
    return OrgLogoOut(**result)


@router.delete("/{org_id}/logo", response_model=dict)
async def delete_logo(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Supprime le logo d'une organisation (owner/admin uniquement)."""
    return await service.delete_logo(org_id, user_id, db)


@router.post("/{org_id}/join-requests", response_model=JoinRequestOut, status_code=201)
async def create_join_request(
    org_id: str,
    body: JoinRequestCreate,
    user_info: tuple[UUID, str] = Depends(get_current_user_info),
    db: AsyncSession = Depends(get_db),
) -> JoinRequestOut:
    """Soumet une demande de rattachement à l'organisation."""
    user_id, _ = user_info
    result = await service.create_join_request(user_id, org_id, body, db)
    return JoinRequestOut(**result)


@router.get("/{org_id}/join-requests", response_model=list[dict])
async def list_join_requests(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """Liste les demandes de rattachement en attente.
    Requiert le rôle owner ou la permission members:manage.
    """
    # Vérifier que l'utilisateur est owner ou a members:manage
    from sqlalchemy import text
    from fastapi import HTTPException
    from app.core.permissions import get_permissions

    membership = await db.execute(
        text("""
            SELECT role, custom_permissions
            FROM organization_memberships
            WHERE user_id = :uid AND organization_id = :oid
        """),
        {"uid": str(user_id), "oid": org_id},
    )
    m = membership.fetchone()
    if m is None:
        raise HTTPException(403, "Vous n'êtes pas membre de cette organisation")
    perms = get_permissions(m[0], m[1])
    if "members:manage" not in perms:
        raise HTTPException(403, "Permission insuffisante")

    return await service.list_join_requests(org_id, db)


@router.post("/{org_id}/join-requests/{req_id}/review")
async def review_join_request(
    org_id: str,
    req_id: str,
    body: JoinRequestReview,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Accepte ou refuse une demande de rattachement.
    Requiert le rôle owner ou la permission members:manage.
    """
    from sqlalchemy import text
    from fastapi import HTTPException
    from app.core.permissions import get_permissions

    membership = await db.execute(
        text("""
            SELECT role, custom_permissions
            FROM organization_memberships
            WHERE user_id = :uid AND organization_id = :oid
        """),
        {"uid": str(user_id), "oid": org_id},
    )
    m = membership.fetchone()
    if m is None:
        raise HTTPException(403, "Vous n'êtes pas membre de cette organisation")
    perms = get_permissions(m[0], m[1])
    if "members:manage" not in perms:
        raise HTTPException(403, "Permission insuffisante")

    return await service.review_join_request(
        user_id, org_id, req_id, body.action, body.role, body.custom_permissions, db
    )


# ── Configuration des modules ────────────────────────────────────────────────


@router.get("/{org_id}/modules", response_model=dict)
async def get_module_config(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Retourne la configuration des modules de l'organisation (membres uniquement)."""
    return await service.get_module_config(org_id, user_id, db)


@router.patch("/{org_id}/modules", response_model=dict)
async def update_module_config(
    org_id: str,
    body: dict,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Met à jour la configuration des modules (owner uniquement)."""
    return await service.update_module_config(org_id, user_id, body, db)


# ── Associés (shareholders) ──────────────────────────────────────────────────


@router.get("/{org_id}/shareholders", response_model=list[ShareholderOut])
async def list_shareholders(
    org_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> list[ShareholderOut]:
    """Liste les associés de l'organisation avec leurs représentants."""
    rows = await service.list_shareholders(org_id, user_id, db)
    return [ShareholderOut(**row) for row in rows]


@router.post("/{org_id}/shareholders", response_model=ShareholderOut, status_code=201)
async def create_shareholder(
    org_id: str,
    body: ShareholderCreate,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> ShareholderOut:
    """Crée un nouvel associé (owner/admin)."""
    data = body.model_dump(exclude_none=True)
    result = await service.create_shareholder(org_id, user_id, data, db)
    return ShareholderOut(**result)


@router.patch("/{org_id}/shareholders/{sh_id}", response_model=ShareholderOut)
async def update_shareholder(
    org_id: str,
    sh_id: str,
    body: ShareholderUpdate,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> ShareholderOut:
    """Met à jour un associé (owner/admin)."""
    data = body.model_dump(exclude_none=True)
    result = await service.update_shareholder(org_id, sh_id, user_id, data, db)
    return ShareholderOut(**result)


@router.delete("/{org_id}/shareholders/{sh_id}", response_model=dict)
async def delete_shareholder(
    org_id: str,
    sh_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Supprime un associé et ses représentants (owner/admin)."""
    return await service.delete_shareholder(org_id, sh_id, user_id, db)


@router.post(
    "/{org_id}/shareholders/{sh_id}/representatives",
    response_model=ShareholderRepresentativeOut,
    status_code=201,
)
async def add_representative(
    org_id: str,
    sh_id: str,
    body: ShareholderRepresentativeCreate,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> ShareholderRepresentativeOut:
    """Ajoute un représentant à un associé personne morale (owner/admin)."""
    data = body.model_dump(exclude_none=True)
    result = await service.add_representative(org_id, sh_id, user_id, data, db)
    return ShareholderRepresentativeOut(**result)


@router.patch(
    "/{org_id}/shareholders/{sh_id}/representatives/{rep_id}",
    response_model=ShareholderRepresentativeOut,
)
async def update_representative(
    org_id: str,
    sh_id: str,
    rep_id: str,
    body: ShareholderRepresentativeUpdate,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> ShareholderRepresentativeOut:
    """Met à jour un représentant (owner/admin)."""
    data = body.model_dump(exclude_none=True)
    result = await service.update_representative(org_id, sh_id, rep_id, user_id, data, db)
    return ShareholderRepresentativeOut(**result)


@router.delete(
    "/{org_id}/shareholders/{sh_id}/representatives/{rep_id}",
    response_model=dict,
)
async def delete_representative(
    org_id: str,
    sh_id: str,
    rep_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Supprime un représentant d'un associé (owner/admin)."""
    return await service.delete_representative(org_id, sh_id, rep_id, user_id, db)
