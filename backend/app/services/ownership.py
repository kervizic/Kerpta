# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Appartenance a la societe des identifiants recus d'une requete (regle I1 de isolation-situations,
F1 de isolation-factures). N'importe aucun service."""

import uuid

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# Table d'une societe -> message d'un identifiant absent
NOT_FOUND = {
    "clients": "Client introuvable",
    "quotes": "Devis introuvable",
    "contracts": "Contrat introuvable",
    "billing_profiles": "Profil introuvable",
    "products": "Article introuvable",
    "execution_documents": "Document d'execution introuvable",
    "bank_accounts": "Compte bancaire introuvable",
}


async def assert_owned(org_id: uuid.UUID, db: AsyncSession, *refs: tuple[str, str | None]) -> None:
    """HTTPException(404, NOT_FOUND[table]) au premier identifiant renseigne de `refs` (dans leur ordre) qui
    n'est pas une ligne de la societe dans `table` : autre societe ou inexistant, meme reponse. Identifiant
    vide ignore. N'ecrit rien. Une requete par table."""
    wanted: dict[str, list[str]] = {}
    for table, ref in refs:
        if ref:
            wanted.setdefault(table, []).append(ref)
    owned: set[tuple[str, str]] = set()
    for table, ids in wanted.items():
        result = await db.execute(
            text(f"SELECT id::text FROM {table} WHERE organization_id = :org_id AND id = ANY(:ids)"),
            {"org_id": str(org_id), "ids": ids},
        )
        owned |= {(table, row[0]) for row in result.fetchall()}
    for table, ref in refs:
        if ref and (table, str(uuid.UUID(ref))) not in owned:
            raise HTTPException(404, NOT_FOUND[table])
