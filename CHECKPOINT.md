# Checkpoint - 2026-04-10

## Ce qui a ete fait
- Infrastructure complete : Docker Compose, VPS OVH, CI/CD GitHub Actions
- Auth OAuth (Google/Microsoft/Apple) via Supabase self-hosted
- Multi-tenant : 30+ tables SQLAlchemy, RLS PostgreSQL, isolation par organization_id
- Modules metier : devis, factures, commandes, achats, catalogue produits, clients
- Import IA : OCR PaddleOCR-VL via LiteLLM, mapping interactif lignes IA vers catalogue/devis
- UI : design system complet (formStyles.ts), dark mode, responsive
- Auto-deploy : hook Claude Code -> SSH VPS -> rebuild selectif

## Decisions prises
- OAuth uniquement (pas d'email/password) - simplifie la securite
- StorageAdapter par org au lieu de MinIO - plus flexible
- Factur-X EN 16931 obligatoire pour toutes les factures
- Styles centralises dans formStyles.ts - single source of truth
- PaddleOCR-VL via LiteLLM pour l'OCR IA (pas d'API externe payante)
- Import IA : tout interactif, pas de bouton Appliquer/Enregistrer

## Bugs/problemes en cours
- Quote IDs pas encore transmis au backend lors de la validation import avec lignes de devis
- Coverage tests encore faible (priorite a la feature)

---

# Checkpoint - 2026-04-10 (session 2 - documentation)

## Ce qui a ete fait dans cette session

### PCG-2026
- Table unique auto-referencee pcg_accounts : 836 comptes ANC, 5 niveaux
- 3 colonnes booleennes simplifie/normal/expert au lieu de tables separees
- Fichier complet : docs/Agent/PCG-2026 - Plan Comptable General.md
- Section ajoutee dans 02 - Base de Donnees.md avec index et CTE recursive

### Module IA (docs/Agent/17 - Intelligence Artificielle.md)
- Architecture : FastAPI -> LiteLLM proxy -> providers generiques (Ollama, vLLM, OpenAI, Anthropic, Mistral, Google, custom)
- 3 roles fonctionnels : VL (vision/OCR), Instruct (categorisation/chat), Thinking (analyse complexe)
- Config super-admin page unique avec 6 sections empilees (pas d'onglets)
- Aucun conteneur IA par defaut - ajout manuel par le super-admin
- Tables BDD : ai_providers, ai_models, ai_usage_logs, ai_categorization_history
- Colonnes ai_* ajoutees a platform_config
- module_ai_enabled ajoutee a organizations
- Mis a jour : 01 - Vision & Modules.md (menu + module), 02 - Base de Donnees.md (tables + index), 07 - Infrastructure & DevOps.md (Docker + architecture)
- Prompt : docs/Agent/PROMPT-CLAUDE-CODE-IA.md

### Module Commandes (refonte complete)
- Nouveau concept : commande = pivot central Devis -> Commande -> Facture
- 4 sources : quote_validation, quote_invoice (transparent), client_document, manual
- PAS de numerotation sequentielle - UUID seul identifiant technique
- Affichage : ref client en priorite + n. devis lies (les deux visibles quand disponibles)
- Relations N:N : order_quotes (devis<->commandes) + order_invoices (commandes<->factures)
- Tables orders, order_lines, order_quotes, order_invoices remplacent client_purchase_orders
- purchase_order retire des contract_types dans Contrats
- Mis a jour : 01 - Vision & Modules.md (Devis, Commandes, Factures, Contrats), 02 - Base de Donnees.md (tables + relations + index), 15 - Contrats & Situations.md
- Prompt : docs/Agent/PROMPT-CLAUDE-CODE-COMMANDES.md

### CLAUDE.md
- Mis a jour : domaine metier (chaine Devis->Commande->Facture, modules ai/orders), docs (prompts)

## Fichiers .md modifies dans cette session
- docs/Agent/01 - Vision & Modules.md (menu admin, module IA, commandes, contrats, devis, factures)
- docs/Agent/02 - Base de Donnees.md (tables IA + tables commandes + platform_config + index)
- docs/Agent/07 - Infrastructure & DevOps.md (Docker IA, architecture, phases infra)
- docs/Agent/15 - Contrats & Situations.md (relations commandes, retrait purchase_order)
- docs/Agent/17 - Intelligence Artificielle.md (page unique 6 sections, reecrit workflow super-admin)
- docs/Agent/PROMPT-CLAUDE-CODE-IA.md (cree)
- docs/Agent/PROMPT-CLAUDE-CODE-COMMANDES.md (cree)
- CLAUDE.md (domaine metier + docs)
- CHECKPOINT.md (ce fichier)

## Prochaines etapes
- Implementer le module Commandes (migration Alembic + modeles + service + API + frontend) - utiliser PROMPT-CLAUDE-CODE-COMMANDES.md
- Implementer le module IA (migration + services + API admin + frontend admin) - utiliser PROMPT-CLAUDE-CODE-IA.md
- Module comptabilite (PCG, FEC, bilan)
- Module paie (cotisations auto-entrepreneur)
- Signature electronique (DocuSeal)
- Tests : atteindre 80% de coverage sur les services
- Corriger le bug : Quote IDs pas transmis au backend lors de la validation import

---

# Checkpoint - 2026-04-10 (session 3 - auto-save + memoire partagee)

## Ce qui a ete fait
- Import IA : suppression boutons Appliquer/Enregistrer, tout est auto-save reactif
  - LineMapper : auto-propagation des lignes mappees via useEffect (debounce 150ms)
  - ImportsPage : auto-save debounce 800ms a chaque modification de champ ou ligne
- BTN_CLOSE uniformise dans OrdersPage, InvoicesPage, QuotesPage (formStyles.ts)
- Colonne date/heure imports : retour a la ligne pour lisibilite
- Memoire partagee Claude Code/Cowork :
  - CLAUDE.md projet (106 lignes, fusion AGENT.md + memoire)
  - ~/.claude/CLAUDE.md (preferences globales)
  - .claude/rules/ (testing, git, architecture)
  - MCP Memory (~/.claude-memory/memory.json partage)
  - Commandes /checkpoint et /cp
  - CHECKPOINT.md template
- Auto-deploy SSH configure (hook PostToolUse git push -> ssh claude@kerpta.fr -> rebuild selectif)

## Decisions prises
- Tout interactif : pas de bouton Appliquer ni Enregistrer dans l'editeur d'import IA
- Memoire MCP partagee entre Claude Code et Cowork via fichier commun
- Cle SSH dediee sans passphrase pour auto-deploy (claude@kerpta.fr)

## Prochaines etapes
- Tester de bout en bout le lien quote_ids lors de la validation import
- Implementer module Commandes (PROMPT-CLAUDE-CODE-COMMANDES.md)
- Implementer module IA (PROMPT-CLAUDE-CODE-IA.md)
- Tests : atteindre 80% de coverage sur les services

## Bugs/problemes en cours
- Quote IDs : code frontend envoie les quote_ids, mais pas encore teste end-to-end

---

# Checkpoint - 2026-04-10 (session 4 - refonte architecture execution)

## Decision architecturale majeure

Refonte complete de la chaine documentaire Devis → Facture. Les commandes, bons de livraison, attachements et situations d'avancement sont unifies dans un seul concept : **documents d'execution**.

### Probleme identifie
- Les commandes (orders), situations et attachements (type de devis) vivaient dans 3 endroits distincts avec 3 logiques de facturation differentes
- Les "attachements" etaient un type de devis, alors que c'est un document d'execution terrain
- Pas de notion de bon de livraison (BL)
- Pas de liens entre documents du meme niveau (commande <-> BL)

### Architecture adoptee : 3 niveaux
1. **Engagement** : devis, BPU, contrats, avenants (inchange)
2. **Execution** : table unifiee `execution_documents` avec 4 types (order, delivery, work_report, progress)
3. **Facturation** : factures, avoirs (inchange)

### Principes cles
- Les 4 types de documents d'execution sont des **pairs** (pas de hierarchie parent-enfant)
- Liens horizontaux via table `execution_links` (fulfills / consolidates)
- Liens verticaux : source_quote_id, contract_id, invoice_id
- Un seul mecanisme de facturation pour tous les types
- Pre-remplissage intelligent "Creer depuis..." (quantites restantes, % precedents)
- Facturation avec regroupement optionnel (global / par avenant / par lot)
- Types activables par organisation via `enabled_exec_types` JSONB
- Referentiel de lignes du contrat = devis initial + avenants

### Tables a creer
- `execution_documents` (remplace orders + situations)
- `execution_lines` (remplace order_lines + situation_lines)
- `execution_links` (nouveau — liens entre pairs)

### Tables a supprimer
- `orders`, `order_lines`, `order_types`
- `order_quotes`, `order_invoices` (tables de jonction)
- `situations`, `situation_lines`

### Modifications
- `quotes` : retrait du type `attachement` des document_type
- `invoices` : `situation_id` remplace par `execution_document_id`
- `organizations` : ajout `enabled_exec_types` JSONB

## Fichiers crees/modifies
- docs/Agent/18 - Documents d'Execution.md (CREE — spec complete)
- docs/Humain/18 - Documents d'Execution.md (CREE — guide utilisateur)
- docs/Agent/01 - Vision & Modules.md (menu Vente, section devis, section commandes)
- docs/Agent/15 - Contrats & Situations.md (redirection vers spec 18, mise a jour relations)
- CLAUDE.md (domaine metier, docs)
- docs/Agent/PROMPT-CLAUDE-CODE-EXECUTIONS.md (CREE — prompt implementation)
- CHECKPOINT.md (ce fichier)

## Prochaines etapes
- ~~Implementer la refonte (PROMPT-CLAUDE-CODE-EXECUTIONS.md)~~ FAIT (session 5)
- ~~Migration Alembic : supprimer anciennes tables, creer nouvelles~~ FAIT (session 5)
- ~~Adapter le frontend : page Suivi unifiee~~ FAIT (session 5)
- Implementer module IA (PROMPT-CLAUDE-CODE-IA.md)
- Tests : coverage 80% sur les services

## Bugs/problemes en cours
- Quote IDs : code frontend envoie les quote_ids, mais pas encore teste end-to-end

---

# Checkpoint - 2026-04-11 (session 5 - refonte execution_documents + optimisation Claude)

## Ce qui a ete fait

### Refonte complete documents d'execution (7 etapes)
1. **Migration Alembic 0030** : supprime 7 tables (orders, order_lines, order_types, order_quotes, order_invoices, situations, situation_lines), cree 3 tables (execution_documents, execution_lines, execution_links). Modifie invoices (execution_document_id) et organizations (enabled_exec_types)
2. **Modeles SQLAlchemy** : ExecutionDocument, ExecutionLine, ExecutionLink. Mise a jour Invoice, Contract, Organization
3. **Schemas Pydantic** : 8 input + 6 output
4. **Service metier executions.py** (780 lignes) : numerotation par type (BC/BL/AT/SA), calculs Decimal, CRUD complet, pre-remplissage depuis devis/execution/contrat, facturation modes global/by_origin, liens horizontaux, chaine documentaire
5. **Routes API** : 16 endpoints sous /api/v1/executions
6. **Frontend ExecutionsPage.tsx** : liste filtrable par type/statut, overlay detail + creation, responsive
7. **Tests** : 17 tests unitaires calculs financiers
8. **Nettoyage** : 7 anciens fichiers supprimes

### Optimisation instructions Claude
- ~/.claude/CLAUDE.md : role lead dev/chef de projet, Emmanuel = client
- CLAUDE.md projet : posture, checklist avant de coder
- .claude/rules/ : architecture, git (deploy VPS), testing (VPS only), agents.md (NOUVEAU)

### Deploy VPS confirme
- SSH : user `claude`, cle `~/.ssh/kerpta_deploy`, priorite kerpta.fr, backup Tailscale 100.118.236.48
- Migration 0030 appliquee, API et worker Up

## Problemes rencontres et resolus
1. **FK situation_id** bloquait le DROP TABLE situations -> dropper la FK en premier
2. **Etat partiel migration** -> rendre idempotente avec IF EXISTS + CASCADE
3. **SSH fail2ban** -> utiliser IP Tailscale en backup
4. **User SSH** = `claude` (pas deploy/kerpta/debian)

## Prochaines etapes
- Adapter QuotesPage (retirer type attachement, bouton "Accepter" propose les types execution)
- Adapter ContractsPage (onglet "Suivi" avec execution_documents du contrat)
- Adapter InvoicesPage (afficher type + numero execution source)
- Rebuild frontend sur VPS pour tester la page Suivi
- Implementer module IA (PROMPT-CLAUDE-CODE-IA.md)
- Tests : atteindre 80% coverage
- Bug quote_ids toujours pas teste end-to-end

---

# Checkpoint - 2026-04-13 (session 6 - site vitrine beta + fix TS)

## Ce qui a ete fait

### Site vitrine - mode beta
- Bandeau "Application en cours de developpement - beta privee" ajoute dans LandingHero (icone Construction, style amber)
- Badge "Beta" ajoute dans LandingNav
- Texte explicatif sous le sous-titre : "Kerpta est en cours de developpement. L'inscription sera bientot disponible."
- CTA principal change de "Commencer" vers "Voir sur GitHub"
- Lien "Tarifs" retire de la navbar (pas pertinent en phase beta)

### Fix erreurs TypeScript dans ExecutionsPage.tsx
- Imports inutilises supprimes (useEffect, useCallback, orgPatch)
- Constante TYPE_PREFIXES et state createType inutilises supprimes
- Retours useQuery types correctement (liste + detail)
- Prop icon ajoutee a PageLayout (obligatoire depuis la refonte)
- Type string | null corrige pour ClientCombobox

## Problemes rencontres et resolus
1. **Build frontend cassait** - les erreurs TS dans ExecutionsPage existaient deja mais empechaient le build Docker. Corrigees pour debloquer le deploy.
2. **Cache Docker** - apres le push, `docker compose up -d --build frontend` utilisait le cache. Resolution : `docker compose build --no-cache frontend` pour forcer le rebuild.

## Fichiers modifies
- frontend/src/components/landing/LandingHero.tsx (bandeau beta + texte + CTA)
- frontend/src/components/landing/LandingNav.tsx (badge beta, retrait lien tarifs)
- frontend/src/pages/app/ExecutionsPage.tsx (fix erreurs TS)

## Prochaines etapes
- Adapter QuotesPage (retirer type attachement, bouton "Accepter" propose les types execution)
- Adapter ContractsPage (onglet "Suivi" avec execution_documents du contrat)
- Adapter InvoicesPage (afficher type + numero execution source)
- Implementer module IA (PROMPT-CLAUDE-CODE-IA.md)
- Tests : atteindre 80% coverage
- Bug quote_ids toujours pas teste end-to-end

---

# Checkpoint - 2026-12-09 (reprise + etape 0 refonte UI)

Reprise apres arret du projet depuis le 2026-04-13.

## Decision
L'application n'est pas en service : le frontend est **reecrit a neuf** (pas retouche page par page).
Feuille de route et regles : `docs/Agent/19 - Refonte UI.md`. Ce run = etape 0 (assainir), aucun changement visuel.

## Fait
### Depot
- `docs/00 - AGENT.md` : modification accidentelle annulee
- `.DS_Store` racine et `docs/.obsidian/workspace.json` sortis du suivi git, ajoutes au `.gitignore` (avec `.claude/settings.local.json`)
- Spec obsolete `PROMPT-CLAUDE-CODE-COMMANDES.md` supprimee
- Spec 19 et skill `.claude/skills/cc-run/SKILL.md` committes
- Doublons de docs supposes (accents NFD/NFC) : aucun doublon reel, un seul fichier sur disque par nom, identique au fichier suivi (git `core.precomposeunicode=true`). Rien supprime.

### Code (worktree feature/ui-step0, fusionne sur beta)
- `frontend/src/pages/app/OrdersPage.tsx` supprime (code mort, remplace par ExecutionsPage)
- `InvoiceSettingsPage.tsx` : section "Types de commande" retiree (route `/orders/types` absente du backend depuis la migration 0030), import `SELECT` devenu inutile retire
- `frontend/package-lock.json` ajoute (`npm install --package-lock-only --ignore-scripts`, sans node_modules)

### VPS
- Etat trouve : **tous les conteneurs Kerpta arretes depuis le 2026-10-10** (Exited 0, restart policy `no`), kerpta.fr repond 502 (nginx hote). Disque 59 % (32 Go libres).
- `/opt/kerpta` a jour sur beta (92b7268). Build image frontend OK (`docker compose build frontend`, inclut `tsc -b`).
- Stack NON redemarree : `up -d frontend` demarre en cascade api/postgres/redis/auth (depends_on). Decision a prendre par Emmanuel.

## Points ouverts
- Redemarrer la stack Kerpta sur le VPS (validation humaine requise)
- Version Alembic non lue (postgres arrete)
- Fichier vide non suivi `/opt/kerpta/provider_token` (mars 2026) a examiner/supprimer
- `npm audit` : 7 vulnerabilites (esbuild <=0.24.2, zod <4.6.6, tinypool, @vitest/mocker) - a traiter a l'etape 1 (montee de stack)

## Prochaines etapes (spec 19)
1. Stack : Tailwind v4, shadcn (Radix), motion, Inter, tokens
2. Kit de blocs + `lib/status.ts` + `lib/money.ts` (tests) + page `/kit`
3. Pilote : nouvelle coque + ecran Devis (arret pour validation visuelle)
4. Ventes : Factures, Suivi, Contrats, Clients, Catalogue, Import IA
5. Reglages
6. Entree et vitrine
7. Cloture : suppression de formStyles.ts et de l'ancien code, mise a jour CLAUDE.md / rules / spec 03

---

# Checkpoint - 2026-12-09 (etape 1 refonte UI : stack)

Spec : `docs/Agent/19 - Refonte UI.md`, etape 1. Aucune reecriture d'ecran.

## Fait (worktree feature/ui-step1, fusionne sur beta)
- **Tailwind 3.4.19 -> 4.3.5** : `@tailwindcss/vite` dans vite.config.ts ; supprimes : tailwind.config.js, postcss.config.js, autoprefixer, postcss (direct). `index.css` : `@import "tailwindcss"`, `@custom-variant dark (&:where(.dark, .dark *))` (themeStore inchange), `@theme` (kerpta-50..950 + kerpta-500 ajoute = #ff9900, `--font-sans` Inter, `--font-sarpanch`).
- **Renommages v4** (guide officiel, appliques par script sur les litteraux de chaine, relus mot par mot) : `rounded` -> `rounded-sm` x89, `rounded-t` -> `rounded-t-sm` x1, `outline-none` -> `outline-hidden` x62, `shadow-sm` -> `shadow-xs` x10, `shadow` -> `shadow-sm` x3, `flex-shrink-0` -> `shrink-0` x14, `bg-gradient-to-*` -> `bg-linear-to-*` x6, important prefixe -> suffixe x10 (`!z-[60]` -> `z-[60]!`...). Aucun `ring` nu, `*-opacity-*`, `flex-grow`, `[--var]` trouve. Compat v3 gardees : curseur pointeur des boutons, couleur de placeholder, bordure par defaut (via `border-border`).
- **shadcn** : `components.json` (style `radix-nova`, Tailwind v4, alias `@/components`, `@/components/ui`, `@/lib/utils`, `@/lib`, `@/hooks`, registre `@fluid`), `src/lib/utils.ts` (`cn` = clsx + tailwind-merge), variables shadcn clair/sombre, `tw-animate-css` 1.4.0.
- **Tons** : `neutral`, `info`, `success`, `warning`, `danger` + `brand`, en `--{ton}-bg/-fg/-border` -> classes `bg-success-bg`, `text-success-fg`, `border-success-border`.
- **motion** 15.0.2, racine sous `MotionConfig reducedMotion="user"` (main.tsx).
- **Inter** v4.1 variable (wght + opsz) auto-hebergee : `public/fonts/InterVariable.woff2`, `InterVariable-Italic.woff2`, `Inter-LICENSE.txt` (OFL), preload dans index.html.
- **Pont formStyles.ts** : memes 23 exports, zero `gray-`, zero hex ; DatePicker sur les variables.
- **Verrou** regenere (`--package-lock-only --ignore-scripts`, sans node_modules).
- CLAUDE.md : tableau Stack + section Architecture frontend.

## Tokens et contrastes (WCAG, calcules)
| Paire | Clair | Sombre |
|---|---|---|
| primary-foreground #461a00 / primary #ff9900 | 6.97 | 6.97 |
| foreground / background | 16.98 | 19.27 |
| foreground / card | 17.74 | 14.05 |
| muted-foreground / background, card, muted | 5.13 / 5.36 / 4.87 | 9.22 / 6.72 / 4.72 |
| ring / card (non-texte, >= 3) | 3.39 | 6.86 |
| destructive / card | 4.83 | 5.31 |
| neutral fg/bg, fg/card | 9.37 / 10.31 | 9.96 / 9.96 |
| info | 6.16 / 6.70 | 8.15 / 8.14 |
| success | 4.79 / 5.02 | 10.62 / 10.45 |
| warning | 4.84 / 5.02 | 10.39 / 10.18 |
| danger | 5.91 / 6.47 | 8.51 / 7.73 |
| brand | 4.99 / 5.27 | 9.34 / 9.20 |

Neutres = gamme gray v3 (continuite avec les pages actuelles). Texte orange sur fond clair : `brand-fg` #ad5200 (l'orange #ff9900 sur blanc ne fait que 2.14).

## Verification
- Build Docker frontend (tsc -b + vite build) vert sur le VPS, clone jetable puis `/opt/kerpta` apres fusion. Stack NON demarree.
- Rendu visuel non verifie (stack arretee).

## Points ouverts / questions
- Paquets `cn` et `shadcn` (CSS `shadcn/tailwind.css`) : les composants shadcn radix-nova actuels importent `cn` directement ; hors liste de la spec 19 -> accord requis avant l'etape 2. Sinon : tailwind-merge 2 -> 3 (montee majeure, compatible Tailwind v4).
- Vulnerabilites restantes (7) : toutes demandent une montee majeure (vitest 2 -> 5, zod 3 -> 4). Outillage de test uniquement pour vitest ; zod est embarque dans le bundle.
- Redemarrage de la stack VPS (accord Emmanuel).

## Incident pendant l'etape 1 (2026-12-09 ~15:58 UTC)
- Le hook local `.claude/settings.local.json` (PostToolUse sur `git push`) lance `docker compose up -d --build <services>` sur le VPS. Le push de la fusion sur beta l'a declenche : `up -d --build frontend` a cree frontend et api et demarre redis et postgres en cascade (depends_on).
- **Postgres ne demarre pas** : l'image postgres 18 refuse le volume (`/var/lib/postgresql/18/docker` present, mise en page 18+ attendue : un seul montage sur `/var/lib/postgresql`). L'entrypoint sort avant de toucher aux donnees ; boucle de redemarrage (`unless-stopped`).
- Correctif applique : `docker stop kerpta-postgres kerpta-redis`. Etat final : aucun conteneur Kerpta en marche (frontend et api a l'etat Created). Donnees non modifiees.
- A decider : desactiver ou conditionner ce hook tant que la stack est arretee ; corriger le montage du volume postgres (docker-compose.yml) avant toute relance.

---

# Checkpoint - 2026-12-09 (relance de la stack VPS, correctif postgres)

Accord d'Emmanuel : "Oui relance tout".

## Cause exacte de l'incident postgres
- `docker/postgres/Dockerfile` construisait depuis le tag flottant `postgres:alpine`. En mars 2026, ce tag etait PostgreSQL 18 (PGDATA `/var/lib/postgresql/18/docker`, VOLUME de l'image sur `/var/lib/postgresql`).
- Le compose montait le volume nomme `kerpta_postgres_data` sur `/var/lib/postgresql/data` : **ce volume est toujours reste vide**. Les vraies donnees (119 Mo) vivaient dans un **volume anonyme** `f002720f7bde...` cree par la directive VOLUME de l'image, conserve par compose a chaque recreation du conteneur.
- Le 2026-12-09, le hook d'auto-deploiement a reconstruit l'image : `postgres:alpine` = PostgreSQL 19 (PGDATA `19/docker`), qui refuse les donnees 18 trouvees dans le volume anonyme.
- Fragilite cachee depuis mars : un `docker compose down` suivi d'un `docker volume prune` aurait detruit toutes les donnees.

## Correctif (commit 933e66e, fusion 5183f45)
- `FROM postgres:18.7-alpine` (majeure epinglee ; la mineure exacte de mars, 18.2 ou 18.3, n'est pas inscrite dans les donnees ; le format disque est identique pour toutes les mineures 18).
- `postgres_data` monte sur `/var/lib/postgresql` (disposition officielle 18+).
- Donnees copiees octet pour octet (`cp -a`, verifie par `diff -r`) du volume anonyme vers `kerpta_postgres_data` (qui etait vide). Le volume anonyme est **laisse intact** comme seconde copie.
- Demarrage : "Database directory appears to contain a database; Skipping initialization", "database system was shut down at 2026-10-10 10:45:50 UTC" (arret propre).

## Sauvegardes (VPS, dossier ignore par git, droits 600)
- `/opt/kerpta/backups/pgdata-anon-20261209-162207.tar.gz` (22,98 Mo, 2381 entrees, sha256 6243f184...) : volume anonyme complet.
- `/opt/kerpta/backups/pgdata-named-20261209-162207.tar.gz` (86 octets) : volume nomme avant copie (vide).
- Volume anonyme `f002720f7bdec2de21689c05188195e65b0e9e84f89586ce89ca34909cd01847` : NE PAS SUPPRIMER tant que la nouvelle disposition n'est pas validee. Ne jamais lancer `docker volume prune`.

## Retour arriere
1. `cd /opt/kerpta && docker compose stop api worker frontend supabase-auth postgres`
2. Code : `git revert -m 1 5183f45` sur beta (machine locale), push, puis `git pull origin beta` sur le VPS. Attention : le revert remet le tag flottant ; garder au minimum `FROM postgres:18.7-alpine`.
3. Donnees, au choix :
   - remonter le volume anonyme d'origine : dans le service postgres, `- pgdata_orig:/var/lib/postgresql` et en volumes `pgdata_orig: { external: true, name: f002720f7bdec2de21689c05188195e65b0e9e84f89586ce89ca34909cd01847 }` ;
   - ou restaurer l'archive dans un NOUVEAU volume : `docker volume create kerpta_pg_restore && docker run --rm -v kerpta_pg_restore:/v -v /opt/kerpta/backups:/b alpine tar xzpf /b/pgdata-anon-20261209-162207.tar.gz -C /v`, puis le monter sur `/var/lib/postgresql`.
4. `docker compose up -d --no-deps postgres`, verifier `alembic_version`, puis le reste.

## Etat apres relance
- postgres (healthy), redis (healthy), auth, api, frontend : Up, 0 redemarrage. litellm non demarre (absent de la stack avant l'arret).
- Base : alembic `0030` (= tete du code, aucune migration appliquee au demarrage de l'api ; GoTrue : "Migrations already up to date"), 59 tables public, 16 tables auth, organizations 1, users 1, quotes 7, invoices 7, clients 3. Bases : kerpta, litellm, postgres.
- https://kerpta.fr : 200, index du build de l'etape 1 (preload InterVariable.woff2, CSS index-Dosbgbcn.css avec tokens), `/health` api : 200 `{"status":"ok"}`.
- Captures (accueil public) : desktop clair, desktop sombre, mobile 390 px : Inter chargee, orange en accent, rendu sombre coherent.
- **worker ARRETE** : l'image reconstruite embarque kombu 5.7.0 (non epingle) qui exige redis-py >= 6.1, alors que `requirements.txt` epingle `redis==5.2.0` -> `VersionMismatch` au demarrage. L'api (image du 2026-12-09) a les memes versions : l'envoi de taches Celery echouera tant que ce n'est pas corrige. Correctif hors perimetre (backend) : decision Emmanuel.

## Hook local
- Hook PostToolUse "git push -> docker compose up -d --build" retire de `.claude/settings.local.json` (seules les permissions restent).
- Sauvegarde : `.claude/settings.local.json.bak-20261209-162239`, ignoree par git (motif ajoute au .gitignore).

## Points ouverts
- Worker / kombu (voir ci-dessus).
- `docker/redis` : `FROM redis:alpine` flottant, meme risque que postgres -> epingler.
- L'api tourne avec uvicorn `--reload` et `KERPTA_DEV_RESET_CONTENT=true` (reinitialise `platform_content` a chaque demarrage) : configuration de dev sur le VPS.
- Volume anonyme a supprimer plus tard, apres validation (action de niveau 4).

---

# Checkpoint - 2026-12-09 (worker Celery remis en marche)

## Cause
- `kerpta-worker` arrete depuis la relance : la reconstruction avait installe kombu 5.7.0 (non epingle), dont le transport redis exige redis-py >= 6.1 (`VersionMismatch`), alors que `requirements.txt` epingle `redis==5.2.0`.

## Correctif (branche fix/worker-deps, fusion 17a2f7b)
- `backend/requirements.txt` : `kombu==5.6.2` (derniere version dont l'extra redis accepte 5.2.0 : `>=4.5.2,<6.5`, et compatible celery 5.4.0 : `kombu<6.0`), `amqp==5.4.2`, `billiard==4.3.2`, `vine==5.1.0` (versions deja installees, conformes aux contraintes de celery 5.4.0 et kombu 5.6.2). Contraintes lues sur PyPI.
- `docker/redis/Dockerfile` : `FROM redis:8.12-alpine` (version en service : Redis 8.12.2). Image redis non reconstruite (meme version), le conteneur n'a pas ete touche.
- Nota : kombu 5.6 n'est pas la paire "officielle" de celery 5.4 (celery 5.5 bornait kombu < 5.6, celery 5.6 exige kombu >= 5.6). Les contraintes declarees sont respectees et le worker demarre ; si un probleme apparait, repli sur `kombu==5.5.4`.

## Etat apres deploiement (`docker compose up -d --build api worker`)
- Tous les conteneurs Up, 0 redemarrage (api, worker). Worker : "Connected to redis://redis:6379/0", "celery@... ready", taches `extract_document_task` et `generate_recurring_invoices` enregistrees.
- `/health` api : 200. Alembic : `0030`.

## Points ouverts
- Avertissement Celery `broker_connection_retry_on_startup` (sans effet en 5.4, a regler avant Celery 6).
- Fichier non suivi `provider_token` dans `/opt/kerpta` sur le VPS (preexistant, non touche, a examiner : possible secret).

---

# Checkpoint - 2026-12-09 (etape 2 refonte UI : kit de blocs + /kit)

Spec : `docs/Agent/19 - Refonte UI.md`, etape 2 (cochee). Branche `feature/ui-step2`. Aucune page metier reecrite.

## Dependances (package.json, verrou regenere sans node_modules)
- Montees : `tailwind-merge` 2.6 -> 3.7 (cn etendu aux roles typographiques @fluid), `vitest` 2.1 -> 5.1, `zod` 3.25 -> 4.6, `@hookform/resolvers` 3.9 -> 7.0, `react-hook-form` plancher 7.55.
- Ajouts : `@radix-ui/react-{checkbox,dialog,dropdown-menu,popover,scroll-area,select,slot,switch,tabs,tooltip}`, `@base-ui/react` 1.9 (input-group), `@daypicker/react` 10.0 (calendar), `@tanstack/react-table` 8.21 (data-table), `sonner` 2.0. Pas de paquet `shadcn` ni `cn` (import du skeleton reecrit vers `@/lib/utils`).

## Composants installes (registre par URL, saveur Radix, non modifies)
- @fluid (src/components/ui) : badge, banner, button, calendar, card, checkbox, combobox, command-menu, context-menu, data-table, date-picker(-core), dialog, dropdown(-search, -sub), field, fluid-hover-highlight, input, input-group, menu-item, scroll-area, select, sidebar(-core, -menu), switch, table, tabs, textarea, tooltip ; libs : springs, font-weight, size-context, type-scale, shape-context, icon-context, key-cap, omit, popup, elevated, surface-context, surface-classes ; hooks : use-fluid-hover, use-keyboard-nav-gate, use-merge-split, use-touch-primary ; bloc `sidebar-app` (src/components/sidebar-app, pour l'etape 3) ; CSS tokens, surfaces, typography, reveal fusionnes dans index.css.
- shadcn standard : skeleton seulement. Textarea, calendar, label (FieldLabel) existent chez @fluid ; popover = Radix direct dans les filtres ; toast = sonner habille aux tokens ; separator inutile (bordures).

## Blocs (src/components/blocks, index.ts)
Button + IconButton (Button.tsx), Page, Section, DataList (+ filters.tsx), Overlay + ConfirmDialog (Overlay.tsx), Field + FieldGrid, controles (controls.tsx : TextInput, NumberInput, MoneyInput, DateInput, SelectInput, ComboboxInput, TextareaInput, SwitchInput), LineEditor, Totals, StatusBadge + ToneBadge, Money + DateText (Money.tsx), SettingsList, EmptyState + ErrorState + Skeleton (States.tsx), Toaster + toast (Toast.tsx), Tabs ; tokens.ts (tons -> classes, graisses @fluid).

## lib
- `lib/status.ts` : registre statut -> libelle + ton (devis, facture, execution, contrat, import), libelles accentues.
- `lib/money.ts` : calcLineHT, calcLineVAT, calcLineTTC, unitPriceFromTTC, calcTotals (avec vatByRate), formatEuro / formatAmount / formatRate.
- **Ecart Devis / Factures** : la TVA ligne est ecrite `round(ht * (taux/100) * 100)/100` en devis et `round(ht * taux / 100 * 100)/100` en factures ; un centime d'ecart sur certains demi-centimes (89,00 HT a 5,5 % : 4,90 devis, 4,89 facture ; 0,35 HT a 10 % : 0,03 devis, 0,04 facture). Garde derriere `vatFormula: 'quote' | 'invoice'`. Aucune des deux n'est un ROUND_HALF_UP exact (le backend fait foi). Autres heritages conserves : remise globale fixe sans effet sur la TVA ; remise ligne de 100 % + saisie TTC -> prix "Infinity". HT et prix depuis TTC : identiques dans les deux pages.

## Tests
- `src/lib/money.test.ts` (32 tests) et `src/lib/status.test.ts` (10 tests) : 42 verts (vitest 5.1.2, node 22, VPS). `npm run test` execute dans l'etape builder du Dockerfile (environ 8 s).

## Theme (gris neutres shadcn) : contrastes recalcules
| Paire | Clair | Sombre |
|---|---|---|
| foreground / background, card | 18.97 / 19.80 | 18.97 / 17.18 |
| muted-foreground / background, card | 4.54 / 4.74 | 7.85 / 7.11 |
| muted-foreground / muted | **4.35 (sous AA)** | 6.00 |
| primary-foreground / primary | 6.97 | 6.97 |
| neutral fg / bg | 9.51 | 10.21 |
| info, success, warning, danger, brand (fg / bg) | 6.16, 4.79, 4.84, 5.91, 4.99 | 8.15, 10.62, 10.39, 8.51, 9.34 |
| ring / card (non-texte) | 3.39 | 8.37 |
- Regression par rapport a l'etape 1 (4.87) : #737373 standard sur fond muted. Les blocs n'ecrivent pas de texte secondaire sur `bg-muted`.

## /kit
- Route publique `/kit` (router.tsx, lazy), hors navigation, aucune API. Chaque bloc dans ses etats (normal, desactive, chargement, vide, erreur), bascule clair / sombre, faux ecran Devis (DataList filtrable / triable / selectionnable / pagine + Overlay plein ecran + LineEditor + Totals + overlay empile + confirmation). `/kit?devis=1` ouvre directement DV-2026-0003.
- Audit impeccable : 16/20 (detail : `.impeccable/audit/`, non versionne). Corrige : cartes imbriquees, focus initial des overlays, accent orange, virgule decimale. Laisse : bordure des cases a cocher @fluid tres claire (P2), squelettes peu contrastes (P3), annee absente des dates de l'annee courante (P3), suffixes non attenues en desactive (P3).
- Grep blocks + KitPage* : 0 `gray-`, 0 hex, 0 `text-[`.
- PRODUCT.md cree (skill impeccable), redige sans entretien a partir des specs 01 et 19, points inferes marques.

## Points ouverts
- Arbitrer l'ecart de TVA Devis / Factures (et l'arrondi ROUND_HALF_UP cote front) avant l'etape 4.
- muted-foreground sur fond muted a 4.35 : accepter ou foncer d'un cran (#6b6b6b, hors palette standard).

# Checkpoint - 2026-12-09 (etape 3 refonte UI : coque + ecran Devis, ARRET pour validation)

Spec : `docs/Agent/19 - Refonte UI.md` etape 3 (livree, en attente de validation visuelle d'Emmanuel ; ecarts en section 7). Inventaire de non-regression : `docs/Agent/19a - Inventaire fonctionnel Devis et coque.md` (90 points : 78 a l'identique, 12 avec ecart assume, 0 en suspens). Branche `feature/ui-step3`, fusionnee dans `beta`, deployee. Ne pas commencer l'etape 4 avant validation.

## Livre
- Coque : `components/app/AppShell.tsx` (session, organisations, modules) + `components/app/shell/` (AppFrame, Sidebar sur le bloc @fluid sidebar-app, OrgSwitcher, Logo, nav.ts = regles de visibilite, routes.tsx = routage par chemin). Variante `sidebar` a plat, tiroir sous 1024 px, repliable en desktop (bouton ou touche `[`). `PageLayout` inchange : les 13 autres pages s'affichent dans la nouvelle coque.
- Ecran Devis : `pages/app/QuotesPage.tsx` (151 lignes, aucune className) + `components/app/quotes/` (QuoteOverlay, en-tete, options, pied, confirmation accepter / facturer, colonnes, etat du formulaire) + `components/app/AttachmentsSection.tsx`, `components/app/ImportOverlay.tsx`.
- Donnees : `hooks/useQuotes.ts`, `useBilling.ts`, `useClients.ts`, `useProducts.ts`, `useAttachments.ts`, `useImports.ts`, `useOrgScope.ts` (organisation active dans chaque cle de cache). Acces API par `lib/apiContext.tsx` (orgApi par defaut). Logique pure testee : `lib/quotes.ts`, `lib/documentLines.ts`.
- Apercu public : `/kit?ecran=devis` = vraie coque + vraie page sur l'adaptateur factice `pages/kit/previewApi.ts` (memoire, aucun appel reseau, QueryClient isole). Refuse de s'afficher hors de `/kit` ; aucune route /app n'importe l'adaptateur. Les anciens panneaux (fiche client, creation client, fiche article) y sont desactives.
- Kit enrichi : ConfirmDialog avec champs, FileDrop / FileButton, LegacyLayer (temporaire), Totals (Total HT avant remise + montant), DateText `datetime`, DateInput sans croix par defaut, Section a plat dans un Overlay, LineEditor en table-fixed, panneau de filtres mobile resynchronise, `calcTotals().discountAmount`.
- Supprimes (orphelins verifies par grep) : `AppSidebar.tsx`, ancienne `QuotesPage.tsx` (remplacee en place), `sidebar-app/app-sidebar.tsx`, `nav-data.ts`, `search-field.tsx`. Conserves car encore importes par d'autres pages : ClientCombobox, ProductAutocomplete, UnitCombobox, DatePicker, ColumnFilter, MobileFilterPanel, AttachmentsList, AttachDocumentButton, ImportDocumentModal, ClientPanel, ModalOverlay, PageLayout, BillingProfileModal.

## Volumes (lignes)
- Ancienne QuotesPage 1421 -> page 151 + `components/app/quotes/` 698 = 849 (aucun fichier > 300).
- AppShell 196 + AppSidebar 562 = 758 -> AppShell 88 + `shell/` 608 = 696.

## Verification
- Build Docker frontend vert sur le VPS ; vitest : 76 tests (42 + 34 nouveaux : lib/quotes 19 - parametres de filtre et de pagination, charges utiles, chargement du formulaire ; lib/documentLines 5 - colonnes ; shell/nav 8 - visibilite du menu ; lib/money 2 - montant de remise).
- `curl -sI` 200 sur `/`, `/login`, `/kit`, `/kit?ecran=devis` ; aucun conteneur en restart.
- Grep page + coque + quotes + kit : 0 `gray-`, 0 hex, 0 `text-[`, 0 import de formStyles.
- Clavier verifie sur l'apercu : ligne focusable + Entree ouvre l'overlay, focus dans le corps, Tab saute les champs desactives, Echap ferme l'overlay le plus haut.
- Audit impeccable : 16/20 (a11y 3, perf 3, theming 4, responsive 3, integrite 3). Corrige : cartes imbriquees, colonnes de l'editeur de lignes (actions hors champ, unite qui debordait), pied mobile sur 3 rangees, logo absent barre repliee, croix d'effacement sur la date d'emission. Faux positif : contraste du « PTA » orange (logotype, exempte WCAG 1.4.3).
- Captures : `.captures/step3/` (01 liste clair, 02 liste sombre, 03 liste mobile 390, 04 overlay desktop, 05 overlay mobile, 06 barre repliee, 07 menu mobile ; 04a / 05a = avant correctifs). Pas de capture de l'ancienne page : elle appelle l'API directement et ne peut pas tourner sans session.

## Non verifie (a tester par Emmanuel une fois connecte)
- Ecran reel connecte : chargement des vrais devis, filtres serveur, enregistrement, envoi, PDF, accepter, facturer (redirection Factures), dupliquer, archivage et PDF groupes, pieces jointes, import IA, fiche client / article (anciens panneaux dans LegacyLayer), changement d'organisation, menus selon role et modules.

## Points ouverts
- Arbitrages deja listes (TVA Devis / Factures, muted-foreground sur muted).
- Gros bloc JS `tabs-*.js` 533 ko (preexistant, composants @fluid partages) : decoupage a prevoir.
- Les dates de l'annee courante s'affichent sans annee (« ven. 8 mai », comportement du date-picker @fluid).

---

# Checkpoint - 2026-12-10 (specs a jour + etape 4a refonte UI : Factures, Suivi, Contrats)

Validation d'avance d'Emmanuel ("continue d'avancer") : l'arret de fin d'etape 3 est leve.

## Partie A - specs (branche docs/specs-refonte-ui, fusion 15f13fe)
- Mis a jour d'apres le code et le VPS : Agent 00, 03, 07, 08, 19 ; Humain 00, 03, 07, 08 ; CLAUDE.md et .claude/rules/architecture.md (frontend = blocs, formStyles interdit dans le code nouveau), .claude/rules/agents.md (ligne formStyles). Aucune mention de hook d'auto-deploiement n'existait.
- Corrections notables : 03 decrivait un autre theme (#E8711A, Google Fonts, barre basse mobile) ; 07 contenait une chaine Agent Zero / PR / develop fictive, RS256 (c'est HS256), sauvegarde quotidienne inexistante, docker-compose.prod.yml absent, Resend et Mindee inutilises ; 00 annoncait une synchro SIRENE nocturne inexistante et une colonne supprimee en 0017 ; Stack CLAUDE.md : PDF = WeasyPrint (pas Playwright).
- Fonctions cassees relevees (rien corrige, backend) : `POST /invoices/{id}/mark-paid` lit `invoices.situation_id` (colonne supprimee en 0030) ; validation Import IA en commande et factures recurrentes ecrivent dans `orders` (supprimee) ; pas de Celery Beat ; LiteLLM non demarre donc extraction IA en echec ; stockage S3 unique de plateforme, identifiants en clair ; RLS contournee (connexion superutilisateur) ; workflows GitHub inutilisables ; tables `mail_*` sans migration.

## Partie B - etape 4a (branche feature/ui-step4a, fusionnee dans beta, deployee)
- TVA : `lib/money.ts` = regle du backend (quotes.py, invoices.py, executions.py identiques) : HT ligne = ROUND_HALF_UP(qte x PU x (1 - remise/100)), TVA ligne = ROUND_HALF_UP(HT ligne x taux/100), totaux = sommes ; calcul en centimes entiers (BigInt), `vatFormula` supprimee. Avant / apres : 89,00 HT a 5,5 % -> devis 4,90 / facture 4,89 avant, 4,90 partout apres (backend 4,90) ; 0,35 HT a 10 % -> devis 0,03 / facture 0,04 avant, 0,04 partout (backend 0,04).
- Ecart backend signale (non modifie) : le backend N'APPLIQUE PAS la remise globale aux totaux enregistres (subtotal_ht, total_vat, total_ttc = sommes des lignes) ; le PDF affiche une ligne de remise sans la deduire du TTC. Le front, lui, deduit la remise a l'affichage (comportement d'origine conserve). Devis et factures ont la meme regle cote backend.
- `--muted-foreground` clair #737373 -> #6b6b6b : 5,11 sur background, 5,33 sur card, 4,89 sur muted (etait 4,35).
- Ecrans : Factures (1480 -> page 149 + components/app/invoices 520), Suivi (780 -> page 93 + components/app/executions 376 + bloc ProgressLineEditor 128), Contrats (678 -> page 58 + components/app/contracts 262). Logique : lib/invoices 288, lib/executions 282, lib/contracts 118 ; hooks useInvoices 132, useExecutions 130, useContracts 52. Communs : components/app/documents (414 lignes), l'ecran Devis y passe aussi.
- Blocs ajoutes : Notice, DescriptionList, Meter, ProgressLineEditor ; LineEditor.zeroVatAction ; Tabs defilants.
- Raccordements : Contrats -> section Suivi (`GET /contracts/{id}/executions`) + Nouvelle situation (`POST /executions/from-contract/{id}`, remplace les routes /situations mortes). Factures -> document d'execution source : **donnee absente** (`execution_document_id` selectionne par le service mais pas dans le schema InvoiceOut) ; front pret, rien d'invente.
- Suivi : l'ancienne page appelait `/api/v1/api/v1/executions` (jamais fonctionnelle) ; chemins corriges. Brouillons modifiables (PATCH existant). Lignes d'une situation existante en lecture : PATCH les recreerait sans % precedent ni deja facture (ExecutionLineIn) -> a corriger backend.
- Type `attachement` des devis : non retire. VPS : `SELECT document_type, count(*) FROM quotes` -> devis 7, aucun attachement. (execution_documents : 0 ; contracts : 0 ; factures avec execution_document_id : 0 / 7.)
- Supprimes (orphelins, grep) : AttachmentsList, AttachDocumentButton, DatePicker (+ CSS .datepicker-kerpta). La dependance `react-day-picker` n'est plus utilisee : a retirer a l'etape 7 (verrou).
- Apercus : `/kit?ecran=factures|suivi|contrats` (pages/kit/previewDocuments.ts, adaptateur factice).
- Inventaire 19b : 110 points, 69 identiques, 40 ecarts assumes, 1 en suspens (110).

## Verification
- Build Docker frontend vert sur le VPS (clone jetable a chaque etape puis /opt/kerpta) ; vitest 108 tests (8 fichiers : money 38, invoices 11, executions 9, contracts 4, documentLines 9, quotes 19, status 10, nav 8).
- `curl` 200 sur /, /login, /kit et les 4 apercus ; conteneurs Up, aucun restart.
- Grep des fichiers nouveaux : 0 gray-, 0 hex, 0 text-[, 0 formStyles, 0 dark:.
- Detecteur impeccable (3 apercus + sources) : un seul signalement, le "PTA" orange du logo (faux positif connu, logotype).
- Captures `.captures/step4a/` : 01-03 Factures (liste, overlay, mobile 390), 04-06 Suivi, 07-09 Contrats, 10 overlay devis, 11 planche des 4 overlays, 12+ apres polish.

## Non verifie (a tester connecte)
- Donnees reelles : enregistrement / validation / envoi / avoir de factures, proforma PDF, marquer payee (route backend cassee), PDF groupes, archivage ; Suivi : creation, modification, validation, facturation (reponse `{invoices: [...]}`), suppression ; Contrats : nouvelle situation depuis un vrai contrat ; anciens panneaux (fiche client, article, profil) dans LegacyLayer.

## Questions pour Emmanuel
- Remise globale : faut-il que le backend l'applique aux totaux enregistres (et au Factur-X), ou que le front cesse de la deduire ?
- Exposer `execution_document_id` dans InvoiceOut (une ligne de schema) ?
- Ajouter previous_pct / previously_invoiced a ExecutionLineIn (ou ne recalculer que current_pct) pour permettre la saisie des % d'une situation existante ?
- Reparer `mark-paid` (situation_id) ?

---

# Checkpoint - 2026-12-10 (etape 4b refonte UI : Clients, Catalogue, Import IA)

Spec : `docs/Agent/19 - Refonte UI.md` etape 4b (livree, ecarts en section 10). Inventaire : `docs/Agent/19c - Inventaire fonctionnel Clients Catalogue Imports.md` (142 points : 104 `[x]`, 36 `[~]`, 2 `[!]` reproduits tels quels, 0 en suspens). Branche `feature/ui-step4b`, une fusion par ecran dans `beta`, deployee a chaque fois. Le premier run (sous-agent en arriere-plan) a ete coupe apres le commit Clients ; repris et termine en ligne.

## Anomalie de TVA de la situation SA-2026-0008 (apercu Suivi)
- Vrai defaut, pas une donnee fictive : le backend enregistre une situation avec `total_vat = 0` (`executions.py`, `_calc_document_totals` ignore la TVA pour `progress`) alors que `invoice_execution` cree la facture avec la TVA de chaque ligne. Le front recopiait la regle du backend.
- Correctif front : `calcProgressTotals` = `calcTotals` sur des lignes (quantite 1, prix = montant a facturer, TVA de la ligne) ; l'overlay recalcule toujours les totaux d'une situation ; donnees de l'apercu recalculees. SA-2026-0008 : HT 6 900, TVA 1 380, TTC 8 280. Tests : 2 (remplacent `test_situation_sans_tva_comme_le_backend`).
- Reste cote backend : TTC enregistre = HT (liste du Suivi, exports). A corriger dans `_calc_document_totals`.

## Livre
- Clients : page 734 -> 70 lignes ; `components/app/clients/` (1083 : fiche, creation avec recherche INSEE / VIES / adresse BAN, contacts, adresse ou etablissement, donnees entreprise) ; `lib/clients.ts` 404, `hooks/useClients.ts` 173. ClientPanel (610) supprime.
- Catalogue : page 1151 -> 92 ; `components/app/catalog/` (677 : colonnes, creation, fiche, variantes / achats / paliers) ; `lib/catalog.ts` 265 ; `hooks/useProducts.ts` etendu ; `UnitCombobox` reecrit (82 -> 37).
- Import IA : page 1197 -> 71 ; `components/app/imports/` (1062 : colonnes, detail, LineMapper 470, import catalogue) ; `lib/imports.ts` 631 (mapping pur, teste) ; `hooks/useImports.ts` 220. LineMapper 1187 et ImportDocumentModal 202 supprimes.
- Branchements : fiche client, creation de client et fiche article ouvertes en overlay empile depuis Devis, Factures, Suivi, Contrats (`components/app/documents/LegacyPanels.tsx`), disponibles dans l'apercu. `LegacyLayer` ne sert plus qu'a BillingProfileModal (etape 5).
- Kit : AutoSave (+ CommitMoneyInput), ChoiceList, SuggestInput, TextLink, PickList, FilePreview, CodeBlock ; ClientField parametrable ; `ApiAdapter.blob` / `external`.
- Supprimes (grep) : ClientPanel, CreateClientForm, ancienne CatalogPage (NewProductModal, ProductDetailModal), LineMapper, ImportDocumentModal, ProductAutocomplete, ClientCombobox, ColumnFilter, MobileFilterPanel (fichiers supprimes : 2 795 lignes, hors pages reecrites). Conserves (reglages, etape 5) : CompanyInfoCard, ModalOverlay, PageLayout, BillingProfileModal, LegacyLayer.
- Apercus : `/kit?ecran=clients|catalogue|imports` (previewClients, previewCatalog, previewImports).

## Verification
- Build Docker frontend vert sur le VPS a chaque fusion (clone jetable puis /opt/kerpta) ; vitest 160 tests, 11 fichiers (clients 16, catalog 15, imports 20 nouveaux ; money +1).
- `curl` 200 sur /, /login, /kit et les 7 apercus ; conteneurs Up, aucun restart.
- Grep des fichiers nouveaux : 0 gray-, 0 hex, 0 text-[, 0 formStyles, 0 dark:, 0 console.log.
- Detecteur impeccable (3 apercus + sources) : seul signalement, le « PTA » orange du logo (faux positif connu). Clavier : ligne + Entree ouvre l'overlay, focus dans l'overlay, fleches dans les resultats du mapping, Echap ferme la recherche puis l'overlay (defaut corrige : Echap fermait tout).
- Captures `.captures/step4b/` : 01-03 Clients (liste, fiche, mobile), 04-06 Catalogue, 07-08 Import (liste, detail avec fichier), 09 mapping desktop, 10 liste mobile, 11 mapping mobile, 12 detail mobile.

## Defauts connus (captures)
- Dates de l'annee courante sans annee dans le selecteur (« sam. 28 nov. », date-picker @fluid, deja signale).
- Mapping : une description de devis sur plusieurs lignes est aplatie dans un champ d'une ligne (comme avant).
- Liste Import mobile : tirets « — — » en meta pour un import sans donnees (extraction en cours, erreur).
- Fiche article : la description sous « Prix TTC » decale la grille d'une demi-ligne.
- LineMapper (470 lignes) et ProductSubLists (338) depassent la cible de 300 lignes (composants, pas pages).

## Backend en defaut (signale, non modifie)
- Situations : `total_vat` enregistre a 0 (voir plus haut).
- Import IA : validation en commande -> `import_as_order` ecrit dans `orders` (supprimee en 0030).
- Import IA : la validation cree le document depuis `corrected_json` seul ; sans ligne mappee, document sans lignes (averti a l'ecran).
- Import catalogue : le front envoyait la position au lieu de l'id (422) et lisait un format de suggestions inexistant ; repare cote front, NON teste connecte.

## Non verifie (a tester connecte)
- Clients : creation (INSEE, VIES, adresse BAN), sauvegarde automatique, contacts, changement d'etablissement. Catalogue : sauvegardes de la fiche, TTC -> HT, archivage, sous-listes, lien direct /app/catalogue/{id}. Import IA : envoi, rafraichissement pendant l'extraction, fichier source, sauvegarde automatique, mapping depuis devis reels (`/quotes/lines`), validation facture / devis, rejet, suppression, import catalogue. Fiches empilees depuis les documents.

## Questions pour Emmanuel
- Corriger `_calc_document_totals` (TVA des situations) et `import_as_order` (table orders) cote backend ?
- Valider sans ligne mappee : garder la creation d'un document vide, ou bloquer « Valider et creer » tant qu'aucune ligne n'est mappee ?
- Recharger le mapping sauvegarde (`corrected_json`) a la reouverture d'un import ?

---

# Checkpoint - 2026-12-10 (etape 5 refonte UI : Reglages)

Spec : `docs/Agent/19 - Refonte UI.md` etape 5 (livree, ecarts en section 11). Inventaire : `docs/Agent/19d - Inventaire fonctionnel Reglages.md` (130 points : 84 `[x]`, 43 `[~]`, 3 `[!]` backend, 0 en suspens). Branche `feature/ui-step5`, une fusion par page ou petit groupe dans `beta` (6 fusions), deployee a chaque fois. Tout fait en ligne, sans sous-agent.

## Livre
- Disposition commune `components/app/settings/` (SettingsPage, SettingsFormOverlay) ; droits `components/app/shell/access.tsx`.
- Pages (lignes avant -> apres) : Modules 91 -> 39 ; Stockage 394 -> 128 ; Cles API 715 -> 33 ; IA 842 -> 42 ; Vente 672 + BillingProfileModal 400 -> 25 ; Documents 1280 -> 35 ; Ma structure 1779 + CompanyInfoCard 489 -> 60. Total 6 662 -> 362 lignes de pages + `components/app/settings/` 2 439 + lib 1 132 + hooks 600 environ.
- Logique pure testee : lib/modules, storage, apiKeys, ai, billing (mentions legales, profils, TVA, arrondis ; `paymentTermsLabel` partage avec lib/clients), documentSettings (constantes PDF reprises telles quelles), organization. Hooks : useModules, useStorage, usePlatformConfig, useAiConfig, useBilling (etendu), useDocumentSettings, useOrganization.
- Kit : SwitchList, SettingRow, ColorInput, Disclosure, Bars ; SettingsList (badges, actions, meta multi-lignes, description de suppression, actions a la ligne en mobile), ChoiceList (choix desactive), CodeBlock (copier), Section imbriquee a plat ; ApiAdapter `put` + `admin`.
- Supprimes (orphelins verifies par grep) : BillingProfileModal, ModalOverlay, PageLayout, CompanyInfoCard, components/ui/InfoHint, LegacyLayer. `useLegacyPanels` garde son nom mais n'heberge plus d'ancien panneau.
- Apercus : `/kit?ecran=reglages-structure|documents|vente|stockage|modules|cles-api|ia` (pages/kit/previewSettings.ts, donnees fictives, secrets renvoyes masques comme par le serveur).

## Verification
- Build Docker frontend vert sur le VPS a chaque fusion (clone jetable /tmp/kb5 puis /opt/kerpta) ; vitest 18 fichiers, 198 tests (38 nouveaux).
- `curl` 200 sur /, /login, /kit et les 14 apercus ; aucun conteneur en restart.
- Grep des 74 fichiers nouveaux ou modifies : 0 gray-, 0 text-[, 0 formStyles, 0 dark:, 0 console.log ; hex uniquement dans lib/documentSettings.ts (valeurs par defaut des PDF) et les donnees fictives.
- Detecteur impeccable : sources sans signalement ; rendu : « PTA » orange du logo (faux positif connu) et police Inter (choix de la spec). Avis « ligne orpheline » corrige (text-pretty).
- Secrets : sur l'apercu Cles API, aucun champ ne contient de valeur de secret et le DOM ne contient pas « •••• ».
- Clavier : interrupteurs focusables et nommes, Espace bascule, sous-modules desactives quand la section est coupee ; overlays du kit (focus, Echap).
- Captures `.captures/step5/` : 01 a 07 (structure, documents, vente, stockage, modules, cles-api, ia) en desktop 1280 et mobile 390 (viewport emule par le protocole DevTools : Chrome headless impose une largeur minimale de ~500 px, les captures mobiles des etapes precedentes faites par --window-size sont donc a refaire de la meme facon), 00-planche-desktop et 00-planche-mobile.

## Defauts connus (captures)
- Les interrupteurs (SwitchInput, SwitchList) sont decales de quelques pixels vers la droite par rapport aux champs (marge interne du Switch @fluid).
- IA : l'adresse d'un fournisseur se coupe en plein milieu en mobile ; Vente : l'IBAN se coupe sur plusieurs lignes en mobile.
- Documents : apercu du pied de page tres serre en mobile ; les libelles par defaut des PDF restent sans accents (ce sont des donnees imprimees).
- Le bouton « Ajouter » d'une liste passe sous la description quand celle-ci est longue en mobile.

## Backend en defaut (signale, non modifie)
- Stockage : `POST /storage/connect` ne renvoie jamais `auth_url` pour Google Drive, OneDrive, Dropbox et enregistre une connexion vide (elle apparait « Connecte » au rechargement) ; `use_sftp` ignore (provider reste `ftp`).
- Cles API : `PUT /config/external-keys` remplace la config S3 entiere : secret vide = secret efface.
- IA : `PUT /ai/providers/{id}` ecrit `api_key` meme vide (contourne cote front).
- Rien d'autre de casse dans les routes utilisees par les reglages.

## Non verifie (a tester connecte)
- Toutes les sauvegardes reelles : modules (navigation qui suit), connexion FTP, cles INPI / S3 / OAuth (redemarrage GoTrue), configuration IA (tests LiteLLM / PaddleX, synchronisation), comptes bancaires et RIB, profils (depuis la page et depuis une facture), listes, TVA, arrondis, tous les reglages PDF (verifier un PDF genere), logo, mode auto / manuel, actualisation SIRENE / INPI automatique, etablissement de facturation, associes et representants.

## Reste de l'etape 5
- Rien. Etape 6 (onboarding, connexion, invitation, tableau de bord, vitrine) : OnboardingPage, CallbackPage, InvitePage et la vitrine importent encore formStyles.

## Questions pour Emmanuel
- Corriger cote backend : `auth_url` du stockage OAuth (ou masquer ces trois services tant qu'ils ne marchent pas), `use_sftp`, conservation du secret S3 non ressaisi, `api_key` vide des fournisseurs IA ?
- Garder l'enregistrement immediat des listes (unites, modes de reglement, TVA) ou revenir a un bouton « Enregistrer » ?
