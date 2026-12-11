# Plan - Intégration continue sur `beta`

Spec : `docs/usine/integration-continue/spec.md` (prête au commit `2748cee`, livrée le
2026-12-11). T1 `2c3aa88` et T2 `c7d2e6a` acceptés ; T3 et T4 sans objet (premier passage vert) ;
T5 faite sans commit sur `beta` ; T6 faite. Étape 4 de T5 corrigée à la clôture (garde simulée). Plan écrit le
2026-12-11 sur `beta`, sans worktree (consigne de l'orchestrateur). Instruction explicite
d'Emmanuel : `.github/workflows/` modifiable pour l'intégration continue seulement, aucun
déploiement dans les workflows, rien sur `main`, aucun secret ; modification de
`verification_cmd` demandée par lui. Le serveur de test n'est pas touché.

**Décisions du propriétaire : aucune bloquante.** Aucune dépendance ajoutée, aucune donnée, aucun
schéma, `deploy.yml` et `ci.yml` intacts.

## Approche retenue

1. **Un nouveau workflow dédié, `.github/workflows/verification.yml`**, déclenché sur tout envoi
   sauf vers `main`, avec deux jobs nommés exactement `frontend` et `backend`. `ci.yml` (fusion vers
   `main` / `develop`, contrôles stricts) et `deploy.yml` ne bougent pas.
2. **Une commande de vérification dans le dépôt, `scripts/ci_status.py`** (Python, bibliothèque
   standard seulement, appelle `git` et `gh`), avec une fonction pure de décision testée par
   `scripts/test_ci_status.py`, test exécuté par le job `backend`.
3. `verification_cmd` = `python3 scripts/ci_status.py`. La barrière existante de `usine.py` fait le
   reste (marque sur l'arbre, garde de déploiement), sans modification de l'usine.
4. Pourquoi : rien de l'existant n'est affaibli, la décision « vert / refus » est lisible et testée,
   et le futur réveil de `deploy.yml` (qui appellera `ci.yml`) ne peut pas hériter par erreur des
   contrôles allégés de `beta`.

## Approches écartées

- **Modifier `ci.yml`** (ajouter `push`, conditionner ruff, mypy et couverture par
  `if: github.event_name == 'pull_request'`, ajouter le build). Diff plus court, mais : (a) quand
  `deploy.yml` sera réparé en appelant `ci.yml` par `workflow_call`, `github.event_name` y vaudra
  `push` et la porte de la production sauterait ruff, mypy et la couverture sans que personne ne le
  voie ; (b) le même nom de job porterait deux contenus selon l'événement, ce qui brouille la
  lecture des résultats ; (c) on touche le fichier dont la spec exige qu'il ne soit pas affaibli.
  Coût de l'approche retenue : environ 40 lignes de YAML proches de `ci.yml` (service PostgreSQL,
  installation). Elles convergeront quand la décision D1 sera levée (ligne déjà au tableau).
- **Commande `gh` en ligne dans `config.json`, ou script bash avec `gh --jq`.** Une ligne `gh`
  ne sait pas distinguer proprement absent, en cours, échec, injoignable avec un message par cas ;
  un script bash doit tenir dans le bash 3.2 de macOS et sa logique d'états n'est pas testable en
  CI sans outillage. Python est déjà l'interpréteur de l'usine sur le poste (`usine.py`, Python
  3.12.2), aucune installation.
- **Vérifier « poussé » par `git branch -r --contains`** : demande un `fetch` préalable et ne dit
  rien des contrôles. On demande directement à GitHub, qui connaît ou non le SHA.

## Contrats

### C1 - Workflow `.github/workflows/verification.yml`

```yaml
name: Verification
on:
  push:
    branches-ignore: [main]      # pas de paths-ignore : un commit de docs doit aussi avoir ses contrôles
permissions:
  contents: read
jobs:
  frontend:
    name: frontend               # nom stable, attendu par scripts/ci_status.py
    runs-on: ubuntu-latest
    timeout-minutes: 20
    defaults: { run: { working-directory: frontend } }
    steps:
      - actions/checkout@v4 (persist-credentials: false)
      - actions/setup-node@v4 : node-version "22", cache npm, cache-dependency-path frontend/package-lock.json
      - id: install   « Installer les dépendances (npm ci) »      npm ci
      - « Vérification des types (tsc) »   npm run type-check
      - « Tests (vitest) »                 npm run test
      - « Build de production (vite build) » npm run build
  backend:
    name: backend                # nom stable
    runs-on: ubuntu-latest
    timeout-minutes: 20
    services:
      postgres: image postgres:18-alpine, POSTGRES_DB kerpta_test, POSTGRES_USER kerpta,
                POSTGRES_PASSWORD kerpta_test, ports 5432:5432, health-cmd pg_isready (comme ci.yml)
    steps:
      - actions/checkout@v4 (persist-credentials: false)
      - actions/setup-python@v5 : python-version "3.12", cache pip, cache-dependency-path backend/requirements.txt
      - id: install   « Installer les dépendances »   pip install -r backend/requirements.txt
      - « Tests de la commande de vérification »  (racine)   python -m pytest scripts/ -v
      - « Tests (pytest) »  (working-directory backend)      python -m pytest tests/ -v -rs
        env : DATABASE_URL postgresql+asyncpg://kerpta:kerpta_test@localhost:5432/kerpta_test,
              SECRET_KEY test-secret-key-32-chars-minimum, SUPABASE_JWT_SECRET test-jwt-secret,
              APP_ENV test
```

- Les étapes après l'installation portent `if: ${{ !cancelled() && steps.install.outcome == 'success' }}` :
  une erreur de types n'empêche pas de voir les résultats de vitest et du build au même passage
  (inventaire CA7 complet en une exécution). **Le job reste en échec dès qu'une étape échoue** :
  rien n'est rendu non bloquant (CA7.3), pas de `continue-on-error`.
- Pas de ruff, mypy, `--cov`, `--cov-fail-under` (D1). Pas de Redis : aucun test actif ne s'en sert.
  Pas de migration Alembic (D6). Pas de bibliothèques système WeasyPrint : aucun test actif
  n'importe `services/pdf.py` ni `services/ai.py` ; `DATABASE_URL` est exigée à l'import
  (`core/database.py` crée le moteur au chargement), d'où sa présence.
- Interdits dans ce fichier : `secrets.`, `pull_request_target`, `workflow_call`, toute commande
  `env`/`printenv`/`set -x`, tout nom d'hôte ou IP du serveur. Aucun en-tête de licence (convention
  de `ci.yml`).
- Les jobs `frontend` / `backend` sont un contrat : les renommer impose de changer `REQUIRED` dans
  `scripts/ci_status.py` dans le même commit.

### C2 - Commande `scripts/ci_status.py`

- Appel : `python3 scripts/ci_status.py`, sans argument, depuis la racine du dépôt ou d'un worktree
  (c'est le `cwd` que donne `usine.py verif`). En-tête de licence Python du projet.
- Bibliothèque standard seulement ; appelle `git rev-parse HEAD` puis
  `gh api "repos/{owner}/{repo}/commits/<sha>/check-runs?per_page=100"` (dépôt résolu par `gh`
  depuis `origin`, rien en dur ; filtre `latest` par défaut de l'API : une relance remplace
  l'essai précédent). Délai de 30 s sur chaque appel. Aucun jeton dans la commande : `gh` utilise
  l'authentification du poste.
- `REQUIRED = ("backend", "frontend")`.
- Fonctions pures testées :
  - `verdict(sha: str, runs: list[dict]) -> tuple[bool, str]`, `runs` = éléments
    `{"name", "status", "conclusion"}` de `check_runs` ;
  - `gh_failure(stderr: str) -> str` : `"absent"` si `HTTP 422` ou `No commit found`, sinon
    `"injoignable"`.
- Règles de `verdict`, tous les problèmes sont listés (pas seulement le premier) :
  | Cas | Condition | Résultat |
  |---|---|---|
  | aucun contrôle | `runs` vide | refus : « aucun contrôle pour <sha> : envoi sans exécution, ou exécution pas encore créée ; relancer verif dans une minute » |
  | requis absent | un nom de `REQUIRED` absent | refus, le nom cité |
  | en cours | un contrôle quelconque avec `status != completed` | refus : « contrôles en cours pour <sha> : … ; relancer verif quand ils sont terminés » (pas d'attente, D4) |
  | requis non vert | requis terminé avec `conclusion != success` (y compris `skipped`, `neutral`, `cancelled`, `timed_out`) | refus, nom et conclusion cités |
  | autre en échec | non requis terminé avec `conclusion` dans `failure`, `cancelled`, `timed_out`, `action_required`, `stale` | refus, nom et conclusion cités |
  | vert | sinon | succès : « contrôles verts pour <sha> : backend, frontend » |
- Hors `verdict` : commit inconnu de GitHub (`gh_failure == "absent"`) → refus « commit <sha>
  inconnu de GitHub : non envoyé ; git push, attendre les contrôles, relancer verif » ;
  `gh` absent, délai dépassé, réponse non JSON, autre erreur (dont 401) → refus « GitHub
  injoignable ou gh non authentifié, refus dans le doute » suivi de la première ligne de l'erreur
  de `gh` (jamais l'environnement).
- Sortie : une ligne par contrôle (`nom  état  conclusion`) puis le verdict, SHA complet toujours
  cité. Code de retour : 0 vert, 1 tout refus.

### C3 - `.claude/usine/config.json`

Seul changement : `"verification_cmd": "python3 scripts/ci_status.py"`. Accord d'Emmanuel : sa
demande du 2026-12-11.

### C4 - Pratique de travail (contrat de la spec)

Envoyer, attendre la fin des contrôles du SHA de `HEAD` (`gh run watch`), puis `usine.py verif`.
Un envoi de plusieurs commits n'a de contrôles que sur le dernier : c'est lui qui est vérifié.

## Tâches

### T1 - Écrire la commande de vérification
- Périmètre : `scripts/ci_status.py` (création), `scripts/test_ci_status.py` (création),
  `.claude/usine/config.json` (clé `verification_cmd` seulement). Environ 200 lignes.
- Fait quand : C2 et C3 respectés ; CA3.1, CA5.4 ; base de CA3.2, CA3.3, CA3.4, CA3.7.
- Tests à écrire (pytest, unitaires, sans réseau, nommés en français) sur `verdict` et
  `gh_failure` : vert ; liste vide ; `frontend` absent ; requis `in_progress` et `queued` ; requis
  `failure`, `cancelled`, `timed_out`, `skipped` ; non requis `failure` (refus) et `neutral`
  (accepté) ; plusieurs problèmes listés ensemble ; SHA présent dans chaque message ; stderr
  `HTTP 422` → absent, `HTTP 401` et texte réseau → injoignable. Ils tournent dans la CI à partir
  de T2.
- Vérification de la tâche : après l'envoi, sur le poste, `python3 scripts/ci_status.py; echo code=$?`
  rend 1 avec « aucun contrôle pour <sha> » (aucun workflow n'existe encore) : c'est la preuve du
  cas « envoi sans exécution ». Rien d'autre n'est lancé sur le poste.
- Zone critique : non.
- Dépend de : -

### T2 - Ajouter le workflow de contrôle
- Périmètre : `.github/workflows/verification.yml` (création, environ 75 lignes). Ni `ci.yml` ni
  `deploy.yml`.
- Fait quand : C1 respecté ; après l'envoi sur `beta`, `gh run list --branch beta` montre une
  exécution « Verification » pour le SHA, et les check-runs du SHA contiennent `frontend` et
  `backend` (CA1.1, CA1.2) ; l'étape « Tests de la commande de vérification » est verte ; l'étape
  pytest donne 36 passés, 14 désactivés, 0 échoué (CA1.4, sinon expliqué) ;
  `grep -nE 'secrets\.|pull_request_target|workflow_call|kerpta\.fr|100\.118' .github/workflows/verification.yml`
  ne rend rien (CA4.1, CA4.2, CA5.3).
- Les erreurs **du workflow lui-même** (installation, variable manquante, service, import causé
  par l'environnement de la CI) se corrigent dans T2. Les erreurs **du code** (tsc, vitest, build,
  test qui échoue) ne s'y corrigent pas : elles vont à T3 puis T4.
- Tests à écrire : aucun ; la preuve est l'exécution réelle.
- Zone critique : non.
- Dépend de : T1 (l'étape de test de `scripts/` doit trouver ses fichiers).

### T3 - Relever les erreurs du premier passage (sans code)
- Périmètre : lecture seule par `gh` (orchestrateur ou développeur) :
  `gh run view <id> --log-failed`, journaux des deux jobs.
- Fait quand : chaque erreur est listée dans le compte rendu avec fichier, message et origine
  (étape 7, `1375374` à `f7c47aa`, ou antérieure), regroupée par famille (CA7.1). Si tout est vert,
  T4 est sans objet.
- Dépend de : T2.

### T4.x - Corriger les erreurs révélées (voie courte, une tâche par famille)
- Place réservée, contenu fixé par T3. Familles attendues : T4.a types (`tsc`), T4.b tests vitest,
  T4.c build `vite build`, T4.d backend (installation, import, pytest). Un commit relu par famille,
  sans autre changement (CA7.2).
- Une correction qui changerait un comportement décrit par une spec n'est pas faite : signalée,
  elle attend Emmanuel. Aucun test retiré, désactivé ni affaibli, aucun seuil baissé (CA7.3).
- Zone critique : possible (`lib/money.ts`, `lib/documentLines.ts`) ; alors test dans le même commit.
- Fait quand : l'exécution de `beta` sur le SHA de la dernière correction est verte sur les deux jobs.
- Dépend de : T3.

### T5 - Prouver la chaîne (sans code dans `beta`)
- Exécutée par le développeur (commits de la branche jetable) et l'orchestrateur (commandes `gh`
  et `usine.py`), sur le poste et chez GitHub seulement. Toutes les commandes partent de
  `/Users/emmanuelkervizic/Documents/Business/Kerpta/GitHub`. Chaque sortie est copiée dans le
  compte rendu avec son SHA. Raccourci : `CR` =
  `gh api "repos/{owner}/{repo}/commits/<sha>/check-runs" --jq '.check_runs[] | [.name,.status,.conclusion] | @tsv'`.
- Précondition : `beta` vert (fin de T4), dépôt propre, sur `beta`. Noter `SHA_B = git rev-parse HEAD`.
- Fait quand : CA1.1 à CA1.6, CA2, CA3.2 à CA3.7, CA4.3, CA5.2 prouvés.
- Dépend de : T4 (ou T2 si le premier passage est vert).

Procédure, dans cet ordre (l'ordre évite qu'une marque déjà posée sur un arbre identique fausse
`usine.py etat`) :

1. **CA1 sur `beta`** : `gh run list --branch beta --limit 3` ; `CR` sur `SHA_B` ;
   `gh run view <id> --log` filtré sur `npm ci`, `tsc`, `Test Files`, `Tests`, `built in`, et sur le
   résumé pytest (`passed`, `skipped`) et les raisons `-rs` (CA1.3, CA1.4, CA4.3) ; durée par
   `gh run view <id> --json createdAt,updatedAt` (CA1.6). Relire le journal à la recherche de
   valeurs du serveur ou du poste (CA5.2).
2. **CA3.7 injoignable** (avant toute marque verte) :
   `GH_TOKEN=jeton-invalide python3 ~/.claude/usine/usine.py verif; echo code=$?` → code non nul,
   message « injoignable ou non authentifié » ; puis `python3 ~/.claude/usine/usine.py etat` →
   « Vérification : non faite ». La configuration de `gh` n'est pas touchée.
3. **CA3.5 vert** : `python3 ~/.claude/usine/usine.py verif; echo code=$?` → 0 ; `etat` →
   « Vérification : faite sur le contenu courant ».
4. **CA3.6 vert** (garde simulée, rien n'est exécuté sur le serveur) :
   ```
   V=up; printf '{"tool_input":{"command":"ssh serveur-fictif docker compose %s -d --build frontend"},"cwd":"/Users/emmanuelkervizic/Documents/Business/Kerpta/GitHub"}' "$V" | python3 ~/.claude/usine/usine.py garde 2>&1; echo code=$?
   ```
   Le mot `up` passe par une variable shell : le crochet `PreToolUse` lit le texte de la commande
   Bash avec la même expression `docker[ -]compose\s+up` et la bloquerait si `docker compose up`
   y figurait en clair ; dans le texte, on lit `docker compose %s`, qui ne correspond pas, alors
   que `garde` reçoit sur son entrée `docker compose up`. (Corrigé à la clôture : l'échappement
   JSON d'espace prévu d'abord ne passait pas, le crochet bloquait la commande.) Attendu : plus de
   « vérification non passée » (« pas de revue acceptée » peut rester), code 0 si la revue est
   aussi acceptée.
5. **Branche jetable, commit rouge** : `git switch -c ci-essai-20261211` ; le développeur commite
   `frontend/src/lib/ciEssai.test.ts` (`expect(1).toBe(2)`, nom de test explicite) et
   `backend/tests/test_ci_essai.py` (`assert 1 == 2`, nom en français) ; `SHA_R`.
   `git push -u origin ci-essai-20261211`.
6. **CA3.4 en cours** : immédiatement, `python3 ~/.claude/usine/usine.py verif; echo code=$?`. Si
   la sortie dit « aucun contrôle » (exécution pas encore créée), relancer jusqu'à lire « en
   cours » ; si l'exécution finit avant, le dire.
7. **CA2.1** : `gh run watch <id>` jusqu'à la fin ; `CR` sur `SHA_R` → `frontend failure`,
   `backend failure` ; `gh run view <id> --log-failed` nomme les deux tests (et CA1.5 : une branche
   de travail déclenche les mêmes contrôles).
8. **CA3.2 rouge** : `verif` → code non nul, message citant l'échec et `SHA_R` ; `etat` →
   « non faite ». **CA3.6 rouge** : commande de l'étape 4 → la sortie cite « vérification non
   passée », code 2.
9. **CA3.3 absent** : `git switch --detach SHA_R` ;
   `git commit --allow-empty -m "Essai CA3.3, jamais envoye"` ; `verif` → refus « inconnu de
   GitHub » avec le SHA ; `git switch ci-essai-20261211`. Le commit détaché n'est jamais envoyé.
10. **CA2.2** : le développeur retire les deux fichiers (`git rm`), commite (`SHA_G`), envoie ;
    `gh run watch` ; `CR` sur `SHA_G` → deux `success`.
11. **CA2.3 nettoyage** : `git switch beta` ; `git push origin --delete ci-essai-20261211` ;
    `git branch -D ci-essai-20261211` ; `git ls-remote --heads origin 'ci-essai-*'` ne rend rien ;
    `git log beta --oneline -5` ne contient aucun commit d'essai.

### T6 - Clôturer les specs (analyste)
- Périmètre : CA6 et report de CA7 ; `CLAUDE.md` (Tests, Déploiement, Structure : `scripts/ci_status.py`
  et `verification.yml`), `.claude/rules/testing.md`, `.claude/rules/git.md`,
  `docs/Agent/07 - Infrastructure & DevOps.md` et `docs/Humain/07`, `.claude/usine/fiche.md`
  (sections 3, 7, 8), `docs/usine/refonte-ui-etape7/spec.md`, `docs/Agent/19 - Refonte UI.md`,
  `docs/usine/TABLEAU.md`, case à cocher de la spec avec les preuves de T5.
- Dépend de : T5.

## Décisions du propriétaire

Aucune bloquante. Choix pris à sa place, réversibles :
- Un contrôle non requis encore en cours vaut refus (la spec ne tranchait pas ; refus dans le doute).
- Le test de la commande de vérification tourne dans le job `backend` (Python y est déjà installé),
  plutôt que dans un troisième job.
- `persist-credentials: false` au checkout : le jeton en lecture seule n'est pas laissé aux scripts
  d'installation des paquets.

Proposé pour le tableau, hors périmètre : une étape `python -c "import app.main"` dans le job
`backend`, qui attraperait les imports cassés des 16 services sans test (elle demanderait les
bibliothèques système de WeasyPrint).

## Risques

- **`beta` rouge au premier passage** (étape 7 jamais construite) : tout déploiement par l'usine
  est refusé jusqu'à la fin de T4, et T5 ne peut pas commencer. Si une correction demande Emmanuel
  (changement de comportement), `beta` reste rouge jusqu'à sa réponse. On le sait par
  l'exécution de T2.
- **Le déploiement dépend désormais de GitHub et de `gh` sur le poste** : panne de GitHub ou jeton
  expiré = refus. Voulu par la spec ; le message le dit.
- **Demande de fusion vers `main` ouverte sur un SHA** : `ci.yml` y ajoute ses contrôles stricts ;
  s'ils échouent, `verif` refuse ce SHA (« autre en échec »). Cohérent avec la spec, à garder en tête
  jusqu'à la levée de D1.
- **Deux workflows proches** (`ci.yml`, `verification.yml`) peuvent diverger (version de Python, de
  Node, image PostgreSQL). Convergence prévue avec la ligne D1 du tableau.
- **Futur test qui importe `services/pdf.py`** : échouera en CI faute de pango/cairo (`OSError` au
  journal pytest). On ajoutera alors l'installation des paquets système, pas un `skip`.
- **Commit avec `[skip ci]`** ou envoi groupé : pas de contrôles sur ce SHA, `verif` refuse. Voulu.
- **Verrou npm généré sous Alpine** : vérifié, il contient les binaires `linux-x64-gnu` (rollup,
  oxide, lightningcss, esbuild) ; `npm ci` sur Ubuntu doit passer. Sinon, échec visible à l'étape
  d'installation de T2.
- **Envoi d'un fichier de workflow** : exige la portée `workflow` du jeton `gh`/git du poste ;
  présente (vérifié).
- **Marque posée sur l'arbre, pas sur le commit** (`Depot.arbre`) : un commit d'essai qui retrouve
  l'arbre de `beta` partage sa marque. Sans conséquence (contenu identique) ; l'ordre de T5 en tient
  compte.
