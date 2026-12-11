# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

"""Service de numérotation séquentielle sans trou.

Génère les numéros de documents (FA-YYYY-NNNN, DV-YYYY-NNNN, etc.)
de façon atomique avec advisory lock PostgreSQL.

Nomenclature :
  FA  — Facture
  DV  — Devis
  PF  — Proforma (brouillon facture)
  BC  — Bon de commande client
  AV  — Avoir
  BL  — Bon de livraison
  CT  — Contrat
  PJ  - Pièce jointe
  AT, SA - Attachement, situation (numérotés par services/executions.py)

Verrou : une séquence (organisation, préfixe, année) est numérotée une
transaction à la fois, tous processus confondus, par lock_sequence.
"""

import hashlib
import uuid
from datetime import date

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# Mapping type de document → préfixe + table + colonne number
_DOC_CONFIG: dict[str, dict] = {
    "invoice": {"prefix": "FA", "table": "invoices"},
    "proforma": {"prefix": "PF", "table": "invoices", "col": "proforma_number"},
    "credit_note": {"prefix": "AV", "table": "invoices"},
    "quote": {"prefix": "DV", "table": "quotes"},
    "contract": {"prefix": "CT", "table": "contracts", "col": "reference"},
    "purchase_order": {"prefix": "BC", "table": "client_purchase_orders"},
    "delivery_note": {"prefix": "BL", "table": "delivery_notes"},
    "attachment": {"prefix": "PJ", "table": "attachments", "col": "reference"},
}


def sequence_lock_key(
    organization_id: uuid.UUID | str, prefix: str, year: int
) -> tuple[int, int]:
    """Clé du verrou d'une séquence : deux entiers signés de 32 bits.

    Identique dans tout processus. Interdit : hash() de Python, tiré au hasard
    à chaque démarrage. La forme à deux clés occupe un espace de verrous
    distinct de la forme à une clé bigint (SETUP_LOCK_KEY de /setup).
    """
    canonical = str(uuid.UUID(str(organization_id)))
    digest = hashlib.sha256(
        f"kerpta-numbering:{canonical}:{prefix}:{year}".encode()
    ).digest()
    return (
        int.from_bytes(digest[0:4], "big", signed=True),
        int.from_bytes(digest[4:8], "big", signed=True),
    )


async def lock_sequence(
    db: AsyncSession, organization_id: uuid.UUID | str, prefix: str, year: int
) -> None:
    """Verrou transactionnel de la séquence, tenu jusqu'au commit ou rollback de db."""
    key1, key2 = sequence_lock_key(organization_id, prefix, year)
    await db.execute(
        text(
            "SELECT pg_advisory_xact_lock(CAST(:key1 AS integer), CAST(:key2 AS integer))"
        ),
        {"key1": key1, "key2": key2},
    )


async def generate_number(
    doc_type: str,
    organization_id: uuid.UUID,
    db: AsyncSession,
    year: int | None = None,
) -> str:
    """Génère le prochain numéro séquentiel pour un type de document.

    Utilise un advisory lock transactionnel (pg_advisory_xact_lock) pour
    garantir l'unicité sans trou, même en cas d'accès concurrent.

    Args:
        doc_type: Type de document (invoice, credit_note, quote, contract, etc.)
        organization_id: UUID de l'organisation
        db: Session BDD async
        year: Année fiscale (défaut : année courante)

    Returns:
        Numéro formaté (ex: FA-2026-0001)
    """
    cfg = _DOC_CONFIG.get(doc_type)
    if cfg is None:
        raise ValueError(f"Type de document inconnu : {doc_type}")

    prefix = cfg["prefix"]
    table = cfg["table"]
    col = cfg.get("col", "number")
    year = year or date.today().year
    pattern = f"{prefix}-{year}-%"

    await lock_sequence(db, organization_id, prefix, year)

    # Récupérer le dernier numéro séquentiel pour cette org + année
    result = await db.execute(
        text(f"""
            SELECT COALESCE(
                MAX(CAST(SUBSTRING({col} FROM '.{{4}}$') AS INTEGER)),
                0
            ) AS last_seq
            FROM {table}
            WHERE organization_id = :org_id
              AND {col} LIKE :pattern
        """),
        {"org_id": str(organization_id), "pattern": pattern},
    )
    row = result.fetchone()
    next_seq = (row[0] if row else 0) + 1

    return f"{prefix}-{year}-{next_seq:04d}"
