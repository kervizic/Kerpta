# Assistant de premier démarrage `/setup/*` : fermé une fois l'installation terminée
Statut : livrée

Demande d'Emmanuel du 2026-12-11. Voie complète, zone critique « isolation et droits ».
Emmanuel a demandé d'avancer sans validation préalable de la spec ; les choix qu'il a délégués
sont dans « Décisions prises pour Emmanuel ».

**Aucune migration de base. Aucun déploiement dans ce sujet** : il s'arrête à « relu, contrôles
verts, non déployé ». Rien n'est essayé contre le serveur de test ni contre kerpta.fr.
`.github/workflows/` n'est pas modifié.

**État livré (clôture du 2026-12-11)** : branche `setup-securite`, dernier commit `67aa12b`,
envoyé, contrôles GitHub verts (exécution 48846835782), `usine.py verif` réussie, chaque tâche
relue et acceptée. Fusion sur `beta` à faire par l'orchestrateur. **Non déployé : sur le serveur
de test, l'ancien assistant reste ouvert à tous tant que l'`api` n'est pas reconstruite.** Le
comportement livré est décrit au présent dans la spec 07 (« Premier démarrage ») et la spec 05 ;
les sections « Comment le code décide... » et « Recensement » ci-dessous décrivent l'état
**avant** le sujet (lu à `b82d6d4`) et sont gardées comme constat de départ.

## Besoin

L'assistant de premier démarrage (`/setup/*`) répond à n'importe qui, installation terminée ou
non. Sur le serveur de test, qui porte des données réelles, un inconnu peut aujourd'hui devenir
super-administrateur, réécrire `.env` et la configuration de connexion, ou sonder le réseau
interne. Une fois l'installation terminée, ces routes ne doivent plus rien permettre ni rien
révéler ; pendant une installation neuve, le premier démarrage doit continuer de fonctionner, avec
un jeton de connexion réellement vérifié.

## Comment le code décide aujourd'hui que l'installation est terminée (lu à `b82d6d4`)

- Table `platform_config` (une ligne attendue), colonnes `setup_completed` (booléen, défaut
  `false`) et `setup_step` (1 à 3). Aucune ligne après les migrations : la ligne est créée par
  `POST /setup/dbb` (`service._ensure_platform_config`, `setup_step = 2`).
- Seul `service.finalize_setup` (appelé par `POST /setup/api/finalize`) passe `setup_completed` à
  `true`, sur toutes les lignes, dans la même transaction que la promotion du super-admin. Aucune
  route ne le remet à `false`. Aucune route ne retire `users.is_platform_admin`.
- `SetupRedirectMiddleware` (`main.py`) lit `setup_completed` (première ligne) pour **les autres**
  routes : tant qu'il est faux, ou si la lecture échoue, il redirige vers `/setup/` ou
  `/setup/dbb`. Les chemins qui commencent par `/setup` passent **toujours**, sans lecture d'état.
- Dans `setup/router.py`, une seule route regarde l'état : `GET /setup/` renvoie vers `/` si
  `setup_completed` **et** au moins un super-admin. Toutes les autres routes `/setup/*` ne
  vérifient rien.
- Si la base ne répond pas, `service.get_setup_status` rend « non terminée, étape 1 » : l'erreur
  ouvre l'assistant au lieu de le fermer.

Chemins d'accès : `frontend/nginx.conf` publie `location /setup` vers `api:8000` (domaine
principal) ; le nginx de l'hôte publie `api.kerpta.fr` directement vers l'api (spec 07) ; le
compose publie aussi le port 8000 de l'hôte (`"8000:8000"`, filtrage par pare-feu non vérifié).
Une protection posée dans nginx seul serait donc contournable : elle doit être dans l'application.

## Recensement des routes `/setup/*` (lu à `b82d6d4`)

« Neuve » : base joignable, aucune ligne `platform_config` à `setup_completed = true`, aucun
super-admin ; une ligne `platform_config` non terminée peut exister (c'est le cas dès
`POST /setup/dbb`, et à l'étape 3 : `setup_completed = false`, `setup_step = 3`). « Terminée » :
voir D1. Tout ce qui suit est **lu dans le code** ; la colonne
« À confirmer par test » dit ce que les tests rouges du développeur (CA2) doivent montrer. Les
effets marqués « déduction » ne sont pas testables sans le vrai serveur et ne seront pas essayés.

| # | Route | Ce qu'elle permet aujourd'hui, sans authentification | Neuve / terminée | À confirmer par test | Sort retenu |
|---|---|---|---|---|---|
| 1 | `GET /setup/` | Page HTML de l'assistant. Le champ « Mot de passe » de la base est **prérempli en clair** avec `POSTGRES_PASSWORD` (`_env_prefill`, `value="{{ prefill.db_password }}"`), avec l'hôte, la base, l'utilisateur, `APP_BASE_URL`, `AUTH_BASE_URL`, les `client_id` OAuth (secrets remplacés par `has_secret`) et l'étape | Neuve : page. Terminée avec super-admin : 302 vers `/`. Terminée **sans** super-admin, ou base illisible : la page, mot de passe compris | Mot de passe présent dans la page ; 302 sur une installation terminée | Gardée, gardée par D1 ; mot de passe jamais prérempli (D6) |
| 2 | `GET /setup/dbb`, `GET /setup/oauth`, `GET /setup/admin` | 302 vers `/setup/` | Tout état | 302 sur une installation terminée | `GET /setup/dbb` gardée (cible du middleware), gardée par D1. `GET /setup/oauth` et `GET /setup/admin` retirées (D5) : 404, et non 405, même pendant l'installation neuve où `POST /setup/oauth` existe encore (D9) |
| 3 | `POST /setup/dbb` | Connexion PostgreSQL vers l'hôte et le port fournis (le message d'erreur du pilote est rendu dans la page), puis réécriture complète de `.env` (`DATABASE_URL`, `SECRET_KEY`, commentaires perdus), `alembic upgrade head`, création ou mise à jour de `platform_config` sur l'URL fournie. En erreur, le texte de l'exception est rendu dans la page (500). La page d'erreur contient aussi le mot de passe prérempli (ligne 1) | Tout état | Sur une installation terminée : connexion tentée, `.env` réécrit | Gardée pour l'installation neuve seulement (D1) |
| 4 | `POST /setup/oauth` | Réécrit `.env` (`APP_BASE_URL`, `AUTH_BASE_URL`, `SUPABASE_URL`, `GOTRUE_EXTERNAL_*` dont un fournisseur OIDC libre), met à jour `platform_config.oauth_config`, `base_url`, `auth_url`, `setup_step = 3`, puis recrée le conteneur `kerpta-auth` par le socket Docker (coupure de la connexion pendant le redémarrage). Les boutons de la page de connexion (`GET /api/v1/config/providers`) lisent `oauth_config`. Déduction : au prochain `docker compose up`, `APP_BASE_URL` réécrit change `GOTRUE_SITE_URL` et `GOTRUE_URI_ALLOW_LIST` (liste des redirections autorisées après connexion) | Tout état | Sur une installation terminée : `.env` réécrit, `platform_config` modifiée, redémarrage de l'authentification demandé | Gardée pour l'installation neuve seulement (D1). Après l'installation, le super-admin garde `PUT /api/v1/config/oauth` |
| 5 | `GET /setup/api/status` | JSON `setup_completed`, `setup_step`, `has_admin`, `db_reachable` | Tout état | Réponse 200 sur une installation terminée | Retirée (D5) ; `install.sh` sonde `/health` à la place |
| 6 | `GET /setup/api/auth-health` | Lit `platform_config.auth_url`, appelle `/auth/v1/health` sur l'URL interne puis sur `auth_url`, renvoie le texte d'erreur (URL interne comprise). Appelée seulement par `templates/setup/admin.html`, que plus aucune route n'affiche | Tout état | Réponse 200 sur une installation terminée | Retirée (D5) |
| 7 | `POST /setup/api/test-db` | Connexion PostgreSQL vers n'importe quel hôte et port, identifiants fournis ; renvoie la version du serveur ou le texte d'erreur. Permet de sonder le réseau interne Docker et d'essayer des mots de passe sur `postgres:5432` sans limite. Appelée par le bouton « Tester la connexion » | Tout état | Réponse 200 avec `ok`/`error` sur une installation terminée | Retirée avec le bouton (D5) : `POST /setup/dbb` teste déjà la connexion |
| 8 | `GET /setup/api/debug-auth` | Par le socket Docker, renvoie les variables `GOTRUE_EXTERNAL_*` du conteneur `kerpta-auth` et de `.env` (`client_id`, `ENABLED`, `REDIRECT_URI` en clair, valeurs des clés contenant `SECRET` masquées). Docstring : « endpoint temporaire ». Appelée par rien | Tout état | Réponse 200 et ses trois clés sur une installation terminée | Retirée (D5) |
| 9 | `POST /setup/api/finalize` | Décode le JWT **sans vérifier la signature** (`verify_signature: False`, ce qui désactive aussi la vérification d'expiration), exige `sub` et `email`, puis `INSERT ... ON CONFLICT DO UPDATE SET is_platform_admin = true, email, full_name` : crée un super-admin, ou promeut un compte existant en écrasant son email et son nom, et passe `setup_completed = true`. Ne vérifie pas que l'installation est terminée. En erreur, renvoie le texte de l'exception | Tout état | Jeton forgé accepté sur une installation neuve ; jeton valide **et** jeton forgé acceptés sur une installation terminée, avec promotion | Gardée pour l'installation neuve seulement (D1), jeton vérifié (D2) |

**Correction du constat transmis** : il n'est même pas nécessaire de forger un jeton. L'inscription
étant ouverte, n'importe qui obtient un vrai jeton en se connectant par OAuth, puis l'envoie à
`finalize` : il devient super-admin. Le jeton forgé permet en plus de promouvoir **un autre**
compte (`sub` choisi) et d'écraser son email. « Voir toutes les organisations » est à préciser :
le super-admin n'a pas de route qui liste les organisations ni leurs données (spec 05 : il reste
soumis à l'appartenance) ; il obtient le nom des 5 organisations les plus consommatrices d'IA et la
consommation de n'importe quelle organisation, la configuration de la plateforme (secrets
masqués), et surtout des **écritures** : configuration OAuth et redémarrage de l'authentification
(`PUT /api/v1/config/oauth`), configuration S3 de la plateforme (`PUT /api/v1/config/external-keys` :
les fichiers suivants de toutes les organisations partiraient vers un S3 choisi par l'attaquant),
fournisseurs et modèles IA (`/api/admin/ai/*`).

**Seconde porte vers le rôle super-admin, hors `/setup`** : `require_platform_admin`
(`core/security.py`) promeut super-admin tout compte connecté qui appelle une route
d'administration quand aucun super-admin n'existe (« bootstrap »). Pendant une installation neuve,
le middleware redirige ces routes vers `/setup/` : le bootstrap n'y sert à rien. Il ne joue donc
que dans un seul état, « `setup_completed = true` sans aucun super-admin », où il donne le rôle au
premier compte venu (inscription ouverte). Traité par D4.

## Comportement attendu

### Installation terminée (définition : D1)

1. Toute requête dont le chemin commence par `/setup` (les routes gardées, les routes retirées, un
   chemin inconnu, `/setup` sans barre finale), quelle que soit la méthode, reçoit **404** avec
   exactement la réponse d'une route inexistante de l'application (`{"detail": "Not Found"}`).
2. Ce refus a lieu avant toute lecture du corps et toute validation : une requête vide ou mal
   formée reçoit le même 404 (pas de 422 qui trahirait la route).
3. Rien n'est écrit ni appelé : `.env` intact, `platform_config` et `users` intacts, aucune
   connexion sortante, aucun appel au socket Docker, aucun redémarrage de l'authentification.
4. `require_platform_admin` ne promeut plus personne (D4).

### Installation neuve

1. L'installateur ouvre `/setup/` (par `kerpta.fr/setup`, `api.<domaine>/setup`, ou la page de
   connexion qui y renvoie). Il voit les trois onglets comme aujourd'hui.
2. Onglet « Base de données » : hôte, port, base, utilisateur préremplis ; **le mot de passe n'est
   pas prérempli**, l'installateur saisit celui choisi dans `install.sh`. Plus de bouton « Tester
   la connexion » : « Enregistrer et continuer » teste la connexion et affiche l'erreur s'il y en a
   une (comme aujourd'hui). Une page d'erreur ne contient jamais le mot de passe.
3. Onglet « OAuth » : inchangé.
4. Onglet « Administrateur » : connexion OAuth, retour sur `/setup/` avec le jeton, appel de
   `POST /setup/api/finalize`. Le serveur vérifie le jeton comme le reste de l'application
   (signature HS256 avec `SUPABASE_JWT_SECRET`, expiration). Jeton valide : le compte devient
   super-admin, `setup_completed = true`, l'installation est terminée et l'assistant se ferme
   (comportement « installation terminée » dès la requête suivante). Jeton refusé : 401
   `{"ok": false, "error": "Jeton de connexion invalide"}`, rien n'est écrit. Erreur interne : 500
   `{"ok": false, "error": "Erreur lors de la création de l'administrateur"}`, sans texte
   d'exception. `SUPABASE_JWT_SECRET` vide : `finalize` refuse (503
   `{"ok": false, "error": "Secret d'authentification absent : compléter le .env"}`), rien n'est
   écrit.
5. Pendant cette fenêtre, un tiers peut toujours utiliser l'assistant (comme aujourd'hui) ; il ne
   peut plus y lire le mot de passe de la base, ni désigner un super-admin avec un jeton forgé.
6. Une route retirée (D5), un chemin inconnu sous `/setup`, ou une méthode non permise sur un
   chemin `/setup*` qui existe pour une autre méthode (par exemple `GET /setup/oauth`, alors que
   `POST /setup/oauth` reste) répondent **404** `{"detail": "Not Found"}`, jamais 405 (D9).

## Critères d'acceptation

Les tests sont des tests backend (pytest) sur la base PostgreSQL jetable du job `backend` de
`verification.yml`, par les fixtures `db` et `client` de `backend/tests/conftest.py` (le
développeur peut monter en plus le routeur `setup` et le routeur `config` dans une application de
test, dans le commit de tests). Ils peuvent aussi utiliser, à côté de `db`, une fixture
`main_client` construite sur l'application réelle de `main.py` (prévue par le plan), ajoutée dans
le commit de tests. Ils ne sont ni désactivés ni sautés quand la base manque. Les
tests appellent les routes avec la protection telle qu'elle est en production : si elle est posée
ailleurs que dans le routeur (middleware de `main.py`), les tests l'exercent.

Neutralisation obligatoire des effets de bord, dans les deux exécutions (rouge et verte) : le
fichier `.env` de `setup.service` (`ENV_FILE`) pointe vers un fichier temporaire du test ;
`restart_auth_service`, le sous-processus Alembic de `setup.service` et tout accès au socket
Docker sont remplacés par des doublures qui enregistrent leurs appels ; aucune connexion vers un
hôte autre que la base jetable. Les identifiants de base des tests viennent de la configuration du
job (`settings.DATABASE_URL`), jamais écrits en dur.

États préparés par les tests : **neuve** (tables vidées par `db`) ; **neuve à l'étape 3** (une
ligne `platform_config` à `setup_completed = false`, `setup_step = 3`, aucun super-admin : l'état
réel au moment de `finalize`, dans lequel se placent les tests de CA4.2, CA4.3, CA4.5 et CA4.6,
pour que « `setup_completed` toujours faux » porte sur une ligne existante) ; **terminée** (ligne
`platform_config` à `setup_completed = true` et un super-admin) ; **terminée sans super-admin**
(`setup_completed = true`, aucun super-admin) ; **super-admin sans `setup_completed`** (ligne à
`false`, un super-admin) ; **état illisible** (lecture de l'état rendue en erreur par le test).

### CA1 - Recensement confirmé par les tests

Preuves de la clôture : exécutions GitHub `Verification` notées dans le journal ; tests de
`backend/tests/test_setup_closed.py` (123 tests) et `backend/tests/test_setup_fresh_install.py`
(17 tests), fixtures `main_client`, `setup_sandbox`, `setup_state` de `conftest.py`. Les
chiffres d'exécution viennent des notes de livraison et des revues acceptées ; l'analyste a lu le
code et les tests livrés, pas les journaux GitHub eux-mêmes.

- [x] 1.1 Le recensement ci-dessus couvre toutes les routes déclarées dans
  `backend/app/setup/router.py` à `b82d6d4` (11 routes : `GET /`, `GET /dbb`, `GET /oauth`,
  `GET /admin`, `POST /dbb`, `POST /oauth`, `GET /api/status`, `GET /api/auth-health`,
  `POST /api/test-db`, `GET /api/debug-auth`, `POST /api/finalize`), et aucun autre routeur ne
  déclare de chemin sous `/setup` (vérifié par le relecteur). Relu aussi à la clôture : seul
  `app/setup/router.py` déclare le préfixe `/setup` sous `backend/app/`.
- [x] 1.2 Chaque ligne « À confirmer par test » du recensement a au moins un test qui l'établit
  dans l'exécution rouge (CA2.1). Une ligne que l'exécution rouge **ne** confirme **pas** est
  corrigée dans cette spec par l'analyste avant la suite (pas de correction silencieuse du test).
  Preuve : exécution rouge 48842551523 (`460ebb4`), 130 échecs, nombre égal à la somme des
  défauts attendus (80 CA3.1, 16 CA3.2, 16 CA3.3, 2 CA3.5, 5 CA4.2, 1 CA4.3, 2 CA4.4, 1 CA4.5,
  1 CA4.6, 6 CA5.1) ; aucune ligne infirmée, T1 acceptée par le relecteur.

### CA2 - Les défauts sont reproduits avant d'être corrigés

- [x] 2.1 Le sujet commence par un ou plusieurs commits qui ne contiennent que des tests et leur
  infrastructure (fixtures, doublures), sans aucun changement sous `backend/app/`,
  `backend/templates/`, `frontend/`, `install.sh` ; aucun commit applicatif n'est intervenu avant
  le dernier d'entre eux. Le **commit rouge de référence (SHA rouge)** est le dernier de ces
  commits de tests seuls, envoyé et contrôlé seul, dont l'exécution remplit ce critère. Un premier
  commit de tests seuls dont l'exécution échoue sur l'environnement (import, fixture) n'est pas le
  SHA rouge : l'infrastructure est corrigée dans un nouveau commit de tests seuls, qui est contrôlé
  à son tour. L'exécution `Verification` du SHA rouge a un job `backend` **rouge** ; le journal
  nomme en échec chacun des tests des défauts (CA3.1 à CA3.3, CA3.5 « bootstrap refusé »,
  CA4.2 à CA4.6, CA5.1), hors les 8 tests de CA3.1 sur `/setup/chemin-inconnu` (`GET` et `POST`
  dans les quatre états), qui répondent déjà 404 : ce sont des tests de non-régression, toujours
  exigés par CA3.1, attendus `PASSED` au rouge. Chacun des tests des défauts échoue **sur son
  assertion** (code reçu 200, 302, 303, 307, 401, 405, 422 ou 500 au lieu de 404, le 401 venant de
  `POST /setup/api/finalize` sans jeton dans CA3.1, le 303 de CA3.2, le 500 de certains appels à
  corps vide de CA3.1 ; 200 au lieu de 401 ou 403 ;
  200 au lieu de 503 pour CA4.3 ; pour CA4.2, jeton sans `sub` ou sans `email` : code déjà 401,
  l'échec porte sur le corps, dont le message diffère de « Jeton de connexion invalide » ; mot de
  passe trouvé dans la page ; `.env` modifié ; super-admin créé), pas sur une erreur
  d'environnement, et montre `PASSED` dans **la même
  exécution** le test du parcours neuf de bout en bout (CA4.1), le test CA3.5 « super-admin
  existant », les 8 tests de non-régression ci-dessus et les tests antérieurs au sujet (les 14 tests déjà désactivés de
  `tests/test_executions.py` restent `SKIPPED`, inchangés). CA3.4 n'a pas de test propre : il est
  vérifié dans les tests de CA3.1 et CA3.2 (voir CA3.4).
  Preuve : SHA rouge `460ebb4`, exécution 48842551523 : backend rouge, 130 échecs, 83 passés
  (73 antérieurs, CA4.1, CA3.5 « super-admin existant », 8 non-régressions
  `/setup/chemin-inconnu`), 14 désactivés anciens. Premier commit de tests seuls `e8edabd`
  (exécution 48840969603) refusé en revue, remplacé (voir journal).
- [x] 2.2 Après les commits de correction, les mêmes tests passent : job `backend` **vert**, SHA et
  numéro d'exécution notés. `git diff <SHA rouge> <SHA vert> -- backend/tests/` est vide. Si un
  ajustement de test est inévitable, il est signalé au relecteur et la séquence rouge puis verte
  est refaite. Preuve : rouges restants 16 à `67e2c75` (48843903850), 10 à `5c51944`
  (48844921664), 2 à `df222d4` (48845852476), 0 à `67aa12b` (48846835782, 213 passés) ;
  `git diff 460ebb4 67aa12b -- backend/tests/` vide.
- [x] 2.3 Dans le journal vert (`pytest -rs`), chacun des tests du sujet apparaît `PASSED`, aucun
  n'est `SKIPPED` ; les seuls `SKIPPED` sont les 14 tests désactivés antérieurs au sujet.
  Preuve : 48846835782, 213 passés (73 antérieurs et 140 du sujet), 14 désactivés anciens.

### CA3 - Installation terminée : tout est refusé, rien n'est révélé ni écrit

Pour chacun des quatre états « terminée », « terminée sans super-admin », « super-admin sans
`setup_completed` », « état illisible » :

- [x] 3.1 `GET` et `POST` sur chacun des 11 chemins du recensement, sur `/setup`, sur `/setup/` et
  sur `/setup/chemin-inconnu` : 404, corps identique à celui d'un chemin inexistant hors `/setup`
  de la même application de test. Aucun 302, 307, 401, 405, 422 ou 500.
  Preuve : `test_setup_introuvable_installation_terminee` (4 états x 11 chemins distincts x 2
  méthodes = 88 tests ; les 11 routes du recensement n'ont que 9 chemins distincts), réponse
  comparée octet pour octet à `GET /health/chemin-inconnu`, verts depuis `67e2c75`.
- [x] 3.2 `POST /setup/dbb` (champs valides vers la base jetable, puis corps vide),
  `POST /setup/oauth` (un fournisseur activé avec un `client_id` et un secret), et
  `POST /setup/api/test-db` : 404, le fichier `.env` du test est identique octet pour octet,
  `platform_config` est identique (toutes colonnes), `restart_auth_service` et Alembic n'ont pas
  été appelés, aucune connexion de base n'a été tentée vers l'hôte fourni.
  Preuve : `test_setup_termine_n_ecrit_ni_n_appelle_rien` (4 états x 4 cas = 16 tests ; vérifie
  aussi l'absence d'appel au socket Docker), verts depuis `67e2c75`.
- [x] 3.3 `POST /setup/api/finalize` avec (a) un jeton valide d'un compte existant non super-admin,
  (b) un jeton valide d'un compte inconnu, (c) un jeton signé avec une autre clé, (d) un jeton
  sans signature (`alg: none`) : 404 ; aucune ligne `users` créée ; `is_platform_admin`, `email`
  et `full_name` des comptes existants inchangés ; `setup_completed` inchangé.
  Preuve : `test_finalize_refuse_installation_terminee` (4 états x 4 jetons = 16 tests,
  instantanés complets de `users` et `platform_config`), verts depuis `67e2c75`.
- [x] 3.4 Aucune réponse de ces routes ne contient une valeur de la configuration du test
  (`POSTGRES_PASSWORD`, `DATABASE_URL`, un `client_id` OAuth préparé, `GOTRUE_EXTERNAL_`).
  Vérifié **dans chacun des tests de CA3.1 et de CA3.2**, après l'assertion du code de statut,
  et non par des tests à part : un test séparé réussirait dès l'exécution rouge là où la réponse
  actuelle est vide (302 de `GET /setup/` sur une installation terminée), sans reproduire de
  défaut, et brouillerait la lecture de CA2.1.
  Preuve : `_assert_no_leak` appelé dans les tests de CA3.1 et CA3.2, après l'assertion du code.
- [x] 3.5 Bootstrap (D4) : base avec `setup_completed = true` et **aucun** super-admin, compte
  connecté par un jeton valide, `GET /api/v1/config/api-keys` : 403 « Accès réservé aux
  administrateurs plateforme », le compte n'est pas devenu super-admin, aucune ligne `users` créée.
  Un super-admin existant obtient toujours 200 sur la même route.
  Preuve : `test_bootstrap_super_admin_refuse` (compte membre existant et compte inconnu, verts
  depuis `67aa12b`) et `test_super_admin_existant_garde_la_configuration` (vert depuis `460ebb4`).

### CA4 - Installation neuve : le premier démarrage fonctionne, jeton vérifié

- [x] 4.1 Parcours de bout en bout, un seul test, état neuf : `GET /setup/` 200 (page) ;
  `POST /setup/dbb` avec les paramètres de la base jetable 303 vers `/setup/`, ligne
  `platform_config` à l'étape 2, `.env` du test contenant `DATABASE_URL` ; `POST /setup/oauth`
  avec un fournisseur 303, étape 3, `.env` du test contenant les variables du fournisseur,
  redémarrage de l'authentification demandé une fois ; `POST /setup/api/finalize` avec un jeton
  valide (`auth_header` de `conftest.py`) 200 `{"ok": true, "redirect": "/"}`, le compte est
  super-admin, `setup_completed = true`. Le test s'arrête là : il doit réussir dès l'exécution
  rouge (CA2.1). La fermeture qui suit est vérifiée par CA4.6.
  Preuve : `test_parcours_installation_neuve_jusqu_a_finalize`, vert à `460ebb4` et à `67aa12b`.
- [x] 4.2 État neuf à l'étape 3, `POST /setup/api/finalize` avec un jeton signé avec une autre clé, un jeton
  `alg: none`, un jeton expiré, un jeton sans `sub` ou sans `email` : 401
  `{"ok": false, "error": "Jeton de connexion invalide"}` ; aucun super-admin, `setup_completed`
  toujours faux, aucune ligne `users` créée. La réponse ne contient pas de texte d'exception.
  Preuve : `test_finalize_refuse_un_jeton_invalide` (5 cas, corps comparé exactement), verts
  depuis `5c51944`.
- [x] 4.3 État neuf à l'étape 3, `SUPABASE_JWT_SECRET` vide (remplacé par le test) et jeton signé avec une clé
  vide : 503, aucun super-admin, `setup_completed` toujours faux.
  Preuve : `test_finalize_refuse_sans_secret_d_authentification`, vert depuis `5c51944`.
- [x] 4.4 État neuf, `POSTGRES_PASSWORD` remplacé par le test par une valeur repère :
  `GET /setup/` et la page d'erreur de `POST /setup/dbb` (connexion refusée) ne contiennent pas
  cette valeur ; la page ne contient plus `/setup/api/test-db`.
  Preuve : `test_page_installation_sans_mot_de_passe_de_la_base` et
  `test_page_erreur_base_sans_mot_de_passe_de_la_base` (422), verts depuis `df222d4`.
- [x] 4.5 État neuf à l'étape 3, après un premier `finalize` réussi, un second `finalize` avec le jeton valide
  d'un **autre** compte : 404, ce compte n'est pas super-admin (un seul super-admin désigné par
  l'assistant). Le relecteur vérifie en plus à la lecture que la vérification « aucun super-admin
  et installation non terminée » et la promotion se font dans une même transaction verrouillée,
  de sorte que deux appels simultanés ne puissent pas désigner deux super-admins (non testé en
  concurrence réelle).
  Preuve : `test_second_finalize_refuse_pour_un_autre_compte`, vert depuis `67e2c75`. **Écart** :
  ce second appel est refusé par la garde du middleware (un super-admin existe déjà) avant
  d'atteindre `finalize_setup` ; le test n'exerce donc pas le verrou ni le contrôle du service.
  Ceux-ci (`pg_advisory_xact_lock(SETUP_LOCK_KEY)`, puis `is_fresh_install`, puis l'écriture et le
  `commit`, dans la même transaction) sont vérifiés à la lecture seulement, par le relecteur et à
  la clôture.
- [x] 4.6 Fermeture après `finalize`, test séparé, état neuf à l'étape 3 :
  `POST /setup/api/finalize` avec un jeton valide (200), puis `GET /setup/` et
  `POST /setup/api/finalize` avec le **même** jeton : 404, corps `{"detail": "Not Found"}`. Défaut
  reproduit : rouge à l'exécution rouge (aujourd'hui 302 sur `GET /setup/`, et 200 sur le second
  `finalize`), vert après correction. Preuve : `test_setup_ferme_apres_finalize`, vert depuis
  `67e2c75`.

### CA5 - Routes de diagnostic

- [x] 5.1 État neuf : `GET /setup/api/debug-auth`, `POST /setup/api/test-db`,
  `GET /setup/api/status`, `GET /setup/api/auth-health`, `GET /setup/oauth`, `GET /setup/admin` :
  404 (routes retirées), corps `{"detail": "Not Found"}`, aucun 405 : `GET /setup/oauth` établit
  la règle D9 (méthode non permise sur un chemin qui existe pour `POST`). Aucune route de
  diagnostic ne reste, à aucun moment.
  Preuve : `test_route_de_diagnostic_retiree` (6 cas), verts depuis `df222d4` ; le routeur
  livré ne déclare plus que 5 routes (`GET /`, `GET /dbb`, `POST /dbb`, `POST /oauth`,
  `POST /api/finalize`).
- [x] 5.2 `install.sh` attend l'api par `/health` et non plus par `/setup/api/status` (vérifié à la
  lecture par le relecteur ; `install.sh` n'est pas exécuté). Relu à la clôture :
  `curl -sf "http://localhost:8000/health"`.

### CA6 - Contrôles et specs

- [ ] 6.1 Contrôles GitHub verts sur le commit final de `beta` (`python3 scripts/ci_status.py`,
  `usine.py verif` posé), frontend compris (aucun changement frontend attendu).
  **En partie** : verts sur le commit final de la branche `setup-securite` (`67aa12b`, exécution
  48846835782, jobs `backend` et `frontend`), `usine.py verif` réussie sur ce SHA. La fusion sur
  `beta` reste à faire par l'orchestrateur, avec ses propres contrôles et sa vérification.
- [x] 6.2 Specs à jour à la clôture : spec 07 (« Premier démarrage », « Sécurité », « Installation
  initiale »), spec 05 (ligne « Défaut connu » retirée, règle du super-admin), tableau, et celles
  de « Specs de référence concernées ». Fait le 2026-12-11 : voir journal.

## Écarts entre prévu et livré (clôture du 2026-12-11)

- **CA4.5 fait autrement que prévu par le test** : le second `finalize` est refusé par la garde
  du middleware, pas par le contrôle sous verrou de `finalize_setup`. Le verrou et ce contrôle
  existent dans le code (lus) mais aucun test ne les exerce, et la concurrence réelle n'est pas
  essayée.
- **Contrat C2 du plan** : le test « `settings.DATABASE_URL` vide » prévu dans la garde `/setup`
  n'est pas livré (retiré de `_setup_is_open` par `df222d4`) : il ne peut jamais être vrai, une
  URL vide empêche l'application de démarrer (`database.py`). Aucun effet sur le comportement.
  Plan corrigé. Un test identique, mort, reste dans la branche des autres chemins (au tableau).
- **Dérogation de barrière utilisée** dans `67aa12b` (`core/security.py` sans test dans le même
  commit, ligne `Derogation-usine:` motivée par CA2.2), comme prévu dans « Zones critiques
  concernées ».
- **CA6.1** en partie : contrôles verts et `verif` sur la branche du sujet, pas encore sur `beta`.
- **Non fait, conforme à la spec** : aucun déploiement ; gabarits morts non touchés.
- Rien d'ajouté hors spec dans le code livré. Comportements antérieurs ou voisins relevés pendant
  les revues, non demandés et non décrits comme voulus, portés au tableau sans être ajoutés aux
  specs : clé de verrou de `numbering.py` variable d'un processus à l'autre ; `finalize` sans
  ligne `platform_config` qui rend l'application inaccessible ; `decode_supabase_jwt` sans `exp`
  exigé ni `jwt.InvalidKeyError` attrapée ; 500 génériques (`sub` non UUID, `user_metadata` nul) ;
  essais de mots de passe sans limite par `POST /setup/dbb` pendant l'installation neuve ;
  variables du compose devenues inutiles ; test mort de `dispatch` ; ancienne signature de
  `TemplateResponse`.

## Hors périmètre

- **Code d'installation à usage unique** (affiché par `install.sh`, exigé par l'assistant) : il
  fermerait la fenêtre pendant laquelle un tiers peut utiliser l'assistant d'une installation
  neuve. Non retenu : la demande exige « pas plus facilement qu'aujourd'hui », ce sujet le
  satisfait, et cela change le parcours d'installation. Au tableau.
- `SUPABASE_JWT_SECRET` vide accepté par `decode_supabase_jwt` pour toute l'application (jeton
  signé avec une clé vide) : `finalize` refuse ce cas (CA4.3), le reste de l'application non. Au
  tableau.
- `/api/docs`, `/api/redoc`, `/openapi.json` laissés passer par le middleware, et `DEBUG=true` par
  défaut dans le compose : la liste des routes de l'API est publique sur le serveur de test. Au
  tableau.
- Socket Docker monté dans l'api (`:ro` n'empêche pas les appels d'écriture de l'API Docker) :
  qui contrôle l'api contrôle l'hôte. Reste nécessaire à `PUT /api/v1/config/oauth`. Au tableau.
- Gabarits morts `templates/setup/dbb.html`, `oauth.html`, `admin.html` (affichés par aucune route) ;
  page de l'assistant qui charge Tailwind et Alpine depuis des CDN (`alpinejs@3.x.x`, version
  flottante) alors qu'elle manipule le jeton de connexion. Au tableau.
- Retrait de `location /setup` de `frontend/nginx.conf` : inutile une fois l'application protégée,
  et la page de connexion renvoie vers `/setup/` sur le domaine principal pendant une installation
  neuve.
- Migrations `0002` à `0005` en double (une installation neuve réelle échouerait peut-être avant
  même l'assistant) : déjà au tableau, sujet séparé.
- Déploiement : sujet suivant, sur autorisation d'Emmanuel (voir « Avant le déploiement »).

## Contrats touchés

- Routes retirées : `GET /setup/api/status`, `GET /setup/api/auth-health`,
  `POST /setup/api/test-db`, `GET /setup/api/debug-auth`, `GET /setup/oauth`, `GET /setup/admin`.
  Seul utilisateur connu hors de la page : `install.sh` (`/setup/api/status`), qui passe à
  `/health`.
- Installation neuve : une méthode non permise sur un chemin `/setup*` répond 404
  `{"detail": "Not Found"}` au lieu de 405 (D9).
- Installation terminée : toutes les réponses `/setup*` deviennent 404 (dont `GET /setup/`, qui
  rendait 302 vers `/`).
- `POST /setup/api/finalize` : jeton vérifié ; codes 401, 503, 500 et 404 ci-dessus ; messages
  d'erreur sans texte d'exception. Format `{"ok", "error"}` / `{"ok", "redirect"}` inchangé (lu par
  la page).
- Page `/setup/` : champ mot de passe vide, bouton « Tester la connexion » retiré.
- `require_platform_admin` : plus de promotion automatique (D4). Un super-admin ne se crée plus que
  par l'assistant d'une installation neuve (ou à la main en base).
- Aucun schéma de base, aucune migration, aucun changement de `.env.example` requis.

## Zones critiques concernées

- « Isolation et droits » : `core/security.py` (D4). La barrière exige un test dans le même commit.
  **Dérogation prévue** pour le commit qui retire la promotion automatique (tâche T5 du plan) :
  il ne contient pas de test, parce que CA2.2 interdit de modifier `backend/tests/` entre le SHA
  rouge et le SHA vert. Le test qui le couvre (CA3.5, refus du bootstrap et super-admin existant)
  est dans le commit rouge, inchangé depuis. Le commit porte la ligne `Derogation-usine:` qui le
  dit. Seule autre voie : ajouter un test dans ce commit, ce qui casse la preuve CA2.2. Dérogation
  à remonter à Emmanuel ; elle ne s'applique qu'à ce commit.
- `backend/app/setup/` n'est pas listé dans la fiche (section 5) mais touche aux droits : le
  relecteur le traite comme zone critique. Proposition à Emmanuel de l'ajouter à la configuration
  (modification de `.claude/usine/config.json` : son accord est requis), au tableau.

## Specs de référence concernées (mises à jour à la clôture)

- `docs/Agent/07 - Infrastructure & DevOps.md` : « Premier démarrage » (définition de
  « terminée », routes, 404 de tout `/setup*` une fois terminée, 404 et non 405 pour une méthode
  non permise pendant l'installation neuve, mot de passe non prérempli, plus de test séparé),
  « Sécurité »,
  « Installation initiale » (`install.sh` sonde `/health`).
- `docs/Agent/05 - Utilisateurs & Droits.md` : ligne « Défaut connu » retirée ; création du
  super-admin par l'assistant seulement.
- `docs/Agent/02` et `docs/Humain/02` (`platform_config.setup_completed`, `setup_step` : la doc
  humaine annonce une étape 4 que le code n'a pas), `docs/Humain/07`, `docs/Humain/09`
  (étape 11 : « Tester la connexion », « le premier utilisateur qui se connecte devient
  automatiquement super-administrateur »), `docs/Agent/00` et `docs/Humain/00` s'ils décrivent
  l'assistant, `.claude/rules/testing.md` (liste des fichiers de test sur base), fiche (zones
  critiques, état des tests).
- `docs/usine/TABLEAU.md`.

## Avant le déploiement (hors de ce sujet, à faire par celui qui déploiera)

- Lire en base, en lecture seule : `SELECT count(*) FROM users WHERE is_platform_admin` et
  `SELECT setup_completed FROM platform_config`. S'il n'y a **aucun** super-admin, D4 retire le
  seul moyen automatique d'en obtenir un : Emmanuel désigne alors son compte par une requête SQL
  manuelle (action à valider par lui) avant ou après le déploiement. Si `setup_completed` est faux
  avec des données réelles, ou s'il n'y a **aucune** ligne `platform_config`, l'application est
  déjà inaccessible (middleware) : à signaler, ne pas déployer.
- Services à reconstruire : `api` et `worker` (seul `backend/` et `install.sh` ont changé ;
  `install.sh` ne sert qu'à une installation neuve). Pas de migration.
- Ce défaut reste en ligne tant que `api` n'est pas reconstruite.

## Décisions prises pour Emmanuel

- **D1. Définition de « installation terminée »** : l'installation est terminée dès que **l'une**
  de ces conditions est vraie : une ligne de `platform_config` a `setup_completed = true` ; un
  compte a `users.is_platform_admin = true` ; l'état ne peut pas être lu (base injoignable, table
  absente, toute erreur). Elle n'est « neuve » que si la base répond, qu'aucune ligne n'est à
  `setup_completed = true` et qu'aucun super-admin n'existe ; une ligne non terminée peut exister
  (étape 2 ou 3, `setup_completed = false`), c'est l'état réel du parcours avant `finalize`. Raisons : les deux faits ne sont
  écrits qu'à vrai et ne peuvent être remis à faux par aucun appel HTTP une fois l'assistant fermé
  (aucune route ne les remet à faux ni ne retire le rôle) ; une erreur ferme au lieu d'ouvrir. Une
  variable d'environnement ou un fichier de verrou a été écartée : oubli possible au déploiement,
  et le `.env` est justement ce que l'assistant écrit. Conséquence acceptée : une installation dont
  la base est inaccessible n'a plus l'assistant ; le compose fournit toujours `DATABASE_URL`, et
  `entrypoint.sh` arrête le conteneur si les migrations échouent, donc la table existe dès que
  l'api tourne.
- **D2. Vérification du jeton de `finalize`** : la même que pour toute l'application
  (`decode_supabase_jwt` : HS256, `SUPABASE_JWT_SECRET`, expiration vérifiée), plus le refus d'un
  secret vide. Pas de RS256 ni d'ES256 : le reste de Kerpta ne les accepte pas.
- **D3. Refus d'une installation terminée = 404 identique à une route inexistante**, pour tout
  chemin sous `/setup`, avant toute validation. Plutôt qu'un 403 ou une redirection : rien ne
  distingue « terminée » de « n'existe pas ». La protection est dans l'application (pas dans
  nginx seul), parce que l'api est joignable sans passer par le nginx du frontend.
- **D4. Fin de la promotion automatique de `require_platform_admin`** : retirée, et non
  conditionnée. Elle n'était atteignable que dans l'état anormal « terminée sans super-admin », où
  elle donnait le rôle au premier compte venu ; pendant une installation neuve, le middleware la
  rendait déjà inatteignable. Un super-admin ne se crée plus que par l'assistant d'une
  installation neuve. Hors des routes `/setup`, mais c'est la même porte vers le même droit.
- **D5. Routes retirées** : `debug-auth` (« temporaire », appelée par rien), `test-db` (redondant
  avec `POST /setup/dbb`, et sonde réseau), `api/status` (seul `install.sh` l'utilisait, pour
  savoir si l'api répond : `/health` suffit), `api/auth-health` (appelée par un gabarit mort),
  `GET /setup/oauth` et `GET /setup/admin` (anciennes adresses, appelées par des gabarits morts).
  Aucune route de diagnostic ne reste, même pendant l'installation. `GET /setup/dbb` reste : le
  middleware y renvoie.
- **D6. Mot de passe de la base jamais renvoyé dans la page**, y compris pendant l'installation
  neuve : l'installateur le saisit (il l'a choisi dans `install.sh`, `docs/Humain/09` le dit
  déjà). Un repli silencieux sur `POSTGRES_PASSWORD` quand le champ est vide a été écarté : un
  tiers pourrait alors faire envoyer ce mot de passe vers un hôte de son choix.
- **D7. Pas de code d'installation à usage unique** dans ce sujet (voir « Hors périmètre ») :
  l'installateur garde le même parcours ; un tiers peut toujours devancer l'installateur pendant
  la fenêtre d'installation, comme aujourd'hui, mais ne peut plus lire le mot de passe de la base
  ni désigner un super-admin sans vrai compte.
- **D8. Messages d'erreur de `finalize` sans texte d'exception** (401, 500), pour ne rien
  apprendre à un attaquant même pendant l'installation. L'erreur de connexion de
  `POST /setup/dbb` reste affichée pendant l'installation neuve : l'installateur en a besoin.
- **D9. Méthode non permise sous `/setup` pendant l'installation neuve = 404, pas 405** (proposé
  par l'architecte, retenu par l'analyste le 2026-12-11). Sans cela, `GET /setup/oauth`, retirée
  par D5, répondrait 405 tant que `POST /setup/oauth` existe, ce qui contredit CA5.1 et
  signalerait l'existence de la route. Aucun effet sur l'installation terminée, où tout
  `/setup*` répond déjà 404 (D3).

## Questions

- Bloquantes : aucune.
- Non bloquantes (hypothèse retenue) :
  - Le serveur de test a-t-il au moins un super-admin ? (Oui, supposé : Emmanuel utilise les
    écrans super-admin ; à lire avant le déploiement, voir ci-dessus.)
  - Ajouter `backend/app/setup/` aux zones critiques de la configuration ? (Oui ; accord
    d'Emmanuel requis, au tableau.)
  - Dérogation de barrière pour le commit T5 sur `core/security.py` (voir « Zones critiques
    concernées ») : acceptée ? (Oui, supposé : c'est la voie qui garde la preuve rouge puis
    verte ; remontée à Emmanuel pour information.) Utilisée dans `67aa12b`.

## Report des décisions sur la sauvegarde (2026-12-11, spec seule)

Reportées dans `docs/Agent/07 - Infrastructure & DevOps.md`, section « Sauvegarde automatique vers
S3 », et dans la carte du tableau : espace S3 séparé avec identifiants dédiés (choix délégué à
l'orchestrateur : les identifiants du S3 de la plateforme sont en clair dans la base) ; 7
dernières sauvegardes quotidiennes, rien au-delà ; clé de chiffrement dans Bitwarden ; secrets du
`.env` dans Bitwarden, `.env` hors de la sauvegarde, recréé depuis Bitwarden à la restauration.
Restent ouverts : versionnement des fichiers du S3 de la plateforme, moyen de planification,
destinataire de l'alerte. Réalisation : plus tard, sur accord d'Emmanuel. Aucun code.

## Journal

- 2026-12-11 : création (analyste), sur la demande d'Emmanuel du même jour et la ligne 12 / D11 de
  `docs/usine/recherche-organisations/spec.md`. Recensement lu à `b82d6d4`. Constat corrigé : un
  vrai jeton suffit (inscription ouverte), portée exacte du rôle super-admin, mot de passe de la
  base dans la page, seconde porte par `require_platform_admin`. Décisions sur la sauvegarde
  reportées dans la spec 07 et le tableau.
- 2026-12-11 : corrections après le plan de l'architecte (points A1 à A4), retenues par l'analyste
  avec les réponses par défaut de l'architecte. A1 : CA4.1 s'arrête au `finalize` réussi, nouveau
  CA4.6 (fermeture après `finalize`) compté parmi les défauts. A2 : CA2.1, le SHA rouge est le
  dernier commit de tests seuls conforme. A3 : nouvelle D9 (404 et non 405 pendant l'installation
  neuve), reportée dans le comportement, le recensement, CA5.1, les contrats et la spec 07 à la
  clôture. A4 : CA3.4 vérifié dans les tests de CA3.1 et CA3.2. Précisions de cohérence : CA2.1
  sépare CA3.5 « bootstrap refusé » (défaut) de CA3.5 « super-admin existant » (vert au rouge) et
  cite les 14 tests désactivés antérieurs ; CA2.3 limité aux tests du sujet ; 405 ajouté aux codes
  interdits de CA3.1. Dérogation de barrière prévue pour le commit T5, à remonter à Emmanuel.
- 2026-12-11 : CA2.1 complété sur signalement de l'architecte (vérifié dans le code actuel),
  retenu par l'analyste : échecs attendus au rouge ajoutés pour CA4.3 (200 au lieu de 503), CA4.2
  jeton sans `sub` ou sans `email` (401 déjà, échec sur le corps) et CA3.1 (500 sur certains
  appels à corps vide). Fixture `main_client` sur l'application réelle de `main.py` citée parmi
  les fixtures permises. Aucun autre changement.
- 2026-12-11 : ajustements demandés par le relecteur après le refus de T1 (commit `e8edabd`,
  exécution 48840969603), retenus par l'analyste. « Neuve » (recensement, D1, états préparés) :
  une ligne `platform_config` non terminée peut exister ; nouvel état préparé « neuve à l'étape 3 »,
  imposé aux tests de CA4.2, CA4.3, CA4.5 et CA4.6. CA2.1 : les 8 tests CA3.1 sur
  `/setup/chemin-inconnu` sortent des échecs attendus (non-régression, `PASSED` au rouge, toujours
  exigés) ; codes 401 (`finalize` sans jeton, CA3.1) et 303 (CA3.2) ajoutés aux codes reçus au
  rouge. CA4.6 : au rouge, 302 sur `GET /setup/` et 200 sur le second `finalize`. Aucun autre
  changement.
- 2026-12-11 : clôture (analyste), sur le code livré de `b1876ce` à `67aa12b` (lu : `main.py`,
  `setup/router.py`, `setup/service.py`, `core/security.py`, `templates/setup/index.html`,
  `install.sh`, `tests/conftest.py`, `tests/test_setup_closed.py`,
  `tests/test_setup_fresh_install.py`). Statut « livrée » ; CA1 à CA5 et CA6.2 cochés avec leurs
  preuves, CA6.1 en partie (fusion sur `beta` à venir) ; section « Écarts entre prévu et livré »
  ajoutée (CA4.5 refusé par la garde et non par le verrou, C2 sans test de `DATABASE_URL`,
  dérogation utilisée) ; « Avant le déploiement » complété (aucune ligne `platform_config`,
  services à reconstruire). Plan : C2 corrigé. Specs de référence mises à jour : `docs/Agent/00`,
  `02`, `05`, `07` ; `docs/Humain/02`, `05`, `07`, `09` ; `.env.example` (commentaires seulement) ;
  `.claude/rules/testing.md` ; fiche (section 6) ; tableau (carte en « En attente du
  propriétaire », relevés des revues). Non déployé.
