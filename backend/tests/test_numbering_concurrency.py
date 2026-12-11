# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Numérotation entre deux processus du système (spec numerotation-verrou, CA2.1, CA2.2, CA2.4).

A (PYTHONHASHSEED=1) prend un numéro et garde sa transaction ouverte ; B (PYTHONHASHSEED=2) ne
démarre qu'ensuite. B doit attendre le verrou de numérotation de A, puis recevoir le numéro suivant.
Organisation et graines fixes : le résultat ne dépend pas du hasard.
"""

import asyncio
import contextlib
import json
import os
import sys
import time
from datetime import date

import pytest
from sqlalchemy import text

from app.core.config import settings
from tests.conftest import BACKEND_DIR

ORG_ID = "6f1c2a4e-8d3b-4c7a-9e15-2b0d4f6a8c31"
SEQUENCES = {"quote": ("DV", "quotes"), "order": ("BC", "execution_documents")}
HELD_TIMEOUT = 30
WAIT_TIMEOUT = 10
EXIT_TIMEOUT = 30


async def _start(sequence: str, role: str, hash_seed: str) -> asyncio.subprocess.Process:
    return await asyncio.create_subprocess_exec(
        sys.executable, "-u", "-m", "tests.numbering_worker", sequence, role, ORG_ID,
        cwd=BACKEND_DIR,
        env={
            **os.environ,
            "DATABASE_URL": settings.DATABASE_URL,
            "APP_ENV": settings.APP_ENV,
            "PYTHONHASHSEED": hash_seed,
        },
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )


async def _read_until(proc: asyncio.subprocess.Process, event: str, lines: list[str]) -> dict:
    """Lit la sortie de proc jusqu'à l'événement attendu ; échoue sur erreur, fin ou délai."""
    deadline = time.monotonic() + HELD_TIMEOUT
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise AssertionError(f"pas d'événement {event!r} en {HELD_TIMEOUT} s : {lines}")
        raw = await asyncio.wait_for(proc.stdout.readline(), remaining)
        if not raw:
            raise AssertionError(f"processus terminé avant {event!r} : {lines}")
        line = raw.decode().rstrip()
        lines.append(line)
        try:
            message = json.loads(line)
        except ValueError:
            continue
        if message.get("event") == event:
            return message
        if message.get("event") == "error":
            raise AssertionError(f"erreur avant {event!r} : {lines}")


async def _finish(proc: asyncio.subprocess.Process, lines: list[str]) -> int:
    """Attend la fin de proc (tué après le délai) et ajoute le reste de sa sortie à lines."""
    try:
        output, _ = await asyncio.wait_for(proc.communicate(), EXIT_TIMEOUT)
    except asyncio.TimeoutError:
        proc.kill()
        output, _ = await proc.communicate()
        lines.append("<tué après le délai>")
    lines.extend(output.decode().splitlines())
    return proc.returncode


def _events(lines: list[str]) -> list[dict]:
    events = []
    for line in lines:
        try:
            events.append(json.loads(line))
        except ValueError:
            pass
    return events


def _numbers(lines: list[str]) -> list[str]:
    return [e["number"] for e in _events(lines) if e.get("event") == "number"]


async def _waits_on_advisory_lock(db, pid: int) -> bool:
    deadline = time.monotonic() + WAIT_TIMEOUT
    while time.monotonic() < deadline:
        waiting = (
            await db.execute(
                text(
                    "SELECT 1 FROM pg_locks "
                    "WHERE pid = :pid AND locktype = 'advisory' AND NOT granted"
                ),
                {"pid": pid},
            )
        ).first()
        await db.rollback()
        if waiting:
            return True
        await asyncio.sleep(0.1)
    return False


@pytest.mark.asyncio
@pytest.mark.parametrize("sequence", ["quote", "order"])
async def test_numerotation_entre_deux_processus_attend_et_suit(db, sequence):
    prefix, table = SEQUENCES[sequence]
    await db.execute(
        text("INSERT INTO organizations (id, name) VALUES (:id, 'Numérotation concurrente')"),
        {"id": ORG_ID},
    )
    await db.commit()
    year = date.today().year

    holder_lines: list[str] = []
    follower_lines: list[str] = []
    holder = await _start(sequence, "holder", "1")
    follower = None
    try:
        await _read_until(holder, "held", holder_lines)
        follower = await _start(sequence, "follower", "2")
        follower_pid = (await _read_until(follower, "pid", follower_lines))["pid"]
        follower_waited = await _waits_on_advisory_lock(db, follower_pid)
    finally:
        # A peut être déjà sorti sur une erreur : son entrée est alors fermée.
        with contextlib.suppress(BrokenPipeError, ConnectionResetError):
            holder.stdin.write(b"release\n")
            await holder.stdin.drain()
        holder_code = await _finish(holder, holder_lines)
        follower_code = await _finish(follower, follower_lines) if follower else None

    report = f"A (holder) : {holder_lines}\nB (follower) : {follower_lines}"
    assert follower_waited, (
        f"B n'a pas attendu le verrou de numérotation de A "
        f"(numéros A={_numbers(holder_lines)}, B={_numbers(follower_lines)})\n{report}"
    )
    assert holder_code == 0 and follower_code == 0, report
    assert _numbers(holder_lines) == [f"{prefix}-{year}-0001"], report
    assert _numbers(follower_lines) == [f"{prefix}-{year}-0002"], report
    stored = (
        await db.execute(
            text(f"SELECT number FROM {table} WHERE organization_id = :org ORDER BY number"),
            {"org": ORG_ID},
        )
    ).scalars().all()
    await db.rollback()
    assert stored == [f"{prefix}-{year}-0001", f"{prefix}-{year}-0002"], report
