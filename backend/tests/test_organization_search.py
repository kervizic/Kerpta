# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Recherche d'organisations de « Rejoindre une structure » (spec recherche-organisations, CA2 et CA3.1).

Un compte connecté sans aucune appartenance ne trouve une structure que par son SIREN ou son
SIRET exact, et n'obtient que l'identifiant, le nom et le SIREN.
"""

from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import text

from tests.conftest import auth_header

SHARED_SIREN = "362521879"
CROWDED_SIREN = "444555666"
SEARCH = "/api/v1/organizations/search"


async def _insert_org(db, name: str, siren: str | None, siret: str | None = None) -> str:
    org_id = str(uuid4())
    await db.execute(
        text("INSERT INTO organizations (id, name, siren, siret) VALUES (:id, :name, :siren, :siret)"),
        {"id": org_id, "name": name, "siren": siren, "siret": siret},
    )
    return org_id


@pytest_asyncio.fixture
async def orgs(db) -> dict[str, str]:
    """X1 et X2 partagent un SIREN, O a le sien, Z n'en a pas ; 11 structures sur un autre SIREN."""
    ids = {
        "X1": await _insert_org(db, "Lebrun Plomberie", SHARED_SIREN, SHARED_SIREN + "00034"),
        "X2": await _insert_org(db, "Lebrun Chauffage", SHARED_SIREN),
        "O": await _insert_org(db, "Atelier Morvan", "552100554", "55210055400013"),
        "Z": await _insert_org(db, "Zephyr Conseil", None),
    }
    for index in range(11):
        ids[f"C{index}"] = await _insert_org(db, f"Cabinet Durand {index}", CROWDED_SIREN)
    await db.commit()
    return ids


@pytest.fixture
def stranger() -> dict[str, str]:
    """Compte connecté sans aucune appartenance."""
    return auth_header(uuid4(), "inconnu@example.test")


def _assert_no_org_data(response, orgs: dict[str, str]) -> None:
    for org_id in orgs.values():
        assert org_id not in response.text
    for fragment in ("Lebrun", "Morvan", "Zephyr", "Durand", "org_"):
        assert fragment not in response.text


def _assert_shared_siren_result(response, orgs: dict[str, str]) -> None:
    assert response.status_code == 200
    body = response.json()
    assert {item["org_id"] for item in body} == {orgs["X1"], orgs["X2"]}
    for item in body:
        assert set(item) == {"org_id", "org_name", "org_siren"}


@pytest.mark.asyncio
@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": "   "}])
async def test_recherche_sans_saisie_refusee(client, orgs, stranger, params):
    response = await client.get(SEARCH, params=params, headers=stranger)
    assert response.status_code == 422
    _assert_no_org_data(response, orgs)


@pytest.mark.asyncio
@pytest.mark.parametrize("q", ["Leb", "%%", "__", "a%"])
async def test_recherche_par_nom_ou_joker_refusee(client, orgs, stranger, q):
    response = await client.get(SEARCH, params={"q": q}, headers=stranger)
    assert response.status_code == 422
    _assert_no_org_data(response, orgs)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "q",
    [
        "1",
        "12",
        "36252187",
        "3625218790",
        "3625218790003",
        "362521879000345",
        "3625218790003456789",
        "36252187A",
        "362-521-879",
    ],
)
async def test_recherche_hors_siren_ou_siret_refusee(client, orgs, stranger, q):
    response = await client.get(SEARCH, params={"q": q}, headers=stranger)
    assert response.status_code == 422
    _assert_no_org_data(response, orgs)


@pytest.mark.asyncio
async def test_recherche_siren_inconnu_liste_vide(client, orgs, stranger):
    response = await client.get(SEARCH, params={"q": "999999999"}, headers=stranger)
    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.asyncio
async def test_recherche_siren_partage_rend_ces_deux_structures_et_trois_champs(
    client, orgs, stranger
):
    response = await client.get(SEARCH, params={"q": SHARED_SIREN}, headers=stranger)
    _assert_shared_siren_result(response, orgs)


@pytest.mark.asyncio
@pytest.mark.parametrize("q", [SHARED_SIREN + "00099", "362 521 879"])
async def test_recherche_siret_ou_siren_avec_espaces_meme_reponse(client, orgs, stranger, q):
    response = await client.get(SEARCH, params={"q": q}, headers=stranger)
    _assert_shared_siren_result(response, orgs)


@pytest.mark.asyncio
async def test_structure_sans_siren_jamais_trouvee(client, orgs, stranger):
    queries = [
        "",
        "   ",
        "Zep",
        "%%",
        "__",
        "a%",
        "999999999",
        SHARED_SIREN,
        SHARED_SIREN + "00099",
        "362 521 879",
        CROWDED_SIREN,
    ]
    for q in queries:
        response = await client.get(SEARCH, params={"q": q}, headers=stranger)
        assert orgs["Z"] not in response.text, f"q={q!r}"


@pytest.mark.asyncio
async def test_recherche_plafonnee_a_dix_resultats(client, orgs, stranger):
    response = await client.get(SEARCH, params={"q": CROWDED_SIREN}, headers=stranger)
    assert response.status_code == 200
    assert len(response.json()) == 10


@pytest.mark.asyncio
async def test_rejoindre_une_structure_de_bout_en_bout(client, db, orgs):
    user_id = uuid4()
    headers = auth_header(user_id, "candidat@example.test")

    search = await client.get(SEARCH, params={"q": SHARED_SIREN}, headers=headers)
    assert search.status_code == 200
    org_id = next(item["org_id"] for item in search.json() if item["org_name"] == "Lebrun Plomberie")

    response = await client.post(
        f"/api/v1/organizations/{org_id}/join-requests",
        json={"message": "Je suis le nouveau comptable."},
        headers=headers,
    )
    assert response.status_code == 201

    rows = (
        await db.execute(
            text(
                "SELECT organization_id::text, status, message FROM organization_join_requests "
                "WHERE user_id = :uid"
            ),
            {"uid": str(user_id)},
        )
    ).all()
    assert [tuple(row) for row in rows] == [(org_id, "pending", "Je suis le nouveau comptable.")]
