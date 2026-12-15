# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Capture des sorties d'aujourd'hui (docs/usine/facturx-tva-zero, tâche T0, CA2.1), temporaire.

Écrit au journal, pour chaque document de référence, son XML et son HTML neutralisés en base64
(lignes `FACTURX-REF <R1.xml>|...`, précédées de leur SHA-256), puis le rapport du validateur sur le
XML de R1, R2, R3 et sur le PDF complet de R1. N'échoue que si le jar, Java ou le XML embarqué manquent.
Retiré par T1, qui compare à ces fichiers."""

import base64
import hashlib

import pytest

from tests.facturx_support import REFERENCES, build_reference, facturx_org, neutralize, produce, validate_facturx  # noqa: F401 (fixture)


def _write_reference(name: str, content: bytes) -> None:
    print(f"FACTURX-REF <{name}> sha256={hashlib.sha256(content).hexdigest()}")
    encoded = base64.b64encode(content).decode("ascii")
    for start in range(0, len(encoded), 76):
        print(f"FACTURX-REF <{name}>|{encoded[start:start + 76]}")


def _write_report(name: str, document: bytes, tmp_path, suffix: str = ".xml") -> None:
    report = validate_facturx(document, tmp_path, suffix=suffix)
    print(f"FACTURX-VALIDATION <{name}> valid={report.valid} rules={','.join(report.rules) or '-'}")
    for line in report.raw.splitlines():
        print(f"FACTURX-RAPPORT <{name}>|{line}")


@pytest.mark.asyncio
@pytest.mark.parametrize("name", REFERENCES)
async def test_capture_des_references(main_client, db, facturx_org, monkeypatch, capsys, tmp_path, name):
    url, doc_id = await build_reference(main_client, db, facturx_org, name)
    html, xml, pdf = await produce(main_client, facturx_org, url, doc_id, monkeypatch)

    with capsys.disabled():
        print()
        _write_reference(f"{name}.xml", neutralize(xml))
        _write_reference(f"{name}.html", neutralize(html))
        if name in ("R1", "R2", "R3"):
            _write_report(f"{name}.xml", xml, tmp_path)
        if name == "R1":
            _write_report("R1.pdf", pdf, tmp_path, suffix=".pdf")
