# Regles de test - Kerpta

## Execution des tests
- NE JAMAIS lancer pytest, vitest, tsc ni un build en local - pas d'environnement installe
- Reference : GitHub Actions. Chaque push sur toute branche sauf `main` lance le workflow `Verification` (`.github/workflows/verification.yml`) :
  - job `frontend` : `npm ci`, `npm run type-check` (tsc), `npm run test` (vitest), `npm run build` (`tsc -b && vite build`)
  - job `backend` : `pip install -r backend/requirements.txt`, `pytest scripts/ -v`, puis `pytest tests/ -v -rs` dans `backend/` avec une base PostgreSQL 18 jetable (service de l'execution, `localhost`, detruit avec elle) et des valeurs factices ; aucun secret, aucun acces au serveur
  - pas de ruff, mypy ni couverture sur ce workflow (decision D1 de `docs/usine/integration-continue/spec.md`) ; `ci.yml` les garde sur demande de fusion vers `main` / `develop`
- Pour tester : committer, pusher, attendre la fin (`gh run watch`), lire le resultat :
  ```
  gh run list --branch beta --limit 3
  gh run view <id> --log-failed
  gh api "repos/{owner}/{repo}/commits/<sha>/check-runs" --jq '.check_runs[] | [.name,.status,.conclusion] | @tsv'
  ```
- Barriere de l'usine : `usine.py verif` lance `python3 scripts/ci_status.py`, qui n'accepte que des controles `frontend` et `backend` termines et verts sur le SHA exact de HEAD (non pousse, en cours, rouge, GitHub injoignable = refus)
- Sur le VPS, `docker compose exec api pytest tests/ -v` teste le code deja deploye : ce n'est plus la reference et cela ne compte pas pour la barriere. Les tests qui demandent la base (fixture `db`) y echouent volontairement (garde de base jetable, voir Patterns) ; seuls les autres y ont un sens
- Le build Docker du frontend sur le VPS relance vitest et le build au deploiement (`frontend/Dockerfile`)

## Backend (pytest)
- Coverage minimum 80% sur tous les fichiers `services/`
- Tests obligatoires pour tout calcul financier (TVA, totaux, cotisations, arrondis)
- Chaque service doit avoir son fichier de test correspondant dans `tests/`
- Utiliser les fixtures async pour les sessions de BDD
- Mocker les services externes (Supabase, stockage, OCR) - jamais les appeler en test
- Tester les cas limites : montants nuls, TVA a 0%, lignes vides
- Tester les regles metier : statuts invalides (409), multi-tenant (org_id), numerotation

## Frontend (vitest)
- Tester la logique metier dans les hooks et stores
- Ne pas tester les composants UI shadcn
- Mocker les appels API (TanStack Query)
- Pas de socle de test de composant : navigation et fluidite sont testees sur des fonctions pures (hotes et stockages factices construits dans le test)
- Navigation (`docs/usine/navigation/spec.md`) : `src/lib/navigation.test.ts` (adresses, filtres, retour, garde, Echap, changement d'organisation, `client_id` envoye), `src/lib/navigationContext.test.ts` (`navigationOf` sur un hote factice), `src/lib/navigationDraft.test.ts` (saisie mise de cote, N9), `src/lib/leaveDecision.test.ts` (« Rester » / « Quitter »), `src/lib/sessionExpiry.test.ts` (session expiree sans question), `src/pages/kit/previewNavigation.test.ts` et `src/pages/kit/previewLinks.test.ts` (adresses et liens des apercus `/kit`)
- Fluidite (`docs/usine/fluidite/spec.md`) : `src/lib/objectStart.test.ts` (donnee de depart, jamais un autre objet, cle de preparation), `src/components/app/shell/shellLoading.test.ts` (`pageTitleFor`, `shellContent`, `sidebarHrefs`), `src/lib/profileSeed.test.ts` (profil par defaut sur les champs non saisis), `src/lib/connection.test.ts` (connexion, ecritures refusees hors connexion, mentions, version du serveur, archivage immediat), `src/lib/connectionProbe.test.ts` (decision de sonder le serveur, `shouldProbe` ; le branchement de la relance toutes les 10 s dans `connectionStore.ts` n'est pas teste)

## Patterns
- Un test par comportement, pas par methode
- Nommer les tests en francais : `test_calcul_tva_taux_reduit`
- Pas de `console.log` dans les tests - utiliser les assertions
- Toujours tester les Decimal avec ROUND_HALF_UP, pas des comparaisons float
- Tests d'integration (BDD) : sur la base PostgreSQL jetable du job `backend`, par les fixtures de `backend/tests/conftest.py` (aucune n'est `autouse`) :
  - `db` : session sur une base dont le schema est cree par les migrations du depot (`alembic upgrade 0001`, `stamp 0005`, `upgrade head` : 0002 a 0005 refont ce que 0001 contient deja), toutes les tables videes avant chaque test sauf `alembic_version`
  - `client` : client HTTP d'une application FastAPI de test qui monte les routeurs reels (`organizations`, `ai`), sans dependance remplacee ; `auth_header(user_id, email)` donne un vrai JWT HS256 signe avec `SUPABASE_JWT_SECRET`
  - `main_client` : client HTTP sur l'application reelle de `app.main` (middleware compris, `lifespan` jamais lance, exceptions rendues en 500) ; avec `setup_sandbox` (`.env` temporaire, doublures d'Alembic, du redemarrage de l'authentification et du socket Docker) et `setup_state` (etats d'installation prepares) pour les tests de l'assistant `/setup`
  - Garde obligatoire : `assert_disposable_database` refuse (`RuntimeError`, donc echec, pas saut) toute base qui n'a pas `APP_ENV=test` et un nom finissant par `_test`. Ces tests vident et restampent la base : ils echouent par construction sur le serveur, et ne doivent jamais etre pointes vers une autre base. Un nouveau test de base passe par ces fixtures, jamais par sa propre connexion
  - Un test qui a besoin de la base echoue si elle manque : ni `skip`, ni base simulee pour les requetes
  - Utilisateurs : `tests/test_database_fixture.py`, `tests/test_organization_search.py`, `tests/test_ai_membership.py`, `tests/test_setup_closed.py`, `tests/test_setup_fresh_install.py`, `tests/test_isolation_executions.py`, `tests/test_isolation_rules.py`, `tests/test_isolation_invoices.py`, `tests/test_isolation_invoice_rules.py`, `tests/test_list_client_filter.py` (avec `main_client` ; filtre `client_id` de `GET /quotes`, `/invoices`, `/contracts`, `/executions` entre deux organisations, test de caracterisation du sujet `navigation`) et `tests/test_org_enrich.py` (actualisation des informations légales, sources externes simulées)
  - Isolation entre organisations : module d'aide non collecte `tests/isolation_support.py` (fixture `two_orgs` : deux organisations A et B completes, avec membre, client, profil, article, devis, BPU et contrat ; `same_as_missing` compare la reponse sur un identifiant de l'autre organisation a celle sur un UUID jamais insere ; `snapshot` relit les lignes de l'autre organisation, `updated_at` compris). Un nouveau test d'isolation s'appuie sur ce module ; `test_isolation_executions.py` et `isolation_support.py` sont la preuve figee du sujet `isolation-situations` (CA1.0) : ne pas les modifier, ajouter les cas dans `test_isolation_rules.py` ou un nouveau fichier. Factures, avoirs et profils de facturation : module d'aide non collecte `tests/invoice_isolation_support.py` (fixture `invoice_orgs`, a declarer avec `two_orgs` : compte bancaire et mentions reconnaissables par organisation, document d'execution, brouillon et facture validee de B ; `invoice_snapshot`, `invoice_numbers`, `assert_no_b_bank`) ; `test_isolation_invoices.py` et `invoice_isolation_support.py` sont la preuve figee du sujet `isolation-factures` (CA1.0, SHA rouge `628e7fa`) : ne pas les modifier, ajouter les cas dans `test_isolation_invoice_rules.py` ou un nouveau fichier. Listes Devis et Factures (recherche par client, pagination et `total_pages`, devis sans client, liste de statuts de « Importer un devis ») : `test_list_client_search.py` (s'appuie sur `isolation_support.py`, `invoice_isolation_support.py` et `global_discount_support.py`) est la preuve figee du sujet `recherche-client-listes` (CA1.0, SHA rouge `4344b51`) : ne pas le modifier, ajouter les cas dans un nouveau fichier
- Factur-X : tout test qui produit un XML le passe au validateur EN 16931 officiel par `validate_facturx` / `assert_valid` de `backend/tests/facturx_support.py` (module d'aide non collecte) : Mustang-CLI 2.27.0, fichier telecharge et verifie par le job `backend` (`MUSTANG_CLI_JAR`), Java du runner. Valider le XML **extrait du PDF reel** rendu par la route HTTP (`get_xml_from_pdf`), pas un XML construit a part. « Valide » = code de sortie 0, dernier `<summary` a `status="valid"`, aucun `<error`, `<fatal`, `<exception` ; le message d'echec cite les regles (`BR-S-05`...). Java ou le fichier absents : echec, jamais `skip`. Ces tests ne tournent ni sur le VPS ni dans `ci.yml` (fichier non telecharge). Les sorties de reference « identiques a avant » (XML et HTML) vivent dans `backend/tests/facturx_references/`, comparees octet pour octet apres `neutralize` (annee des numeros FA, PF, AV, DV et adresse memoire `at 0x...` du gabarit)
- Valeurs attendues partagees entre l'ecran et le backend : un fichier `frontend/src/lib/*.cases.json` (montants en chaines), lu par vitest (`import raw from './x.cases.json?raw'` puis `JSON.parse`) et par pytest (`Path(__file__).resolve().parents[2] / "frontend/src/lib/x.cases.json"`, en `Decimal`). Place dans `frontend/` parce que le build Docker du frontend relance vitest. Exemple : `globalDiscount.cases.json` (remise globale, `test_global_discount_*.py` et `money.test.ts`)
- Preuves figees des sujets de remise sur les situations : ne pas modifier, ajouter les cas dans un nouveau fichier. `progressDiscount.cases.json` (`remise-situations`) et `progressPercentDiscount.cases.json` (`remise-pourcentage-situations`) ; pour `remise-ligne-situations` (CA1.2, SHA rouge `5196814`) : `frontend/src/lib/progressLineDiscount.cases.json`, `progressLineDiscount.test.ts`, `backend/tests/progress_line_discount_support.py` (module d'aide non collecte), `test_progress_line_discount.py` et `test_progress_line_discount_facturx.py`. `test_progress_line_discount_prefill.py` n'est pas fige
- Restent desactives 14 tests (`tests/test_executions.py`, classe `TestWorkflowsIntegration`, « Necessite une session BDD async ») : ils pourront utiliser `db`, aucun sujet ne les a encore repris
