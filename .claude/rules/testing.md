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
- Sur le VPS, `docker compose exec api pytest tests/ -v` reste possible (SSH : voir `git.md`), mais teste le code deja deploye : ce n'est plus la reference et cela ne compte pas pour la barriere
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

## Patterns
- Un test par comportement, pas par methode
- Nommer les tests en francais : `test_calcul_tva_taux_reduit`
- Pas de `console.log` dans les tests - utiliser les assertions
- Toujours tester les Decimal avec ROUND_HALF_UP, pas des comparaisons float
- Tests d'integration (BDD) : documentes avec @pytest.mark.skip si pas de fixture dispo. Aujourd'hui 14 tests desactives (`tests/test_executions.py`, classe `TestWorkflowsIntegration`, « Necessite une session BDD async ») ; la base jetable de la CI existe mais aucun test actif ne s'y connecte
