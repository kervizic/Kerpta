# Plan - Recherche d'organisations réduite au strict nécessaire de « Rejoindre une structure »

Architecte, 2026-12-11, d'après `spec.md` (statut : prête) et la lecture du code sur
`recherche-organisations` (`5f42ebb`). Rien n'a été exécuté : tout ce qui suit sur le comportement
de la base jetable est déduit de la lecture et sera prouvé par la première exécution de T1.

## Approche retenue

1. **Recherche** : la règle de saisie vit dans le service (`siren_from_search_query`, 422 sinon) ;
   la requête devient une égalité stricte sur `siren`, sans `LIKE`, et ne sélectionne que
   `org_id`, `org_name`, `org_siren`. Le schéma de réponse perd `org_siret`.
2. **Routes IA** : `categorize`, `chat`, `generate` et `status` prennent
   `ctx: OrgContext = Depends(get_org_context)`, la dépendance déjà utilisée par toutes les routes
   métier. `core/dependencies.py` n'est pas modifié.
3. **Frontend** : une fonction pure `orgSearchQuery` dans `lib/onboarding.ts` (même règle que le
   serveur), dont dépendent `JoinStep` et l'aperçu du kit.
4. **Base de test** : schéma créé par les **vraies migrations Alembic** sur la base jetable,
   rejouées `0001`, puis `stamp 0005`, puis `head` (voir plus bas). Les requêtes passent par
   la vraie dépendance `get_db` et une petite application FastAPI de test qui monte les deux
   routeurs réels. Les jetons sont de vrais JWT HS256 signés avec `SUPABASE_JWT_SECRET`.
5. Pourquoi : c'est le plus petit changement qui satisfait D1 à D7, et il réutilise ce qui
   existe déjà (`get_org_context`, `compact`, migrations). Aucun fichier de zone critique n'est
   touché, aucune dépendance n'est ajoutée et le workflow n'est pas modifié.

### Base de test : quatre approches comparées

| Approche | Ce qu'elle donne | Ce qui l'écarte ou la retient |
|---|---|---|
| A. `alembic upgrade head` sur base neuve | Le schéma de production, sans effort | **Ne peut pas passer.** `0001` (« consolidé ») contient déjà ce qu'ajoutent `0002` à `0005` : `organizations.capital_variable`, `objet_social`, `date_cloture_exercice`, `date_immatriculation_rcs` (0002), `last_enriched_at` (0003), tables `shareholders` et `shareholder_representatives` (0004), `clients.billing_profile_id` (0005). `0002` échouera sur une colonne en double. Réparer la chaîne, c'est modifier des migrations historiques : hors sujet (voir les décisions du propriétaire) |
| **B. Rejouer : `upgrade 0001`, `stamp 0005`, `upgrade head`** (retenue) | Le schéma produit par les migrations du dépôt, **non modifiées**, sans sauter de contenu réel : 0002 à 0005 ne contiennent que ce que 0001 a déjà absorbé (relevé automatique des `create_table` / `add_column` / index de 0002 à 0030 contre 0001 : aucun autre doublon ; 0009 et 0010 sont en `IF NOT EXISTS`). Les migrations futures sont prises sans rien toucher | Coût : une ligne de connaissance (« 0002-0005 sont absorbées par 0001 ») dans la fixture, commentée. Le `stamp` reste juste même le jour où la chaîne sera réparée. Risque : un autre écart invisible à la lecture apparaît à l'exécution (voir Risques) |
| C. `Base.metadata.create_all` des modèles | Rapide | **Les modèles sont en retard sur les migrations** : `Organization` n'a pas `module_ai_enabled` (0015), `PlatformConfig` n'a ni `ai_paddlex_url` ni `ai_extraction_prompt` (0016, 0020). `_require_ai_enabled`, `get_status` et `_get_ai_config` échoueraient (500), si bien que le rouge de CA2.9 viendrait d'une colonne manquante et pas du défaut |
| D. DDL écrite à la main pour les 9 tables utiles | Rapide, maîtrisé | Ce n'est pas le « schéma réel de l'application » exigé par la spec, et il divergera sans que rien ne le signale |
| E. Copie du schéma de production (`pg_dump --schema-only`) | Le schéma exact | Il faut lire le serveur (pas autorisé dans ce sujet) et régénérer la copie à chaque migration |

Écarté aussi : importer `app.main`. Ce fichier importe tous les routeurs, donc `services/pdf.py`
(WeasyPrint, bibliothèques système absentes du job), ainsi que le middleware de setup et le
`lifespan` qui lance Alembic. L'import de toute l'application est déjà au tableau. L'application
de test monte les deux routeurs réels (`organizations_router`, `ai_router`), sans aucune
dépendance remplacée.

## Approche écartée (fonctionnalité)

- **Garder la recherche par nom en échappant `%` et `_`, avec un minimum de 3 caractères** :
  l'énumération reste possible par sous-chaînes, et la spec (D1) supprime la recherche par nom.
- **Valider `q` par un type `Annotated[..., AfterValidator]` dans `Query`** : rien de tel
  n'existe dans le dépôt, et la prise en charge des validateurs Pydantic dans les paramètres de
  requête n'est pas garantie en FastAPI 0.115.6 (aucun essai local possible). Le service lève
  déjà des `HTTPException` partout : on suit cette convention.
- **Routes IA : un contrôle d'appartenance écrit à la main dans `ai.py` ou dans
  `_require_ai_enabled`** : ce serait une copie de `get_org_context`. Et `status` n'appelle pas
  `_require_ai_enabled`.

## Contrats

### Backend - `GET /api/v1/organizations/search?q=`

`backend/app/organizations/service.py` :
```python
def siren_from_search_query(q: str) -> str:
    """Saisie de « Rejoindre une structure » -> SIREN recherché.
    Retire tout blanc (\s), exige exactement 9 ou 14 chiffres ASCII ([0-9], pas \d qui
    accepte les chiffres Unicode), rend les 9 premiers.
    Sinon HTTPException(422, "Saisissez un SIREN (9 chiffres) ou un SIRET (14 chiffres)")."""

async def search_organizations(q: str, db: AsyncSession) -> list[dict]:
    # siren = siren_from_search_query(q)
    # SELECT id::text AS org_id, name AS org_name, siren AS org_siren
    # FROM organizations WHERE siren = :siren ORDER BY name, id LIMIT 10
```
- Route : `q: str = Query(..., description="SIREN (9 chiffres) ou SIRET (14 chiffres), espaces ignorés")`,
  sans `min_length`. Un `q` absent donne 422 (FastAPI) ; un `q` vide, fait de blancs ou invalide
  donne 422 (service). Le docstring du module est mis à jour.
- `schemas.py` : `class OrgSearchResult(BaseModel): org_id: str; org_name: str; org_siren: str`
  (`org_siret` retiré, `org_siren` non nul puisqu'il est égal à la saisie).
- Réponse : `[{org_id, org_name, org_siren}]`, au plus 10. Pas de `LIKE`, aucune jointure.
  Seul le SIREN de la requête filtre : pas d'`organization_id`, puisque la route sert justement
  à trouver une organisation dont on n'est pas membre (spec, D6).

### Backend - routes IA (`backend/app/api/routes/ai.py`)

- `categorize`, `chat`, `generate` et `status` : `x_organization_id` (Header) et
  `user_id`/`_user_id` sont remplacés par `ctx: OrgContext = Depends(get_org_context)`, puis
  `ctx.org_id` et `ctx.user_id`. Pour un non-membre : 403 « Vous n'êtes pas membre de cette
  organisation », renvoyé **avant** toute lecture ou écriture (pas de `_require_ai_enabled`,
  aucune ligne dans `ai_usage_logs`, aucun appel au modèle).
- Écart assumé : un en-tête qui n'est pas un UUID donne désormais 400 (comme toutes les routes
  métier) au lieu de 422. Aucun écran n'appelle ces quatre routes.
- `ocr`, `ocr-vlm` et `extract-document` ne changent pas (déjà protégées par
  `require_permission`).

### Frontend

`frontend/src/lib/onboarding.ts` :
```ts
/** Saisie de « Rejoindre une structure » : SIREN (9) ou SIRET (14) chiffres, blancs retirés ; sinon null. */
export function orgSearchQuery(input: string): string | null   // compact(input), puis /^(\d{9}|\d{14})$/

/** Resultat de GET /organizations/search. */
export interface OrgSearchResult { org_id: string; org_name: string; org_siren: string }
```
- `ORG_SEARCH_MIN` est supprimé. `useOrganizationSearch` ne change pas : il reçoit la saisie déjà
  normalisée.
- `JoinStep` : `const searchQuery = orgSearchQuery(query)`, `canSearch = searchQuery !== null`,
  `search.mutateAsync(searchQuery)`. Le bouton et la touche Entrée passent tous deux par
  `runSearch`.
- Aperçu `previewOnboarding.ts` : `get('/organizations/search', {q})` rend les structures dont
  `org_siren === orgSearchQuery(q)?.slice(0, 9)`, et `[]` si la saisie n'est pas recherchable.
  Pour un SIRET, on compare ses 9 premiers chiffres, comme le serveur (CA2.6) ; c'est la
  lecture de « égale à son SIREN » de CA3.5. La structure sans SIREN est retirée des données,
  comme `org_siret`.

### Tests backend : infrastructure (`backend/tests/conftest.py`)

Ce fichier n'est pas un fichier de l'application : il est compté comme test par la barrière
(`backend/tests/*`). Les fixtures ne sont **pas** `autouse` : les 36 tests actuels ne touchent pas
la base et ne changent pas.

- `assert_disposable_database(url: str, app_env: str) -> None` (fonction pure, testée) : lève
  `RuntimeError` sauf si `app_env == "test"` **et** si le nom de la base finit par `_test`.
  Elle est appelée avant toute opération sur la base. Elle protège contre un
  `docker compose exec api pytest` sur le serveur, où ces tests videraient la base de
  production (`TRUNCATE`) et rétrograderaient `alembic_version` (`stamp`). C'est un
  **échec**, pas un saut : sans base jetable, les tests échouent (la spec l'exige).
- `migrated_database` (portée session, **synchrone**) : la garde, puis `DROP SCHEMA public
  CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE` (base jetable), puis trois
  sous-processus dans `backend/` :
  `[sys.executable, "-m", "alembic", "upgrade", "0001"]`, `[…, "stamp", "0005"]`,
  `[…, "upgrade", "head"]`, avec `check=True`, la sortie capturée et rendue dans le message
  d'échec. On passe par un sous-processus parce que `migrations/env.py` appelle `asyncio.run` et
  `fileConfig` : hors processus, rien n'entre en conflit avec la boucle de pytest-asyncio ni
  avec la configuration des journaux.
- `db` (fonction, async, `pytest_asyncio.fixture`) : dépend de `migrated_database` ; ouvre un
  moteur `create_async_engine(settings.DATABASE_URL, poolclass=NullPool)` ; vide toutes les
  tables de `public` sauf `alembic_version` (`TRUNCATE … RESTART IDENTITY CASCADE`, liste lue
  dans `pg_tables`) ; rend une `AsyncSession` pour préparer et vérifier les données (SQL en
  `text()`, paramètres nommés).
- `client` (fonction, async) : dépend de `db` ; une `FastAPI()` qui inclut
  `app.organizations.router.router` et `app.api.routes.ai.router` ; un
  `httpx.AsyncClient(transport=ASGITransport(app), base_url="http://test")`. En fin de test :
  `await app.core.database.engine.dispose()`, parce que le pool du moteur de l'application ne doit
  pas survivre à la boucle du test (sinon « attached to a different loop »).
- `auth_header(user_id: UUID, email: str) -> dict` : `{"Authorization": "Bearer " + jwt.encode({"sub", "email", "exp"}, settings.SUPABASE_JWT_SECRET, "HS256")}`.
  C'est le vrai chemin de `decode_supabase_jwt`.
- Tests async marqués `@pytest.mark.asyncio`. Le mode strict actuel est conservé : pas de
  `pytest.ini` ajouté, et l'avertissement `asyncio_default_fixture_loop_scope` reste au tableau.

## Tâches

Ordre imposé. **Chaque tâche est commitée et envoyée seule**, puis on attend la fin de ses
contrôles : un envoi groupé n'a de contrôles que sur son dernier commit. Vérification de chaque
tâche :
`gh run list --branch recherche-organisations --limit 3`, puis
`gh run view <id> --log` (ou `--log-failed`), puis
`gh api "repos/{owner}/{repo}/commits/<sha>/check-runs" --jq '.check_runs[] | [.name,.status,.conclusion] | @tsv'`.
SHA et numéro d'exécution sont notés dans la note de livraison.

### T1 - Brancher les tests backend sur la base jetable
- Périmètre : `backend/tests/conftest.py` (nouveau), `backend/tests/test_database_fixture.py`
  (nouveau), `.claude/rules/testing.md` (deux phrases : la base jetable sert aux tests qui
  demandent la fixture `db` ; schéma par `0001` + `stamp 0005` + `head` ; garde `APP_ENV=test` et
  base `*_test` ; sur le serveur, ces tests échouent par construction). Rien sous `backend/app/`
  ni sous `frontend/src/`.
- Tests à écrire :
  - `assert_disposable_database` : accepte `…/kerpta_test` + `test` ; refuse `…/kerpta` + `test`,
    `…/kerpta_test` + `production`, et une URL vide ;
  - avec `db` : `alembic_version` vaut la dernière révision du dépôt (`0030`, lue dans le
    script Alembic et non écrite en dur), `organizations.module_ai_enabled`,
    `platform_config.ai_extraction_prompt` et `organization_join_requests` existent ;
  - avec `client` : `GET /api/v1/ai/status` avec un `X-Organization-Id` valide mais sans `Authorization` donne 403 (`HTTPBearer`, FastAPI 0.115.6),
    ce qui prouve que l'application de test répond.
- Fait quand : job `backend` **vert** sur le SHA de T1, et le journal (`-rs`) montre ces tests
  `PASSED`, avec 36 passés + les nouveaux, 14 désactivés, 0 échec. Base de CA1.1 (« fixture,
  création du schéma »).
- Si le rejeu des migrations échoue sur une autre révision : corriger **dans la fixture
  seulement** (ordre ou `stamp`), jamais dans `migrations/`. Si c'est impossible sans toucher
  `migrations/`, s'arrêter et remonter (voir Risques).
- Zone critique : non (aucun fichier de la barrière).
- Dépend de : -

### T2 - Écrire les tests du défaut et du parcours (rouges)
- Périmètre : `backend/tests/test_organization_search.py`,
  `backend/tests/test_ai_membership.py` (nouveaux). Rien d'autre.
- Données : 3 organisations ou plus, dont X1 et X2 qui partagent un SIREN (SIRET distincts ou
  nuls : `siret` est unique) et Z sans SIREN ; 11 organisations avec un même second SIREN pour
  CA2.8 ; un compte sans appartenance ; un compte membre de A seulement. Pour CA2.9 :
  `platform_config` (`ai_enabled = true`, `ai_role_instruct_model_id` renseigné), un
  `ai_providers` et un `ai_models` actif, B avec `module_ai_enabled = false`. Le développeur
  relève dans `0001` et `0015` les colonnes `NOT NULL` sans défaut serveur. `_call_litellm` de
  `app.services.ai` est remplacé (`monkeypatch`) par un `AsyncMock` qui rend une réponse
  plausible. Ainsi, **avant correction**, la requête sur B va au bout (activation de l'IA sur B,
  ligne dans `ai_usage_logs`, 200) et le rouge vient bien du défaut, pas d'une erreur
  d'environnement.
- Tests (noms en français), un par critère :
  - 2.1 `q` absent, `""`, `"   "` : 422 et aucune clé `org_` dans le corps ;
  - 2.2 trois premières lettres d'un nom présent, `%%`, `__`, `a%` : 422, aucune donnée ;
  - 2.3 1 à 8 chiffres, 10 à 13, 15 et plus, `36252187A`, `362-521-879` : 422 ;
  - 2.4 9 chiffres inconnus : 200, `[]` ;
  - 2.5 SIREN partagé : exactement {X1, X2}, clés exactement `{org_id, org_name, org_siren}` ;
  - 2.6 SIRET de 14 chiffres commençant par ce SIREN, et `"xxx xxx xxx"` : même réponse qu'en 2.5 ;
  - 2.7 l'identifiant de Z n'apparaît dans aucune des réponses du module (rassemblées) ;
  - 2.8 11 organisations avec le même SIREN : 10 éléments ;
  - 2.9 membre de A, en-tête B : `categorize`, `chat`, `generate`, `status` donnent 403 ;
    `COUNT(*)` de `ai_usage_logs` inchangé ; `module_ai_enabled` de B toujours faux ; le mock
    n'a jamais été attendu ;
  - 2.10 même compte, en-tête A : `status` donne 200, avec exactement les clés `ai_enabled`,
    `module_ai_enabled`, `available_roles`, `features` ;
  - 3.1 de bout en bout : compte sans organisation, recherche par SIREN exact, `org_id`,
    `POST /organizations/{org_id}/join-requests` avec message : 201, puis une ligne
    `organization_join_requests` `pending` pour ce compte et cette organisation.
- Fait quand (CA1.1) : commit sans aucun changement sous `backend/app/` ni sous `frontend/src/`
  (`git show --stat`) ; job `backend` **rouge** ; `--log-failed` nomme en échec au moins
  2.2, 2.3, 2.9 (sont attendus aussi en échec : 2.1 pour `"   "`, 2.5, 2.6, 2.7) ; le même
  journal montre 3.1 et 2.10 `PASSED`. SHA et numéro d'exécution notés dans le journal de la
  spec (par l'analyste à la clôture, ou dans la note de livraison).
- Zone critique : non. Dépend de : T1.
- **Ces deux fichiers et `conftest.py` ne changent plus jusqu'à T6** (CA1.2).

### T3 - Ajouter la règle de saisie « SIREN ou SIRET » au frontend
- Périmètre : `frontend/src/lib/onboarding.ts` (`orgSearchQuery`, `OrgSearchResult` à 3 champs,
  suppression de `ORG_SEARCH_MIN`), `frontend/src/lib/onboarding.test.ts`,
  `frontend/src/pages/kit/previewOnboarding.ts` (données sans `org_siret` et sans la structure
  sans SIREN, filtre par `orgSearchQuery`), `frontend/src/pages/kit/previewOnboarding.test.ts`
  (nouveau), `frontend/src/components/app/onboarding/JoinStep.tsx`, seulement pour remplacer
  `ORG_SEARCH_MIN` par `orgSearchQuery`. Sans ce remplacement, `tsc` casse ; les textes viennent
  en T4.
- Tests vitest : les 3 saisies acceptées de CA3.2, avec leur forme normalisée, et les 8 refusées ;
  aperçu : `"123456789"`, `"123 456 789"` et `"12345678900012"` rendent la structure
  `123456789` ; `"Lebrun"`, `"12345678"` et un SIREN inconnu rendent `[]` ; aucun élément n'a
  `org_siret`.
- Fait quand : CA3.2 (fonction), CA3.3 (type), CA3.5 ; job `frontend` vert (`tsc`, vitest avec
  nombre de fichiers et de cas noté, build). Le job `backend` reste rouge (tests de T2) : c'est
  attendu.
- Zone critique : non. Dépend de : T2 (ordre de CA1.1 : rien sous `frontend/src/` avant le
  rouge).

### T4 - Adapter les textes de « Rejoindre une structure »
- Périmètre : `frontend/src/components/app/onboarding/JoinStep.tsx` seul.
- Contenu : commentaire d'en-tête ; `description` de la section, `label` masqué du champ et
  `placeholder`, qui parlent de « SIREN (9 chiffres) ou SIRET (14 chiffres) » et plus de nom ;
  `runSearch` envoie `searchQuery`. Inchangés : titre, résultats et structure choisie (nom et
  « SIREN … »), message de 500 caractères, envoi, erreurs 409 et 429, « Aucune structure trouvée
  pour cette recherche ».
- Tests : aucun nouveau test (pas de bibliothèque de test de composants dans le projet, et on
  n'en ajoute pas). La logique est dans `orgSearchQuery`, testée en T3 ; le relecteur vérifie
  par lecture que le bouton et la touche Entrée passent par `canSearch` et `runSearch`.
- Fait quand : CA3.4 (par lecture), CA3.2 (branchement), job `frontend` vert.
- Zone critique : non. Dépend de : T3.

### T5 - Restreindre la recherche d'organisations au SIREN exact
- Périmètre : `backend/app/organizations/service.py` (`siren_from_search_query`,
  `search_organizations`), `backend/app/organizations/schemas.py` (`OrgSearchResult`),
  `backend/app/organizations/router.py` (`Query` sans `min_length`, docstrings).
- Tests : ceux de T2, inchangés.
- Fait quand : dans le journal du job `backend`, 2.1 à 2.8 et 3.1 `PASSED` ; 2.9 encore en échec
  (attendu, corrigé en T6).
- Zone critique : non au sens de la barrière ; sujet « isolation et droits », relecture
  attentive.
- Dépend de : T2 (et T4, pour que l'écran et le serveur restent cohérents à chaque commit).

### T6 - Exiger l'appartenance sur les routes IA categorize, chat, generate et status
- Périmètre : `backend/app/api/routes/ai.py` seul (import de `OrgContext` et `get_org_context` ;
  les imports devenus inutiles sont retirés, `Header` reste pour les routes OCR).
- Tests : ceux de T2, inchangés.
- Fait quand (CA1.2, CA1.3, CA2.9, CA2.10, CA4.2) : job `backend` **vert** ; `-rs` montre chacun
  des tests de T2 `PASSED`, aucun `SKIPPED` parmi eux ; 36 anciens passés, 14 désactivés,
  12 de `scripts/` passés (CA5.2) ; `git diff <sha T2> <sha T6> -- backend/tests/` vide ; job
  `frontend` vert.
- Zone critique : non au sens de la barrière (`core/` non touché).
- Dépend de : T5.

### T7 - Fusionner vers `beta` et prouver les contrôles
- Périmètre : fusion de `recherche-organisations` dans `beta`, envoi, aucun changement de code.
- Fait quand (CA5.1) : contrôles `frontend` et `backend` verts sur le SHA final de `beta` ;
  `python3 scripts/ci_status.py`, puis `usine.py verif` qui pose sa marque. Pas de déploiement
  (D10, CA3.7).
- Dépend de : T6, et revue acceptée de T1 à T6.

Clôture (analyste, hors de ce plan) : CA4.3 et CA6 (specs 05, 17, 19e, 00, tableau, fiche §6
et §7, où « aucun test actif n'utilise la base jetable » devient faux après T1).

## Décisions du propriétaire

1. **`POST /setup/api/finalize` semble permettre à n'importe qui de devenir super-administrateur**
   (lecture du code, rien n'a été essayé). La route n'exige aucune authentification
   (`SetupRedirectMiddleware` laisse passer `/setup`, et `frontend/nginx.conf` publie `/setup`).
   Elle décode le JWT avec `verify_signature: False` et ne vérifie pas que l'installation est
   déjà terminée. `finalize_setup` passe ensuite `is_platform_admin = true` pour le `sub` du
   jeton. Un compte forgé verrait donc toutes les organisations (routes super-admin, ligne 11
   du recensement). Le recensement de la spec (ligne 10 : « `/setup/*` … aucune lecture de
   `organizations` ») ne voit pas ce chemin. Dans le même routeur, sans authentification :
   `/setup/api/debug-auth` (variables `GOTRUE_EXTERNAL_*` par le socket Docker),
   `/setup/api/test-db` (connexion à un hôte quelconque), `step1_post` et `step2_post` (rien ne
   vérifie que l'installation est terminée, à confirmer).
   **Recommandation par défaut** : sujet séparé, **prioritaire**, ouvert tout de suite après
   celui-ci, voire avant le prochain déploiement, quel qu'il soit. L'analyste ajoute la ligne au
   recensement avant le code (CA4.1), avec la décision « traitée dans un sujet séparé ». Ce
   sujet-ci ne s'en trouve pas élargi.
2. **La chaîne de migrations ne s'installe pas sur une base neuve** (lecture : `0002` à `0005`
   en double de `0001`). `install.sh` et `entrypoint.sh` (`alembic upgrade head`, `set -e`)
   échoueraient donc sur une nouvelle installation auto-hébergée. La production, déjà en
   `0030`, n'est pas concernée. T1 contourne le problème par `stamp` sans rien modifier.
   **Recommandation par défaut** : au tableau, comme sujet séparé (rendre 0002 à 0005
   idempotentes, ou les vider), sans le traiter ici. La preuve sera l'exécution de T1 : si
   `upgrade 0001 → stamp 0005 → head` passe, le diagnostic est confirmé.

À renvoyer à l'analyste (non bloquant pour T1) :
- CA1.1 parle d'« un premier commit ». Le plan en prévoit deux avant toute correction :
  T1 (fixture, verte) et T2 (tests du défaut, rouges), tous deux sans aucun changement sous
  `backend/app/` ni `frontend/src/`. Ainsi, un échec de schéma ne peut pas être pris pour le
  défaut. Formulation proposée : « les commits qui précèdent la correction ne contiennent que
  des tests et leur infrastructure ».
- Le recensement doit gagner la ligne `/setup/api/*` (décision 1).

## Risques

| Risque | Comment on le saura | Parade |
|---|---|---|
| Le rejeu `0001 → stamp 0005 → head` bute sur une autre révision (écart invisible à la lecture, extension absente de `postgres:18-alpine`) | T1 rouge ; la sortie d'Alembic figure dans le message d'échec de la fixture | Ajuster la fixture (ordre, `stamp`). Si seule une modification de `migrations/` peut résoudre : **arrêt**, et décision du propriétaire (réparer la chaîne d'abord, ou demander à l'analyste d'accepter l'approche D) |
| Ces tests lancés contre une vraie base (`docker compose exec api pytest` sur le serveur) | - | Garde `assert_disposable_database` avant toute opération, testée en T1 ; `testing.md` mis à jour |
| Pool du moteur de l'application partagé entre boucles d'événements | `RuntimeError … attached to a different loop` dans le journal de T1 | `engine.dispose()` en fin de fixture `client` ; moteur `NullPool` pour la fixture `db` |
| Un test de T2 rouge pour une mauvaise raison (500 dû aux données, et non au défaut) | Le journal rouge montre autre chose que l'assertion attendue | Le relecteur lit `--log-failed` de T2 : un échec de 2.9 doit montrer `200 != 403`, un échec de 2.2 doit montrer `200 != 422` |
| Fichiers de test retouchés entre le rouge et le vert | `git diff <sha T2> <sha T6> -- backend/tests/` non vide | Toute retouche est signalée au relecteur et la séquence rouge puis vert est refaite (CA1.2) |
| Autre consommateur de `OrgSearchResult` ou de `org_siret` de la recherche | `tsc` du job `frontend` | Relevé : seuls `JoinStep` et `previewOnboarding` l'utilisent ; le `org_siret` de `authStore` et de `organization.ts` appartient à un autre type (appartenances, fiche) |
| Routes IA : 400 au lieu de 422 sur un en-tête invalide | - | Aucun écran ne les appelle ; écart documenté par l'analyste dans la spec 17 |
| Branche rouge pendant T2 à T5 | `verif` refusé | Attendu (D9) ; seul le SHA de T6, puis celui de `beta` en T7, doivent être verts |
| Organisations existantes sans SIREN, devenues introuvables (D5) | Non mesuré | Hors code ; comptage par l'exploitant au prochain passage autorisé (question non bloquante de la spec) |
