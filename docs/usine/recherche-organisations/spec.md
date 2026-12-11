# Recherche d'organisations réduite au strict nécessaire de « Rejoindre une structure »
Statut : livrée (branche `recherche-organisations`, `2e0af14`, relue, contrôles verts ; fusion vers
`beta` et CA5.1 à venir ; non déployée, rien vu à l'écran)

Demande d'Emmanuel du 2026-12-11. Voie complète, zone critique « isolation et droits ».
Emmanuel a demandé d'avancer sans validation préalable de la spec ; les décisions qu'il a
déléguées sont dans « Décisions prises pour vous ».

## Besoin

L'inscription est ouverte (décision du 2026-12-11) : n'importe qui peut obtenir un compte connecté.
Un tel compte, même sans organisation, ne doit rien apprendre sur les organisations clientes de
Kerpta au-delà de ce qu'exige le parcours « Rejoindre une structure », que l'on garde. Avant ce
sujet, `GET /organizations/search` lui livrait la liste des structures par simple morceau de nom.

## Ce que le parcours exige réellement (relevé dans le code, `beta` à `aa5547f`)

- Écran : `frontend/src/components/app/onboarding/JoinStep.tsx`. Il affiche, pour chaque
  résultat, le **nom** et « SIREN … » ; après sélection, le **nom** et le **SIREN**. Rien d'autre.
- Envoi : `POST /organizations/{org_id}/join-requests` (`useJoinRequest`, `hooks/useOrganization.ts`).
  L'**identifiant `org_id`** est donc indispensable ; `org_siret` n'était lu nulle part.
- Forme de recherche : rien dans le parcours n'exige la recherche par nom. Qui veut rejoindre sa
  structure (salarié, comptable) peut en obtenir le SIREN (Kbis, factures, annuaire public des
  entreprises) ; c'est déjà la clé demandée à l'étape « Créer » de l'onboarding.

## Constat avant correction (reproduit par les tests, exécution 48778525127 sur `57ae487`)

`backend/app/organizations/router.py` et `service.py`, `search_organizations` :
- accessible à tout compte connecté (`get_current_user_id` seul), sans condition d'appartenance
  (inchangé : c'est voulu, la route sert à trouver une structure dont on n'est pas membre) ;
- `q` de 2 caractères minimum ; 9 à 14 chiffres : égalité sur le SIREN ; sinon
  `LOWER(name) LIKE '%q%'`, sans échapper `%` ni `_` : `q=%%` ou `q=__` renvoyait des
  organisations quelconques, et des sous-chaînes courtes permettaient de toutes les énumérer ;
- renvoyait `org_id`, `org_name`, `org_siret`, `org_siren`, 10 au plus.

`backend/app/api/routes/ai.py` : `categorize`, `chat`, `generate`, `status` lisaient l'en-tête
`X-Organization-Id` sans contrôle d'appartenance ; un compte membre de A obtenait 200 sur B et
écrivait dans `ai_usage_logs` au nom de B (recensement, ligne 2).

## Comportement livré

1. Un compte connecté (avec ou sans organisation) ouvre « Rejoindre une structure »
   (`/app/onboarding?action=join` ou le choix de l'onboarding).
2. L'écran lui demande le **SIREN (9 chiffres) ou le SIRET (14 chiffres)** de la structure. Les
   blancs (espaces, tabulations, espaces insécables) sont ignorés. Tant que la saisie n'a pas
   exactement 9 ou 14 chiffres (et rien d'autre), « Rechercher » est désactivé et Entrée ne fait
   rien. La saisie envoyée au serveur est la saisie sans blancs (14 chiffres pour un SIRET).
   Textes : description « Saisissez le SIREN (9 chiffres) ou le SIRET (14 chiffres) de la
   structure, puis envoyez votre demande. », libellé masqué du champ « SIREN (9 chiffres) ou SIRET
   (14 chiffres) de la structure », texte indicatif « SIREN (9 chiffres) ou SIRET (14 chiffres) ».
3. La recherche renvoie les structures Kerpta dont le SIREN est **exactement** celui saisi (pour un
   SIRET : ses 9 premiers chiffres), 10 au plus, triées par nom (puis identifiant), avec pour
   chacune uniquement l'identifiant, le nom et le SIREN. Aucune : « Aucune structure trouvée pour
   cette recherche » (message inchangé).
4. La suite ne change pas : sélection (nom, SIREN, « Changer »), message facultatif de 500
   caractères, « Envoyer ma demande », écran « Demande envoyée ».
5. Le serveur refuse (422) toute autre saisie : absente, vide, faite de blancs, trop courte, trop
   longue, lettres, jokers, tirets. Message : « Saisissez un SIREN (9 chiffres) ou un SIRET
   (14 chiffres) ».
6. Les routes IA `categorize`, `chat`, `generate` et `status` exigent que l'appelant soit membre de
   l'organisation désignée par l'en-tête `X-Organization-Id` (dépendance `get_org_context`, comme
   les routes métier) : 403 « Vous n'êtes pas membre de cette organisation » sinon, avant toute
   lecture ou écriture. En-tête non UUID : 400 « X-Organization-Id invalide ». Rien ne change pour
   un membre.

## Recensement des routes qui renvoient des informations d'organisation à un compte non membre

Relevé par lecture de tous les routeurs inclus dans `backend/app/main.py`. « Non membre » : compte
connecté sans appartenance à l'organisation concernée.

| # | Route | Ce qu'un non-membre obtient | Même défaut ? | Décision |
|---|---|---|---|---|
| 1 | `GET /organizations/search` | Avant : liste des organisations par morceau de nom ou SIREN, jokers compris ; `org_id`, nom, SIRET, SIREN. Après : `org_id`, nom, SIREN des structures d'un SIREN exact | Oui, c'est le sujet | Corrigée (D1 à D5, `34462d9`) |
| 2 | `POST /ai/categorize`, `POST /ai/chat`, `POST /ai/generate`, `GET /ai/status` (`api/routes/ai.py`) | Avant : l'en-tête `X-Organization-Id` était lu sans contrôle d'appartenance. `status` renvoyait `module_ai_enabled` de l'organisation visée. `categorize` plaçait dans le prompt les 5 dernières catégorisations de l'organisation visée (libellé, montant, compte), que la réponse du modèle pouvait restituer. Les quatre écrivaient dans `ai_usage_logs` au nom de l'organisation visée, et `_require_ai_enabled` pouvait passer son `module_ai_enabled` à vrai (écriture dans une autre organisation). Après : 403 | Oui, et en plus grave (écriture) | Corrigées (D7, `2e0af14`) |
| 3 | `POST /organizations/{org_id}/join-requests` | 404 si l'identifiant est inconnu ; sinon crée la demande et renvoie le nom | Non : exige l'`org_id` (aléatoire, non énumérable) et c'est la suite du parcours, après que l'écran a déjà montré le nom | Conservée. Absence de limite au nombre de demandes : au tableau |
| 4 | `POST /organizations` | 409 « Une organisation avec ce SIRET existe déjà sur Kerpta » | Non : oracle d'existence sur un SIRET exact, de même portée que la recherche exacte retenue (D6) | Conservée, risque résiduel noté (D6) |
| 5 | `GET /invitations/{token}`, `POST /invitations/{token}/accept` | Nom de l'organisation, rôle, expiration, adresse attendue | Non : jeton secret de 32 octets, porteur légitime de l'invitation | Conservées |
| 6 | `POST /ai/ocr`, `/ai/ocr-vlm`, `/ai/extract-document` | Rien : `require_permission("imports:write")` contrôle l'appartenance | Non | Sans objet |
| 7 | `GET/PATCH /organizations/{id}`, `/enrich`, `/logo`, `/modules`, `/shareholders…`, `GET /join-requests`, `/review` | Rien : appartenance (et rôle ou permission) contrôlée avant toute lecture ou écriture ; 403 « Vous n'êtes pas membre de cette organisation », sauf `GET /organizations/{id}` : 404 « Organisation introuvable ou accès refusé » (jointure sur `organization_memberships`, même réponse qu'un identifiant inconnu) | Non | Sans objet |
| 8 | Routes métier `api/routes/` (clients, catalogue, devis, suivi, contrats, factures, réglages de facturation, stockage, pièces jointes, imports) | Rien d'après le décompte : chaque route passe par `get_org_context` ou `require_permission` | Non | Sans objet. L'accès par identifiant de ressource d'une autre organisation (IDOR) n'est pas audité ici |
| 9 | `GET /companies/search`, `GET /companies/{siren}` | Données publiques SIRENE / data.gouv, pas les organisations Kerpta | Non | Sans objet |
| 10 | `GET /config/me`, `GET /config/providers`, `GET /platform/content…` | L'utilisateur lui-même, la liste des fournisseurs OAuth, le contenu de la vitrine ; aucune lecture de `organizations` | Non | Sans objet |
| 11 | Super-admin : `/api/admin/ai/*` (dont `usage` : noms des 5 organisations les plus consommatrices, `usage/{org_id}`), `/config/api-keys`, `/oauth`, `/external-keys`, `/enrich-orgs` | Réservées à `require_platform_admin` | Hors périmètre : le super-admin voit les organisations par fonction | Sans objet |
| 12 | Assistant d'installation `backend/app/setup/router.py` : `POST /setup/api/finalize`, `GET /setup/api/debug-auth`, `POST /setup/api/test-db`, `POST /setup/dbb`, `POST /setup/oauth` | Sans aucune authentification ni compte : `SetupRedirectMiddleware` (`main.py`) laisse toujours passer `/setup`, `frontend/nginx.conf` le publie. `finalize` décode le JWT avec `verify_signature: False` et ne vérifie pas que l'installation est terminée ; `service.finalize_setup` passe `is_platform_admin = true` pour le `sub` du jeton : un jeton forgé donne le rôle super-admin, donc la ligne 11 (toutes les organisations). `debug-auth` renvoie les variables `GOTRUE_EXTERNAL_*` (secrets masqués) par le socket Docker. `test-db` ouvre une connexion PostgreSQL vers un hôte quelconque. `dbb` et `oauth` réécrivent `.env` (`DATABASE_URL`, `SECRET_KEY`, configuration OAuth) et relancent l'authentification, sans vérifier non plus que l'installation est terminée. Lu dans le code le 2026-12-11, rien n'a été essayé | Non : élévation de privilège et prise de contrôle de l'installation, plus grave que la recherche | **Non corrigées ici (D11)** : sujet séparé prioritaire, en tête du tableau |

## Critères d'acceptation

Les tests backend de ce sujet s'exécutent réellement contre la base PostgreSQL jetable du job
`backend` de `verification.yml` (schéma réel de l'application, aucune base simulée pour les
requêtes de recherche et d'appartenance). Ils ne sont ni désactivés ni sautés quand la base manque.
Le schéma est celui que produisent les migrations du dépôt, sans modification de `migrations/`.
`.github/workflows/` n'est pas modifié. Aucune migration.

Preuves : sauf mention contraire, exécution `Verification` 48780871867 sur `2e0af14` (frontend et
backend verts) ; fichiers `backend/tests/test_organization_search.py` (« recherche ») et
`backend/tests/test_ai_membership.py` (« IA »). Les SHA, exécutions et nombres de tests cités
viennent des notes de livraison et ont été confirmés par le relecteur à la revue de clôture ;
l'analyste a lu le code et les tests à `2e0af14`.

### CA1 - Le défaut est reproduit avant d'être corrigé

- [x] 1.1 Les commits qui précèdent la correction ne contiennent que des tests et leur
  infrastructure (fixture, création du schéma, garde contre une base non jetable), sans aucun
  changement sous `backend/app/` ni sous `frontend/src/` (`git show --stat` de chacun). Ils sont
  deux, envoyés et contrôlés chacun seul :
  - le premier branche les tests sur la base jetable : son exécution `Verification` a un job
    `backend` **vert**, les tests de la fixture `PASSED`, les 36 tests existants toujours passés ;
  - le second ajoute les tests du défaut et du parcours : son exécution a un job `backend`
    **rouge**. Le journal nomme en échec au moins les tests de 2.2, 2.3 et 2.9, chacun sur
    l'assertion attendue (code reçu 200 au lieu de 422 ou de 403, pas une erreur d'environnement),
    et montre `PASSED` dans **la même exécution** les tests du parcours normal (3.1 et 2.10).

  Preuve : `3dbcf4e` (T1 : `backend/tests/conftest.py`, `test_database_fixture.py`), exécution
  48777722780 verte, 45 passés (36 anciens + 9 de la fixture), 14 désactivés anciens.
  `57ae487` (T2 : `test_organization_search.py`, `test_ai_membership.py`, environnement Alembic
  dans `conftest.py`), exécution 48778525127 rouge : 21 échecs, tous sur l'assertion du défaut
  (`200 == 422`, `200 == 403`, clé `org_siret` en trop, structure sans SIREN trouvée par
  `q='   '`), 52 passés dont `test_rejoindre_une_structure_de_bout_en_bout` (3.1) et
  `test_statut_ia_inchange_pour_un_membre` (2.10). Contenu des deux commits limité à
  `backend/tests/` d'après leur revue acceptée.
- [x] 1.2 Après les commits de correction, les mêmes tests passent : job `backend` **vert**, SHA et
  numéro d'exécution notés. Les fichiers de test et leur infrastructure (`backend/tests/`) ne sont
  pas modifiés entre l'exécution rouge et la fin du sujet (`git diff` vide sur `backend/tests/`
  entre le SHA rouge et le SHA vert) ; si un ajustement est inévitable, il est signalé au relecteur
  et la séquence rouge puis vert est refaite.
  Preuve : `2e0af14`, exécution 48780871867 verte ; `git diff 57ae487 2e0af14 -- backend/tests/`
  vide (rapporté par la revue de T6).
- [x] 1.3 Dans le journal de l'exécution verte (`pytest -rs`), chacun de ces tests apparaît
  `PASSED`, aucun `SKIPPED`.
  Preuve : 48780871867, backend 73 passés = 36 anciens + 9 de la fixture + 28 de T2 ; les 14
  `SKIPPED` sont les anciens de `test_executions.py`.

### CA2 - Un compte sans organisation ne peut ni énumérer ni obtenir plus que l'écran

Base de test : au moins trois organisations, dont deux partageant le même SIREN et une sans SIREN ;
compte connecté sans aucune appartenance. (Fixture `orgs` de « recherche » : X1 et X2 sur
`362521879`, O, Z sans SIREN, 11 structures sur `444555666`.)

- [x] 2.1 `GET /organizations/search` sans `q`, ou avec `q` vide ou fait d'espaces : 422, aucune
  donnée d'organisation dans la réponse. Preuve : `test_recherche_sans_saisie_refusee` (3 cas).
- [x] 2.2 `q` alphabétique (morceau du nom d'une organisation présente, par exemple ses 3 premières
  lettres), `q=%%`, `q=__`, `q=a%` : 422, aucune donnée d'organisation.
  Preuve : `test_recherche_par_nom_ou_joker_refusee` (`Leb`, `%%`, `__`, `a%`).
- [x] 2.3 `q` de 1 à 8 chiffres, de 10 à 13 chiffres, de 15 chiffres ou plus, ou mêlant chiffres et
  autres caractères (hors espaces) : 422.
  Preuve : `test_recherche_hors_siren_ou_siret_refusee` (9 cas, dont `36252187A` et `362-521-879`).
- [x] 2.4 `q` = 9 chiffres ne correspondant à aucune organisation : 200, liste vide.
  Preuve : `test_recherche_siren_inconnu_liste_vide`.
- [x] 2.5 `q` = SIREN partagé par deux organisations : 200, exactement ces deux-là, et aucune
  autre. Chaque élément a exactement les clés `org_id`, `org_name`, `org_siren` (pas de `org_siret`
  ni d'autre champ). Preuve : `test_recherche_siren_partage_rend_ces_deux_structures_et_trois_champs`.
- [x] 2.6 `q` = SIRET de 14 chiffres dont les 9 premiers sont ce SIREN : même réponse qu'en 2.5.
  `q` = ce SIREN écrit avec des espaces (`"362 521 879"`) : même réponse.
  Preuve : `test_recherche_siret_ou_siren_avec_espaces_meme_reponse` (2 cas).
- [x] 2.7 L'organisation sans SIREN n'apparaît dans aucune réponse.
  Preuve : `test_structure_sans_siren_jamais_trouvee` (11 saisies).
- [x] 2.8 Plus de 10 organisations avec le même SIREN : 10 éléments au plus.
  Preuve : `test_recherche_plafonnee_a_dix_resultats` (11 en base, 10 rendues).
- [x] 2.9 Compte membre de l'organisation A seulement, en-tête `X-Organization-Id` = B :
  `POST /ai/categorize`, `POST /ai/chat`, `POST /ai/generate`, `GET /ai/status` répondent 403 ;
  aucune ligne ajoutée à `ai_usage_logs`, `organizations.module_ai_enabled` de B inchangé, aucun
  appel au modèle (LiteLLM simulé, jamais appelé).
  Preuve : `test_route_ia_refusee_a_un_non_membre` (4 routes), en échec sur `200 == 403` en
  48778525127 et 48780343857 (`34462d9`), vert en 48780871867.
- [x] 2.10 Le même compte avec `X-Organization-Id` = A : `GET /ai/status` répond 200 avec les
  mêmes champs qu'aujourd'hui (`ai_enabled`, `module_ai_enabled`, `available_roles`, `features`).
  Preuve : `test_statut_ia_inchange_pour_un_membre`, vert avant et après la correction.

### CA3 - « Rejoindre une structure » fonctionne toujours

- [x] 3.1 Test backend de bout en bout sur la base jetable : compte sans organisation, recherche
  par SIREN exact, `org_id` du résultat, `POST /organizations/{org_id}/join-requests` avec un
  message : 201, une ligne `organization_join_requests` en `pending` pour ce compte et cette
  organisation. Ce test passe aussi avant la correction, dans l'exécution rouge (CA1.1).
  Preuve : `test_rejoindre_une_structure_de_bout_en_bout`, vert en 48778525127 et 48780871867.
- [x] 3.2 `frontend/src/lib/` porte une fonction pure, testée par vitest, qui dit si une saisie est
  recherchable et la normalise : `"362521879"`, `"362 521 879"`, `"36252187900034"` acceptées
  (espaces retirés) ; `""`, `"36252187"`, `"3625218790"`, `"3625218790003"`,
  `"362521879000345"`, `"Lebrun"`, `"%%"`, `"36252187A"` refusées. Le bouton « Rechercher » et la
  touche Entrée de `JoinStep` en dépendent ; la saisie envoyée au serveur est la saisie normalisée.
  Preuve : `orgSearchQuery` de `lib/onboarding.ts` (`12013c5`), tests
  `test_siren_ou_siret_accepte_et_normalise` et `test_autre_saisie_refusee` de
  `lib/onboarding.test.ts` ; branchement lu dans `JoinStep.tsx` (`53590af`) : `canSearch` règle
  `disabled`, Entrée et clic passent par `runSearch`, qui envoie `searchQuery`.
- [x] 3.3 Le type `OrgSearchResult` du frontend a exactement `org_id`, `org_name`, `org_siren` (les
  mêmes clés que la réponse vérifiée en 2.5) ; `tsc --noEmit` vert chez GitHub.
  Preuve : `lib/onboarding.ts` à `2e0af14` ; `tsc` vert en 48780871867.
- [x] 3.4 `JoinStep` : titre « Rejoindre une structure » inchangé ; description, libellé masqué du
  champ et texte indicatif parlent de SIREN ou SIRET et plus de nom ; résultats et structure
  choisie affichent toujours nom et « SIREN … » ; message facultatif, envoi, erreurs 409 et 429
  inchangés. Preuve : lecture de `JoinStep.tsx` à `2e0af14` (textes en « Comportement livré »,
  point 2) ; erreurs d'envoi toujours rendues par `httpError` ; revue de T4 acceptée.
- [x] 3.5 Aperçu `/kit?ecran=onboarding` (`pages/kit/previewOnboarding.ts`) : ne renvoie une
  structure que si la saisie normalisée est égale à son SIREN, sans `org_siret` dans ses données.
  Preuve : `previewOnboarding.ts` (filtre `orgSearchQuery(q)?.slice(0, 9)`, données à 3 champs)
  et `previewOnboarding.test.ts`.
- [x] 3.6 vitest vert chez GitHub (job `frontend`, nombre de fichiers et de cas noté).
  Preuve : 48780871867, 25 fichiers, 305 tests (24 / 300 avant le sujet).
- [ ] 3.7 Non vérifié à l'écran : pas de déploiement dans ce sujet. À vérifier connecté au prochain
  déploiement autorisé : recherche par SIREN, par SIRET, avec espaces, bouton désactivé sur un nom,
  envoi de la demande.

### CA4 - Les autres routes sont recensées et traitées

- [x] 4.1 Le recensement ci-dessus est vérifié par l'architecte contre le code ; toute route
  oubliée est ajoutée par l'analyste avant le code. Preuve : `plan.md`, décision 1 (ligne 12
  ajoutée avant le code, journal du 2026-12-11).
- [x] 4.2 Les routes de la ligne 2 sont corrigées dans ce sujet (CA2.9, CA2.10). Preuve : `2e0af14`.
- [x] 4.3 Les points conservés avec risque (lignes 3 et 4, D6) et les relevés hors périmètre sont
  au tableau, chacun avec sa raison (portés le 2026-12-11, revus à la clôture). Preuve :
  `docs/usine/TABLEAU.md`, « Relevés de la recherche d'organisations », revu à la clôture
  (migrations mises à jour, deux relevés de clôture ajoutés).
- [x] 4.4 Les routes de la ligne 12 ne sont pas modifiées par ce sujet (`git diff` vide sur
  `backend/app/setup/` et `backend/app/main.py`) et figurent en tête de « À faire » du tableau
  comme sujet séparé prioritaire (D11). Preuve : les six commits du sujet, relus, ne touchent que
  `backend/tests/`, `frontend/src/` (onboarding, aperçu du kit), `backend/app/organizations/` et
  `backend/app/api/routes/ai.py` ; `git diff 2fa8446 2e0af14 --stat` ne liste rien sous
  `backend/app/setup/` ni `backend/app/main.py` (confirmé par le relecteur à la revue de
  clôture). Sujet `/setup/*` en tête de « À faire ».

### CA5 - Contrôles verts

- [ ] 5.1 Après fusion sur `beta` et envoi, `python3 scripts/ci_status.py` passe sur le SHA du
  commit final de `beta` (jobs `frontend` et `backend` verts), et `usine.py verif` pose sa marque.
  Non fait à la clôture : la fusion vers `beta` (T7) vient après. Fait sur la branche seulement :
  `ci_status.py` vert et `verif` posé sur `2e0af14`.
- [x] 5.2 Les 36 tests backend qui passaient et les 12 de `scripts/` passent toujours ; les 14
  désactivés restent ce qu'ils sont (ce sujet ne les traite pas). Preuve : 48780871867, backend
  73 passés (dont les 36 anciens), 14 désactivés, `scripts/` 12 passés.

### CA6 - Specs à jour à la clôture

- [x] 6.1 `docs/Agent/05 - Utilisateurs & Droits.md` : parcours « Rejoindre une structure » et
  « Demande de rattachement à une organisation supplémentaire » (recherche par SIREN ou SIRET
  exact) ; règle écrite : ce qu'un compte non membre peut obtenir d'une organisation (nom, SIREN,
  identifiant, sur SIREN exact, et rien d'autre ; 403, ou 404 pour `GET /organizations/{id}` ;
  exception super-admin, lignes 11 et 12 du recensement, avec renvoi au défaut `/setup/*` en
  attente) ; la phrase « Il ne peut accéder à aucune donnée tant que… » rendue exacte. Miroir
  `docs/Humain/05` mis à jour.
- [x] 6.2 `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md` : points 46, 47 et 48
  (textes, règle de saisie, fichiers qui les portent) ; constat H5 marqué corrigé, avec le commit.
- [x] 6.3 `docs/Agent/17 - Intelligence Artificielle.md` (routes IA réservées aux membres) et
  `docs/Agent/00 - Contexte Implémenté.md` si une ligne y devient fausse. 17 : section
  « Organisations » (accès, 403, 400, 422). 00 : relue, lignes 107 et 119 toujours exactes, non
  modifiée.
- [x] 6.4 `docs/usine/TABLEAU.md` : sujet passé en « Fait » avec ses preuves (exécutions verte de la
  fixture, rouge et verte des tests) ; le renvoi « liste des organisations visible par tout compte
  connecté » des défauts backend retiré ; relevés de ce sujet présents (D11, D12 et hors
  périmètre). Écart : le sujet est porté en « En attente du propriétaire » et non en « Fait »,
  parce qu'il n'est ni fusionné sur `beta`, ni déployé, ni vu à l'écran (D10, CA3.7, CA5.1), comme
  l'étape 7 de la refonte UI. Preuves, renvoi retiré et relevés : faits.
- [x] 6.5 `.claude/usine/fiche.md` (§6 et §7) et `.claude/rules/testing.md` : la phrase « la base
  jetable existe mais aucun test actif ne s'y connecte » rendue exacte ; règle écrite : les tests
  qui demandent la base refusent de s'exécuter ailleurs que sur une base jetable. Fiche : §3, §6
  et §7 ; aussi `docs/Agent/07` et `docs/Humain/07`, qui portaient la même phrase.

## Écarts entre le prévu et le livré

- **Ajouté au contrat de la recherche** (non écrit dans la spec, décidé au plan ou au code) :
  message 422 fixe « Saisissez un SIREN (9 chiffres) ou un SIRET (14 chiffres) » ; tri par nom
  puis identifiant ; « espaces ignorés » vaut pour tout blanc (`\s` côté serveur et côté
  frontend : tabulation, espace insécable) ; côté serveur, seuls les chiffres ASCII sont admis.
- **Routes IA, contrat modifié** : un `X-Organization-Id` qui n'est pas un UUID donne 400 au lieu
  de 422 (prévu au plan, absent de la spec). Aucun écran ne les appelle. Décrit dans la spec 17.
- **Rouge de CA1.1** : `q` absent, `q=""` et `q="1"` étaient déjà refusés avant la correction
  (validation `min_length=2` de FastAPI) ; leurs tests passaient dans l'exécution rouge. Le rouge
  porte sur 21 cas, dont tous ceux exigés (2.2, 2.3 hors `"1"`, 2.9).
- **Tests plus larges que les critères** : 2.3 couvre aussi `362-521-879` et 19 chiffres ; 2.7
  rejoue 11 saisies.
- **CA6.4** : « En attente du propriétaire » au lieu de « Fait » (voir le critère).
- **CA5.1** : non fait à la clôture (fusion T7 à venir).
- **Specs de référence touchées en plus de la liste** : 01 (ligne 265 et miroir humain), 07 (et
  miroir humain, phrase sur la base jetable) ; dans la 17, les chemins `/api/ai/…` du tableau
  corrigés en `/api/v1/ai/…` (préfixe réel du routeur, erreur antérieure au sujet).
- **D12** : le rejeu `upgrade 0001`, `stamp 0005`, `upgrade head` passe sur base neuve
  (48777722780) ; l'échec d'un `upgrade head` direct reste une déduction non exécutée.

## Hors périmètre

- Écran de traitement des demandes de rattachement, notifications et emails (au tableau, décision
  « garder le parcours » du 2026-12-11).
- Limitation de débit (D6) : au tableau.
- Limite au nombre de demandes de rattachement qu'un compte peut envoyer : au tableau.
- `POST …/join-requests/{id}/review` accepte un `role` libre, non validé (un membre avec
  `members:manage` pourrait attribuer `owner`) : ne concerne pas les non-membres, au tableau.
- Audit des accès par identifiant de ressource d'une autre organisation dans les routes métier, RLS
  contournée par la connexion superutilisateur (au tableau).
- Activation des 14 tests désactivés : la fixture de base écrite ici pourra servir, mais ce sujet
  ne les traite pas.
- Assistant d'installation `/setup/*` sans authentification (D11) : sujet séparé prioritaire, au
  tableau.
- Migrations `0002` à `0005` en double de `0001` (D12) : au tableau.
- Auto-activation de l'IA par `_require_ai_enabled` (relevée à la clôture, antérieure au sujet) :
  au tableau.

## Contrats touchés (état livré)

- `GET /api/v1/organizations/search?q=` : `q` obligatoire, SIREN (9 chiffres) ou SIRET (14),
  blancs ignorés, sinon 422 « Saisissez un SIREN (9 chiffres) ou un SIRET (14 chiffres) » ;
  correspondance exacte sur le SIREN (9 premiers chiffres d'un SIRET) ; réponse
  `[{org_id, org_name, org_siren}]`, triée par nom puis identifiant, 10 au plus (`org_siret`
  retiré). Authentification : tout compte connecté. Seul consommateur : le frontend (`JoinStep`,
  aperçu du kit). API interne de l'application, pas un contrat public.
- `POST /api/v1/ai/categorize`, `/chat`, `/generate`, `GET /api/v1/ai/status` : 403 pour un
  non-membre de l'organisation de l'en-tête ; 400 si l'en-tête n'est pas un UUID ; 422 s'il est
  absent ; inchangé pour un membre.
- Frontend : type `OrgSearchResult` (`lib/onboarding.ts`) à 3 champs ; constante `ORG_SEARCH_MIN`
  supprimée, remplacée par `orgSearchQuery(input): string | null`.
- Aucune table, aucune migration.

## Zones critiques concernées

« Isolation et droits » de la fiche. Les fichiers touchés (`backend/app/organizations/`,
`backend/app/api/routes/ai.py`) ne sont pas dans la liste de la barrière automatique ; `core/`
n'est pas touché. Le test a été imposé par la demande et par CA1. `backend/app/setup/`, qui relève
de la même zone, n'est pas touché (D11, CA4.4).

## Specs de référence concernées (mises à jour à la clôture)

- `docs/Agent/05 - Utilisateurs & Droits.md` et `docs/Humain/05` : parcours, règle « ce qu'un
  compte non membre peut obtenir ».
- `docs/Agent/01 - Vision & Modules.md` et `docs/Humain/01` : parcours d'onboarding.
- `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md` : points 46 à 48, constat H5.
- `docs/Agent/17 - Intelligence Artificielle.md` : accès aux routes IA d'organisation.
- `docs/Agent/07 - Infrastructure & DevOps.md` et `docs/Humain/07` : tests sur la base jetable.
- `docs/Agent/00 - Contexte Implémenté.md` : relue, inchangée.
- `.claude/usine/fiche.md`, `.claude/rules/testing.md`, `docs/usine/TABLEAU.md`.
- `CLAUDE.md` : relu, rien de faux (il ne dit pas qu'aucun test n'utilise la base), inchangé.

## Décisions prises pour vous

- **D1. Recherche par SIREN ou SIRET exact seulement ; la recherche par nom disparaît.** Le nom est
  le moyen d'énumérer (morceaux de nom, jokers `%` et `_`). Une recherche exacte sur un identifiant
  ne donne rien à qui ne sait pas déjà quelle entreprise il cherche. Coût : un collaborateur qui ne
  connaît que le nom doit d'abord trouver le SIREN (Kbis, facture, annuaire public).
- **D2. Trois champs : identifiant, nom, SIREN.** L'identifiant sert à envoyer la demande, le nom à
  confirmer qu'on a la bonne structure, le SIREN est celui que l'utilisateur vient de taper. Le
  SIRET disparaît de la réponse : aucun écran ne l'affiche.
- **D3. Une saisie qui n'est pas un SIREN ou un SIRET est refusée (422)**, pas traitée comme une
  recherche vide : la règle est visible et testable. À l'écran, le bouton reste désactivé.
- **D4. Plafond de 10 résultats conservé** : plusieurs structures Kerpta peuvent partager un SIREN
  (plusieurs établissements). Un SIRET de 14 chiffres est ramené à son SIREN, comme avant.
- **D5. Une organisation sans SIREN ne peut plus être trouvée par ce parcours.** La création par
  l'onboarding exige déjà un SIREN ; seules des organisations anciennes ou créées hors de l'écran
  peuvent ne pas en avoir (nombre non mesuré). Leur propriétaire peut le renseigner dans Réglages,
  Ma structure (mode manuel).
- **D6. L'existence d'une structure reste visible pour qui connaît son SIREN exact.** C'est
  inhérent au parcours gardé : il faut bien montrer la structure pour qu'on lui écrive. La cacher
  imposerait une demande « à l'aveugle » qui change l'écran et l'expérience : écarté. Risque
  résiduel : un tiers peut tester un à un les SIREN de l'annuaire public pour savoir lesquels sont
  clients, faute de limitation de débit (absente de l'application, spec 07). La même chose est
  possible par la création d'organisation (409 sur SIRET connu). La limitation de débit est au
  tableau : elle demande un choix d'architecture.
- **D7. Les quatre routes IA sans contrôle d'appartenance sont corrigées dans ce sujet.** Même
  effet (informations d'une organisation livrées à un non-membre), en plus grave (écriture au nom
  d'une autre organisation), et l'identifiant nécessaire reste distribué par la recherche
  (D2). La correction exige l'appartenance, comme les autres routes ; aucune permission
  supplémentaire n'est ajoutée, rien ne change pour un membre. Aucun écran n'appelle ces quatre
  routes.
- **D8. La demande de rattachement et la création d'organisation sont conservées telles quelles**
  (recensement, lignes 3 et 4).
- **D9. Ordre des commits imposé** : la fixture de base seule d'abord (verte), puis les tests du
  défaut et du parcours seuls (rouges chez GitHub), puis la correction (CA1). Séparer les deux
  premiers empêche de prendre un échec de schéma pour le défaut. La branche
  `recherche-organisations` a donc des exécutions rouges assumées (48778525127 à 48780343857).
- **D10. Arrêt à « relu, contrôles verts sur `beta`, non déployé ».** Rien n'est vérifié à l'écran
  (CA3.7).
- **D11. L'assistant d'installation `/setup/*` n'est pas corrigé ici** (recensement, ligne 12).
  C'est un défaut d'une autre nature et plus grave : n'importe qui, sans compte, pourrait devenir
  super-administrateur et voir toutes les organisations, ou réécrire la configuration de la base et
  de l'authentification. Le traiter ici doublerait le périmètre et toucherait au démarrage de
  l'application. Il est porté au tableau comme **sujet séparé prioritaire, à ouvrir juste après
  celui-ci et avant tout prochain déploiement**, quel qu'il soit. Constat par lecture du code,
  aucun essai fait (décision du chef d'orchestre du 2026-12-11, réponse par défaut de l'architecte,
  Emmanuel ayant demandé d'avancer).
- **D12. La chaîne de migrations n'est pas réparée ici.** Les migrations `0002` à `0005` refont ce
  que `0001` contient déjà ; `alembic upgrade head` échouerait donc sur une base neuve, c'est-à-dire
  sur une nouvelle installation auto-hébergée (`install.sh`, `entrypoint.sh`). La production, déjà
  en `0030`, n'est pas concernée. Les tests de ce sujet construisent leur schéma avec les
  migrations du dépôt sans les modifier (`upgrade 0001`, `stamp 0005`, `upgrade head`, qui passe
  sur base neuve). Au tableau (décision du chef d'orchestre du 2026-12-11).

## Questions

- Bloquantes : aucune.
- Non bloquantes (hypothèse retenue) :
  - Organisations existantes sans SIREN : combien ? Hypothèse : peu ou aucune ; si l'exploitant
    peut compter en lecture seule au prochain passage sur le serveur, le chiffre ira au tableau
    (D5). Toujours non mesuré à la clôture.
  - Exiger une permission IA particulière (au-delà de l'appartenance) pour `chat`, `generate`,
    `categorize` : non, appartenance seule (D7) ; à reprendre quand un écran les utilisera.

## Journal

- 2026-12-11 : création (analyste), d'après la demande d'Emmanuel et la lecture du code sur
  `recherche-organisations` (`aa5547f`).
- 2026-12-11 : correction après le plan de l'architecte (`plan.md`), décidée par le chef
  d'orchestre en appliquant les réponses par défaut (Emmanuel a demandé d'avancer). CA1.1
  réécrit : deux commits avant correction (fixture verte, puis tests rouges), parcours normal vert
  dans l'exécution rouge ; CA1.2 précisé (`backend/tests/` inchangé jusqu'à la fin). Recensement :
  ligne 10 sans `/setup/*`, ligne 12 ajoutée (vérifiée par l'analyste dans
  `backend/app/setup/router.py`, `service.py` et `main.py`). D9 précisé, D11 et D12 ajoutés, CA4.3
  et CA6.4 ajustés, CA4.4 et CA6.5 ajoutés. Tableau mis à jour (sujet `/setup` prioritaire en
  tête, relevés de cette spec).
- 2026-12-11 : T1 `3dbcf4e`, fixture de base jetable, exécution 48777722780 verte (45 passés,
  14 désactivés).
- 2026-12-11 : T2 `57ae487`, tests du défaut et du parcours, exécution 48778525127 rouge (21 échecs
  sur l'assertion du défaut, 52 passés dont 3.1 et 2.10).
- 2026-12-11 : T3 `12013c5` (règle de saisie frontend, exécution 48779243383 : frontend vert
  25 fichiers / 305 tests), T4 `53590af` (textes, exécution 48779859962), T5 `34462d9` (recherche
  sur SIREN exact, exécution 48780343857 : seuls les 4 cas 2.9 en échec), T6 `2e0af14` (routes IA,
  exécution 48780871867 verte, `verif` posé). Chaque tâche relue et acceptée.
- 2026-12-11 : clôture (analyste), d'après la lecture du code et des tests à `2e0af14` et les
  notes de livraison. Statut « livrée » ; critères cochés avec leur preuve sauf CA3.7 (écran) et
  CA5.1 (fusion à venir) ; écarts notés ; comportement de l'écran et contrats décrits dans leur
  état livré ; specs de référence 01, 05, 07, 17, 19e, `docs/Humain/` 01, 05, 07, fiche,
  `testing.md` et tableau mis à jour ; sujet au tableau en « En attente du propriétaire ».
- 2026-12-11 : correction de la clôture après refus du relecteur (`b5f8c21`). Spec 05 (et miroir
  humain) : la règle « ce qu'un compte non membre peut obtenir » disait 403 partout et « rien
  d'autre » sans exception ; elle dit maintenant 403, ou 404 pour `GET /organizations/{id}`,
  l'exception super-admin (`/api/admin/ai/usage`, `/usage/{org_id}`, `enrich-orgs`) et renvoie au
  défaut `/setup/*` (D11). Vérifié dans le code : les autres routes `/organizations/{org_id}/…`
  répondent 403 à un non-membre. Recensement ligne 7 précisée (404). CA6.1 précisé ; preuves et
  CA4.4 : mentions « à confirmer par le relecteur » levées, confirmées par lui. Aucun critère
  d'acceptation du code ne change.
