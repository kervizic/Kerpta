# Fiche usine - Kerpta

Rédigée le 2026-12-10 à partir du dépôt (branche `beta`, commit `b42ba51`) ; sections 2, 6 et 7 remises à jour le 2026-12-11 (`f7c47aa`). Les conventions du projet restent dans `CLAUDE.md` et `.claude/rules/` : cette fiche ne les répète pas, elle dit comment l'usine s'y applique.

## 1. Projet

SaaS français de facturation et de comptabilité pour TPE, indépendants et artisans : devis, suivi d'exécution, contrats, factures et avoirs Factur-X, puis achats, paie, comptabilité. Logiciel libre AGPL-3.0. Emmanuel est le propriétaire du produit.

## 2. Pile et structure

- Backend : Python 3.12, FastAPI, SQLAlchemy 2 asynchrone en `text()`, PostgreSQL 18 avec isolation par `organization_id`, Celery. Logique métier dans `backend/app/services/` uniquement.
- Frontend : React 19, TypeScript strict, Tailwind v4, kit de blocs `frontend/src/components/blocks/`, logique pure dans `frontend/src/lib/`.
- **Specs de référence** par module : `docs/Agent/` (01 à 19), avec `00 - Contexte Implémenté.md` pour l'état réel du code. L'analyste les met à jour à la clôture de chaque fonctionnalité. Refonte de l'interface : `docs/Agent/19 - Refonte UI.md` (étapes 0 à 7 écrites ; l'étape 7 attend build, déploiement et vérification à l'écran, autorisation d'Emmanuel requise).
- Documents de travail de l'usine (spec et plan d'une fonctionnalité, tableau, incidents) : `docs/usine/`.

## 3. Vérifier

- Rien ne tourne en local : pas de serveur, pas d'installation, pas de `tsc`, pas de tests (règle du projet).
- Les tests backend tournent dans le conteneur du serveur de test, donc **sur le code déjà déployé**.
- L'intégration continue (`.github/workflows/ci.yml` : ruff, mypy, pytest avec couverture à 80 %, tsc, vitest) ne se déclenche que sur une demande de fusion vers `main` ou `develop`. Le travail se fait par envoi direct sur `beta` : elle ne tourne donc pas.
- Conséquence : `verification_cmd` est vide. Aujourd'hui, seule la revue protège un déploiement. C'est le chantier n°1.

## 4. Livrer

- Un worktree par sujet (`../kerpta-<sujet>`), fusion vers `beta`, envoi immédiat.
- Test : `beta` puis déploiement sur le serveur par SSH (`git pull` + `docker compose up -d --build` des seuls services modifiés). Procédure et contrôles : `.claude/rules/git.md`.
- Production : `main`, par GitHub Actions. Accord explicite d'Emmanuel requis.
- Retour arrière : redéployer le commit précédent de `beta`. Une migration Alembic doit avoir son `downgrade`, sinon décision du propriétaire.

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
| Tests backend | 3 fichiers, 662 lignes, 50 tests dont 14 désactivés (`pytest.mark.skip`) |
| Services avec un fichier de test | 3 sur 19 (`executions`, `auth_service`, `invoices`) |
| Tests frontend | 24 fichiers (22 dans `src/lib/`, `shell/nav.test.ts`, `stores/moduleStore.test.ts`), environ 300 cas ; ceux ajoutés par l'étape 7 jamais exécutés (pas de build) |
| `float(` dans les services | 22 occurrences (`document_import` 13, `import_to_catalog` 5, `catalog` 2, `mail_service` 1, `pdf` 1) |
| Plus gros fichiers backend | `billing.py` 1 593, `document_import.py` 1 328, `pdf.py` 1 269, `executions.py` 1 199, `mail_service.py` 1 137 |
| Plus gros fichiers frontend écrits pour Kerpta | `lib/imports.ts` 631, `blocks/DataList.tsx` 596, `index.css` 572, `pages/KitPage.tsx` 549, `imports/LineMapper.tsx` 473 ; pages applicatives : 16 fichiers, la plus longue 209 (`DashboardPage.tsx`) |
| Commits sur 30 jours | non remesuré (l'analyste n'a pas d'accès à `git log`) ; valeur du 2026-12-10 : 70, 1 245 lignes en moyenne, 21 au-dessus de 500, 9 au-dessus de 2 000 |

## 7. Écarts entre les règles écrites et le dépôt

| Règle du projet | Constat |
|---|---|
| Couverture d'au moins 80 % sur les services | 16 services sur 19 sans fichier de test |
| Tests obligatoires pour tout calcul financier | Aucun test backend sur les calculs de `billing`, `invoices`, `quotes`, ni sur `numbering` (le seul test de `invoices` porte sur « Marquer payée ») |
| Un fichier de test par service | 3 sur 19 |
| Montants en `Decimal`, jamais `float` | `float(` sur des prix dans `catalog.py` et des totaux dans `document_import.py` (à examiner un par un : une conversion pour l'affichage peut être légitime) |
| Contrôles avant fusion | L'intégration continue ne tourne pas sur `beta` |
| Spec 19 : « on ne passe à la suivante que si le build Docker du frontend passe sur le VPS » | L'étape 7 de la refonte UI est sur `beta` sans avoir jamais été construite : le build n'a lieu qu'au déploiement, qui demande l'autorisation d'Emmanuel |
| `npm run lint` (ESLint) | Inutilisable : ESLint 9 sans fichier `eslint.config.*` |

## 8. Premiers chantiers

1. **Faire tourner l'intégration continue à chaque envoi sur `beta` et sur les branches de travail**, puis régler `verification_cmd` pour qu'elle lise son résultat. Demande une instruction explicite d'Emmanuel (règle : ne pas modifier `.github/workflows/`). Tant que ce n'est pas fait, aucun test ne protège un déploiement.
2. **Tests de `numbering.py`** : petit, légal, et facile à casser sans le voir.
3. **Tests des calculs de `billing.py`, `invoices.py`, `quotes.py`** : TVA par taux, arrondis, remises, totaux, cas limites. Caractériser le comportement actuel avant toute modification.
4. **Examiner les 22 `float(`** et corriger ceux qui portent sur des montants stockés ou calculés.
5. **Réactiver ou supprimer les 14 tests désactivés.**

Chaque chantier entre dans la chaîne de l'usine comme une fonctionnalité : spec, plan, petites tâches.
