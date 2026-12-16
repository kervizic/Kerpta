# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Actualisation des informations légales d'une organisation (spec 19, section 15, S2-CA1 à S2-CA3).

`enrich_single_org` interroge toujours la source, sans lire le cache de 24 h, n'écrit aucun champ
manuel, et ne change rien si data.gouv reste injoignable. Les appels réseau à data.gouv et à
l'INPI passent par un transport httpx simulé ; aucune attente réelle entre les tentatives.
"""

import json
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text

from app.companies import inpi as inpi_module
from app.companies import service
from app.companies.service import enrich_single_org

SIREN = "552100554"
OLD_ADDRESS = {"voie": "1 rue Ancienne", "complement": None, "code_postal": "29000", "commune": "Quimper", "pays": "France"}
OLD_ENRICHED_AT = datetime(2026, 1, 1, tzinfo=timezone.utc)


def _datagouv_item(name: str) -> dict:
    return {
        "siren": SIREN,
        "nom_raison_sociale": name,
        "etat_administratif": "A",
        "nature_juridique": "5710",
        "activite_principale": "62.01Z",
        "nombre_etablissements_ouverts": 1,
        "siege": {
            "siret": SIREN + "00013",
            "etat_administratif": "A",
            "numero_voie": "8",
            "type_voie": "RUE",
            "libelle_voie": "NOUVELLE",
            "code_postal": "35000",
            "libelle_commune": "RENNES",
        },
        "matching_etablissements": [],
    }


class FakeNetwork:
    """Transport httpx simulé : data.gouv rend `name` (ou une erreur réseau), l'INPI un capital."""

    def __init__(self, name: str = "Nom B", datagouv_down: bool = False) -> None:
        self.name = name
        self.datagouv_down = datagouv_down
        self.requests: list[httpx.Request] = []
        self.sleeps: list[float] = []

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.host == "recherche-entreprises.api.gouv.fr":
            if self.datagouv_down:
                raise httpx.ConnectError("réseau coupé", request=request)
            return httpx.Response(200, json={"results": [_datagouv_item(self.name)]})
        if request.url.path.endswith("/sso/login"):
            return httpx.Response(200, json={"token": "jeton-inpi"})
        if request.url.path.endswith(f"/companies/{SIREN}"):
            description = {"montantCapital": 5000, "objet": "Objet INPI"}
            return httpx.Response(
                200, json={"formality": {"content": {"personneMorale": {"identite": {"description": description}}}}}
            )
        raise AssertionError(f"appel réseau inattendu : {request.url}")

    def datagouv_queries(self) -> list[str]:
        return [r.url.params["q"] for r in self.requests if r.url.host == "recherche-entreprises.api.gouv.fr"]

    def inpi_calls(self) -> list[httpx.Request]:
        return [r for r in self.requests if r.url.path.endswith(f"/companies/{SIREN}")]


@pytest.fixture
def network(monkeypatch) -> FakeNetwork:
    fake = FakeNetwork()
    real_client = httpx.AsyncClient

    def client_factory(*args, **kwargs):
        return real_client(*args, transport=httpx.MockTransport(fake.handle), **kwargs)

    async def no_wait(delay: float) -> None:
        fake.sleeps.append(delay)

    monkeypatch.setattr(httpx, "AsyncClient", client_factory)
    monkeypatch.setattr(service, "asyncio", SimpleNamespace(sleep=no_wait))
    monkeypatch.setattr(inpi_module, "asyncio", SimpleNamespace(sleep=no_wait))
    monkeypatch.setitem(inpi_module._token_cache, "token", "")
    monkeypatch.setitem(inpi_module._token_cache, "expires_at", 0.0)
    return fake


async def _insert_org(db, manual_fields: list[str]) -> str:
    org_id = str(uuid4())
    await db.execute(
        text("""
            INSERT INTO organizations (id, name, siren, address, capital, ape_code, manual_fields, last_enriched_at)
            VALUES (:id, 'Nom manuel', :siren, CAST(:address AS jsonb), 1000, '00.00Z',
                    CAST(:manual AS jsonb), :enriched_at)
        """),
        {
            "id": org_id,
            "siren": SIREN,
            "address": json.dumps(OLD_ADDRESS),
            "manual": json.dumps(manual_fields),
            "enriched_at": OLD_ENRICHED_AT,
        },
    )
    # Ligne de cache fraîche (synchronisée il y a une heure) avec une autre dénomination
    await db.execute(
        text("""
            INSERT INTO companies (siren, denomination, status, last_synced_at)
            VALUES (:siren, 'Nom A', 'active', now() - interval '1 hour')
        """),
        {"siren": SIREN},
    )
    await db.commit()
    return org_id


async def _org(db, org_id: str) -> dict:
    row = await db.execute(
        text("""
            SELECT name, address, capital, ape_code, objet_social, last_enriched_at
            FROM organizations WHERE id = :id
        """),
        {"id": org_id},
    )
    return dict(row.mappings().one())


async def _db_now(db) -> datetime:
    value = (await db.execute(text("SELECT clock_timestamp()"))).scalar_one()
    await db.commit()
    return value


@pytest.mark.asyncio
async def test_actualiser_interroge_la_source_malgre_un_cache_frais(db, network):
    org_id = await _insert_org(db, manual_fields=[])
    started = await _db_now(db)

    await enrich_single_org(org_id, db)

    assert network.datagouv_queries() == [SIREN]
    org = await _org(db, org_id)
    assert org["name"] == "Nom B"
    assert org["last_enriched_at"] > started
    cached = (await db.execute(text("SELECT denomination FROM companies WHERE siren = :s"), {"s": SIREN})).scalar_one()
    assert cached == "Nom B"


@pytest.mark.asyncio
async def test_actualiser_ne_touche_pas_aux_champs_manuels(db, network, monkeypatch):
    async def inpi_credentials(_db):
        return "identifiant", "secret"

    monkeypatch.setattr(inpi_module, "_get_inpi_credentials", inpi_credentials)
    org_id = await _insert_org(db, manual_fields=["name", "address", "capital"])
    started = await _db_now(db)

    await enrich_single_org(org_id, db)

    assert network.datagouv_queries() == [SIREN]
    assert len(network.inpi_calls()) == 1
    org = await _org(db, org_id)
    assert org["name"] == "Nom manuel"
    assert org["address"] == OLD_ADDRESS
    assert org["capital"] == Decimal("1000.00")
    assert org["ape_code"] == "62.01Z"
    assert org["objet_social"] == "Objet INPI"
    assert org["last_enriched_at"] > started


@pytest.mark.asyncio
async def test_source_injoignable_ne_change_rien(db, network):
    network.datagouv_down = True
    org_id = await _insert_org(db, manual_fields=[])
    before = await _org(db, org_id)

    with pytest.raises(httpx.RequestError):
        await enrich_single_org(org_id, db)
    await db.rollback()

    assert network.datagouv_queries() == [SIREN, SIREN, SIREN]
    assert network.sleeps == [1.0, 2.0]
    after = await _org(db, org_id)
    assert after == before
    assert after["last_enriched_at"] == OLD_ENRICHED_AT
