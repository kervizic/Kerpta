# Intégration continue sur `beta`
Statut : livrée

**Livré le 2026-12-11 sur `beta`** : `2c3aa88` (`scripts/ci_status.py`, `scripts/test_ci_status.py`,
`verification_cmd`) et `c7d2e6a` (`.github/workflows/verification.yml`), relus et acceptés.
Rien sur `main`, `ci.yml` et `deploy.yml` intacts, serveur de test non touché. Première exécution
verte sur `c7d2e6a` (48749575077). Critères ouverts : CA3.6 (garde prouvée en partie), CA4.1
(base jetable éprouvée par aucun test). Voir
« Écarts entre prévu et livré ».

Demande d'Emmanuel du 2026-12-11, avec l'instruction explicite « Oui, modifie les workflows » :
modification de `.github/workflows/` autorisée **pour cela seulement**. Emmanuel a demandé
d'avancer sans validation préalable de la spec. Le serveur de test n'est pas touchable dans ce
passage (pas de marqueur `AUTORISATION-HORS-PERIMETRE`) : tout se prouve chez GitHub.

## Besoin
Emmanuel et l'usine (exploitant, relecteur) déploient sur le serveur de test du code que personne
n'a compilé ni testé : aucun test ne tourne automatiquement, et l'étape 7 de la refonte UI
(`1375374` à `f7c47aa`) n'a jamais été construite. Il faut que chaque envoi soit contrôlé chez
GitHub et que la barrière de déploiement de l'usine refuse un contenu dont les contrôles ne sont
pas verts.

## État constaté (2026-12-11, `392fc45`)
- `.github/workflows/ci.yml` ne se déclenche que sur `pull_request` vers `main` ou `develop` ;
  aucune exécution n'existe sur GitHub. Il lance côté backend ruff, mypy `--strict`, pytest avec
  `--cov-fail-under=80` (base PostgreSQL et Redis de service, valeurs factices), côté frontend
  `npm ci`, `npm run type-check` (`tsc --noEmit`) et `npm run test` (`vitest run`). Il ne lance
  pas le build (`npm run build` = `tsc -b && vite build`).
- `.github/workflows/deploy.yml` (envoi sur `main`) appelle `ci.yml` par `uses:` alors que
  `ci.yml` ne déclare pas `workflow_call` : il est inopérant (voir spec 07, « Phase prod »).
- `.claude/usine/config.json` : `verification_cmd` vide. `usine.py verif` lance cette commande à la
  racine du dépôt sur un contenu commité et propre, et pose une marque pour ce contenu seulement si
  elle rend 0 ; `usine.py garde` refuse toute commande de déploiement (`docker compose up`) sans
  cette marque dès que `verification_cmd` n'est pas vide.
- Backend : 3 fichiers de test, 50 tests dont 14 désactivés. Aucun test actif n'utilise de base
  (services simulés par `AsyncMock`). Les 14 désactivés sont dans `backend/tests/test_executions.py`
  (lignes 247 à 312), tous avec la raison « Necessite une session BDD async » : aucune fixture de
  session n'existe (pas de `conftest.py`).
- Frontend : `package-lock.json` présent ; le `Dockerfile` installe par `npm install` puis lance
  vitest et le build.

## Comportement attendu
1. Un envoi (push) sur `beta` ou sur toute autre branche sauf `main` déclenche chez GitHub deux
   contrôles, sans action humaine :
   - **frontend** : installation depuis `package-lock.json`, vérification des types (`tsc`), tests
     vitest, build de production (`npm run build`) ;
   - **backend** : installation de `backend/requirements.txt` puis `pytest` sur `backend/tests/`,
     avec une base PostgreSQL 18 jetable créée pour l'exécution.
2. Le résultat de chaque contrôle est rattaché au SHA du commit envoyé et se lit par `gh`
   (`gh run list`, `gh run view`, ou l'API des contrôles du commit).
3. Avant un déploiement, l'usine lance `usine.py verif`. La commande réglée dans
   `verification_cmd` interroge GitHub sur les contrôles du commit `HEAD` exact :
   - **verts** = les deux contrôles requis (frontend, backend) existent pour ce SHA, sont terminés,
     et ont réussi ; et aucun autre contrôle de ce SHA n'est en échec, annulé ou hors délai ;
   - dans tous les autres cas la commande échoue : contrôle requis absent (commit non envoyé, ou
     envoi sans exécution), en attente ou en cours, échoué, annulé, hors délai, ignoré ; GitHub
     injoignable ou `gh` non authentifié (on refuse dans le doute) ;
   - elle ne patiente pas : un contrôle en cours donne un refus immédiat, avec un message qui le
     dit ; on relance `verif` quand il est terminé ;
   - le message de sortie dit lequel des cas s'applique et le SHA examiné.
4. Sans marque de vérification, `usine.py garde` refuse le déploiement (comportement existant de
   l'usine, inchangé).
5. Rien ne change pour `main` ni pour la production : `deploy.yml` n'est pas modifié et reste
   inopérant ; les déclenchements existants sur demande de fusion vers `main` ou `develop` ne sont
   pas affaiblis.

## Critères d'acceptation

Les preuves sont des sorties de commandes réelles (`gh`, `usine.py`), copiées dans le compte rendu
avec le SHA concerné. Lire un fichier de workflow ne prouve rien.

### CA1 - Un envoi sur `beta` déclenche les contrôles
- [x] CA1.1 Après un envoi sur `beta`, `gh run list --branch beta` montre une exécution pour le SHA
  envoyé, sans déclenchement manuel. Preuve : exécution 48749575077 (« Verification »), déclenchée
  par l'envoi de `c7d2e6a` sur `beta`.
- [x] CA1.2 La liste des contrôles de ce SHA (par exemple
  `gh api repos/kervizic/kerpta/commits/<sha>/check-runs`) contient un contrôle frontend et un
  contrôle backend, chacun avec son état et sa conclusion. Preuve : check-runs de `c7d2e6a` :
  `frontend completed success`, `backend completed success`.
- [x] CA1.3 Le journal du contrôle frontend montre, dans cet ordre ou séparément, l'installation
  depuis le fichier de verrouillage, `tsc` sans erreur, vitest (nombre de fichiers et de tests
  passés rapporté), puis `vite build` terminé. Preuve : journal de 48749575077 : `npm ci` passé,
  `tsc --noEmit` sans erreur, vitest 24 fichiers / 300 tests passés, « built in 7.68s »
  (avertissement : un morceau de plus de 500 kB).
- [x] CA1.4 Le journal du contrôle backend montre pytest avec le décompte passés / désactivés /
  échoués (attendu au départ : 36 passés, 14 désactivés, 0 échoué ; tout autre décompte est
  rapporté et expliqué). Preuve : journal de 48749575077 : 36 passés, 14 désactivés, 0 échec ;
  étape `scripts/` : 12 passés.
- [x] CA1.5 Un envoi sur une branche de travail (autre que `beta` et `main`) déclenche les mêmes
  contrôles (prouvé par la branche jetable de CA2). Preuve : exécutions 48750270086 et
  48750543112 sur `ci-essai-20261211`, jobs `frontend` et `backend`.
- [x] CA1.6 La durée d'une exécution complète est relevée dans le compte rendu. Preuve : 59 s
  pour 48749575077 (hypothèse de la spec : moins de 15 minutes).

### CA2 - Un échec se voit comme un échec, puis le vert revient
- [x] CA2.1 Sur une branche jetable (nom commençant par `ci-essai-`), un commit ajoute un test
  vitest volontairement faux et un test pytest volontairement faux ; après l'envoi, les deux
  contrôles de ce SHA ont la conclusion « failure » et le journal nomme chaque test en échec.
  Preuve : `ci-essai-20261211`, `f6ad8f8`, exécution 48750270086 rouge ;
  `gh run view 48750270086 --log-failed` : backend, étape « Tests (pytest) »,
  `tests/test_ci_essai.py::test_essai_ci_echoue_volontairement FAILED`, `1 failed, 36 passed,
  14 skipped` ; frontend, étape « Tests (vitest) », `FAIL src/lib/ciEssai.test.ts > essai de l
  integration continue > echoue volontairement pour prouver le rouge`, `Test Files 1 failed |
  24 passed (25)`, `Tests 1 failed | 300 passed (301)`.
- [x] CA2.2 Un second commit sur la même branche retire ces deux tests ; les deux contrôles de ce
  nouveau SHA ont la conclusion « success ». Preuve : `409939f`, exécution 48750543112 verte.
- [x] CA2.3 La branche jetable est supprimée sur GitHub et en local après les preuves (et après
  CA3) ; `git ls-remote --heads origin 'ci-essai-*'` ne rend rien. Rien de cette branche n'est
  fusionné sur `beta`. Preuve : branche supprimée en local et sur GitHub (compte rendu de T5) ;
  aucun commit sur `beta` entre `c7d2e6a` et la clôture.

### CA3 - La barrière de déploiement suit le résultat
- [x] CA3.1 `verification_cmd` de `.claude/usine/config.json` est réglé (seul changement de ce
  fichier ; accord d'Emmanuel : sa demande du 2026-12-11). Preuve : `"verification_cmd":
  "python3 scripts/ci_status.py"` (commit `2c3aa88`, relu).
- [x] CA3.2 **Rouge** : sur le commit rouge de CA2.1 (dépôt propre), `python3 ~/.claude/usine/usine.py verif`
  rend un code non nul, son message cite l'échec et le SHA, et aucune marque n'est posée
  (`usine.py etat` : « Vérification : non faite »). Preuve : `verif` sur `f6ad8f8` : code 1,
  « Rien n'est enregistré ».
- [x] CA3.3 **Absent** : sur un commit local jamais envoyé (dépôt propre), `verif` refuse en disant
  qu'aucun contrôle n'existe pour ce SHA. Le commit est ensuite abandonné sans être envoyé.
  Preuve : `verif` sur `e42f7fb` (commit vide détaché, jamais envoyé) : refus, commit inconnu de
  GitHub.
- [x] CA3.4 **En cours** : `verif` lancé juste après un envoi, avant la fin des contrôles, refuse en
  disant que les contrôles sont en cours. (Preuve souhaitée ; si l'exécution se termine trop vite
  pour la saisir, le dire.) Preuve : refus saisi pendant l'exécution de la branche jetable (T5).
- [x] CA3.5 **Vert** : sur le commit vert de `beta` (dépôt propre), `verif` rend 0 et
  `usine.py etat` affiche « Vérification : faite sur le contenu courant ». Preuve : `verif` sur
  `c7d2e6a` : code 0, marque posée.
- [ ] CA3.6 La garde de déploiement suit la marque, prouvée **sans rien exécuter sur le serveur** :
  en passant à `usine.py garde` une entrée simulée contenant la commande de déploiement (par
  exemple `{"tool_input":{"command":"ssh ... docker compose up -d --build frontend"},"cwd":"<dépôt>"}`
  sur l'entrée standard), la sortie cite « vérification non passée » dans le cas rouge et ne la
  cite plus dans le cas vert (le motif « pas de revue acceptée » peut rester : il ne relève pas de
  cette spec). Prouvé en partie : garde simulée refuse (code 2) sur le commit rouge et laisse
  passer (code 0) sur `c7d2e6a` vert et relu. Non isolé : le commit rouge n'avait ni vérification
  ni revue, et `c7d2e6a` avait les deux ; aucun essai ne montre le refus dû à la seule absence de
  vérification. Reste ouvert, sans conséquence sur la barrière (`usine.py`, non modifié).
- [x] CA3.7 GitHub injoignable ou `gh` non authentifié : la commande échoue (vérifié en la lançant
  avec un jeton invalide dans l'environnement de la commande, ou démontré par le relecteur sur le
  code de la commande si l'essai n'est pas faisable sans toucher à la configuration de `gh`).
  Preuve : `GH_TOKEN` invalide : `gh` répond 401, `verif` refuse (« injoignable ou non
  authentifié ») ; configuration de `gh` non touchée.

### CA4 - Base de test jetable
- [ ] CA4.1 La base utilisée par pytest dans l'intégration continue est un service PostgreSQL de
  même majeure que le serveur (18), créé pour l'exécution et détruit avec elle ; son adresse est
  locale à l'exécution (`localhost`). Aucune adresse, aucun nom d'hôte ni aucun identifiant du
  serveur (`kerpta.fr`, IP du VPS, Tailscale) n'apparaît dans les workflows. Prouvé pour la
  forme : service `postgres:18-alpine` de l'exécution, `DATABASE_URL` vers `localhost:5432`, aucun
  nom d'hôte ni IP du serveur dans `verification.yml` (relecteur de T2). Non prouvé sur le fond :
  aucun test actif ne se connecte à cette base (les 36 tests actifs simulent les services) ; elle
  n'est donc éprouvée par aucun test. Restera ouvert jusqu'à l'activation des 14 tests (tableau).
- [x] CA4.2 Les workflows n'utilisent aucun secret du dépôt (`secrets.*` absent des fichiers
  modifiés ou créés) : l'intégration continue ne peut pas joindre la base du serveur. Preuve :
  recherche `secrets\.|pull_request_target|workflow_call|kerpta\.fr|100\.118` vide sur
  `verification.yml` (relecteur de T2).
- [x] CA4.3 Les tests désactivés sont listés dans le compte rendu avec leur raison, d'après le
  journal pytest (`-rs`) : attendu, les 14 tests de `test_executions.py` « Necessite une session BDD
  async ». Les réactiver est hors périmètre (fiche, chantier 5). Preuve : journal `-rs` de
  48749575077 : les 14 tests de la classe `TestWorkflowsIntegration` (lignes 247 à 312),
  « Necessite une session BDD async » : `test_create_from_quote_copie_lignes`,
  `test_create_bl_from_commande_quantites_restantes`,
  `test_create_situation_from_contrat_pct_precedent`, `test_create_situation_bloque_si_draft_existe`,
  `test_invoice_global`, `test_invoice_by_origin`, `test_invoice_met_a_jour_status`,
  `test_invoice_bloque_si_draft`, `test_modification_draft_uniquement`,
  `test_suppression_draft_uniquement`, `test_numerotation_sequentielle`,
  `test_numerotation_par_type`, `test_create_link_fulfills`, `test_get_chain_complete`.

### CA5 - Aucun secret
- [x] CA5.1 Aucun fichier ajouté ou modifié ne contient de secret, de clé ou de `.env` : les seules
  valeurs de configuration sont des valeurs factices de test, visiblement factices (comme
  `test-secret-key-32-chars-minimum` aujourd'hui), sans rapport avec celles du serveur. Preuve :
  `verification.yml` ne porte que `kerpta_test`, `test-secret-key-32-chars-minimum`,
  `test-jwt-secret`, `APP_ENV=test` ; `ci_status.py` et son test n'ont aucune valeur de
  configuration (lecture de l'analyste, revues de T1 et T2).
- [x] CA5.2 Les journaux des exécutions de CA1 et CA2 n'affichent aucune valeur venant du serveur ni
  du poste d'Emmanuel ; les workflows n'affichent pas leur environnement. Preuve : aucune commande
  `env`, `printenv` ni `set -x` dans `verification.yml` (lecture) ;
  `gh run view <id> --log | grep -ciE "kerpta\.fr|100\.118|emmanuelkervizic|/opt/kerpta|ghp_|gho_|github_pat_|BEGIN .*PRIVATE"`
  rend 0 pour 48749575077, 48750270086 et 48750543112 (orchestrateur) ; le jeton GitHub de
  l'exécution n'apparaît que masqué (`***`), seules les valeurs factices de test figurent.
- [x] CA5.3 Les workflows se déclenchent sur `push` (et les `pull_request` existants), jamais sur
  `pull_request_target`, et ont des droits en lecture seule sur le dépôt (`contents: read`).
  Preuve : `verification.yml` : `on: push`, `branches-ignore: [main]`, `permissions: contents:
  read` ; `ci.yml` inchangé (`pull_request` vers `main`, `develop`).
- [x] CA5.4 La commande de `verification_cmd` ne contient aucun jeton : elle utilise
  l'authentification `gh` déjà présente sur le poste. Preuve : `python3 scripts/ci_status.py`,
  qui appelle `gh api` sans jeton (lecture de l'analyste).

### CA6 - Les règles disent la nouvelle réalité (à la clôture)
- [x] CA6.1 `CLAUDE.md` (sections Tests et Déploiement), `.claude/rules/testing.md` (Exécution des
  tests), `docs/Agent/07 - Infrastructure & DevOps.md` (« Tests dans le build », « Phase prod ») et
  sa copie `docs/Humain/07`, et `.claude/usine/fiche.md` (sections 3, 7, 8) disent : où tournent les
  contrôles, sur quels envois, ce qu'ils lancent, comment lire le résultat, ce que la barrière
  exige ; et qu'on ne lance toujours rien en local. Fait à la clôture (analyste, 2026-12-11), plus
  `.claude/rules/git.md` (barrière de déploiement), section Structure et Checklist de `CLAUDE.md`,
  section 4 de la fiche.
- [x] CA6.2 Plus aucune de ces pages n'affirme que les tests ne tournent que sur le serveur ou que
  l'intégration continue ne tourne pas sur `beta`. La règle « ne pas modifier `.github/workflows/`
  sans instruction explicite » reste. Fait (relu par l'analyste) ; la règle reste dans la section
  Sécurité de `CLAUDE.md`. `pytest` sur le serveur reste décrit comme possible, pas comme référence.
- [x] CA6.3 La spec de l'étape 7 (`docs/usine/refonte-ui-etape7/spec.md`), `docs/Agent/19 - Refonte UI.md`
  et le tableau disent ce que les contrôles ont prouvé sur le code de l'étape 7 (`tsc`, vitest avec
  décompte, `vite build`), en citant le SHA ; les critères qui demandent l'écran restent non cochés.
  Fait, avec 00, 03, 08 (Agent et Humain) et `inventaire-saisies.md`, qui disaient aussi « jamais
  construit » ; dans la spec de l'étape 7, B9, B11, D2, E3 (tests exécutés) cochés, critères
  d'écran et H1 (build Docker du serveur) laissés `[ ]`.

### CA7 - Erreurs révélées par les contrôles
- [x] CA7.1 Chaque erreur trouvée par le premier passage (types, tests, build, installation,
  import Python) est listée dans le compte rendu : fichier, message, origine (étape 7 ou antérieure).
  Liste vide : le premier passage sur `c7d2e6a` (48749575077) est vert sur les deux jobs.
- [x] CA7.2 Chacune est corrigée par la voie courte, un commit relu par erreur ou par famille
  d'erreurs, sans autre changement. Une correction qui changerait un comportement décrit dans une
  spec (étape 7 ou autre) n'est pas faite : elle est signalée et attend Emmanuel. Sans objet
  (aucune erreur) : T3 et T4 sans commit.
- [x] CA7.3 Aucun test n'est désactivé, retiré, ni affaibli, aucun seuil n'est baissé et aucune
  étape n'est rendue non bloquante pour obtenir le vert (règles de l'usine, section 5). Preuve :
  les deux commits de la fonctionnalité (`2c3aa88`, `c7d2e6a`) ne touchent aucun test existant
  (périmètre de T1 et T2, relus et acceptés) ; décompte inchangé (36 passés, 14 désactivés,
  comme sur le serveur le 2026-12-10) ;
  aucun `continue-on-error` dans `verification.yml` ; les 14 tests désactivés le sont depuis avant
  la fonctionnalité (constat du 2026-12-10).

## Décisions prises
- D1 (analyste, réversible) : **ruff, mypy `--strict` et la couverture à 80 % ne conditionnent pas
  le vert de `beta`** dans ce passage. Raison : ils échoueraient à coup sûr (16 services sur 19 sans
  test ; mypy strict jamais lancé sur 26 500 lignes) et le besoin est de compiler et de tester. Les
  rendre bloquants est noté au tableau. Ils ne sont pas lancés sur `beta` (pas d'étape « pour
  information » qui serait rouge en permanence) ; leur présence sur les demandes de fusion vers
  `main` / `develop` reste telle quelle.
- D2 (analyste) : le build de production (`npm run build`) fait partie du contrôle frontend : c'est
  lui qui manquait à l'étape 7, et il lance `tsc -b`.
- D3 (analyste) : branches contrôlées = toutes sauf `main`. `main` relève de `deploy.yml`, hors
  périmètre.
- D4 (analyste) : la commande de vérification ne patiente pas ; un contrôle en cours vaut refus.
- D5 (analyste) : `ci.yml` ne reçoit pas `workflow_call` : cela rendrait `deploy.yml` exécutable
  sur `main` et toucherait la production.
- D6 (analyste) : aucune base n'est préparée par les migrations Alembic dans l'intégration
  continue ; aucun test actif n'en a besoin.

## Hors périmètre
- `main`, la production, `deploy.yml` (reste inopérant ; le réparer demande une autre demande et
  l'accord d'Emmanuel pour la production).
- Le serveur de test : aucun build, déploiement ni test sur le VPS dans ce passage.
- Rendre bloquants ruff, mypy et la couverture (D1) ; ESLint (inutilisable sans `eslint.config.*`).
- Écrire des fixtures de base et réactiver les 14 tests désactivés (fiche, chantier 5) ; jouer les
  migrations Alembic sur une base neuve.
- Protection de branche ou contrôles obligatoires côté GitHub : la barrière est celle de l'usine.
- Construire les images Docker dans l'intégration continue.

## Contrats touchés
- `.github/workflows/` (nouveau déclenchement sur envoi ; fichier existant modifié ou nouveau
  fichier, au choix de l'architecte, sous les contraintes ci-dessus).
- `.claude/usine/config.json`, clé `verification_cmd` : la barrière de déploiement dépend
  désormais de GitHub et de l'authentification `gh` du poste.
- Pratique de travail : un commit doit être envoyé et ses contrôles terminés avant `verif`.

## Zones critiques concernées
Aucune modification attendue des fichiers des zones critiques. Si une erreur révélée (CA7) en
touche une (`lib/money.ts`, `lib/documentLines.ts`, services de montants), sa correction suit la
barrière : test dans le même commit.

## Specs de référence concernées
`CLAUDE.md`, `.claude/rules/testing.md`, `.claude/rules/git.md` (vérification après envoi),
`docs/Agent/07 - Infrastructure & DevOps.md` et `docs/Humain/07`, `.claude/usine/fiche.md`,
`docs/usine/refonte-ui-etape7/spec.md`, `docs/Agent/19 - Refonte UI.md`, `docs/usine/TABLEAU.md`.

## Questions
- Bloquantes : aucune.
- Non bloquantes :
  - Rendre bloquants ruff, mypy, couverture, et à quel rythme ? Hypothèse : plus tard, chantier à
    part (tableau).
  - Durée acceptable d'une exécution ? Hypothèse : moins de 15 minutes ; au-delà, signalé.
  - Le backend s'importe-t-il sans les bibliothèques système de WeasyPrint (pango, cairo) ?
    Réponse constatée : les tests actifs passent sans elles (aucun n'importe `services/pdf.py`) ;
    l'import de toute l'application n'est pas éprouvé (proposition au tableau).

## Écarts entre prévu et livré (clôture du 2026-12-11)

Constatés par l'analyste en lisant les fichiers livrés dans leur état à `c7d2e6a`
(`scripts/ci_status.py`, `scripts/test_ci_status.py`, `.claude/usine/config.json`,
`.github/workflows/verification.yml` ; l'analyste n'a pas d'accès à `git diff`, la liste des
fichiers vient du plan et des notes de T1 et T2) et dans le compte rendu de T5.

**Fait autrement**
- CA3.3 : sur un commit jamais envoyé, le message ne dit pas « aucun contrôle pour ce SHA » mais
  « commit <sha> inconnu de GitHub : non envoyé ; git push, attendre les contrôles, relancer
  verif » (plan, C2). « Aucun contrôle » est réservé à un commit connu de GitHub sans exécution.
  Même effet (refus), message plus précis.
- Plan, T5 étape 4 : l'échappement prévu pour simuler la garde sans déclencher le crochet ne
  fonctionne pas (le crochet bloque la commande) ; remplacé par une variable shell. Plan corrigé.

**Non fait**
- CA3.6 : refus dû à la seule absence de vérification non isolé (voir le critère).
- CA4.1 : base jetable présente mais utilisée par aucun test.

**Ajouté**
- Les étapes après l'installation tournent même si une étape précédente échoue
  (`!cancelled() && steps.install.outcome == 'success'`), pour un inventaire complet en un passage ;
  le job reste en échec (plan, C1). Non demandé par la spec, prévu par le plan, sans effet sur le
  verdict.

**Comportements non demandés trouvés dans le code** (signalés, non décrits comme voulus)
- `scripts/ci_status.py` lit au plus 100 contrôles (`per_page=100`) sans comparer `total_count` :
  au-delà, des contrôles en échec seraient ignorés. Aujourd'hui 2 contrôles par SHA.
- `scripts/ci_status.py` affiche chaque contrôle par `run['name']` avant le verdict : un contrôle
  sans champ `name` provoquerait une trace Python (`KeyError`), donc un code non nul et un refus,
  mais sans le message prévu.
Les deux sont au tableau.

## Journal
- 2026-12-11 : création (mode 1), d'après la demande d'Emmanuel du 2026-12-11 et les constats de
  l'orchestrateur, vérifiés dans `ci.yml`, `deploy.yml`, `config.json`, `usine.py`,
  `backend/tests/`, `frontend/package.json`.
- 2026-12-11 : clôture (analyste, mode 3) sur `c7d2e6a`, d'après les fichiers livrés et
  le compte rendu de l'orchestrateur (exécutions 48749575077, 48750270086, 48750543112, essais
  `usine.py verif` et `garde`). Statut « livrée ». Cochés avec preuve : CA1.1 à CA1.6, CA2.2,
  CA2.3, CA3.1 à CA3.5, CA3.7, CA4.2, CA4.3, CA5.1, CA5.3, CA5.4, CA6.1 à CA6.3, CA7.1 à CA7.3.
  Ouverts : CA2.1, CA5.2 (lecture de journal non rapportée), CA3.6 (en partie), CA4.1 (base non
  éprouvée). Plan corrigé (T5, garde simulée). Specs de référence mises à jour : `CLAUDE.md`,
  `.claude/rules/testing.md`, `.claude/rules/git.md`, `docs/Agent/` 00, 03, 07, 08, 19,
  `docs/Humain/` 00, 03, 07, 08, fiche, spec et inventaire de l'étape 7, tableau.
- 2026-12-11 : preuves complémentaires de l'orchestrateur (lecture des journaux par `gh`) :
  CA2.1 (tests en échec nommés dans 48750270086) et CA5.2 (recherche de valeurs du serveur, du
  poste et de jetons : 0 dans les trois exécutions) passés à `[x]`. Restent ouverts : CA3.6, CA4.1.
