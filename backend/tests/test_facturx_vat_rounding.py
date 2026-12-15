# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Garde CA0 de docs/usine/remise-situations/spec.md : TVA d'un taux égale à la somme des TVA de ses
lignes, différente d'un centime de arrondi(base x taux), passée au validateur EN 16931 (BR-CO-17)."""

from decimal import Decimal

import pytest

from tests.facturx_support import INVOICES, assert_valid, facturx_org, produce, read_document  # noqa: F401 (fixture)
from tests.global_discount_support import call, rows

D = Decimal


@pytest.mark.asyncio
async def test_ecart_d_un_centime_de_tva_par_taux_accepte_par_le_validateur(main_client, db, facturx_org, tmp_path, monkeypatch):
    line = {"quantity": "1", "unit_price": "10.03", "vat_rate": "20", "discount_percent": "0"}
    body = {
        "client_id": facturx_org["client_id"],
        "issue_date": "2026-12-12",
        "due_date": "2027-01-11",
        "lines": [{"position": i, "description": f"Ligne {i + 1}", **line} for i in range(2)],
    }
    invoice_id = (await call(main_client, facturx_org, "POST", INVOICES, body, 201))["id"]
    await call(main_client, facturx_org, "POST", f"{INVOICES}/{invoice_id}/validate")

    _, xml, _ = await produce(main_client, facturx_org, INVOICES, invoice_id, monkeypatch)

    # TVA de ligne 2,01 + 2,01 = 4,02 ; arrondi(20,06 x 20 %) = 4,01 : l'écart que BR-CO-17 pourrait refuser
    stored = await rows(db, "SELECT subtotal_ht, total_vat FROM invoices WHERE id = :id", {"id": invoice_id})
    assert stored == [(D("20.06"), D("4.02"))]
    assert [(rate, base, vat) for rate, base, vat, *_ in read_document(xml)["taxes"]] == [(D("20"), D("20.06"), D("4.02"))]
    assert_valid(xml, tmp_path)
