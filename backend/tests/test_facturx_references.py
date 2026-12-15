# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Documents d'aujourd'hui inchangés (docs/usine/facturx-tva-zero/spec.md, CA2.3, CA2.4, CA5.4, CA7.1).

Le XML et le HTML produits par le vrai chemin HTTP sont comparés octet pour octet, après la
neutralisation nommée par le plan, aux fichiers capturés par T0 dans `facturx_references/`."""

from pathlib import Path

import pytest
from sqlalchemy import text

from tests.facturx_support import (  # noqa: F401 (fixture)
    R1_LINES,
    REFERENCES,
    _validated,
    assert_valid,
    build_reference,
    facturx_org,
    frozen_exemption,
    get_invoice,
    neutralize,
    produce,
)

REFERENCE_DIR = Path(__file__).resolve().parent / "facturx_references"


def _reference(name: str) -> tuple[bytes, bytes]:
    return (REFERENCE_DIR / f"{name}.html").read_bytes(), (REFERENCE_DIR / f"{name}.xml").read_bytes()


async def _neutralized(main_client, org: dict, url: str, doc_id: str, monkeypatch) -> tuple[bytes, bytes]:
    html, xml, _ = await produce(main_client, org, url, doc_id, monkeypatch)
    return neutralize(html), neutralize(xml)


# ── CA2.3 : octet pour octet ────────────────────────────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("name", REFERENCES)
async def test_reference_identique(main_client, db, facturx_org, monkeypatch, name):
    url, doc_id = await build_reference(main_client, db, facturx_org, name)

    produced = await _neutralized(main_client, facturx_org, url, doc_id, monkeypatch)

    assert produced == _reference(name)


# ── CA2.4 : R1, R2, R3 acceptés par le validateur ───────────────────────────


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["R1", "R2", "R3"])
async def test_reference_acceptee_par_le_validateur(main_client, db, facturx_org, monkeypatch, tmp_path, name):
    url, doc_id = await build_reference(main_client, db, facturx_org, name)
    _, xml, _ = await produce(main_client, facturx_org, url, doc_id, monkeypatch)

    assert_valid(xml, tmp_path)


# ── CA5.4 : motif envoyé sans ligne à 0 %, ni figé ni imprimé ───────────────


@pytest.mark.asyncio
async def test_motif_sans_ligne_a_zero_non_fige(main_client, db, facturx_org, monkeypatch):
    invoice_id = await _validated(main_client, facturx_org, R1_LINES, vat_exemption_reason="reverse_charge")

    frozen = frozen_exemption(await get_invoice(main_client, facturx_org, invoice_id))
    produced = await _neutralized(main_client, facturx_org, "/api/v1/invoices", invoice_id, monkeypatch)

    assert (frozen, produced) == ((None, None), _reference("R1"))


# ── CA7.1 : facture ancienne régénérée à l'identique, rien d'écrit ──────────

CHANGED_BY_PDF_STORAGE = {"pdf_url", "updated_at"}


async def _stored(db, invoice_id: str) -> tuple[dict, list[dict]]:
    """Toutes les colonnes de la facture (sauf celles du stockage du PDF) et de ses lignes."""
    invoice = (await db.execute(text("SELECT * FROM invoices WHERE id = :id"), {"id": invoice_id})).mappings().one()
    lines = (
        await db.execute(text("SELECT * FROM invoice_lines WHERE invoice_id = :id ORDER BY position"), {"id": invoice_id})
    ).mappings().all()
    await db.commit()
    return {k: v for k, v in invoice.items() if k not in CHANGED_BY_PDF_STORAGE}, [dict(line) for line in lines]


@pytest.mark.asyncio
async def test_facture_ancienne_regeneree_a_l_identique(main_client, db, facturx_org, monkeypatch):
    url, invoice_id = await build_reference(main_client, db, facturx_org, "R6")
    before = await _stored(db, invoice_id)

    produced = await _neutralized(main_client, facturx_org, url, invoice_id, monkeypatch)

    assert (produced, await _stored(db, invoice_id)) == (_reference("R6"), before)
