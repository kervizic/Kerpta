# Plan - Assistant de premier démarrage `/setup/*` fermé une fois l'installation terminée

Spec : `docs/usine/setup-securite/spec.md` (statut « livrée » depuis la clôture du 2026-12-11 ;
contrat C2 corrigé à la clôture pour décrire le code livré). Code lu à `1dc1d6f` (identique à
`b82d6d4` sous `backend/`) : `app/setup/router.py`, `app/setup/service.py`, `app/main.py`,
`app/core/security.py`, `app/core/database.py`, `app/config/router.py` (route `api-keys`),
`templates/setup/index.html`, `install.sh`, `tests/conftest.py`, `verification.yml`.

Aucune migration, aucune nouvelle dépendance, aucun changement frontend, `.github/workflows/`
intact, aucun déploiement.

## Approche retenue

Une garde unique dans le middleware existant de `main.py` : pour tout chemin qui commence par
`/setup`, elle lit l'état (D1) par une seule requête et, si l'installation n'est pas neuve ou si la
lecture échoue, répond `404 {"detail": "Not Found"}` avant tout routage, toute lecture du corps et
toute validation. `finalize` refait la même vérification sous verrou transactionnel et vérifie le
jeton par `decode_supabase_jwt`. Les routes de diagnostic sont supprimées, le mot de passe n'est
plus prérempli, la promotion automatique de `require_platform_admin` est retirée.

Pourquoi celle-ci : c'est le seul endroit qui voit toutes les requêtes `/setup*` avant FastAPI.
Une méthode non prévue (405), `/setup` sans barre (307 de Starlette), un corps mal formé (422 ou
exception de `request.json()`) et un chemin inconnu y reçoivent le même 404 sans code
particulier. Elle suit la convention en place (le middleware lit déjà `platform_config`) et tient
en une fonction de service et une dizaine de lignes de middleware.

## Approches écartées

1. **Dépendance de routeur** (`APIRouter(prefix="/setup", dependencies=[Depends(...)])` plus une
   route attrape-tout). Écartée : la dépendance ne s'exécute qu'après le routage, donc
   `GET /setup/api/finalize` rendrait 405, `/setup` rendrait 307 (redirection de Starlette vers
   `/setup/`), et FastAPI lit le corps avant de résoudre les dépendances (JSON mal formé : 422 ou
   400 avant la garde). CA3.1 et CA3.2 exigeraient une route attrape-tout pour toutes les méthodes
   et des contournements de l'ordre de validation : plus de code, plus fragile.
2. **Indicateur hors base** (variable d'environnement ou fichier de verrou qui désactive le
   routeur). Écartée par D1 : oubli possible au déploiement, et le `.env` est justement ce que
   l'assistant réécrit.
3. **Garde dans nginx** : contournable par `api.<domaine>` et le port 8000 (spec, D3).

## Contrats

### C1 - État de l'installation (`backend/app/setup/service.py`)

```python
async def is_fresh_install(db: AsyncSession) -> bool:
    """Vrai seulement si la base répond, qu'aucune ligne de platform_config n'a
    setup_completed = true et qu'aucun compte n'a is_platform_admin = true (D1).
    Toute exception rend False (l'erreur ferme)."""

class SetupClosedError(Exception):
    """L'installation n'est plus neuve : finalize ne doit rien écrire."""

SETUP_LOCK_KEY: int  # constante entière, clé de pg_advisory_xact_lock pour finalize
```

Une seule requête `text()` :
`SELECT NOT EXISTS (SELECT 1 FROM platform_config WHERE setup_completed)
 AND NOT EXISTS (SELECT 1 FROM users WHERE is_platform_admin)`.
`get_setup_status` reste (choix de l'onglet de `GET /setup/`), il ne sert plus à décider l'accès.

### C2 - Garde du middleware (`backend/app/main.py`, `SetupRedirectMiddleware.dispatch`)

- Chemin qui commence par `/setup` : `is_fresh_install` (session `AsyncSessionLocal` dédiée,
  toute exception attrapée, dans `_setup_is_open`) faux : retour immédiat
  `JSONResponse({"detail": "Not Found"}, status_code=404)`, sans `call_next`. (Livré : le test
  « `settings.DATABASE_URL` vide » prévu ici a été retiré par T4 `df222d4`, parce qu'il ne peut
  jamais être vrai : `database.py` crée le moteur à l'import avec cette URL, une URL vide empêche
  l'application de démarrer. Un test identique, mort lui aussi, reste dans la branche des autres
  chemins de `dispatch` : au tableau.)
- Installation neuve : `call_next` ; si la réponse est 405, elle est remplacée par la même 404
  (décision D9 de la spec ; nécessaire à CA5.1 : après retrait de `GET /setup/oauth`,
  `POST /setup/oauth` existe encore et Starlette rendrait 405).
- Les autres chemins : comportement actuel inchangé (redirections vers `/setup/` ou `/setup/dbb`).
- `GET /setup/` : la branche « terminée et un admin : 302 vers `/` » est supprimée (inatteignable).

### C3 - `POST /setup/api/finalize` (`backend/app/setup/router.py`)

Ordre des contrôles, sans lecture du corps :

| Cas | Code | Corps |
|---|---|---|
| Installation non neuve (garde C2, ou contrôle sous verrou : `SetupClosedError`) | 404 | `{"detail": "Not Found"}` |
| `settings.SUPABASE_JWT_SECRET` vide (testé avant tout décodage) | 503 | `{"ok": false, "error": "Secret d'authentification absent : compléter le .env"}` |
| En-tête absent, jeton refusé par `decode_supabase_jwt` (signature, `alg`, expiration), `sub` ou `email` absent | 401 | `{"ok": false, "error": "Jeton de connexion invalide"}` |
| Toute autre exception (journalisée par `_log.exception`) | 500 | `{"ok": false, "error": "Erreur lors de la création de l'administrateur"}` |
| Succès | 200 | `{"ok": true, "redirect": "/"}` |

`decode_supabase_jwt` (`core/security.py`) est réutilisée telle quelle ; son `HTTPException`
est attrapée et convertie dans le format ci-dessus. Aucun texte d'exception dans une réponse.

`service.finalize_setup(db, supabase_user_id, email, full_name, avatar_url)` : signature
inchangée ; commence par `SELECT pg_advisory_xact_lock(:key)` (convention de `numbering.py`),
puis `is_fresh_install(db)` ; faux : lève `SetupClosedError` sans rien écrire. Puis l'upsert et
la mise à jour actuels, puis `commit` (le verrou tombe au `commit`). Deux appels simultanés :
le second attend le verrou puis voit le super-admin du premier (lecture validée, `READ COMMITTED`).

### C4 - Routes et page

- Retirées : `GET /setup/api/status`, `GET /setup/api/auth-health`, `POST /setup/api/test-db`,
  `GET /setup/api/debug-auth`, `GET /setup/oauth`, `GET /setup/admin`. Retirées avec elles les
  fonctions devenues mortes `service.check_auth_service_health` et `service.wait_for_auth_service`.
- Restent : `GET /setup/`, `GET /setup/dbb`, `POST /setup/dbb`, `POST /setup/oauth`,
  `POST /setup/api/finalize`. Docstring du module mise à jour.
- `_env_prefill` ne rend plus `db_password` ; `index.html` : plus d'attribut `value` sur
  `db_password`, bouton « Tester la connexion », son retour et la fonction `testConnection` retirés
  (le `x-data` du formulaire reste cohérent).
- `install.sh` : la boucle d'attente sonde `http://localhost:8000/health`.

### C5 - `require_platform_admin` (`backend/app/core/security.py`)

Décode le jeton, lit `is_platform_admin` du compte ; absent ou faux : 403
`"Accès réservé aux administrateurs plateforme"`. Plus aucune écriture dans `users`. Signature
inchangée (utilisée par `config/router.py` et `/api/admin/ai/*`).

### C6 - Points de doublure (noms figés entre le commit rouge et le vert)

Les tests remplacent ces attributs du module `app.setup.service` ; ils doivent garder leur nom et
être appelés par le routeur via `service.<nom>` à l'exécution (déjà le cas) :
`ENV_FILE`, `_run_alembic_upgrade`, `restart_auth_service`, `test_database_connection`.
Les tests ne remplacent jamais une fonction que le vert supprime (`check_auth_service_health`,
`wait_for_auth_service`) : l'appel de `GET /setup/api/auth-health` au rouge est neutralisé par
l'état préparé (`platform_config.auth_url` nul, `GOTRUE_INTERNAL_URL` retirée de
l'environnement), ce qui le fait répondre sans appel réseau.

### C7 - Infrastructure de test (ajoutée à `backend/tests/conftest.py`, aucune `autouse`)

- `main_client` : client `httpx.AsyncClient` sur `httpx.ASGITransport(app=app.main.app,
  raise_app_exceptions=False)`, `base_url="http://test"`, sans redirection suivie. Import de
  `app.main` **dans la fixture** (pas au niveau du module) : un échec d'import se lit comme une
  erreur de cette fixture, pas comme une erreur de collecte de toute la suite.
  `ASGITransport` n'envoie pas les événements `lifespan` : l'Alembic de `lifespan` n'est jamais
  lancé (ne jamais utiliser `TestClient` en contexte ni un gestionnaire de `lifespan`).
  `raise_app_exceptions=False` : au rouge, une exception de route (par exemple
  `request.json()` sur un corps vide) devient une réponse 500, donc un échec d'assertion et non
  une erreur Python. Après le test : `await app.core.database.engine.dispose()` (comme `client`).
- `setup_sandbox` (synchrone, `monkeypatch` et `tmp_path`) : `.env` temporaire préparé avec un
  contenu repère (commentaire, `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=<repère>`), `service.ENV_FILE`
  pointé dessus ; doublures enregistreuses de `_run_alembic_upgrade` et de
  `restart_auth_service` (cette dernière pose un `threading.Event`, car le routeur la lance dans un
  fil : le test attend l'événement avec un délai borné au lieu de compter tout de suite) ; espion
  délégant de `test_database_connection` (enregistre l'hôte) ; garde du socket Docker :
  `socket.socket.connect` remplacé par une fonction qui enregistre et refuse toute adresse
  `/var/run/docker.sock` et délègue les autres à `_socket.socket.connect` (les connexions asyncpg
  vers la base jetable passent) ; `POSTGRES_PASSWORD` et `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID` posés
  à des valeurs repères ; `GOTRUE_INTERNAL_URL` retirée. Rend un objet qui expose ces
  enregistrements et les valeurs repères.
- `setup_state` : fabrique asynchrone sur `db` qui prépare et **valide** (`commit`) l'un des
  états `neuve`, `neuve_etape_3`, `terminee`, `terminee_sans_admin`, `admin_sans_completed`, `illisible`.
  `illisible` = `ALTER TABLE platform_config RENAME TO platform_config_masquee` après `commit`,
  renommage inverse garanti au démontage (sinon les tests suivants de la session casseraient).
  Choix délibéré : il produit une vraie erreur de lecture (« table absente », cas de D1) sans
  dépendre du nom d'une fonction du code corrigé.
- `db_form()` : champs `db_host`, `db_port`, `db_name`, `db_user`, `db_password` tirés de
  `make_url(settings.DATABASE_URL)`, jamais écrits en dur.
- `jwt_token(claims, key, alg)` : jeton construit à la main (base64url et `hmac` SHA-256, ou
  signature vide pour `alg: none`), pour ne pas dépendre des refus de PyJWT 2.10 (clé vide,
  `none`). `auth_header` existant sert pour les jetons valides.

## Tâches

Ordre imposé par CA2 : T1 (tests seuls, rouge), puis T2 à T5 (code seul, aucun fichier sous
`backend/tests/`), chacune envoyée seule pour que son exécution GitHub montre la liste des tests
rouges qui se réduit, puis T6 (preuve). Entre T1 et T6, l'exécution reste rouge sur les seuls
défauts pas encore corrigés : c'est l'état sain attendu de ce sujet (l'application fonctionne,
les tests rouges sont les défauts reproduits). Aucun test ne passe de vert à rouge.

Table de correspondance (sert au relecteur pour chaque exécution intermédiaire) :

| Tests (fichier, critère) | Rouges à T1 parce que | Verts à partir de |
|---|---|---|
| `test_setup_closed.py` CA3.1 (4 états x chemins x GET/POST, 80 tests, chemin inconnu exclu), avec CA3.4 dans les mêmes tests | 200, 302, 307, 401 (`finalize` sans jeton, 4 tests), 405, 422, 500 au lieu de 404 | T2 |
| `test_setup_closed.py` CA3.1 `/setup/chemin-inconnu` (4 états x GET/POST, 8 tests) | non-régression : vert à T1 | - |
| `test_setup_closed.py` CA3.2 (4 états x `dbb` valide, `dbb` vide, `oauth`, `test-db`) | 303/422/200, ou 500 (état illisible, `dbb` valide), au lieu de 404, `.env` et `platform_config` modifiés | T2 |
| `test_setup_closed.py` CA3.3 (4 états x jetons a, b, c, d) | 200, ou 500 (état illisible, 4 tests), au lieu de 404, super-admin créé | T2 |
| `test_setup_fresh_install.py` CA4.6 fermeture après `finalize` (état `neuve_etape_3`, même jeton, `GET /setup/`) | 302 (premier échec) au lieu de 404 | T2 |
| `test_setup_fresh_install.py` CA4.5 (second compte, état `neuve_etape_3`) | 200 au lieu de 404, second super-admin | T2 |
| `test_setup_fresh_install.py` CA4.2 (5 jetons, état `neuve_etape_3`) | 200, ou 401 avec un autre message | T3 |
| `test_setup_fresh_install.py` CA4.3 (secret vide, état `neuve_etape_3`) | 200 au lieu de 503 | T3 |
| `test_setup_fresh_install.py` CA4.4 (page et page d'erreur) | mot de passe repère et `/setup/api/test-db` trouvés | T4 |
| `test_setup_fresh_install.py` CA5.1 (6 routes, état neuf) | 200 ou 302 au lieu de 404 | T4 |
| `test_setup_closed.py` CA3.5 bootstrap refusé | 200 au lieu de 403, compte promu | T5 |
| `test_setup_closed.py` CA3.5 super-admin existant 200 | non-régression : vert à T1 | - |
| `test_setup_fresh_install.py` CA4.1 parcours neuf | non-régression : vert à T1 | - |

### T1 - Écrire les tests qui reproduisent les défauts (commit rouge)

- Périmètre : `backend/tests/conftest.py` (fixtures C7, ajout seul, rien de modifié dans les
  fixtures existantes), `backend/tests/test_setup_closed.py` (CA3.1 à CA3.5),
  `backend/tests/test_setup_fresh_install.py` (CA4.1 à CA4.6, CA5.1). Aucun fichier sous
  `backend/app/`, `backend/templates/`, `frontend/`, `install.sh`.
- Fait quand : CA1.2, CA2.1. Envoyé seul ; exécution `Verification` : job `backend` rouge, le
  journal nomme en échec chaque test des lignes « T2 » à « T5 » de la table, chacun sur son
  assertion ; 83 tests `PASSED` dans la même exécution (73 antérieurs, CA4.1, CA3.5 « super-admin
  existant », 8 de CA3.1 `/setup/chemin-inconnu`), 14 désactivés inchangés ; `scripts/` vert ; job
  `frontend` vert. SHA et numéro d'exécution notés dans la note de livraison : c'est le **SHA rouge**.
  **SHA rouge de référence : `460ebb4`** (exécution 48842551523), T1 acceptée.
- Tests à écrire (pytest, base jetable, `@pytest.mark.asyncio` comme les fichiers existants,
  noms en français) :
  - Un test par cas paramétré (état x chemin x méthode, état x jeton...) pour que chaque défaut
    soit nommé seul dans le journal. Dans chaque test, l'assertion du code de statut vient en
    premier : c'est elle qui échoue au rouge.
  - Référence du 404 (CA3.1) : réponse de `GET /health/chemin-inconnu` de la même application
    (préfixe de la liste blanche, donc jamais redirigé quel que soit l'état), comparée au corps
    exact, et au littéral `{"detail": "Not Found"}`.
  - CA3.2 : instantané `SELECT * FROM platform_config ORDER BY id` et octets du `.env` temporaire
    avant et après ; doublures Alembic et `restart_auth_service` non appelées ; espion de
    connexion vide.
  - CA3.4 : aucun repère (`POSTGRES_PASSWORD`, `settings.DATABASE_URL`, `client_id` repère,
    `GOTRUE_EXTERNAL_`) dans `response.text`, dans les tests CA3.1 et CA3.2.
  - CA4.1, qui s'arrête au `finalize` réussi (la fermeture est vérifiée par CA4.6) :
    `GET /setup/` 200, `POST /setup/dbb` 303 et étape 2, `POST /setup/oauth` 303, étape 3,
    `.env` avec `GOTRUE_EXTERNAL_GOOGLE_*`, `restart` appelé une fois (attente de l'événement, 5 s au plus),
    `finalize` 200, compte super-admin, `setup_completed` vrai.
  - CA4.6, fermeture après `finalize` : test séparé, état neuf, `finalize` valide puis
    `GET /setup/` et `finalize` du même jeton : 404, corps `{"detail": "Not Found"}`.
  - CA4.4 : page d'erreur de `POST /setup/dbb` obtenue avec `db_form()` et un mot de passe faux
    (même hôte que la base jetable : aucune connexion ailleurs).
  - CA5.1 : `POST /setup/api/test-db` avec un corps JSON tiré de `db_form()`.
- Zone critique : non (tests seuls).
- Dépend de : -
- Si l'exécution montre une erreur d'environnement (import, fixture) au lieu d'une assertion :
  corriger l'infrastructure de test dans un nouveau commit de tests seuls et renvoyer ; le SHA
  rouge est alors le dernier commit de tests seuls conforme à CA2.1. Cas prévu : `import app.main`
  charge `services/pdf.py`, donc WeasyPrint, qui a besoin de pango sur le runner. L'image Ubuntu
  24.04 de GitHub installe Google Chrome, qui en dépend : l'import devrait passer, ce n'est pas
  vérifié. Repli prescrit si `OSError` au chargement de `weasyprint` : dans `main_client`
  seulement, avant l'import, `sys.modules.setdefault("weasyprint", <module factice exposant HTML>)`
  uniquement si `import weasyprint` lève `OSError`, avec un commentaire qui renvoie à la carte
  « import de toute l'application » du tableau.

### T2 - Fermer `/setup*` dès que l'installation n'est plus neuve

- Périmètre : `backend/app/setup/service.py` (`is_fresh_install`, `SetupClosedError`,
  `SETUP_LOCK_KEY`, verrou et contrôle dans `finalize_setup`), `backend/app/main.py` (garde C2,
  405 vers 404, docstring du middleware), `backend/app/setup/router.py` (`api_finalize` traduit
  `SetupClosedError` en 404 ; suppression de la branche 302 de `GET /setup/`). Environ 70 lignes.
- Fait quand : CA3.1 à CA3.4, CA4.5, CA4.6 verts ; aucun autre test ne change d'état ;
  CA4.5 relu : verrou, contrôle et promotion dans la même transaction.
- Tests à écrire : aucun (écrits en T1, CA2.2).
- Zone critique : non au sens de la configuration ; traitée comme critique par le relecteur
  (droits, spec « Zones critiques concernées »).
- Dépend de : T1.

### T3 - Vérifier le jeton de `finalize`

- Périmètre : `backend/app/setup/router.py` (`api_finalize` selon C3 ; plus d'import `jwt`
  direct, réutilisation de `decode_supabase_jwt` et `settings`). Environ 40 lignes.
- Fait quand : CA4.2, CA4.3 verts ; CA4.1 toujours vert (jeton `auth_header` valide) ; D8.
- Tests à écrire : aucun (T1).
- Zone critique : non au sens de la configuration (n'écrit pas dans `core/security.py`, la
  fonction y est seulement appelée) ; relue comme critique.
- Dépend de : T2 (le 404 de `SetupClosedError` est déjà en place).

### T4 - Retirer les routes de diagnostic et le mot de passe prérempli

- Périmètre : `backend/app/setup/router.py` (6 routes, `_env_prefill`, docstring),
  `backend/app/setup/service.py` (`check_auth_service_health`, `wait_for_auth_service`),
  `backend/templates/setup/index.html` (valeur du mot de passe, bouton et `testConnection`),
  `install.sh` (sonde `/health`). Surtout des suppressions, environ 300 lignes comptées.
- Fait quand : CA4.4, CA5.1 verts ; CA5.2 lisible dans le diff ; D5, D6. Les gabarits morts
  `dbb.html`, `oauth.html`, `admin.html` ne sont pas touchés (hors périmètre, au tableau).
- Tests à écrire : aucun (T1).
- Zone critique : non (relue comme critique).
- Dépend de : T2 (la conversion 405 vers 404, D9, rend `GET /setup/oauth` conforme à CA5.1).

### T5 - Retirer la promotion automatique de `require_platform_admin`

- Périmètre : `backend/app/core/security.py` (C5, docstring). Environ 45 lignes, surtout
  supprimées.
- Fait quand : CA3.5 vert (refus du bootstrap) et toujours vert (super-admin existant) ; D4.
- Tests à écrire : aucun nouveau ; ceux de CA3.5 existent depuis T1.
- Zone critique : **oui** (`core/security.py`). La barrière exige un test dans le même commit,
  ce qui contredit CA2.2 (aucun changement de test entre rouge et vert). Le commit porte donc :
  `Derogation-usine: test CA3.5 ajouté au commit rouge <SHA rouge>, inchangé par exigence CA2.2
  de docs/usine/setup-securite/spec.md`. Journalisée et remontée à Emmanuel (voir Décisions).
- Dépend de : T1.

### T6 - Prouver la séquence rouge puis verte

- Périmètre : aucun code. Note de livraison dans `docs/usine/setup-securite/` (documentation).
- Fait quand : CA2.2, CA2.3, CA6.1 : exécution `Verification` verte sur le dernier commit (SHA et
  numéro notés) ; `git diff <SHA rouge> <SHA vert> -- backend/tests/` vide ; journal `pytest -rs`
  avec chaque test du sujet `PASSED` et aucun `SKIPPED` nouveau (les 14 désactivés antérieurs
  restent, ils ne sont pas du sujet) ; `python3 ~/.claude/usine/usine.py verif` posé après fusion
  sur `beta` et contrôles verts ; relecture de CA1.1 (aucun autre routeur sous `/setup`).
- Tests à écrire : aucun.
- Zone critique : non.
- Dépend de : T2, T3, T4, T5.

Ensuite : clôture par l'analyste (specs 07, 05, 02, 00, docs humaines, `testing.md`, fiche,
tableau), selon « Specs de référence concernées ». Aucune structure de projet ne change : pas de
mise à jour de document d'architecture dans les tâches.

## Décisions du propriétaire

Aucune décision irréversible : pas de migration, pas de dépendance, les contrats retirés sont
déjà tranchés par la spec (D1 à D8).

Points A1 à A4 : **actés dans la spec** par l'analyste le 2026-12-11, avec les réponses par
défaut ci-dessous (journal de la spec). Rien n'attend plus avant T1.

- **A1. CA4.1 contredit CA2.1.** CA4.1 finit par « puis `GET /setup/` et `finalize` : 404 », ce qui
  échoue forcément au rouge (302 et 200 aujourd'hui), alors que CA2.1 exige ce test `PASSED` au
  rouge. Acté : CA4.1 s'arrête au `finalize` réussi ; la fermeture après `finalize` devient CA4.6,
  test séparé compté parmi les défauts (rouge à T1, vert à T2).
- **A2. « Le premier commit du sujet ».** Si la première exécution de T1 échoue sur
  l'environnement (import de WeasyPrint), un second commit de tests seuls est nécessaire. Acté
  dans CA2.1 : le SHA rouge de référence est le dernier commit de tests seuls conforme à CA2.1, aucun
  commit applicatif n'étant intervenu avant.
- **A3. 405 vers 404 pendant l'installation neuve.** Nécessaire à CA5.1 (`GET /setup/oauth`
  rendrait 405 tant que `POST /setup/oauth` existe). Acté : décision D9 de la spec, reportée dans
  la spec 07 à la clôture.
- **A4. CA3.4 vérifié dans les tests de CA3.1 et CA3.2**, pas par des tests à part : un test
  séparé passerait au rouge dans l'état « terminée » (réponse 302 vide) et brouillerait CA2.1.
  Acté dans CA3.4 et CA2.1.

Remonté à Emmanuel pour information (décidé, réversible) :

- **Dérogation sur T5** (`core/security.py` sans test dans le même commit), motif ci-dessus,
  décrite aussi dans la spec (« Zones critiques concernées »). Seule
  alternative : ajouter un test dans T5, ce qui rend `git diff -- backend/tests/` non vide et
  viole CA2.2. Réponse par défaut, la plus prudente pour la preuve : la dérogation.
- Ajout de `backend/app/setup/` aux zones critiques : déjà au tableau, accord d'Emmanuel requis ;
  sans effet sur ce plan.

## Risques

- **Import de `app.main` dans les tests** : première fois que la suite charge toute l'application
  (WeasyPrint, pango). Se voit à la première exécution de T1 (erreur de la fixture
  `main_client`, pas d'assertion). Parade : repli prescrit en T1, puis carte du tableau
  inchangée. Gain : les tests exercent le vrai middleware et les vrais routeurs, comme l'exige
  la spec.
- **Erreur qui ferme** (D1) : base injoignable ou état « super-admin sans `setup_completed` » :
  l'assistant rend 404 et le middleware continue de rediriger les autres routes vers `/setup/`,
  donc l'application est inaccessible. Accepté par la spec ; à lire sur le serveur avant tout
  déploiement (spec, « Avant le déploiement »). Couvert par les tests des états `illisible` et
  `admin_sans_completed`.
- **Retrait du bootstrap (T5)** : si le serveur de test n'a aucun super-admin, plus aucun moyen
  automatique d'en créer un. Lecture en base prévue avant le déploiement, hors de ce sujet.
- **Doublures globales** : `socket.socket.connect` remplacé pendant les tests du sujet ; une
  erreur dans la délégation casserait les connexions asyncpg de ces tests (visible
  immédiatement : tous les tests du sujet en erreur, y compris CA4.1). Restauré par `monkeypatch`.
- **Renommage de `platform_config`** (état illisible) : un démontage manqué casserait la suite de
  la session. Parade : renommage inverse dans le démontage de la fixture ; si la base reste
  cassée, tous les tests suivants échouent bruyamment (pas de faux vert).
- **Fil de `restart_auth_service`** : course entre la réponse 303 et l'appel de la doublure ;
  parade : attente bornée d'un `threading.Event` dans CA4.1, jamais de comptage immédiat.
- **Durée du job `backend`** : environ 160 tests paramétrés de plus, chacun avec un `TRUNCATE` ;
  estimation 20 à 40 secondes de plus. Se lit dans la durée de l'exécution.
- **Pool global de l'application** (`app.core.database.engine`) partagé entre boucles
  d'événements : `dispose()` après chaque test, comme la fixture `client` existante.
- **Pages `/setup*` en 404 juste après `finalize`** : la page de l'assistant redirige vers `/` 1,5
  seconde après le succès, sans rappeler `/setup` ; rien ne casse côté navigateur. Vérifié à la
  lecture de `index.html`, pas à l'écran (aucun déploiement).
