# Intégration continue sur `beta`
Statut : prête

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
- [ ] CA1.1 Après un envoi sur `beta`, `gh run list --branch beta` montre une exécution pour le SHA
  envoyé, sans déclenchement manuel.
- [ ] CA1.2 La liste des contrôles de ce SHA (par exemple
  `gh api repos/kervizic/kerpta/commits/<sha>/check-runs`) contient un contrôle frontend et un
  contrôle backend, chacun avec son état et sa conclusion.
- [ ] CA1.3 Le journal du contrôle frontend montre, dans cet ordre ou séparément, l'installation
  depuis le fichier de verrouillage, `tsc` sans erreur, vitest (nombre de fichiers et de tests
  passés rapporté), puis `vite build` terminé.
- [ ] CA1.4 Le journal du contrôle backend montre pytest avec le décompte passés / désactivés /
  échoués (attendu au départ : 36 passés, 14 désactivés, 0 échoué ; tout autre décompte est
  rapporté et expliqué).
- [ ] CA1.5 Un envoi sur une branche de travail (autre que `beta` et `main`) déclenche les mêmes
  contrôles (prouvé par la branche jetable de CA2).
- [ ] CA1.6 La durée d'une exécution complète est relevée dans le compte rendu.

### CA2 - Un échec se voit comme un échec, puis le vert revient
- [ ] CA2.1 Sur une branche jetable (nom commençant par `ci-essai-`), un commit ajoute un test
  vitest volontairement faux et un test pytest volontairement faux ; après l'envoi, les deux
  contrôles de ce SHA ont la conclusion « failure » et le journal nomme chaque test en échec.
- [ ] CA2.2 Un second commit sur la même branche retire ces deux tests ; les deux contrôles de ce
  nouveau SHA ont la conclusion « success ».
- [ ] CA2.3 La branche jetable est supprimée sur GitHub et en local après les preuves (et après
  CA3) ; `git ls-remote --heads origin 'ci-essai-*'` ne rend rien. Rien de cette branche n'est
  fusionné sur `beta`.

### CA3 - La barrière de déploiement suit le résultat
- [ ] CA3.1 `verification_cmd` de `.claude/usine/config.json` est réglé (seul changement de ce
  fichier ; accord d'Emmanuel : sa demande du 2026-12-11).
- [ ] CA3.2 **Rouge** : sur le commit rouge de CA2.1 (dépôt propre), `python3 ~/.claude/usine/usine.py verif`
  rend un code non nul, son message cite l'échec et le SHA, et aucune marque n'est posée
  (`usine.py etat` : « Vérification : non faite »).
- [ ] CA3.3 **Absent** : sur un commit local jamais envoyé (dépôt propre), `verif` refuse en disant
  qu'aucun contrôle n'existe pour ce SHA. Le commit est ensuite abandonné sans être envoyé.
- [ ] CA3.4 **En cours** : `verif` lancé juste après un envoi, avant la fin des contrôles, refuse en
  disant que les contrôles sont en cours. (Preuve souhaitée ; si l'exécution se termine trop vite
  pour la saisir, le dire.)
- [ ] CA3.5 **Vert** : sur le commit vert de `beta` (dépôt propre), `verif` rend 0 et
  `usine.py etat` affiche « Vérification : faite sur le contenu courant ».
- [ ] CA3.6 La garde de déploiement suit la marque, prouvée **sans rien exécuter sur le serveur** :
  en passant à `usine.py garde` une entrée simulée contenant la commande de déploiement (par
  exemple `{"tool_input":{"command":"ssh ... docker compose up -d --build frontend"},"cwd":"<dépôt>"}`
  sur l'entrée standard), la sortie cite « vérification non passée » dans le cas rouge et ne la
  cite plus dans le cas vert (le motif « pas de revue acceptée » peut rester : il ne relève pas de
  cette spec).
- [ ] CA3.7 GitHub injoignable ou `gh` non authentifié : la commande échoue (vérifié en la lançant
  avec un jeton invalide dans l'environnement de la commande, ou démontré par le relecteur sur le
  code de la commande si l'essai n'est pas faisable sans toucher à la configuration de `gh`).

### CA4 - Base de test jetable
- [ ] CA4.1 La base utilisée par pytest dans l'intégration continue est un service PostgreSQL de
  même majeure que le serveur (18), créé pour l'exécution et détruit avec elle ; son adresse est
  locale à l'exécution (`localhost`). Aucune adresse, aucun nom d'hôte ni aucun identifiant du
  serveur (`kerpta.fr`, IP du VPS, Tailscale) n'apparaît dans les workflows.
- [ ] CA4.2 Les workflows n'utilisent aucun secret du dépôt (`secrets.*` absent des fichiers
  modifiés ou créés) : l'intégration continue ne peut pas joindre la base du serveur.
- [ ] CA4.3 Les tests désactivés sont listés dans le compte rendu avec leur raison, d'après le
  journal pytest (`-rs`) : attendu, les 14 tests de `test_executions.py` « Necessite une session BDD
  async ». Les réactiver est hors périmètre (fiche, chantier 5).

### CA5 - Aucun secret
- [ ] CA5.1 Aucun fichier ajouté ou modifié ne contient de secret, de clé ou de `.env` : les seules
  valeurs de configuration sont des valeurs factices de test, visiblement factices (comme
  `test-secret-key-32-chars-minimum` aujourd'hui), sans rapport avec celles du serveur.
- [ ] CA5.2 Les journaux des exécutions de CA1 et CA2 n'affichent aucune valeur venant du serveur ni
  du poste d'Emmanuel ; les workflows n'affichent pas leur environnement.
- [ ] CA5.3 Les workflows se déclenchent sur `push` (et les `pull_request` existants), jamais sur
  `pull_request_target`, et ont des droits en lecture seule sur le dépôt (`contents: read`).
- [ ] CA5.4 La commande de `verification_cmd` ne contient aucun jeton : elle utilise
  l'authentification `gh` déjà présente sur le poste.

### CA6 - Les règles disent la nouvelle réalité (à la clôture)
- [ ] CA6.1 `CLAUDE.md` (sections Tests et Déploiement), `.claude/rules/testing.md` (Exécution des
  tests), `docs/Agent/07 - Infrastructure & DevOps.md` (« Tests dans le build », « Phase prod ») et
  sa copie `docs/Humain/07`, et `.claude/usine/fiche.md` (sections 3, 7, 8) disent : où tournent les
  contrôles, sur quels envois, ce qu'ils lancent, comment lire le résultat, ce que la barrière
  exige ; et qu'on ne lance toujours rien en local.
- [ ] CA6.2 Plus aucune de ces pages n'affirme que les tests ne tournent que sur le serveur ou que
  l'intégration continue ne tourne pas sur `beta`. La règle « ne pas modifier `.github/workflows/`
  sans instruction explicite » reste.
- [ ] CA6.3 La spec de l'étape 7 (`docs/usine/refonte-ui-etape7/spec.md`), `docs/Agent/19 - Refonte UI.md`
  et le tableau disent ce que les contrôles ont prouvé sur le code de l'étape 7 (`tsc`, vitest avec
  décompte, `vite build`), en citant le SHA ; les critères qui demandent l'écran restent non cochés.

### CA7 - Erreurs révélées par les contrôles
- [ ] CA7.1 Chaque erreur trouvée par le premier passage (types, tests, build, installation,
  import Python) est listée dans le compte rendu : fichier, message, origine (étape 7 ou antérieure).
- [ ] CA7.2 Chacune est corrigée par la voie courte, un commit relu par erreur ou par famille
  d'erreurs, sans autre changement. Une correction qui changerait un comportement décrit dans une
  spec (étape 7 ou autre) n'est pas faite : elle est signalée et attend Emmanuel.
- [ ] CA7.3 Aucun test n'est désactivé, retiré, ni affaibli, aucun seuil n'est baissé et aucune
  étape n'est rendue non bloquante pour obtenir le vert (règles de l'usine, section 5).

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
  - Le backend s'importe-t-il sans les bibliothèques système de WeasyPrint (pango, cairo) ? Inconnu :
    si l'import échoue, c'est à l'architecte d'installer ce qu'il faut dans le contrôle, pas de
    retirer un test.

## Journal
- 2026-12-11 : création (mode 1), d'après la demande d'Emmanuel du 2026-12-11 et les constats de
  l'orchestrateur, vérifiés dans `ci.yml`, `deploy.yml`, `config.json`, `usine.py`,
  `backend/tests/`, `frontend/package.json`.
