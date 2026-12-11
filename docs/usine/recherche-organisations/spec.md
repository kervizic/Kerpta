# Recherche d'organisations réduite au strict nécessaire de « Rejoindre une structure »
Statut : prête

Demande d'Emmanuel du 2026-12-11. Voie complète, zone critique « isolation et droits ».
Emmanuel a demandé d'avancer sans validation préalable de la spec ; les décisions qu'il a
déléguées sont dans « Décisions prises pour vous ».

## Besoin

L'inscription est ouverte (décision du 2026-12-11) : n'importe qui peut obtenir un compte connecté.
Un tel compte, même sans organisation, ne doit rien apprendre sur les organisations clientes de
Kerpta au-delà de ce qu'exige le parcours « Rejoindre une structure », que l'on garde. Aujourd'hui
`GET /organizations/search` lui livre la liste des structures par simple morceau de nom.

## Ce que le parcours exige réellement (relevé dans le code, `beta` à `aa5547f`)

- Écran : `frontend/src/components/app/onboarding/JoinStep.tsx`. Il affiche, pour chaque
  résultat, le **nom** et « SIREN … » ; après sélection, le **nom** et le **SIREN**. Rien d'autre.
- Envoi : `POST /organizations/{org_id}/join-requests` (`useJoinRequest`, `hooks/useOrganization.ts`).
  L'**identifiant `org_id`** est donc indispensable ; `org_siret` n'est lu nulle part
  (`OrgSearchResult` de `lib/onboarding.ts` le déclare, aucun écran ne l'affiche).
- Forme de recherche : rien dans le parcours n'exige la recherche par nom. Qui veut rejoindre sa
  structure (salarié, comptable) peut en obtenir le SIREN (Kbis, factures, annuaire public des
  entreprises) ; c'est déjà la clé demandée à l'étape « Créer » de l'onboarding.

## Constat d'aujourd'hui (lecture du code, pas encore reproduit par un test)

`backend/app/organizations/router.py` `search_organizations` et `service.py` `search_organizations` :
- accessible à tout compte connecté (`get_current_user_id` seul), sans condition d'appartenance ;
- `q` de 2 caractères minimum ; 9 à 14 chiffres : égalité sur le SIREN ; sinon
  `LOWER(name) LIKE '%q%'`, sans échapper `%` ni `_` : `q=%%` ou `q=__` renvoie 10 organisations
  quelconques, et des sous-chaînes courtes successives permettent de toutes les énumérer ;
- renvoie `org_id`, `org_name`, `org_siret`, `org_siren`, 10 au plus.

## Comportement attendu

1. Un compte connecté (avec ou sans organisation) ouvre « Rejoindre une structure »
   (`/app/onboarding?action=join` ou le choix de l'onboarding).
2. L'écran lui demande le **SIREN (9 chiffres) ou le SIRET (14 chiffres)** de la structure. Les
   espaces sont ignorés. Tant que la saisie n'a pas exactement 9 ou 14 chiffres (et rien d'autre),
   « Rechercher » est désactivé.
3. La recherche renvoie les structures Kerpta dont le SIREN est **exactement** celui saisi (pour un
   SIRET : ses 9 premiers chiffres), 10 au plus, avec pour chacune uniquement l'identifiant, le nom
   et le SIREN. Aucune : « Aucune structure trouvée pour cette recherche » (message inchangé).
4. La suite ne change pas : sélection (nom, SIREN, « Changer »), message facultatif de 500
   caractères, « Envoyer ma demande », écran « Demande envoyée ».
5. Le serveur refuse (422) toute autre saisie : vide, trop courte, trop longue, lettres, jokers.
6. Les routes IA `categorize`, `chat`, `generate` et `status` exigent que l'appelant soit membre de
   l'organisation désignée par l'en-tête `X-Organization-Id`, comme toutes les autres routes
   rattachées à une organisation (voir le recensement, ligne 6).

## Recensement des routes qui renvoient des informations d'organisation à un compte non membre

Relevé par lecture de tous les routeurs inclus dans `backend/app/main.py`. « Non membre » : compte
connecté sans appartenance à l'organisation concernée.

| # | Route | Ce qu'un non-membre obtient | Même défaut ? | Décision |
|---|---|---|---|---|
| 1 | `GET /organizations/search` | Liste des organisations par morceau de nom ou SIREN, jokers compris ; `org_id`, nom, SIRET, SIREN | Oui, c'est le sujet | Corrigée ici (D1 à D5) |
| 2 | `POST /ai/categorize`, `POST /ai/chat`, `POST /ai/generate`, `GET /ai/status` (`api/routes/ai.py`) | L'en-tête `X-Organization-Id` est lu sans contrôle d'appartenance. `status` renvoie `module_ai_enabled` de l'organisation visée. `categorize` place dans le prompt les 5 dernières catégorisations de l'organisation visée (libellé, montant, compte), que la réponse du modèle peut restituer. Les quatre écrivent dans `ai_usage_logs` au nom de l'organisation visée, et `_require_ai_enabled` peut passer son `module_ai_enabled` à vrai (écriture dans une autre organisation). Il suffit de connaître l'`org_id`, que la recherche distribue aujourd'hui et qu'elle continuera de donner à qui connaît le SIREN | Oui, et en plus grave (écriture) | Corrigées ici (D7) |
| 3 | `POST /organizations/{org_id}/join-requests` | 404 si l'identifiant est inconnu ; sinon crée la demande et renvoie le nom | Non : exige l'`org_id` (aléatoire, non énumérable) et c'est la suite du parcours, après que l'écran a déjà montré le nom | Conservée. Absence de limite au nombre de demandes : au tableau |
| 4 | `POST /organizations` | 409 « Une organisation avec ce SIRET existe déjà sur Kerpta » | Non : oracle d'existence sur un SIRET exact, de même portée que la recherche exacte retenue (D6) | Conservée, risque résiduel noté (D6) |
| 5 | `GET /invitations/{token}`, `POST /invitations/{token}/accept` | Nom de l'organisation, rôle, expiration, adresse attendue | Non : jeton secret de 32 octets, porteur légitime de l'invitation | Conservées |
| 6 | `POST /ai/ocr`, `/ai/ocr-vlm`, `/ai/extract-document` | Rien : `require_permission("imports:write")` contrôle l'appartenance | Non | Sans objet |
| 7 | `GET/PATCH /organizations/{id}`, `/enrich`, `/logo`, `/modules`, `/shareholders…`, `GET /join-requests`, `/review` | Rien : appartenance (et rôle ou permission) contrôlée | Non | Sans objet |
| 8 | Routes métier `api/routes/` (clients, catalogue, devis, suivi, contrats, factures, réglages de facturation, stockage, pièces jointes, imports) | Rien d'après le décompte : chaque route passe par `get_org_context` ou `require_permission` | Non | Sans objet. L'accès par identifiant de ressource d'une autre organisation (IDOR) n'est pas audité ici |
| 9 | `GET /companies/search`, `GET /companies/{siren}` | Données publiques SIRENE / data.gouv, pas les organisations Kerpta | Non | Sans objet |
| 10 | `GET /config/me`, `GET /config/providers`, `GET /platform/content…` | L'utilisateur lui-même, la liste des fournisseurs OAuth, le contenu de la vitrine ; aucune lecture de `organizations` | Non | Sans objet |
| 11 | Super-admin : `/api/admin/ai/*` (dont `usage` : noms des 5 organisations les plus consommatrices, `usage/{org_id}`), `/config/api-keys`, `/oauth`, `/external-keys`, `/enrich-orgs` | Réservées à `require_platform_admin` | Hors périmètre : le super-admin voit les organisations par fonction | Sans objet |
| 12 | Assistant d'installation `backend/app/setup/router.py` : `POST /setup/api/finalize`, `GET /setup/api/debug-auth`, `POST /setup/api/test-db`, `POST /setup/dbb`, `POST /setup/oauth` | Sans aucune authentification ni compte : `SetupRedirectMiddleware` (`main.py`) laisse toujours passer `/setup`, `frontend/nginx.conf` le publie. `finalize` décode le JWT avec `verify_signature: False` et ne vérifie pas que l'installation est terminée ; `service.finalize_setup` passe `is_platform_admin = true` pour le `sub` du jeton : un jeton forgé donne le rôle super-admin, donc la ligne 11 (toutes les organisations). `debug-auth` renvoie les variables `GOTRUE_EXTERNAL_*` (secrets masqués) par le socket Docker. `test-db` ouvre une connexion PostgreSQL vers un hôte quelconque. `dbb` et `oauth` réécrivent `.env` (`DATABASE_URL`, `SECRET_KEY`, configuration OAuth) et relancent l'authentification, sans vérifier non plus que l'installation est terminée. Lu dans le code le 2026-12-11, rien n'a été essayé | Non : élévation de privilège et prise de contrôle de l'installation, plus grave que la recherche | **Non corrigées ici (D11)** : sujet séparé prioritaire, au tableau |

## Critères d'acceptation

Les tests backend de ce sujet s'exécutent réellement contre la base PostgreSQL jetable du job
`backend` de `verification.yml` (schéma réel de l'application, aucune base simulée pour les
requêtes de recherche et d'appartenance). Ils ne sont ni désactivés ni sautés quand la base manque.
Le schéma est celui que produisent les migrations du dépôt, sans modification de `migrations/`.
`.github/workflows/` n'est pas modifié. Aucune migration.

### CA1 - Le défaut est reproduit avant d'être corrigé

- [ ] 1.1 Les commits qui précèdent la correction ne contiennent que des tests et leur
  infrastructure (fixture, création du schéma, garde contre une base non jetable), sans aucun
  changement sous `backend/app/` ni sous `frontend/src/` (`git show --stat` de chacun). Ils sont
  deux, envoyés et contrôlés chacun seul :
  - le premier branche les tests sur la base jetable : son exécution `Verification` a un job
    `backend` **vert**, les tests de la fixture `PASSED`, les 36 tests existants toujours passés ;
  - le second ajoute les tests du défaut et du parcours : son exécution a un job `backend`
    **rouge**. Le journal nomme en échec au moins les tests de 2.2, 2.3 et 2.9, chacun sur
    l'assertion attendue (code reçu 200 au lieu de 422 ou de 403, pas une erreur d'environnement),
    et montre `PASSED` dans **la même exécution** les tests du parcours normal (3.1 et 2.10).

  SHA et numéro d'exécution des deux commits notés dans le journal de cette spec.
- [ ] 1.2 Après les commits de correction, les mêmes tests passent : job `backend` **vert**, SHA et
  numéro d'exécution notés. Les fichiers de test et leur infrastructure (`backend/tests/`) ne sont
  pas modifiés entre l'exécution rouge et la fin du sujet (`git diff` vide sur `backend/tests/`
  entre le SHA rouge et le SHA vert) ; si un ajustement est inévitable, il est signalé au relecteur
  et la séquence rouge puis vert est refaite.
- [ ] 1.3 Dans le journal de l'exécution verte (`pytest -rs`), chacun de ces tests apparaît
  `PASSED`, aucun `SKIPPED`.

### CA2 - Un compte sans organisation ne peut ni énumérer ni obtenir plus que l'écran

Base de test : au moins trois organisations, dont deux partageant le même SIREN et une sans SIREN ;
compte connecté sans aucune appartenance.

- [ ] 2.1 `GET /organizations/search` sans `q`, ou avec `q` vide ou fait d'espaces : 422, aucune
  donnée d'organisation dans la réponse.
- [ ] 2.2 `q` alphabétique (morceau du nom d'une organisation présente, par exemple ses 3 premières
  lettres), `q=%%`, `q=__`, `q=a%` : 422, aucune donnée d'organisation.
- [ ] 2.3 `q` de 1 à 8 chiffres, de 10 à 13 chiffres, de 15 chiffres ou plus, ou mêlant chiffres et
  autres caractères (hors espaces) : 422.
- [ ] 2.4 `q` = 9 chiffres ne correspondant à aucune organisation : 200, liste vide.
- [ ] 2.5 `q` = SIREN partagé par deux organisations : 200, exactement ces deux-là, et aucune
  autre. Chaque élément a exactement les clés `org_id`, `org_name`, `org_siren` (pas de `org_siret`
  ni d'autre champ).
- [ ] 2.6 `q` = SIRET de 14 chiffres dont les 9 premiers sont ce SIREN : même réponse qu'en 2.5.
  `q` = ce SIREN écrit avec des espaces (`"362 521 879"`) : même réponse.
- [ ] 2.7 L'organisation sans SIREN n'apparaît dans aucune réponse.
- [ ] 2.8 Plus de 10 organisations avec le même SIREN : 10 éléments au plus.
- [ ] 2.9 Compte membre de l'organisation A seulement, en-tête `X-Organization-Id` = B :
  `POST /ai/categorize`, `POST /ai/chat`, `POST /ai/generate`, `GET /ai/status` répondent 403 ;
  aucune ligne ajoutée à `ai_usage_logs`, `organizations.module_ai_enabled` de B inchangé, aucun
  appel au modèle (LiteLLM simulé, jamais appelé).
- [ ] 2.10 Le même compte avec `X-Organization-Id` = A : `GET /ai/status` répond 200 avec les
  mêmes champs qu'aujourd'hui (`ai_enabled`, `module_ai_enabled`, `available_roles`, `features`).

### CA3 - « Rejoindre une structure » fonctionne toujours

- [ ] 3.1 Test backend de bout en bout sur la base jetable : compte sans organisation, recherche
  par SIREN exact, `org_id` du résultat, `POST /organizations/{org_id}/join-requests` avec un
  message : 201, une ligne `organization_join_requests` en `pending` pour ce compte et cette
  organisation. Ce test passe aussi avant la correction, dans l'exécution rouge (CA1.1).
- [ ] 3.2 `frontend/src/lib/` porte une fonction pure, testée par vitest, qui dit si une saisie est
  recherchable et la normalise : `"362521879"`, `"362 521 879"`, `"36252187900034"` acceptées
  (espaces retirés) ; `""`, `"36252187"`, `"3625218790"`, `"3625218790003"`,
  `"362521879000345"`, `"Lebrun"`, `"%%"`, `"36252187A"` refusées. Le bouton « Rechercher » et la
  touche Entrée de `JoinStep` en dépendent ; la saisie envoyée au serveur est la saisie normalisée.
- [ ] 3.3 Le type `OrgSearchResult` du frontend a exactement `org_id`, `org_name`, `org_siren` (les
  mêmes clés que la réponse vérifiée en 2.5) ; `tsc --noEmit` vert chez GitHub.
- [ ] 3.4 `JoinStep` : titre « Rejoindre une structure » inchangé ; description, libellé masqué du
  champ et texte indicatif parlent de SIREN ou SIRET et plus de nom ; résultats et structure
  choisie affichent toujours nom et « SIREN … » ; message facultatif, envoi, erreurs 409 et 429
  inchangés.
- [ ] 3.5 Aperçu `/kit?ecran=onboarding` (`pages/kit/previewOnboarding.ts`) : ne renvoie une
  structure que si la saisie normalisée est égale à son SIREN, sans `org_siret` dans ses données.
- [ ] 3.6 vitest vert chez GitHub (job `frontend`, nombre de fichiers et de cas noté).
- [ ] 3.7 Non vérifié à l'écran : pas de déploiement dans ce sujet. À vérifier connecté au prochain
  déploiement autorisé : recherche par SIREN, par SIRET, avec espaces, bouton désactivé sur un nom,
  envoi de la demande.

### CA4 - Les autres routes sont recensées et traitées

- [ ] 4.1 Le recensement ci-dessus est vérifié par l'architecte contre le code ; toute route
  oubliée est ajoutée par l'analyste avant le code.
- [ ] 4.2 Les routes de la ligne 2 sont corrigées dans ce sujet (CA2.9, CA2.10).
- [ ] 4.3 Les points conservés avec risque (lignes 3 et 4, D6) et les relevés hors périmètre sont
  au tableau, chacun avec sa raison (portés le 2026-12-11, revus à la clôture).
- [ ] 4.4 Les routes de la ligne 12 ne sont pas modifiées par ce sujet (`git diff` vide sur
  `backend/app/setup/` et `backend/app/main.py`) et figurent en tête de « À faire » du tableau
  comme sujet séparé prioritaire (D11).

### CA5 - Contrôles verts

- [ ] 5.1 Après fusion sur `beta` et envoi, `python3 scripts/ci_status.py` passe sur le SHA du
  commit final de `beta` (jobs `frontend` et `backend` verts), et `usine.py verif` pose sa marque.
- [ ] 5.2 Les 36 tests backend qui passaient et les 12 de `scripts/` passent toujours ; les 14
  désactivés restent ce qu'ils sont (ce sujet ne les traite pas).

### CA6 - Specs à jour à la clôture

- [ ] 6.1 `docs/Agent/05 - Utilisateurs & Droits.md` : parcours « Rejoindre une structure » et
  « Demande de rattachement à une organisation supplémentaire » (recherche par SIREN ou SIRET
  exact) ; règle écrite : ce qu'un compte non membre peut obtenir d'une organisation (nom, SIREN,
  identifiant, sur SIREN exact, et rien d'autre) ; la phrase « Il ne peut accéder à aucune donnée
  tant que… » rendue exacte.
- [ ] 6.2 `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md` : points 46, 47 et 48
  (textes, règle de saisie, fichiers qui les portent) ; constat H5 marqué corrigé, avec le commit.
- [ ] 6.3 `docs/Agent/17 - Intelligence Artificielle.md` (routes IA réservées aux membres) et
  `docs/Agent/00 - Contexte Implémenté.md` si une ligne y devient fausse.
- [ ] 6.4 `docs/usine/TABLEAU.md` : sujet passé en « Fait » avec ses preuves (exécutions verte de la
  fixture, rouge et verte des tests) ; le renvoi « liste des organisations visible par tout compte
  connecté » des défauts backend retiré ; relevés de ce sujet présents (D11, D12 et hors
  périmètre).
- [ ] 6.5 `.claude/usine/fiche.md` (§6 et §7) et `.claude/rules/testing.md` : la phrase « la base
  jetable existe mais aucun test actif ne s'y connecte » rendue exacte ; règle écrite : les tests
  qui demandent la base refusent de s'exécuter ailleurs que sur une base jetable.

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
  (plusieurs établissements). Un SIRET de 14 chiffres est ramené à son SIREN, comme aujourd'hui.
- **D5. Une organisation sans SIREN ne peut plus être trouvée par ce parcours.** La création par
  l'onboarding exige déjà un SIREN ; seules des organisations anciennes ou créées hors de l'écran
  peuvent ne pas en avoir (nombre non mesuré). Leur propriétaire peut le renseigner dans Réglages,
  Ma structure (mode manuel).
- **D6. L'existence d'une structure reste visible pour qui connaît son SIREN exact.** C'est
  inhérent au parcours gardé : il faut bien montrer la structure pour qu'on lui écrive. La cacher
  imposerait une demande « à l'aveugle » qui change l'écran et l'expérience : écarté. Risque
  résiduel : un tiers peut tester un à un les SIREN de l'annuaire public pour savoir lesquels sont
  clients, faute de limitation de débit (absente de l'application, spec 07). La même chose est
  possible aujourd'hui par la création d'organisation (409 sur SIRET connu). La limitation de débit
  va au tableau : elle demande un choix d'architecture.
- **D7. Les quatre routes IA sans contrôle d'appartenance sont corrigées dans ce sujet.** Même
  effet (informations d'une organisation livrées à un non-membre), en plus grave (écriture au nom
  d'une autre organisation), et l'identifiant nécessaire reste distribué par la recherche
  (D2). La correction exige l'appartenance, comme les autres routes ; aucune permission
  supplémentaire n'est ajoutée, rien ne change pour un membre. Aucun écran n'appelle ces quatre
  routes aujourd'hui.
- **D8. La demande de rattachement et la création d'organisation sont conservées telles quelles**
  (recensement, lignes 3 et 4).
- **D9. Ordre des commits imposé** : la fixture de base seule d'abord (verte), puis les tests du
  défaut et du parcours seuls (rouges chez GitHub), puis la correction (CA1). Séparer les deux
  premiers empêche de prendre un échec de schéma pour le défaut. La branche
  `recherche-organisations` aura donc des exécutions rouges assumées.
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
  migrations du dépôt sans les modifier ; le premier commit de tests confirmera ou infirmera le
  diagnostic. Au tableau (décision du chef d'orchestre du 2026-12-11).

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

## Contrats touchés

- `GET /api/v1/organizations/search?q=` : `q` doit être un SIREN (9 chiffres) ou un SIRET (14),
  espaces ignorés, sinon 422 ; correspondance exacte sur le SIREN ; réponse `[{org_id, org_name,
  org_siren}]`, 10 au plus (`org_siret` retiré). Seul consommateur : le frontend (`JoinStep`, aperçu
  du kit). API interne de l'application, pas un contrat public.
- `POST /api/v1/ai/categorize`, `/chat`, `/generate`, `GET /api/v1/ai/status` : 403 pour un
  non-membre de l'organisation de l'en-tête (au lieu d'un traitement) ; inchangé pour un membre.
- Frontend : type `OrgSearchResult` (`lib/onboarding.ts`), constante `ORG_SEARCH_MIN` remplacée par
  la règle de CA3.2.
- Aucune table, aucune migration.

## Zones critiques concernées

« Isolation et droits » de la fiche. Les fichiers probablement touchés
(`backend/app/organizations/`, `backend/app/api/routes/ai.py`) ne sont pas dans la liste de la
barrière automatique (`core/security.py`, `permissions.py`, `dependencies.py`, `database.py`) :
le test est imposé par la demande d'Emmanuel et par CA1, pas par la barrière. Si `core/` est
touché, la barrière s'applique en plus. `backend/app/setup/`, qui relève de la même zone, n'est pas
touché (D11, CA4.4).

## Specs de référence concernées

- `docs/Agent/05 - Utilisateurs & Droits.md` (flux « Inscription en libre-service », « Demande de
  rattachement… », note sur `GOTRUE_DISABLE_SIGNUP`).
- `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md` (points 46 à 48, constat H5) :
  **l'écran change** (textes et règle de saisie).
- `docs/Agent/17 - Intelligence Artificielle.md` (tableau des routes IA).
- `docs/Agent/00 - Contexte Implémenté.md` (lignes 107 et 119, à relire).
- `docs/usine/TABLEAU.md`.
- `.claude/usine/fiche.md` (§6 et §7) et `.claude/rules/testing.md` : « aucun test actif ne se
  connecte à la base jetable » devient faux (CA6.5).

## Questions

- Bloquantes : aucune.
- Non bloquantes (hypothèse retenue) :
  - Organisations existantes sans SIREN : combien ? Hypothèse : peu ou aucune ; si l'exploitant
    peut compter en lecture seule au prochain passage sur le serveur, le chiffre ira au tableau
    (D5).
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
