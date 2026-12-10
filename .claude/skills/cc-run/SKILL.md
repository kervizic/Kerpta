---
name: cc-run
description: >
  Lance Claude Code (CC headless, via le MCP claude-code) pour travailler sur Kerpta.
  CC y est le chef d'orchestre de l'usine de developpement : il charge le skill `usine` et fait
  passer la demande par la chaine d'agents (analyste, architecte, developpeur, relecteur,
  exploitant), la spec d'abord. Opus par defaut, cwd force sur le repo Kerpta, un git worktree
  par sujet merge vers beta, depot git laisse propre a la fin, deploiement VPS par l'exploitant
  apres la revue. Utiliser quand Emmanuel dit
  "lance CC", "cc-run <sujet>", "fais bosser CC sur ...".
---

# cc-run - Lancer Claude Code sur Kerpta

Delegue une tache de dev Kerpta a un Claude Code headless autonome (mode bypassPermissions)
via les outils MCP `mcp__claude-code__claude_run` / `mcp__claude-code__claude_resume`, en
garantissant : Opus, passage par l'usine (`~/.claude/usine/REGLES.md`, fiche
`.claude/usine/fiche.md`), travail dans le repo Kerpta, isolation par worktree, merge propre
vers `beta`, depot final propre, deploiement VPS par l'exploitant apres revue acceptee.

## Chemins de reference

- REPO principal : `/Users/emmanuelkervizic/Documents/Business/Kerpta/GitHub`
- Base des worktrees : `/Users/emmanuelkervizic/Documents/Business/Kerpta/kerpta-<slug>`
  (dossier frere du repo, `<slug>` = nom court en anglais derive du sujet)

## Invocation (parametres fixes)

- **model** : `opus` (toujours, sauf demande explicite contraire)
- **cwd** : `/Users/emmanuelkervizic/Documents/Business/Kerpta/GitHub`
- **max_turns** : `0` (illimite) ; capper via `max_budget_usd` seulement si demande
- Appel : `claude_run(prompt=<PROMPT>, model="opus", cwd="/Users/emmanuelkervizic/Documents/Business/Kerpta/GitHub")`
- Recuperer `job_id`, poller `dict_job_status(job_id, wait_s=50)` jusqu'a `running:false`.
- Garder le `session_id` de la ligne `result` pour enchainer un correctif via `claude_resume`.

## Prompt a passer a CC (cadre systematique + le sujet)

Coller ce cadre en tete du prompt, puis decrire le sujet demande par Emmanuel :

> Tu es le chef d'orchestre de l'usine de developpement sur Kerpta. Charge d'abord le skill
> `usine` et fais passer ce sujet par sa chaine d'agents (`usine-analyste`, `usine-architecte`,
> `usine-developpeur`, `usine-relecteur`, `usine-exploitant`). La spec d'abord : tout
> comportement nouveau ou modifie est ecrit dans les specs par l'analyste avant le code. Tu ne
> codes pas toi-meme. Emmanuel valide la spec, tranche l'irreversible et autorise la production :
> si une de ces decisions bloque, arrete-toi et pose la question avec une reponse par defaut.
> Respecte CLAUDE.md et .claude/rules/. Langue : francais pour
> commits / PR / commentaires, anglais pour le code. Montants en Decimal (jamais float,
> ROUND_HALF_UP). Ne lance JAMAIS de serveur dev, build, npm install, pip install ni tsc en
> local. Ne committe jamais .env, secrets ou cles. Ne touche jamais a `main` ni a
> `.github/workflows/`.
>
> Workflow OBLIGATOIRE pour ce sujet :
> 1. Repo a jour : `git -C /Users/emmanuelkervizic/Documents/Business/Kerpta/GitHub fetch origin`
>    puis `git -C .../GitHub checkout beta` puis `git -C .../GitHub pull origin beta`.
> 2. Creer un worktree dedie :
>    `git -C .../GitHub worktree add ../kerpta-<slug> -b feature/<slug> beta`.
> 3. Travailler UNIQUEMENT dans `/Users/emmanuelkervizic/Documents/Business/Kerpta/kerpta-<slug>`
>    (utiliser des chemins absolus ou `git -C`, le cwd Bash ne persiste pas entre appels).
>    Transmets ce dossier a chaque agent de l'usine. Commits petits et testes, faits par
>    `usine-developpeur`, chacun relu par `usine-relecteur`.
> 4. Tests des qu'il y a du calcul financier ou de la logique metier : sur le VPS (section
>    Acces VPS), jamais en local.
> 5. Merge vers beta :
>    `git -C .../GitHub checkout beta && git -C .../GitHub pull origin beta`
>    puis `git -C .../GitHub merge --no-ff feature/<slug>`
>    puis `git -C .../GitHub push origin beta`.
> 6. Deploiement VPS par `usine-exploitant` seulement, apres revue acceptee sur ce contenu
>    (section Acces VPS), rebuild selectif selon les fichiers modifies.
> 7. Nettoyer : `git -C .../GitHub worktree remove ../kerpta-<slug>` puis
>    `git -C .../GitHub branch -d feature/<slug>`.
> 8. Verifier que le depot est propre : `git status` clean sur beta, `git worktree list` ne
>    montre que le repo principal, aucune branche feature residuelle, aucun fichier non suivi
>    parasite.
> 9. Termine par le compte rendu de l'usine (livre, verifie / non verifie, decisions prises,
>    derogations, en attente d'Emmanuel).
>
> Sujet : <DECRIRE ICI LA DEMANDE D'EMMANUEL>

## Acces VPS (source : .claude/rules/git.md + testing.md)

- SSH principal : `ssh -i ~/.ssh/kerpta_deploy claude@kerpta.fr`
- Backup Tailscale (si fail2ban bloque kerpta.fr) : `ssh -i ~/.ssh/kerpta_deploy claude@100.118.236.48`
- User : `claude` (acces Docker uniquement, pas root). Chemin projet sur le VPS : `/opt/kerpta`
- Deploiement, rebuild SELECTIF selon les fichiers touches :
  - Backend (`backend/`) -> `ssh ... "cd /opt/kerpta && git pull origin beta && docker compose up -d --build api worker"`
  - Frontend (`frontend/`) -> `ssh ... "cd /opt/kerpta && git pull origin beta && docker compose up -d --build frontend"`
    (si le cache Docker est tenace : `docker compose build --no-cache frontend` puis `docker compose up -d frontend`)
  - `docker-compose.yml` ou `.env` -> rebuild complet
  - Ne pas relancer `litellm` sauf si sa config change
- Verification post-deploy :
  - Conteneurs : `docker ps --format 'table {{.Names}}\t{{.Status}}' | grep kerpta`
  - Migration Alembic : `docker exec kerpta-postgres psql -U postgres -d kerpta -c "SELECT version_num FROM alembic_version;"`
  - Conteneur en restart : `docker logs kerpta-api --tail 30`
- Conteneurs : `kerpta-postgres`, `kerpta-redis`, `kerpta-auth`, `kerpta-api`, `kerpta-worker`,
  `kerpta-frontend`, `kerpta-litellm`. DB : user `postgres`, base `kerpta`.
- Lancer les tests (jamais en local) :
  `ssh -i ~/.ssh/kerpta_deploy claude@kerpta.fr "cd /opt/kerpta && docker compose exec -T api pytest tests/ -v"`

## Suivi cote orchestrateur

- Apres `claude_run`, poller `dict_job_status(job_id, wait_s=50)` (2-3 appels suffisent en general).
- Lire la derniere ligne `result` (`is_error`). Rapporter a Emmanuel le compte rendu de
  l'usine (livre, verifie / non verifie, decisions prises, derogations, en attente de lui),
  l'etat git final, le deploiement, et le cout (`total_cost_usd`).
- Correctif / suite dans le meme contexte : `claude_resume(session_id, prompt=..., model="opus")`.

## Garde-fous

- CC ne code pas lui-meme : chaque sujet passe par le skill `usine` et sa chaine d'agents, la
  spec d'abord. Les barrieres de l'usine (taille, zone critique, deploiement) ne se contournent
  pas ; une derogation est signalee a Emmanuel.
- Pas de deploiement sans revue acceptee par `usine-relecteur` ; production seulement sur
  accord explicite d'Emmanuel.

- Un sujet = un worktree = une branche `feature/<slug>` = un merge `beta`. Jamais de travail
  direct sur `beta` dans le repo principal.
- Toujours finir avec git propre : worktree retire, branche feature supprimee, `beta` pushee.
- Opus par defaut ; pour un simple test de connectivite, preciser `sonnet` ou `haiku`.
- On oriente, on ne confine pas : `cwd` = repo Kerpta a chaque appel (le mode bypassPermissions
  garde un acces filesystem large, `cwd` sert a poser CC dans le bon projet).
