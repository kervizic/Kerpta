# Infrastructure & DevOps

VPS OVH + Docker Compose (un seul fichier `docker-compose.yml`). État vérifié le 2026-12-10 dans
le dépôt et sur le VPS (`/opt/kerpta`, branche `beta`).

---

## Architecture

```
Navigateur / mobile
    ↓ HTTPS
nginx de l'hôte (reverse proxy + Let's Encrypt, /etc/nginx/sites-enabled/kerpta.fr)
    ├── kerpta.fr / www.kerpta.fr  → conteneur frontend (nginx, port 3000)
    │                                  ├── /             SPA React (vitrine + application)
    │                                  └── /api, /setup, /health → api:8000 (réseau Docker)
    ├── api.kerpta.fr              → api (FastAPI, port 8000)
    └── auth.kerpta.fr /auth/v1/   → supabase-auth (GoTrue, port 9999)
                             ↓
                    worker Celery (tâches asynchrones)
                             ↓
              ┌──────────────────────────────────┐
              │  postgres (PostgreSQL 18.7)      │
              │  redis (Redis 8.12, broker)      │
              └──────────────────────────────────┘
                             ↓ services externes
   recherche-entreprises.api.gouv.fr | RNE INPI | VIES | OAuth (Google/Microsoft/Apple)
   LiteLLM (modèles IA) | PaddleX Serving distant (PaddleOCR-VL) | S3 (fichiers)
```

Le frontend appelle l'API en relatif (`/api/v1`, `VITE_API_URL` sinon) : en pratique le trafic
applicatif passe par le nginx du conteneur frontend.

---

## Services Docker Compose

`docker-compose.yml` sert au développement comme à la production. Tous les services Kerpta sont
construits localement (`pull_policy: build`, images `kerpta/*`).

| Service | Conteneur | Image de base | Rôle | État VPS (2026-12-10) |
|---|---|---|---|---|
| `postgres` | kerpta-postgres | `postgres:18.7-alpine` (`docker/postgres/Dockerfile`) | base `kerpta` (+ bases `litellm`, `postgres`) | Up (healthy) |
| `redis` | kerpta-redis | `redis:8.12-alpine` (`docker/redis/Dockerfile`), `--appendonly yes` | broker et résultats Celery | Up (healthy) |
| `supabase-auth` | kerpta-auth | `supabase/gotrue:v2.158.1` | authentification OAuth | Up |
| `api` | kerpta-api | `python:3.12-slim` (`backend/Dockerfile`) | FastAPI | Up |
| `worker` | kerpta-worker | même image que l'api | `celery -A app.tasks.celery_app worker --concurrency=2` | Up |
| `frontend` | kerpta-frontend | `node:22-alpine` (build) puis `nginx:alpine` | SPA statique + proxy `/api` | Up |
| `litellm` | kerpta-litellm | `ghcr.io/berriai/litellm:main-latest` (tag flottant) | proxy IA | **non démarré** |

- Pas de service Celery Beat : la planification déclarée dans `app/tasks/celery_app.py`
  (`generate-recurring-invoices`, tous les jours à 6 h) **ne tourne pas**.
- `litellm` n'a pas de profil Compose : un `docker compose up -d` sans nom de service le
  démarrerait. Il ne tourne pas parce que les déploiements nomment explicitement les services.
  La plateforme est configurée (en base) pour joindre `litellm:4000` : tant que le conteneur est
  arrêté, l'extraction IA des imports échoue (503 « LiteLLM non joignable »).
- vLLM, Ollama et DocuSeal sont présents en commentaire dans le compose, non déployés.
- Les migrations Alembic s'appliquent seules, par trois chemins :
  - au démarrage de tout conteneur construit depuis `backend/Dockerfile`, donc `api` **et** `worker`
    (`backend/entrypoint.sh` : `set -e` puis `alembic upgrade head`) ; une migration en échec arrête le
    conteneur avant qu'il serve et `restart: unless-stopped` le relance en boucle (api et worker hors service) ;
  - au démarrage de l'application (`lifespan` de `app/main.py`, `alembic upgrade head`, délai 60 s) ; un
    échec n'y est qu'un avertissement, l'application continue sur l'ancien schéma ;
  - par le seul `git pull` : `./backend` est monté dans `/app` et uvicorn tourne en `--reload`, un fichier
    Python nouveau de `backend/` (une migration en est un) recharge l'api, qui relance `lifespan`, avant toute
    reconstruction et même si seul le frontend devait être déployé (déduit du code, non essayé). Le `worker` ne
    l'applique qu'à son redémarrage.
  Alembic passe toutes les migrations d'une montée dans une seule transaction : une migration qui échoue ne
  laisse rien. Tête du dépôt : `0032` (32 migrations) ; **serveur de test en `0031`** (appliquée le 2026-12-15 avec
  `ddad12d`, sur autorisation écrite d'Emmanuel), `0032` non appliquée : tant qu'elle ne l'est pas, `beta` ne se
  déploie pas par `git pull` (voir « Déploiement d'une migration »).
- Configuration de développement encore active sur le VPS : `uvicorn --reload`, montage
  `./backend:/app`, `DEBUG=true` par défaut, `KERPTA_DEV_RESET_CONTENT=true` (réécrit la table
  `platform_content` depuis `app/platform/seed.py` à chaque démarrage ; sans effet visible depuis
  l'étape 6 de la refonte, la vitrine ne lisant plus cette table). À retirer avant une mise en
  service.

### Versions épinglées (incidents du 2026-12-09)

- **PostgreSQL** : `FROM postgres:18.7-alpine`. Jamais de tag flottant (`postgres:alpine` est
  passé en 19 et a refusé les données 18). Changement de majeure = `pg_upgrade` planifié, jamais un
  simple rebuild.
- **Redis** : `FROM redis:8.12-alpine` (8.12.2 en service), même règle.
- **Celery** (`backend/requirements.txt`) : `celery==5.4.0`, `redis==5.2.0`, et les dépendances
  transitives épinglées `kombu==5.6.2`, `amqp==5.4.2`, `billiard==4.3.2`, `vine==5.1.0`
  (kombu 5.7 non épinglé exigeait redis-py >= 6.1 et bloquait le worker). Monter celery, redis et
  kombu ensemble, jamais séparément. Repli possible : `kombu==5.5.4`.
- Reste flottant : `ghcr.io/berriai/litellm:main-latest`, `nginx:alpine`, `node:22-alpine`,
  `python:3.12-slim`.

---

## Données PostgreSQL : volume, sauvegarde, restauration

### Volume

- Volume nommé `postgres_data` (nom Docker `kerpta_postgres_data`) monté sur
  **`/var/lib/postgresql`** (disposition officielle des images 18+ ; les données sont dans
  `18/docker`, le `PGDATA` de l'image). Ne jamais revenir à un montage sur `/var/lib/postgresql/data`.
- `redis_data` monté sur `/data`.
- Ancien volume anonyme `f002720f7bdec2de21689c05188195e65b0e9e84f89586ce89ca34909cd01847`
  (vraies données de mars à décembre 2026) : conservé comme seconde copie, **ne pas supprimer**
  tant que la nouvelle disposition n'est pas validée (suppression = action soumise à validation).
- **Ne jamais lancer `docker volume prune`.**

### Sauvegarde

Aucune sauvegarde automatique en place (crontab de l'utilisateur `claude` vide ; crontab root non
vérifiée). Sauvegardes manuelles existantes dans `/opt/kerpta/backups/` (ignoré par git, droits
600) : `pgdata-anon-20261209-162207.tar.gz` (copie complète du volume, 22,98 Mo) et
`pgdata-named-20261209-162207.tar.gz` (volume nommé avant copie, vide).

Sauvegarde du volume (archive de fichiers, à faire base arrêtée pour une copie cohérente) :

```bash
cd /opt/kerpta
docker compose stop api worker supabase-auth postgres
docker run --rm -v kerpta_postgres_data:/v:ro -v /opt/kerpta/backups:/b alpine \
  tar czpf /b/pgdata-$(date +%Y%m%d-%H%M%S).tar.gz -C /v .
chmod 600 /opt/kerpta/backups/*.tar.gz
docker compose up -d --no-deps postgres && docker compose up -d supabase-auth api worker
```

Sauvegarde logique à chaud (alternative) :

```bash
docker exec kerpta-postgres pg_dump -U postgres -d kerpta | gzip > /opt/kerpta/backups/kerpta-$(date +%Y%m%d).sql.gz
```

### Sauvegarde automatique vers S3 (prévue : plus tard, sur accord d'Emmanuel)

Demande d'Emmanuel du 2026-12-11, notée pour plus tard. **Rien n'est construit** : pas de
sauvegarde automatique, Celery Beat ne tourne pas (voir « Services Docker Compose »), crontab de
`claude` vide. Le moyen de planification sera choisi par l'architecte le moment venu.

**Besoin** : une sauvegarde automatique et régulière des données de Kerpta, envoyée hors du VPS
sur un stockage S3, avec une restauration réellement essayée.

**À sauvegarder** (vérifié dans `docker-compose.yml` et le code le 2026-12-11) :
- la base `kerpta` : données de l'application **et** comptes de l'authentification. GoTrue se
  connecte à la même base (`GOTRUE_DB_DATABASE_URL` = `.../${POSTGRES_DB:-kerpta}?search_path=auth`),
  ses tables sont dans le schéma `auth`. Elle contient aussi des secrets en clair : identifiants
  S3 de plateforme (`platform_config.api_keys`), connexions de stockage des organisations
  (`organization_storage_configs`), clés des fournisseurs IA. Les logos sont en base
  (`organization_logos.logo_b64`) ;
- la base `litellm` du même serveur PostgreSQL (configuration du proxy IA, `STORE_MODEL_IN_DB`) ;
- les rôles PostgreSQL (objets globaux, hors des bases) ;
- non concernés : le fichier `/opt/kerpta/.env` (décision 4 ci-dessous : ses secrets sont gardés
  dans Bitwarden, il ne part pas dans la sauvegarde) ; Redis (file d'attente et résultats Celery,
  pas de donnée de référence ; à confirmer par l'architecte) ; le code (dépôt git).

**Fichiers produits et importés** : ils ne sont pas sur le VPS. PDF générés (`services/pdf.py`,
`billing.py`), pièces jointes, RIB et fichiers d'import sont envoyés par `upload_document`
(`services/storage.py`) sur le **S3 unique de plateforme** ; la base n'en garde que l'URL. Sans S3
de plateforme configuré, `upload_document` rend `None` et le fichier n'est pas conservé. Une
sauvegarde de la base seule restaure donc des liens vers ce S3 : la protection des fichiers
(versionnement du compartiment) reste une question ouverte, ci-dessous.

**Décisions du 2026-12-11** :
1. **Espace S3 séparé** de celui des fichiers de la plateforme, avec des identifiants dédiés qui ne
   servent qu'à la sauvegarde (jamais dans le dépôt, jamais dans `platform_config`). Choix délégué
   par Emmanuel à l'orchestrateur. Raison : les identifiants du S3 de la plateforme sont en clair
   dans la base (`platform_config.api_keys`) ; qui lit la base ne doit pas pouvoir atteindre ni
   effacer les sauvegardes. Le compartiment et ses identifiants sont créés au moment de la
   réalisation.
2. **Conservation** : les 7 dernières sauvegardes quotidiennes, rien au-delà (pas de sauvegarde
   hebdomadaire ni mensuelle). Une sauvegarde plus ancienne que la septième est supprimée
   automatiquement.
3. **Clé de chiffrement** gardée dans Bitwarden (hors du VPS et hors du S3 de sauvegarde). Sans
   elle, aucune restauration n'est possible.
4. **Le `.env` ne part pas dans la sauvegarde.** Ses secrets sont gardés dans Bitwarden. La
   procédure de restauration dira de recréer `/opt/kerpta/.env` depuis Bitwarden. Conséquence :
   chaque changement d'un secret du `.env` (y compris les identifiants OAuth réécrits par
   l'écran super-admin `PUT /api/v1/config/oauth`, qui écrit dans `.env`) doit être reporté dans
   Bitwarden, sinon la restauration repartirait d'une valeur périmée.

**Critères** :
- une sauvegarde par jour, sans intervention ;
- chiffrée avant de quitter le VPS (obligatoire, ne serait-ce que pour les secrets contenus dans la
  base), avec la clé de la décision 3 ;
- envoyée dans l'espace S3 de la décision 1, avec ses identifiants dédiés ;
- au plus 7 sauvegardes présentes dans l'espace après chaque exécution : la plus ancienne est
  supprimée au-delà (décision 2) ;
- un échec se voit : alerte envoyée (destinataire à choisir, ci-dessous), pas seulement une ligne
  de journal ;
- restauration complète essayée dans une base temporaire (bases `kerpta` et `litellm`, rôles),
  avec un contrôle de contenu (par exemple version Alembic et nombre de lignes de tables clés), et
  rejouée régulièrement ; le `.env` y est recréé depuis Bitwarden (décision 4) ;
- procédure de sauvegarde et de restauration écrite ici et dans `docs/Humain/07`.

**Reste ouvert** (réponse par défaut entre parenthèses) :
- versionnement des fichiers du S3 de la plateforme (l'activer chez son fournisseur, sans copie
  par Kerpta) ;
- moyen de planification (choisi par l'architecte au moment de la réalisation ; Celery Beat ne
  tourne pas aujourd'hui) ;
- destinataire de l'alerte en cas d'échec (Emmanuel, par email).

**Réalisation** : plus tard, sur accord d'Emmanuel.

### Restauration (procédure du 2026-12-09)

1. Arrêter : `cd /opt/kerpta && docker compose stop api worker frontend supabase-auth postgres`.
2. Si le code est en cause : `git revert` de la fusion fautive sur `beta` (machine locale), push,
   puis `git pull origin beta` sur le VPS. Garder au minimum `FROM postgres:18.7-alpine`.
3. Données, au choix :
   - remonter l'ancien volume anonyme : dans le service postgres,
     `- pgdata_orig:/var/lib/postgresql`, et dans `volumes:`
     `pgdata_orig: { external: true, name: f002720f7bdec2de21689c05188195e65b0e9e84f89586ce89ca34909cd01847 }` ;
   - ou restaurer une archive dans un **nouveau** volume :
     `docker volume create kerpta_pg_restore && docker run --rm -v kerpta_pg_restore:/v -v /opt/kerpta/backups:/b alpine tar xzpf /b/<archive>.tar.gz -C /v`,
     puis le monter sur `/var/lib/postgresql`.
4. `docker compose up -d --no-deps postgres`, vérifier
   `docker exec kerpta-postgres psql -U postgres -d kerpta -c "SELECT version_num FROM alembic_version;"`,
   puis démarrer le reste.

---

## Déploiement

### Phase beta (actuelle) : déploiement explicite

Plus aucun hook d'auto-déploiement : le hook local PostToolUse « git push -> docker compose up -d
--build » a été retiré le 2026-12-09 (il avait démarré la stack en cascade et provoqué l'incident
postgres). Chaque étape est déployée à la main, explicitement, après fusion sur `beta`, revue
acceptée et contrôles GitHub verts sur le SHA déployé (voir « Contrôles automatiques ») :

```bash
ssh -i ~/.ssh/kerpta_deploy claude@kerpta.fr \
  "cd /opt/kerpta && git pull origin beta && docker compose up -d --build <services>"
```

- Rebuild sélectif : `backend/` -> `api worker` ; `frontend/` -> `frontend` ;
  `docker-compose.yml` ou `.env` -> services concernés. Ne pas lancer `up -d` sans nom de service
  (démarrerait `litellm`).
- Attention : `depends_on` démarre en cascade postgres / redis / auth / api.
- Accès : utilisateur `claude` (Docker uniquement, pas root), clé `~/.ssh/kerpta_deploy` ; secours
  Tailscale `claude@100.118.236.48` si fail2ban bloque `kerpta.fr`.
- Vérification : `docker ps --format 'table {{.Names}}\t{{.Status}}' | grep kerpta`,
  `curl -s https://kerpta.fr/health`, version Alembic, `docker logs kerpta-api --tail 30` en cas
  de redémarrage en boucle. Si le cache Docker sert une ancienne version du frontend :
  `docker compose build --no-cache frontend`.

### Déploiement d'une migration

Un `git pull` qui apporte une migration l'applique (voir « Services Docker Compose » ; déduit du code, non essayé). Une migration ne se déploie que
sur autorisation écrite d'Emmanuel, par l'exploitant, dans cet ordre :

1. **Avant tout `git pull`** : sauvegarde de la base hors du dépôt, puis contrôle qu'elle n'est pas vide :
   `docker exec kerpta-postgres pg_dump -U postgres -Fc kerpta > ~/kerpta-avant-<révision>-AAAAMMJJ.dump`
   puis `docker exec -i kerpta-postgres pg_restore -l < ~/kerpta-avant-<révision>-AAAAMMJJ.dump | head`.
2. Lecture seule (transaction `READ ONLY`, aucun nom de client affiché) : `SELECT version_num FROM
   alembic_version;` (révision précédente attendue) et les contrôles propres à la migration (pour `0031` :
   requêtes de doublons de `docs/usine/numerotation-par-societe/spec.md`, « Déploiement », attendu aucune ligne).
   Une anomalie : ne pas déployer.
3. `git pull` (la migration s'applique ; déduit du code, non essayé), vérifier aussitôt `alembic_version`, le journal de l'api (pas de
   « Alembic a retourné une erreur ») et l'effet attendu de la migration ; puis reconstruire les services
   modifiés (leur `entrypoint.sh` ne fait plus rien, base déjà en tête).
4. **Retour arrière, dans cet ordre** : d'abord, avec le code qui contient encore la migration,
   `docker exec kerpta-api alembic downgrade <révision précédente>` ; ensuite seulement, ramener le code
   (`git reset --hard <SHA d'avant>`) et reconstruire (`docker compose up -d --build api worker frontend`).
   Enchaîner les deux sans redémarrer `api` ni `worker` entre elles : un redémarrage avec le code qui contient
   encore la migration la réappliquerait (`entrypoint.sh`, `lifespan` ; déduction, non essayée).
   L'ordre inverse laisse la base à une révision que l'ancien code ne connaît pas : au redémarrage suivant,
   `entrypoint.sh` échoue et `api` et `worker` ne démarrent plus. Si la descente refuse (pour `0031` : un
   même numéro apparaît plusieurs fois dans l'une des six colonnes à unique globale, deux sociétés, ou pour les
   documents fournisseurs deux fournisseurs d'une même société), ne rien forcer : Emmanuel décide ; restaurer la sauvegarde
   perdrait tout ce qui a été écrit depuis.

### Contrôles automatiques (GitHub Actions, toute branche sauf `main`)

Référence des tests. Rien ne se lance en local (ni `npm`, ni `tsc`, ni `pytest`, ni build).

- **Déclenchement** : tout envoi (push) sur une branche autre que `main` lance le workflow
  `Verification` (`.github/workflows/verification.yml`), sans action humaine. Droits du jeton en
  lecture seule (`contents: read`), aucun secret du dépôt, déclenchement `push` seulement.
- **Job `frontend`** (Node 22) : `npm ci` depuis `package-lock.json`, `npm run type-check`
  (`tsc --noEmit`), `npm run test` (vitest), `npm run build` (`tsc -b && vite build`). Une étape
  en échec n'empêche pas les suivantes de tourner (inventaire complet en un passage), mais le job
  reste en échec.
- **Job `backend`** (Python 3.12) : `pip install -r backend/requirements.txt`, tests de la
  commande de vérification (`pytest scripts/`), puis `pytest tests/ -v -rs` dans `backend/`.
  Base : service PostgreSQL 18 (`postgres:18-alpine`) créé pour l'exécution et détruit avec elle,
  joint par `localhost` ; valeurs de configuration factices (`DATABASE_URL` vers cette base,
  `SECRET_KEY`, `SUPABASE_JWT_SECRET`, `APP_ENV=test`) ; elle ne peut pas joindre la base du
  serveur. Les tests qui demandent la fixture `db` ou `client` (`backend/tests/conftest.py`)
  s'y connectent : le schéma y est créé une fois par exécution par les migrations du dépôt
  (`alembic upgrade 0001`, `stamp 0005`, `upgrade head`), les tables sont vidées avant chaque
  test. Ils refusent toute base qui n'a pas `APP_ENV=test` et un nom finissant par `_test`
  (échec, pas saut). Règles : `.claude/rules/testing.md`.
  Avant les tests, une étape télécharge **Mustang-CLI 2.27.0** (validateur Factur-X EN 16931) depuis
  Maven Central, vérifie son SHA-256 (échec du job si l'empreinte ou le téléchargement échoue) et passe
  son chemin aux tests par `MUSTANG_CLI_JAR` ; il tourne sur le Java du runner (25, non figé). Détail :
  spec 06, « Validateur EN 16931 ». `ci.yml` ne le télécharge pas (au tableau).
- **Non lancés ici** : ruff, mypy `--strict`, couverture (décision D1 de
  `docs/usine/integration-continue/spec.md`) ; ESLint (inutilisable sans `eslint.config.*`) ;
  construction des images Docker.
- **Lire le résultat** (par SHA) : `gh run list --branch <branche>`, `gh run view <id>`
  (`--log-failed` pour les échecs), ou
  `gh api "repos/{owner}/{repo}/commits/<sha>/check-runs"`.
- **Barrière de déploiement** : `.claude/usine/config.json`, `verification_cmd` =
  `python3 scripts/ci_status.py`. Lancée par `usine.py verif`, elle interroge GitHub sur les
  contrôles du SHA de `HEAD` et rend 0 seulement si `frontend` et `backend` existent, sont terminés
  et ont réussi, et qu'aucun autre contrôle de ce SHA n'est en échec, annulé ou hors délai. Refus
  (code 1, message avec le SHA) si le commit n'est pas envoyé, si un contrôle manque, est en cours
  (pas d'attente) ou n'est pas vert, si GitHub est injoignable ou `gh` non authentifié. Sans cette
  vérification, `usine.py garde` refuse toute commande `docker compose up`. Un envoi de plusieurs
  commits n'a de contrôles que sur le dernier.
- Mesuré le 2026-12-11 sur `c7d2e6a` (exécution 48749575077, 59 s) : vitest 24 fichiers, 300
  tests passés ; `tsc` et build verts (avertissement de taille : un morceau de plus de 500 kB) ;
  pytest 36 passés, 14 désactivés (`tests/test_executions.py`, classe `TestWorkflowsIntegration`,
  « Necessite une session BDD async »), 0 échec ; `scripts/` 12 passés.
- Mesuré le 2026-12-11 sur `2e0af14` (branche `recherche-organisations`, exécution 48780871867) :
  vitest 25 fichiers, 305 tests passés ; `tsc` et build verts ; pytest 73 passés (dont 33 sur la
  base jetable), 14 désactivés, 0 échec ; `scripts/` 12 passés.
- Mesuré le 2026-12-11 sur `67aa12b` (branche `setup-securite`, exécution 48846835782) : pytest
  213 passés (dont 140 du sujet `setup-securite`, sur la base jetable et l'application réelle de
  `main.py`), 14 désactivés, 0 échec ; `scripts/` 12 passés ; job `frontend` vert.

### Tests dans le build Docker

- **Frontend** : `frontend/Dockerfile` (Node 22 Alpine, `npm install`) exécute `npm run test`
  (vitest) **avant** `npm run build` : un test rouge ou une erreur TypeScript bloque l'image au
  déploiement. Ce n'est plus la première ligne de contrôle : les mêmes tests et le même build
  tournent avant, chez GitHub.
- **Backend** : pytest n'est pas lancé au build. Sur le serveur,
  `docker compose exec api pytest tests/ -v` reste possible mais teste le code déjà déployé ; ce
  n'est plus la référence et cela ne compte pas pour la barrière ; les tests qui demandent la base
  y échouent volontairement (garde de base jetable). Tests présents :
  `tests/test_executions.py`, `tests/services/test_auth_service.py`,
  `tests/services/test_invoices.py`, et sur la base jetable `tests/test_database_fixture.py`,
  `tests/test_organization_search.py`, `tests/test_ai_membership.py`, `tests/test_setup_closed.py`,
  `tests/test_setup_fresh_install.py` (ces deux derniers par la fixture `main_client`,
  application réelle de `main.py`, middleware compris).

### Phase prod (cible) : GitHub Actions

Fichiers `.github/workflows/ci.yml` (sur PR vers `main` / `develop` : ruff, mypy `--strict`,
pytest avec couverture >= 80 %, `npm ci`, `type-check`, vitest ; pas de build) et `deploy.yml`
(sur push `main` : build et push des images API et frontend sur GHCR, puis SSH et
`docker compose pull/up`). Ils sont distincts de `verification.yml` (contrôles de `beta` et des
branches de travail, ci-dessus) et n'ont pas été modifiés par lui. **`deploy.yml` est non
opérationnel en l'état** (constaté, non modifié : on ne touche pas aux workflows sans
instruction ; `ci.yml` ne reçoit volontairement pas `workflow_call`, cela rendrait `deploy.yml`
exécutable et toucherait la production) :
- `deploy.yml` appelle `ci.yml` comme workflow réutilisable, mais `ci.yml` ne déclare pas
  `workflow_call` ;
- `deploy.yml` utilise `docker-compose.prod.yml`, qui n'existe pas, et l'utilisateur SSH `deploy`,
  alors que le VPS utilise `claude` ;
- le compose construit les images localement (`pull_policy: build`) : un `pull` GHCR n'aurait pas
  d'effet.

Stratégie de branches cible : `main` (protégée, production) <- `develop` <- `feature/xxx` /
`fix/xxx`. En beta, tout passe par `beta` (une branche ou un worktree par sujet, fusionné sur
`beta`).

---

## Stockage des fichiers

### Principe (cible)

Kerpta est une application de **données**, pas de stockage : chaque organisation configure son
propre espace (FTP / SFTP, Google Drive, OneDrive, Dropbox, S3-compatible) dans Paramètres ->
Stockage, et seuls les chemins / URLs sont en base. Avantages : RGPD, coût, souveraineté. Pas de
MinIO.

### État réel du code

- Les connexions par organisation sont enregistrées (`organization_storage_configs`, routes
  `/api/v1/storage/connections`, `/connect`, `/test`), providers acceptés : `s3`, `ftp`, `sftp`,
  `google_drive`, `onedrive`, `dropbox`.
- **Mais l'envoi de fichiers passe par un S3 unique de plateforme** (`platform_config.api_keys->'s3'`,
  configuré par le super-admin) : `services/storage.py` (`upload_document`, `require_active_storage`)
  et `app/storage/s3.py` (`S3Adapter`, seul adaptateur implémenté). Pièces jointes, RIB et fichiers
  d'import y sont stockés ; les PDF sont compressés (pikepdf) avant envoi.
- Les identifiants de stockage sont écrits en JSONB **en clair** : `STORAGE_ENCRYPTION_KEY` existe
  dans la configuration mais n'est utilisée nulle part.
- Les adaptateurs FTP / SFTP / Drive / OneDrive / Dropbox restent à écrire.

---

## Sécurité

En place :
- HTTPS par le nginx de l'hôte (Let's Encrypt), fail2ban sur le SSH.
- JWT Supabase vérifiés côté API en **HS256** (secret partagé `SUPABASE_JWT_SECRET`), pas RS256.
  `decode_supabase_jwt` n'exige pas la présence de `exp` et accepte un secret vide (seul
  `finalize` refuse ce cas) : au tableau.
- Assistant `/setup*` : 404 dès que l'installation n'est plus neuve, garde dans l'application
  (voir « Premier démarrage »). Le rôle super-admin ne s'obtient plus que par l'assistant d'une
  installation neuve, ou à la main en base (plus de promotion automatique, spec 05).
- Filtre `organization_id` dans chaque requête SQL du code (isolation effective).
- CORS limité à `settings.CORS_ORIGINS`.
- Aucun secret dans le dépôt (`.env` sur le serveur uniquement, `.env.example` versionné).

Limites constatées :
- RLS : activée par la migration `0001` sur une partie des tables (politique `org_isolation`
  basée sur `auth.uid()`), mais l'API se connecte avec le superutilisateur `postgres`, qui
  contourne la RLS. La RLS n'apporte donc pas de seconde barrière aujourd'hui.
- Pas de journal d'audit général (seulement `platform_admin_log`), pas de rate limiting
  applicatif, pas de sauvegarde automatique.
- Fichier non suivi `/opt/kerpta/provider_token` sur le VPS (préexistant, à examiner : secret
  possible).

---

## Premier démarrage : assistant de configuration

Une page Jinja2 à trois onglets servie par FastAPI sur `/setup/` (`app/setup/`,
`templates/setup/index.html`), indépendante du frontend React. Spec de la fermeture :
`docs/usine/setup-securite/spec.md`.

**Installation neuve ou terminée** (`setup/service.is_fresh_install`, une requête) : l'installation
est **neuve** seulement si la base répond, qu'aucune ligne de `platform_config` n'a
`setup_completed = true` et qu'aucun compte n'a `users.is_platform_admin = true`. Sinon elle est
**terminée**, y compris quand l'état ne peut pas être lu (base injoignable, table absente, toute
erreur) : l'erreur ferme l'assistant. Aucune route ne remet `setup_completed` à faux ni ne retire
le rôle super-admin.

**Garde** (`SetupRedirectMiddleware`, `main.py`), pour tout chemin qui commence par `/setup`,
quelle que soit la méthode, avant tout routage, toute lecture du corps et toute validation :
- installation terminée : `404 {"detail": "Not Found"}`, identique à une route inexistante ; rien
  n'est lu, écrit ni appelé (`.env`, base, socket Docker, réseau) ;
- installation neuve : la requête passe ; une réponse 405 (méthode non permise sur un chemin
  qui existe pour une autre méthode, par exemple `GET /setup/oauth`) est remplacée par le même 404.
La garde est dans l'application et non dans nginx : l'api est joignable sans passer par le nginx
du frontend (`api.<domaine>`, port 8000 de l'hôte). Les autres chemins gardent leur comportement :
tant que `setup_completed` n'est pas vrai (ou en cas d'erreur de lecture), redirection vers
`/setup/` ou `/setup/dbb`, sauf la liste blanche (`/health`, `/static`, `/api/v1/platform`,
`/api/v1/config/providers`, `/api/v1/invitations`, documentation de l'API).

**Routes** (ouvertes pendant l'installation neuve seulement) :

| Route | Effet |
|---|---|
| `GET /setup/` | page des trois onglets ; onglet choisi d'après `setup_step` (1 base, 2 OAuth, 3 administrateur) |
| `GET /setup/dbb` | 302 vers `/setup/` (cible des redirections du middleware) |
| `POST /setup/dbb` | connexion PostgreSQL avec les valeurs saisies (erreur du pilote affichée dans la page, 422), puis écriture de `DATABASE_URL` et `SECRET_KEY` dans `.env` (monté en écriture dans l'api), `alembic upgrade head`, création ou mise à jour de la ligne `platform_config` (`setup_step = 2`) ; 303 vers `/setup/` |
| `POST /setup/oauth` | fournisseurs (Google, Microsoft, Apple, GitHub, LinkedIn, Facebook, X, Discord, Salesforce, OIDC libre) écrits dans `.env` et `platform_config.oauth_config`, `base_url`, `auth_url`, `setup_step = 3`, recréation de `kerpta-auth` par le socket Docker ; 303 vers `/setup/` |
| `POST /setup/api/finalize` | désigne le super-admin (ci-dessous) |

Aucune route de diagnostic : `GET /setup/api/status`, `GET /setup/api/auth-health`,
`POST /setup/api/test-db`, `GET /setup/api/debug-auth`, `GET /setup/oauth` et `GET /setup/admin`
n'existent pas (404, jamais 405).

**Onglet « Base de données »** : hôte, port, base et utilisateur préremplis depuis
l'environnement ; **le mot de passe n'est jamais prérempli** ni renvoyé dans une page, y compris la
page d'erreur : l'installateur saisit celui choisi dans `install.sh`. Pas de bouton « Tester la
connexion » : « Enregistrer et continuer » teste la connexion.

**`POST /setup/api/finalize`** (onglet « Administrateur », après la connexion OAuth) : jeton
`Authorization: Bearer` vérifié comme dans le reste de l'application (`decode_supabase_jwt` :
HS256, `SUPABASE_JWT_SECRET`, expiration si le jeton la porte). Réponses :
- `SUPABASE_JWT_SECRET` vide : 503 `{"ok": false, "error": "Secret d'authentification absent :
  compléter le .env"}` ;
- en-tête absent, jeton refusé (signature, `alg`, expiration), `sub` ou `email` absent : 401
  `{"ok": false, "error": "Jeton de connexion invalide"}` ;
- installation plus neuve au moment de l'écriture : 404 `{"detail": "Not Found"}` ;
- autre erreur : 500 `{"ok": false, "error": "Erreur lors de la création de l'administrateur"}`
  (détail dans le journal du serveur seulement) ;
- succès : 200 `{"ok": true, "redirect": "/"}` ; le compte est créé ou mis à jour avec
  `is_platform_admin = true`, et `setup_completed = true` sur la ligne `platform_config`.
Le contrôle « installation neuve » et l'écriture se font dans une même transaction, sous
`pg_advisory_xact_lock` (clé `SETUP_LOCK_KEY = 2**31`, forme à une clé `bigint` ; la numérotation
prend la forme à deux clés `integer`, que PostgreSQL range dans un espace de verrous distinct : aucune
collision possible, spec 02, « Numérotation : unicité et verrou ») : de
deux appels simultanés, le second voit le super-admin du premier et n'écrit rien (vérifié à la
lecture, pas en concurrence réelle). Dès la requête suivante, tout `/setup*` répond 404.

**Fenêtre d'installation** : pendant une installation neuve, toute personne qui joint l'api peut
utiliser l'assistant (pas de code d'installation à usage unique) ; elle ne peut ni y lire le mot
de passe de la base, ni désigner un super-admin sans un vrai compte connecté. `POST /setup/dbb`
permet d'y essayer des mots de passe PostgreSQL sans limite (au tableau).

**Cas non couvert** : un `finalize` réussi alors qu'aucune ligne `platform_config` n'existe
(`POST /setup/dbb` jamais passé) crée le super-admin sans enregistrer `setup_completed` :
l'assistant est fermé (un super-admin existe) et le middleware redirige les autres routes vers
`/setup/`, donc l'application est inaccessible. Au tableau. Plus généralement, tout état
« super-admin existant mais `setup_completed` faux ou absent », et toute base illisible, donne
le même résultat (assistant fermé, autres routes redirigées) : choix de la spec (l'erreur ferme),
réparation à la main en base.

Authentification : OAuth uniquement (Google, Microsoft, Apple), `GOTRUE_EXTERNAL_EMAIL_ENABLED=false`.
`GOTRUE_DISABLE_SIGNUP` vaut `false` dans le compose : tout compte OAuth peut se créer, l'accès aux
organisations est contrôlé par Kerpta (invitations, demandes d'adhésion, rôles).

Variables OAuth (écrites par l'assistant) : `GOTRUE_EXTERNAL_<FOURNISSEUR>_*` avec le nom du
fournisseur en majuscules (`GOOGLE`, `MICROSOFT`, `APPLE`...), `GOTRUE_EXTERNAL_OIDC_*` pour le
fournisseur libre, callback `https://auth.kerpta.fr/auth/v1/callback`. L'assistant écrit
`GOTRUE_EXTERNAL_MICROSOFT_*` et non `GOTRUE_EXTERNAL_AZURE_*` (nom attendu par GoTrue pour
Microsoft, à confirmer) : au tableau.

### OAuth : prérequis par provider

- **Google** : Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 (~1 h).
- **Microsoft** : Azure Portal -> App registrations (~1 h).
- **Apple** : Apple Developer -> Service ID + clé privée `.p8` (~2 h, optionnel).

---

## Installation initiale

Prérequis : VPS Debian 12 / Ubuntu 22.04+ (2 vCPU / 4 Go min), Docker + plugin compose, DNS
`kerpta.fr`, `www`, `api`, `auth` vers le VPS, nginx + certbot sur l'hôte.

```bash
cd /opt/kerpta
git clone https://github.com/kervizic/kerpta.git .
bash install.sh          # génère .env et les secrets, puis docker compose build && up -d
```

`install.sh` attend que l'api réponde sur `http://localhost:8000/health` avant d'afficher
l'adresse de l'assistant. Puis l'assistant `/setup/` (voir « Premier démarrage »), qui se ferme
au premier super-admin désigné. Vérification : `curl https://kerpta.fr/health` ->
`{"status":"ok"}`.

---

## Infrastructure : progression (cible)

- **Phase 1** (0-500 utilisateurs) : un VPS OVH, tout en Docker Compose (situation actuelle).
- **Phase 2** (500-5 000) : séparer api + Celery et postgres + redis sur deux VPS.
- **Phase 3** (5 000+) : OVH Managed Kubernetes (api et workers en autoscaling, Celery Beat en
  singleton, base managée). Mêmes images.

---

## Signature électronique : DocuSeal (prévu, non déployé)

Choix : DocuSeal (AGPL-3.0, un conteneur, API REST, webhooks), sur `sign.kerpta.fr`, base
séparée dans le même PostgreSQL. État : service commenté dans le compose, aucune route ni service
backend ; seules les colonnes `quotes.signature_status`, `signature_request_id`, `signed_at`,
`signed_pdf_url` existent. Spécification : `docs/Agent/11 - Signature Électronique.md`.

---

## Licence AGPL-3.0

Quiconque utilise le code modifié pour fournir un service réseau doit publier ses modifications.

En-tête obligatoire dans chaque fichier source :
```python
# Kerpta - Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html
```

Fichiers à la racine : `LICENSE`, `README.md` (absent au 2026-12-10), `CONTRIBUTING.md` (absent).
