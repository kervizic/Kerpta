# Fiche usine - Kerpta

Rédigée le 2026-12-10 à partir du dépôt (branche `beta`, commit `b42ba51`). Les conventions du projet restent dans `CLAUDE.md` et `.claude/rules/` : cette fiche ne les répète pas, elle dit comment l'usine s'y applique.

## 1. Projet

SaaS français de facturation et de comptabilité pour TPE, indépendants et artisans : devis, suivi d'exécution, contrats, factures et avoirs Factur-X, puis achats, paie, comptabilité. Logiciel libre AGPL-3.0. Emmanuel est le propriétaire du produit.

## 2. Pile et structure

- Backend : Python 3.12, FastAPI, SQLAlchemy 2 asynchrone en `text()`, PostgreSQL 18 avec isolation par `organization_id`, Celery. Logique métier dans `backend/app/services/` uniquement.
- Frontend : React 19, TypeScript strict, Tailwind v4, kit de blocs `frontend/src/components/blocks/`, logique pure dans `frontend/src/lib/`.
- **Specs de référence** par module : `docs/Agent/` (01 à 19), avec `00 - Contexte Implémenté.md` pour l'état réel du code. L'analyste les met à jour à la clôture de chaque fonctionnalité. Refonte de l'interface en cours : `docs/Agent/19 - Refonte UI.md`.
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

## 6. État des lieux au 2026-12-10

| Mesure | Valeur |
|---|---|
| Backend `app/` | 26 512 lignes, dont 12 558 dans les services et 3 152 dans les routes |
| Frontend `src/` hors tests | 57 637 lignes |
| Tests backend | 2 fichiers, 616 lignes, 49 tests dont 14 désactivés (`pytest.mark.skip`) |
| Services avec un fichier de test | 2 sur 19 (`executions`, `auth_service`) |
| Tests frontend | 11 fichiers, tous dans `src/lib/` |
| `float(` dans les services | 22 occurrences |
| Plus gros fichiers hors composants importés | `OrgSettingsPage.tsx` 1 779, `billing.py` 1 593, `document_import.py` 1 328, `DocumentSettingsPage.tsx` 1 280, `pdf.py` 1 269 |
| Commits sur 30 jours | 70, 1 245 lignes en moyenne, 21 au-dessus de 500, 9 au-dessus de 2 000 |

## 7. Écarts entre les règles écrites et le dépôt

| Règle du projet | Constat |
|---|---|
| Couverture d'au moins 80 % sur les services | 17 services sur 19 sans fichier de test |
| Tests obligatoires pour tout calcul financier | Aucun test backend sur `billing`, `invoices`, `quotes`, `numbering` |
| Un fichier de test par service | 2 sur 19 |
| Montants en `Decimal`, jamais `float` | `float(` sur des prix dans `catalog.py` et des totaux dans `document_import.py` (à examiner un par un : une conversion pour l'affichage peut être légitime) |
| Moins de 300 lignes par fichier d'écran | Plusieurs anciennes pages au-dessus de 1 000 (la refonte les traite) |
| Contrôles avant fusion | L'intégration continue ne tourne pas sur `beta` |

## 8. Premiers chantiers

1. **Faire tourner l'intégration continue à chaque envoi sur `beta` et sur les branches de travail**, puis régler `verification_cmd` pour qu'elle lise son résultat. Demande une instruction explicite d'Emmanuel (règle : ne pas modifier `.github/workflows/`). Tant que ce n'est pas fait, aucun test ne protège un déploiement.
2. **Tests de `numbering.py`** : petit, légal, et facile à casser sans le voir.
3. **Tests des calculs de `billing.py`, `invoices.py`, `quotes.py`** : TVA par taux, arrondis, remises, totaux, cas limites. Caractériser le comportement actuel avant toute modification.
4. **Examiner les 22 `float(`** et corriger ceux qui portent sur des montants stockés ou calculés.
5. **Réactiver ou supprimer les 14 tests désactivés.**

Chaque chantier entre dans la chaîne de l'usine comme une fonctionnalité : spec, plan, petites tâches.
