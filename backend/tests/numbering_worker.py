# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Processus de test : demande un numéro dans sa propre connexion (spec numerotation-verrou, CA2).

Lancé par test_numbering_concurrency.py :
    python -u -m tests.numbering_worker <quote|order> <holder|follower> <org_id>
Une ligne JSON par étape sur la sortie standard : pid, number, held (holder), committed, ou error.
Le holder garde sa transaction (donc ses verrous) ouverte jusqu'à lire `release` sur son entrée.
"""

import asyncio
import json
import os
import sys
import uuid
from datetime import date

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.services.executions import _next_number
from app.services.numbering import generate_number


def _emit(event: str, **data) -> None:
    print(json.dumps({"event": event, **data}), flush=True)


async def _number_and_insert(sequence: str, org_id: uuid.UUID, db: AsyncSession) -> None:
    if sequence == "quote":
        number = await generate_number("quote", org_id, db)
        _emit("number", number=number)
        await db.execute(
            text(
                "INSERT INTO quotes (id, organization_id, number, issue_date) "
                "VALUES (:id, :org_id, :number, :issue_date)"
            ),
            {"id": str(uuid.uuid4()), "org_id": str(org_id), "number": number, "issue_date": date.today()},
        )
    else:
        number = await _next_number(org_id, "order", db)
        _emit("number", number=number)
        await db.execute(
            text(
                "INSERT INTO execution_documents (organization_id, exec_type, number) "
                "VALUES (:org_id, 'order', :number)"
            ),
            {"org_id": str(org_id), "number": number},
        )


async def main(sequence: str, role: str, org_id: uuid.UUID) -> None:
    engine = create_async_engine(os.environ["DATABASE_URL"], poolclass=NullPool)
    try:
        async with AsyncSession(engine) as db:
            pid = (await db.execute(text("SELECT pg_backend_pid()"))).scalar_one()
            _emit("pid", pid=pid)
            await _number_and_insert(sequence, org_id, db)
            if role == "holder":
                _emit("held")
                await asyncio.to_thread(sys.stdin.readline)
            await db.commit()
            _emit("committed")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sequence_arg, role_arg, org_arg = sys.argv[1:4]
    try:
        asyncio.run(main(sequence_arg, role_arg, uuid.UUID(org_arg)))
    except Exception as exc:
        _emit("error", type=type(exc).__name__, message=str(exc))
        sys.exit(1)
