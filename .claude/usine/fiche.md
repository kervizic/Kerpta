# Fiche usine - Kerpta

Rédigée le 2026-12-10 à partir du dépôt (branche `beta`, commit `b42ba51`) ; sections 2, 6 et 7 remises à jour le 2026-12-11 (`f7c47aa`) ; sections 2, 3, 6, 7 et 8 remises à jour le 2026-12-11 (`c7d2e6a`, intégration continue) ; sections 3, 6 et 7 complétées le 2026-12-11 (`2e0af14`, recherche d'organisations : tests backend sur la base jetable) ; sections 2 et 7 remises à jour le 2026-12-11 (`2f549d9`, déploiement de l'étape 7) ; section 6 (tests backend) remise à jour le 2026-12-11 (`67aa12b`, assistant `/setup` fermé) ; sections 6, 7 et 8 remises à jour le 2026-12-11 (`2f954ed`, verrou de numérotation stable) ; sections 6 et 7 remises à jour le 2026-12-12 (`5ece5a1`, TVA des situations) ; sections 6 et 7 remises à jour le 2026-12-12 (`6db8d09`, statuts calculés à la lecture) ; sections 6 et 7 complétées le 2026-12-13 (`4fefb41`, cumul des situations) ; sections 6 et 7 complétées le 2026-12-13 (`300a8de`, source d'une facture) ; section 6 complétée le 2026-12-14 (`6638d4c`, remise globale) ; sections 4, 6, 7 et 8 remises à jour le 2026-12-15 (`a6a0778`, numérotation par société, migration `0031` non appliquée au serveur). Les conventions du projet restent dans `CLAUDE.md` et `.claude/rules/` : cette fiche ne les répète pas, elle dit comment l'usine s'y applique.

## 1. Projet

SaaS français de facturation et de comptabilité pour TPE, indépendants et artisans : devis, suivi d'exécution, contrats, factures et avoirs Factur-X, puis achats, paie, comptabilité. Logiciel libre AGPL-3.0. Emmanuel est le propriétaire du produit.

## 2. Pile et structure

- Backend : Python 3.12, FastAPI, SQLAlchemy 2 asynchrone en `text()`, PostgreSQL 18 avec isolation par `organization_id`, Celery. Logique métier dans `backend/app/services/` uniquement.
- Frontend : React 19, TypeScript strict, Tailwind v4, kit de blocs `frontend/src/components/blocks/`, logique pure dans `frontend/src/lib/`.
- **Specs de référence** par module : `docs/Agent/` (01 à 19), avec `00 - Contexte Implémenté.md` pour l'état réel du code. L'analyste les met à jour à la clôture de chaque fonctionnalité. Refonte de l'interface : `docs/Agent/19 - Refonte UI.md` (étapes 0 à 7 livrées ; l'étape 7 est déployée sur le serveur de test le 2026-12-11, frontend seul, `2f549d9`, et vérifiée à l'écran sans session).
- Documents de travail de l'usine (spec et plan d'une fonctionnalité, tableau, incidents) : `docs/usine/`.

## 3. Vérifier

- Rien ne tourne en local : pas de serveur, pas d'installation, pas de `tsc`, pas de build, pas de tests (règle du projet). Les contrôles tournent chez GitHub.
- Tout envoi sur une branche autre que `main` lance `.github/workflows/verification.yml` : job `frontend` (`npm ci`, `tsc --noEmit`, vitest, `npm run build`) et job `backend` (pytest de `scripts/`, puis de `backend/tests/` avec une base PostgreSQL 18 jetable, valeurs factices, aucun secret). Pas de ruff, mypy ni couverture (décision D1, au tableau). Exécution complète : environ 1 minute.
- `verification_cmd` = `python3 scripts/ci_status.py` : `usine.py verif` ne pose sa marque que si `frontend` et `backend` sont terminés et verts sur le SHA exact de `HEAD` et qu'aucun autre contrôle de ce SHA n'est en échec. Commit non envoyé, contrôles absents, en cours ou rouges, GitHub injoignable ou `gh` non authentifié : refus, sans attente.
- Pratique : committer, envoyer, attendre la fin des contrôles (`gh run watch`), puis `verif`. Un envoi groupé n'a de contrôles que sur son dernier commit. Une branche de travail est contrôlée comme `beta`.
- Tests backend sur base : fixtures `db` et `client` de `backend/tests/conftest.py`, sur la base jetable du job `backend`, schéma créé par les migrations du dépôt (`upgrade 0001`, `stamp 0005`, `upgrade head`). Ils vident la base : la garde `assert_disposable_database` les fait échouer hors d'une base `APP_ENV=test` nommée `*_test`. Règles : `.claude/rules/testing.md`.
- Les tests backend peuvent encore être lancés dans le conteneur du serveur de test, mais sur le code déjà déployé : ce n'est plus la référence, et ceux qui demandent la base y échouent volontairement.
- `ci.yml` (ruff, mypy, couverture, tsc, vitest) reste réservé aux demandes de fusion vers `main` ou `develop`.

## 4. Livrer

- Un worktree par sujet (`../kerpta-<sujet>`), fusion vers `beta`, envoi immédiat.
- Test : `beta`, contrôles GitHub verts et `usine.py verif` sur le SHA, revue acceptée, puis déploiement sur le serveur par SSH (`git pull` + `docker compose up -d --build` des seuls services modifiés). Procédure et contrôles : `.claude/rules/git.md`.
- Production : `main`, par GitHub Actions. Accord explicite d'Emmanuel requis.
- Retour arrière : redéployer le commit précédent de `beta`. Une migration Alembic doit avoir son `downgrade`, sinon décision du propriétaire.
- Migrations : le seul `git pull` les applique (rechargement d'uvicorn sur le code monté, déduit du code, non essayé ; puis `entrypoint.sh` d'`api` et `worker` au redémarrage). Une migration ne part que sur autorisation écrite d'Emmanuel, après sauvegarde vérifiée et contrôles en lecture seule ; retour arrière dans l'ordre descente d'abord (`alembic downgrade` avec le code qui contient la migration), code ensuite. Procédure : `docs/Agent/07 - Infrastructure & DevOps.md`, « Déploiement d'une migration ». Au 2026-12-15, `beta` porte `0031`, non autorisée : aucun `git pull` de `beta` sur le serveur (tableau).

## 5. Zones critiques (à confirmer)

Un commit qui touche ces fichiers doit contenir un test.

| Zone | Fichiers | Pourquoi |
|---|---|---|
| Montants et TVA | `services/billing.py`, `invoices.py`, `quotes.py`, `executions.py`, `contracts.py` ; `frontend/src/lib/money.ts`, `documentLines.ts` | Une erreur de calcul ou d'arrondi produit une facture fausse |
| Numérotation légale | `services/numbering.py` | Trous ou doublons interdits dans la numérotation des factures |
| Facture électronique | `services/pdf.py` | Conformité Factur-X EN 16931 |
| Isolation et droits | `core/security.py`, `permissions.py`, `dependencies.py`, `database.py` | Une organisation ne doit jamais voir les données d'une autre |

Hors barrière automatique mais à relire de près : les migrations (`backend/migrations/`), et toute requête SQL nouvelle, qui doit filtrer par `organization_id`.

À trancher par Emmanuel : faut-il ajouter `catalog.py` (prix), `document_import.py` et `import_to_catalog.py` (montants extraits par IA) ?

## 6. État des lieux au 2026-12-11

Remesuré par l'analyste sur `beta` à `f7c47aa` (fin de l'étape 7 de la refonte UI), en comptant
les lignes fichier par fichier (recherche par motif) : méthode un peu différente de la mesure du
2026-12-10 (écart d'environ 0,1 % sur les services, inchangés entre les deux).

| Mesure | Valeur |
|---|---|
| Backend `app/` (`*.py`) | 26 500 lignes, dont 12 546 dans les services et 3 152 dans les routes |
| Frontend `src/` | 289 fichiers, 47 353 lignes, dont 2 900 de tests et 16 332 dans `components/ui/` (registres) ; 44 453 hors tests (57 637 le 2026-12-10) |
| Tests backend | Complété le 2026-12-15 sur `a6a0778` (exécution 49585935692 : 518 passés, 14 désactivés inchangés) : `test_numbering_per_organization.py` (1 test, deux sociétés ont chacune FA, DV, CT `-0001` par les services ; rouge sur `b65a0a3`, exécution 49577456187, puis vert sans modification), `test_unique_numbers.py` (29 cas : règle par société sur chaque colonne de numéro, fournisseurs, numéros vides, catalogue, marque des index, séquences, modèles), `test_migration_0031.py` (14 cas : montée, descente, remontée, refus sur doublons, règle globale renommée ou en simple index, règle par société absente recréée, règle équivalente gardée, nom prévu pris, témoin final) et `test_migration_0031_populated.py` (2 cas, base peuplée comme le serveur) ; module d'aide non collecté `numbering_support.py` (fixture `migration_sandbox` : base jetable descendue, remontée ou mise en échec par Alembic en sous-processus, rendue à la fin dans son état du début, version et règles d'unicité avec noms et commentaires, sinon reconstruite) ; `conftest.py` expose `alembic_run` (délai 180 s), `build_schema` et `truncate_tables`. Complété le 2026-12-14 sur `6638d4c` (exécution 49408929355, verte ; décompte de `84cf3a9`, exécution 49407655245 : 472 passés, backend inchangé ensuite) : nouveaux fichiers `test_global_discount_documents.py` (11 fonctions), `test_global_discount_executions.py` (16) et `test_global_discount_pdf.py` (4), paramétrés sur les cas de `frontend/src/lib/globalDiscount.cases.json`, plus le module d'aide non collecté `global_discount_support.py` : totaux enregistrés des devis, factures, avoirs et documents d'exécution avec remise globale, refus 422, factures validées non recalculées, PDF (HTML du vrai gabarit et un PDF réel rendu par WeasyPrint sur le runner) et Factur-X. Complété le 2026-12-13 sur `5913deb` (exécution 49087977939) : 337 passés, avec le nouveau fichier `test_invoice_source.py` (14 fonctions, 17 cas, sur la base jetable par `main_client` : source d'une facture par type et mode de facturation, factures sans source, isolation entre organisations, facture validée non modifiée par les lectures). Complété le 2026-12-13 sur `f6a35a6` (exécution 49084453241) : 320 passés, avec le nouveau fichier `test_progress_cumulative.py` (29 fonctions de test sur la base jetable par `main_client` : suite de situations, cas limites, refus) ; décompte détaillé non remesuré par l'analyste. Mis à jour le 2026-12-12 sur `6db8d09` (`beta`, exécution 49028902021 ; backend identique à `e5519e5`, 49027858933) : 12 fichiers de test, `conftest.py` (358 lignes) et le processus auxiliaire `numbering_worker.py` (hors collecte), 304 tests dont 290 passés et 14 désactivés (`pytest.mark.skip`, inchangés) ; 248 des 290 tournent sur la base jetable : `test_database_fixture.py`, `test_organization_search.py`, `test_ai_membership.py` (33), `test_numbering.py` (6 sur 8) et `test_numbering_concurrency.py` (2, deux processus du système) et, par la fixture `main_client` (application réelle de `main.py`), `test_setup_closed.py` (123), `test_setup_fresh_install.py` (17), `test_progress_vat.py` (26, montants des situations et des factures qui en sortent) et `test_display_status.py` (41, statuts affichés des devis et des factures, filtres, isolation, fuseaux) ; `scripts/` : 12 tests passés. Lignes totales non remesurées (environ 1 170 sur `2e0af14`, plus environ 600 pour l'assistant `/setup`, plus 186 pour `test_numbering.py`, 159 pour `test_numbering_concurrency.py` et 521 pour `test_progress_vat.py`, `test_display_status.py` non compté, `numbering_worker.py` non compté) |
| Services avec un fichier de test | 4 sur 19 (`executions`, `auth_service`, `invoices`, `numbering`) ; hors `services/`, `organizations/service.py` (recherche) et les routes IA `categorize`, `chat`, `generate`, `status` sont couverts par des tests HTTP sur base |
| Tests frontend | Complété le 2026-12-14 sur `6638d4c` (exécution 49408929355) : 376 cas passés ; `lib/money.test.ts` et `lib/validation.test.ts` lisent les cas de remise globale partagés avec le backend (`lib/globalDiscount.cases.json`), `lib/executions.test.ts` couvre les totaux du Suivi (`executionTotals`). Complété le 2026-12-13 sur `300a8de` (exécution 49088476099, verte) : `lib/invoices.test.ts` (`invoiceSourceLabel`) et `pages/kit/preview.test.ts` complétés, décompte non transmis à l'analyste. 338 cas passés chez GitHub sur `4fefb41` (exécution 49085567492 ; règle de saisie des % de situation dans `lib/validation.test.ts`) ; détail du 2026-12-12 : 26 fichiers (24 dans `src/lib/` et `pages/kit/`, dont `pages/kit/preview.test.ts` depuis `6db8d09`, `shell/nav.test.ts`, `stores/moduleStore.test.ts`), 325 cas, tous passés chez GitHub sur `6db8d09` (exécution 49028902021) ; 7 d'entre eux (`lib/money.test.ts`) croisent les totaux des situations avec les valeurs du backend |
| `float(` dans les services | 22 occurrences (`document_import` 13, `import_to_catalog` 5, `catalog` 2, `mail_service` 1, `pdf` 1) |
| Plus gros fichiers backend | `billing.py` 1 593, `document_import.py` 1 328, `pdf.py` 1 269, `executions.py` 1 199, `mail_service.py` 1 137 |
| Plus gros fichiers frontend écrits pour Kerpta | `lib/imports.ts` 631, `blocks/DataList.tsx` 596, `index.css` 572, `pages/KitPage.tsx` 549, `imports/LineMapper.tsx` 473 ; pages applicatives : 16 fichiers, la plus longue 209 (`DashboardPage.tsx`) |
| Commits sur 30 jours | non remesuré (l'analyste n'a pas d'accès à `git log`) ; valeur du 2026-12-10 : 70, 1 245 lignes en moyenne, 21 au-dessus de 500, 9 au-dessus de 2 000 |

## 7. Écarts entre les règles écrites et le dépôt

| Règle du projet | Constat |
|---|---|
| Couverture d'au moins 80 % sur les services | 15 services sur 19 sans fichier de test |
| Tests obligatoires pour tout calcul financier | Aucun test backend propre aux calculs de `billing`, `invoices`, `quotes` (le seul test de `invoices` porte sur « Marquer payée ») ; depuis `3811abe`, `test_progress_vat.py` vérifie sur base les montants des situations (HT, TVA par ligne, TTC, ventilation par taux, cas limites) et leur égalité avec la facture créée par `create_invoice`, ce qui couvre indirectement le calcul des lignes de facture à quantité 1, mais ni les quantités, ni la remise globale, ni les avoirs ; depuis `7b9c3de` (sujet B), `test_global_discount_*.py` vérifient sur base les totaux des devis, factures, avoirs et documents d'exécution avec et sans remise globale (21 cas, quantités et remises de ligne comprises), leur égalité avec le PDF et le Factur-X ; depuis `c53c332`, `test_progress_cumulative.py` vérifie sur base le cumul des situations successives (déjà facturé, demi-centime, somme des factures égale au marché, refus) ; depuis `0e2f03b`, `test_display_status.py` vérifie sur base les statuts affichés des devis et des factures et qu'aucune lecture ne modifie ni statut ni montant, sans tester de calcul ; `numbering` est testé depuis `2f954ed` pour le verrou entre processus, la clé, la séquence de base (`0001` puis `0002`) et l'indépendance des préfixes, depuis `27239e6` pour les règles d'unicité par société (PF et PJ compris) et l'indépendance des séquences de deux sociétés, pas pour les limites (au-delà de `9999`, changement d'année) |
| Un fichier de test par service | 4 sur 19 |
| Montants en `Decimal`, jamais `float` | `float(` sur des prix dans `catalog.py` et des totaux dans `document_import.py` (à examiner un par un : une conversion pour l'affichage peut être légitime) |
| Contrôles avant fusion | Les contrôles de `beta` ne lancent ni ruff, ni mypy, ni la couverture (décision D1, au tableau) ; les 14 tests désactivés ne tournent pas. La base jetable sert depuis `3dbcf4e` à la recherche d'organisations, aux routes IA, à l'assistant `/setup`, à la numérotation (depuis `9142a7b`), aux montants des situations et de leur facture (depuis `528389a`, `test_progress_vat.py`), au cumul des situations successives (depuis `c53c332`, `test_progress_cumulative.py`), au document d'exécution source des factures (depuis `34da163`, `test_invoice_source.py`, lectures seules), aux statuts affichés des devis et des factures (depuis `0e2f03b`, `test_display_status.py`, lectures seules, aucun montant calculé), aux règles d'unicité des numéros et à la migration `0031` (montée, descente, refus, base peuplée ; depuis `27239e6`, `5face2c`, `d802193`, `a6a0778`) et à l'infrastructure de test ; les autres calculs de montants (devis, factures saisies, avoirs) n'y sont pas testés |
| Installation sur base neuve (`alembic upgrade head`) | Les migrations `0002` à `0005` refont ce que `0001` contient : les tests contournent par `stamp 0005` (prouvé sur base neuve) ; l'échec d'un `upgrade head` direct reste une déduction non exécutée (au tableau) |
| Livraison par l'exploitant (chaîne de l'usine) | L'exploitant refuse un marqueur `AUTORISATION-HORS-PERIMETRE` qui lui arrive par un agent, même écrit par Emmanuel : l'étape 7 a été déployée par l'orchestrateur (2026-12-11), barrière respectée. Au tableau |
| `npm run lint` (ESLint) | Inutilisable : ESLint 9 sans fichier `eslint.config.*` |
| Déploiement explicite, rebuild sélectif (`CLAUDE.md`, `.claude/rules/git.md`) | Sur le serveur, `./backend` est monté et uvicorn tourne en `--reload` : le `git pull` applique toute migration nouvelle avant la reconstruction, même pour un déploiement frontend seul (déduit du code, non essayé) ; `lifespan` et `entrypoint.sh` la relancent aussi. `0031` est sur `beta` sans autorisation de mise en ligne : `beta` n'est pas déployable par `git pull` (tableau) |
| Unicité des numéros par société | Vraie dans le dépôt depuis `27239e6` (migration `0031`) ; sur le serveur de test, encore les règles de `0030` (uniques globales, rien sur PF et PJ) tant que `0031` n'y est pas appliquée |

## 8. Premiers chantiers

1. **Intégration continue et `verification_cmd`** : en place depuis le 2026-12-11 (`2c3aa88`, `c7d2e6a` ; `docs/usine/integration-continue/spec.md`). Suites au tableau : ruff, mypy et couverture bloquants, import de toute l'application backend, activation des 14 tests sur la base jetable.
2. **Tests de `numbering.py`** : en partie fait le 2026-12-11 (`docs/usine/numerotation-verrou/`, `2f954ed`) : verrou entre deux processus, clé stable, séquence de base et indépendance des préfixes. Contraintes d'unicité par société, PF et PJ compris : faites le 2026-12-15 (`docs/usine/numerotation-par-societe/`, migration `0031`, non appliquée au serveur). Reste : au-delà de `9999`, changement d'année (au tableau).
3. **Tests des calculs de `billing.py`, `invoices.py`, `quotes.py`** : TVA par taux, arrondis, remises, totaux, cas limites. Caractériser le comportement actuel avant toute modification.
4. **Examiner les 22 `float(`** et corriger ceux qui portent sur des montants stockés ou calculés.
5. **Réactiver ou supprimer les 14 tests désactivés.**

Chaque chantier entre dans la chaîne de l'usine comme une fonctionnalité : spec, plan, petites tâches.
