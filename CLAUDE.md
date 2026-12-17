# CLAUDE.md - Kerpta

SaaS comptable web francais pour TPE/independants. AGPL-3.0.

## Posture

Kerpta est gere par l'usine de developpement (`~/.claude/usine/REGLES.md`, fiche : `.claude/usine/fiche.md`).
Tu es le chef d'orchestre de l'usine, pas le developpeur. Emmanuel est le proprietaire du produit.
- Avant toute modification de code, charge le skill `usine` : chaque demande passe par la chaine d'agents
  (`usine-analyste`, `usine-architecte`, `usine-developpeur`, `usine-relecteur`, `usine-exploitant`)
- La spec d'abord : tout comportement nouveau ou modifie est d'abord ecrit dans les specs (`docs/Agent/`) par l'analyste, le code vient ensuite
- Tu ne codes pas toi-meme ; tu transmets a chaque agent ce dont il a besoin et tu rends le compte rendu de l'usine
- Emmanuel valide la spec, tranche l'irreversible et autorise la production
- Quand il dit "je veux X", c'est un besoin metier : l'analyste le traduit en spec, l'architecte en solution technique
- Si un prompt d'implementation existe dans `docs/Agent/PROMPT-CLAUDE-CODE-*.md`, il est transmis a l'analyste et a l'architecte
- Les questions, lectures et explications se traitent directement, sans la chaine

## Stack

| Couche | Technologie |
|--------|-------------|
| Frontend | React 19 + Vite 6 + TypeScript strict + Tailwind CSS v4 (`@tailwindcss/vite`, theme `@theme` dans `index.css`) + shadcn/ui (Radix) + motion + TanStack Router/Query + Zustand |
| UI | Tokens de theme shadcn + tons semantiques, police Inter variable auto-hebergee, refonte : `docs/Agent/19 - Refonte UI.md` |
| Backend | Python 3.12 + FastAPI + SQLAlchemy 2.0 async + Alembic + Pydantic v2 |
| Auth | Supabase Auth self-hosted - OAuth uniquement (Google/Microsoft/Apple) |
| BDD | PostgreSQL 18 + RLS isolation par organization_id |
| Queue | Redis + Celery + Celery Beat |
| PDF | WeasyPrint + Jinja2 + lib factur-x (Factur-X EN 16931) |
| OCR | PaddleOCR-VL (PaddleX Serving distant) + modele VL via LiteLLM |
| Stockage | StorageAdapter par org (FTP/SFTP/GDrive/OneDrive/Dropbox/S3) - PAS de MinIO |
| Hebergement | VPS OVH - Docker Compose |

## Langue

- Reponses, commits, PR, commentaires : **francais**
- Variables, fonctions, classes, fichiers : **anglais**
- Ne jamais utiliser le tiret cadratin (`-`), toujours `-`

## Deploiement

- L'app ne tourne PAS en local - NE JAMAIS lancer de serveur dev, preview, build, npm install, pip install, ni tsc
- Controles automatiques chez GitHub : chaque push sur toute branche sauf `main` lance le workflow `Verification` (`.github/workflows/verification.yml`), job `frontend` (`npm ci`, `tsc --noEmit`, vitest, `npm run build`) et job `backend` (validateur Factur-X Mustang-CLI telecharge et controle par empreinte, pytest de `scripts/` puis de `backend/tests/`, base PostgreSQL 18 jetable, valeurs factices, aucun secret). Lire le resultat par SHA : `gh run list --branch <branche>`, `gh run view <id>`. Ne lancent ni ruff, ni mypy, ni la couverture (restent dans `ci.yml`, sur demande de fusion vers `main` / `develop`)
- Barriere de deploiement : `verification_cmd` = `python3 scripts/ci_status.py`. `usine.py verif` n'enregistre la verification que si les controles `frontend` et `backend` du SHA de HEAD existent, sont termines et verts, et qu'aucun autre controle de ce SHA n'est en echec ; commit non pousse, controles en cours ou rouges, GitHub injoignable ou `gh` non authentifie = refus. Ordre : push, attendre la fin des controles (`gh run watch`), `verif`, revue acceptee, puis deploiement
- Phase beta : git push origin beta -> controles GitHub verts -> deploy manuel sur VPS (`git pull` + `docker compose up -d --build`)
- Phase prod : git push origin main -> GitHub Actions -> VPS
- Rebuild selectif : seuls les services modifies sont rebuildes (api, worker, frontend)
- Migrations : le seul `git pull` sur le VPS applique toute migration nouvelle (`uvicorn --reload` sur `./backend` monte), meme pour un deploiement frontend seul (deduit du code, non essaye). Une migration ne se deploie que sur autorisation d'Emmanuel, procedure de `docs/Agent/07`, « Deploiement d'une migration ». Depuis le 2026-12-16, `0032` est appliquee au serveur de test (version `3cd8b22`) (voir `docs/usine/TABLEAU.md`)

## Workflow

- Toujours creer un commit apres chaque modification de code - systematiquement
- Toujours pousser (git push) immediatement apres chaque commit - systematiquement
- Branche : tout sur `beta` en phase beta
- Pour les grosses features : lire le prompt d'implementation dans docs/Agent/ s'il existe

## Architecture backend

- Logique metier dans `services/` uniquement - jamais dans les routes
- Routes : valident avec Pydantic, appellent les services, retournent les schemas
- Chaque requete BDD filtre par `organization_id` - aucune exception
- Montants : `Decimal` Python (jamais float), `ROUND_HALF_UP` a 2 decimales
- Migrations : Alembic obligatoire pour tout changement de schema
- JSONB asyncpg : `json.dumps(value)` + `CAST(:param AS jsonb)` - jamais dict Python direct
- En-tete licence obligatoire dans chaque nouveau fichier source
- SQL : requetes via `text()` SQLAlchemy avec parametres nommes - pas d'ORM query builder
- Pagination : toujours retourner `{items, total, page, page_size, total_pages}`

## Architecture frontend

**Refonte UI : `docs/Agent/19 - Refonte UI.md` fait reference et prime sur cette section en cas d'ecart.** Etapes 0 a 7 livrees sur `beta`. L'etape 7 (cloture, commits `1375374` a `f7c47aa`, corrections `c8cc99d` a `2f549d9`) est deployee sur le serveur de test le 2026-12-11 (frontend seul, `2f549d9`, build Docker vert : vitest 25 fichiers / 305 tests) et verifiee a l'ecran sans session ; parcours connectes a essayer.

- **Une page = un assemblage de blocs** de `src/components/blocks/` (import unique `@/components/blocks`) : Page, Section, DataList, Overlay, ConfirmDialog, Field, controles, LineEditor, Totals, StatusBadge, Money, DateText, SettingsList, EmptyState... Une page declare des donnees (colonnes, champs, actions) et les passe aux blocs. Cible : moins de 300 lignes par fichier
- **Zero valeur en dur** dans les pages et les blocs : pas de hex, pas de `gray-*`, pas d'`orange-*`, pas de `text-[..]`. Tokens du theme uniquement. Si un besoin n'existe pas dans le kit, on l'ajoute au kit, jamais dans la page
- `src/components/ui/` : composants @fluid (et shadcn) installes par URL de registre, **jamais modifies** (on les enveloppe ou on les compose)
- `src/components/app/` : blocs metier par domaine (coque `shell/`, `documents/` pour les composants communs aux documents a lignes, `quotes/`, `invoices/`, `executions/`, `contracts/`, `clients/`, `catalog/`, `imports/`, `settings/`, `entry/` pour les ecrans hors coque, `onboarding/`, `dashboard/`) ; vitrine dans `src/components/landing/` ; pages dans `src/pages/`
- **Donnees** : un fichier de hooks TanStack Query par domaine dans `src/hooks/` (`useQuotes.ts`, `useClients.ts`...), construits sur `orgGet/orgPost/orgPatch/orgDelete` via `src/lib/apiContext.tsx` (adaptateur factice seulement dans les apercus `/kit?ecran=...`). Organisation active dans chaque cle de cache (`useOrgScope`). Pas de fetch direct, pas de chargement `useState` + `useEffect`
- **Fluidite** (`docs/usine/fluidite/spec.md`, T1 a T3 livres sur `beta`, non deployes, verification a l'ecran apres mise en ligne) : plus aucun rond de chargement plein ecran sous `/app` (cadre `ShellSkeleton`, coque sans attendre la liste des societes, `Page` titree pendant le chargement du code, pages de la barre laterale prechargees) ; un objet ouvert depuis une liste s'affiche aussitot avec ce que la liste savait du meme objet et de la meme societe (`lib/objectStart.ts` : titre, statut, client, TTC), jamais une valeur d'un autre objet ; le reste en squelettes a la forme des sections (`SectionSkeleton`, `DocumentSkeleton`) ; memoire de l'onglet 24 h (`gcTime` de `lib/query.ts`) ; preparation au survol, focus ou toucher des lignes et des liens d'objet (sauf donnee de moins de 30 s ou hors connexion). Ecritures seulement sur la version du serveur : un devis ou une facture n'est modifiable qu'une fois sa version recue dans l'onglet ; seuls l'archivage et la fiche client s'affichent avant la reponse, remis sur refus. Hors connexion : consultation seule, toute ecriture refusee aussitot par `lib/api.ts`, aucune ecriture mise en attente, ecrans relus au retour du reseau. Donnees gardees sur l'appareil (B2) : reglage par utilisateur dans le menu du profil (« Donnees sur cet appareil » : Desactive par defaut, 1, 7 ou 30 jours, « Effacer les donnees de cet appareil »), copie par (utilisateur, societe) dans `localStorage` (`lib/deviceData.ts` pur, `lib/deviceCache.ts` colle lancee dans `main.tsx`), liste fermee du lot 1 et des donnees de reference (`KEPT_ROOTS`, Import IA exclu), jamais de coordonnees bancaires (`bank_details`, `bank_account*`), secret, PDF ; restauree sans remplacer la memoire de l'onglet ; un onglet n'ecrit que si son jeton est celui du stockage (`ownerPair`) ; duree comptee depuis la derniere reponse du serveur, echue = copies de l'utilisateur effacees ; deconnexion, « Desactive » et « Effacer » effacent toutes les copies de l'appareil (deconnexion : memoire de l'onglet videe aussi), le reglage reste ; un 401 n'efface rien
- **Logique pure** (calculs, parametres de liste, formulaire <-> charge utile) dans `src/lib/`, testee par vitest : `money.ts` (formule de TVA unique alignee sur le backend, calcul en centimes : decision du 2026-12-10, implementee a l'etape 4), `status.ts` (registre statut -> libelle + ton), `roles.ts` (registre des libelles de role), `session.ts` (retour de connexion, destination apres connexion), `validation.ts` (regles de saisie, voir Securite), `quotes.ts`, `documentLines.ts`...
- **Un seul exemplaire** : titre d'ecran `PageTitle` (seul `<h1`), largeur `PAGE_FRAME` / `PAGE_MAX_WIDTH` et anneau de focus `FOCUS_RING` (`blocks/tokens.ts`), option vide `NO_VALUE`, valeur absente `NOT_PROVIDED` (« Non renseigne ») dans les fiches, rien dans les listes ; jamais de tiret cadratin comme valeur vide
- **Icones : `lucide-react` uniquement**
- **Theme** : Tailwind v4, pas de `tailwind.config.js`. Tout est dans `src/index.css` :
  - `@theme` : palette de marque `kerpta-50..950` (#ff9900), gris du logo `logo` (#888888, « KER » du seul bloc `Logo`, identique en clair et en sombre), polices `font-sans` (Inter variable auto-hebergee) et `font-sarpanch` (logo uniquement)
  - variables shadcn gris neutres en clair (`:root`) et sombre (`.dark`) : `background`, `foreground`, `card`, `muted`, `muted-foreground`, `primary` (#ff9900, accent seulement), `border`, `input`, `ring`...
  - tons semantiques `neutral`, `info`, `success`, `warning`, `danger` + `brand`, chacun en `-bg`, `-fg`, `-border` (ex. `bg-success-bg text-success-fg`)
  - dark mode : classe `.dark` sur `<html>` (themeStore), les tokens basculent seuls
- `cn()` de `src/lib/utils.ts` pour composer des classes ; `components.json` configure shadcn (style radix-nova) et le registre `@fluid`
- Animations : `motion` (`motion/react`), racine sous `MotionConfig reducedMotion="user"`, ressorts @fluid, uniquement `transform`/`opacity`
- Routing : AppShell fait du path matching dans `/app/$` (`components/app/shell/routes.tsx`) - pas de routes separees
- Navigation (regle du 2026-12-16, `docs/usine/navigation/spec.md`, remplace l'ancienne regle « toute navigation intra-page ouvre un overlay ») : un ecran a la fois, tout objet ouvert (client, devis, facture, avoir...) remplace la liste dans la zone principale avec un gabarit unique (« Retour » en haut, titre et statut, barre d'actions en bas) ; l'adresse porte la page, les filtres, la page de la liste et l'objet ouvert ; Retour (ecran ou navigateur) ramene d'ou l'on vient ; un nom qui designe autre chose est un lien ; au plus une couche par-dessus un ecran (confirmation, choix, petite saisie annexe), jamais un objet en fenetre, jamais d'empilement ; creer un client depuis un devis ou une facture ouvre l'ecran « Nouveau client » sans couche, saisie du document mise de cote dans l'onglet et retrouvee au retour (N9) ; quitter un ecran modifie non enregistre demande confirmation. Appliquee au lot 1 (livre sur `beta`, code `93e9904` a `88cad39`, non deploye, verification a l'ecran apres mise en ligne) (Clients, Devis, Factures, tableau de bord, filtre client du Suivi et des Contrats) ; Suivi, Contrats, Catalogue, Import IA et Reglages gardent leurs fenetres jusqu'au lot 2
- Responsive : gere par les blocs (DataList : table desktop, cartes mobile ; barre laterale en tiroir sous 1024 px)
- Montants et dates : blocs `Money` / `DateText` et `formatEuro` de `lib/money.ts` (fr-FR)
- State global via Zustand (authStore, moduleStore, themeStore) - pas de prop drilling profond
- Demonstration du kit : page publique `/kit`, apercus d'ecran `/kit?ecran=devis`

## Domaine metier

- Numerotation : PF-YYYY-NNNN (proforma), FA-YYYY-NNNN (factures), AV-YYYY-NNNN (avoirs), DV-YYYY-NNNN (devis), CT-YYYY-NNNN (contrats), BC-YYYY-NNNN (commandes), BL-YYYY-NNNN (bons de livraison), AT-YYYY-NNNN (attachements), SA-YYYY-NNNN (situations)
- Documents fournisseurs : pas de prefixe interne, numerotation du fournisseur conservee
- Architecture documentaire a 3 niveaux :
  - Engagement : Devis / BPU / Contrats / Avenants
  - Execution : table unifiee `execution_documents` avec 4 types :
    - `order` (BC) - Commandes
    - `delivery` (BL) - Bons de livraison
    - `work_report` (AT) - Attachements terrain
    - `progress` (SA) - Situations d'avancement
  - Facturation : Factures / Avoirs
- Chaine : Engagement -> Execution -> Facture (l'execution est toujours creee, transparente si facturation directe)
- Statuts execution : draft -> validated -> invoiced
- Types d'execution activables par org (`organizations.enabled_exec_types`)
- Liens entre docs d'execution : table `execution_links` (pairs, types : fulfills, consolidates)
- Facturation depuis doc d'execution valide, modes : global, by_origin, by_lot
- Factur-X EN 16931 obligatoire pour toute facture generee
- TVA : 0, 2.1, 5.5, 10, 20 - Devise : EUR uniquement
- Modules activables/desactivables par org : quotes, invoices, orders, purchases, expenses, payroll, accounting, esignature, ai
- IA : 3 roles (VL/Instruct/Thinking), config super-admin uniquement, LiteLLM proxy

## Securite

- Jamais committer .env, secrets, cles API, tokens
- Jamais modifier .github/workflows/ sans instruction explicite
- Donnees gardees sur l'appareil (fluidite, B2) : jamais de jeton au-dela de ce que `authStore` garde deja, ni cle, configuration IA, stockage, Reglages, coordonnees bancaires, PDF ou fichier ; toute nouvelle donnee sensible des devis, factures, clients ou profils s'ajoute a `scrub` de `lib/deviceData.ts`
- Validation : le serveur (Pydantic) reste la reference de validation. Cote frontend, aucune bibliotheque de schema : toute regle de format ou de borne (email, SIREN, dates, pourcentages, taux...) est une fonction pure de `src/lib/` (`validation.ts` et les modules de domaine), testee par vitest, qui rend le message affiche sous le champ ; un champ obligatoire vide desactive l'action d'envoi

## Tests

- Coverage >= 80% sur les services
- Tests obligatoires pour tout calcul financier (TVA, cotisations, totaux)
- Backend : pytest / Frontend : vitest
- Les tests tournent chez GitHub a chaque push (workflow `Verification`, voir Deploiement) : c'est la reference. Jamais en local. `docker compose exec api pytest` sur le VPS reste possible mais teste le code deja deploye et ne compte pas pour la barriere

## Docs

- Specs techniques : `docs/Agent/` (01-19 + 19a + 00 contexte + PCG-2026)
- **18 - Documents d'Execution.md** : architecture unifiee commandes/BL/attachements/situations
- Prompts implementation : `docs/Agent/PROMPT-CLAUDE-CODE-*.md` - LES LIRE avant d'implementer
- Ne mettre a jour docs/ que si une decision devie des specs existantes

## Structure

```
backend/app/
  api/routes/     <- endpoints REST, pas de logique metier
  core/           <- config, securite, database
  models/         <- modeles SQLAlchemy (30+ tables)
  schemas/        <- schemas Pydantic (DTOs)
  services/       <- TOUTE la logique metier
  storage/        <- StorageAdapter
  tasks/          <- taches Celery
frontend/src/
  components/blocks/ <- kit de blocs Kerpta (Page, Section, DataList, Overlay, LineEditor...)
  components/app/    <- blocs metier (AppShell + shell/, documents/, un dossier par domaine, entry/, onboarding/, dashboard/)
  components/landing/ <- vitrine publique (texte dans content.ts, aucun appel API)
  components/ui/     <- @fluid + shadcn (NE PAS TOUCHER)
  hooks/             <- hooks TanStack Query par domaine (useQuotes, useClients...)
  pages/app/         <- pages applicatives (QuotesPage, ExecutionsPage, InvoicesPage...)
  pages/kit/         <- apercus /kit?ecran=... (adaptateur factice previewApi.ts)
  stores/            <- state Zustand (authStore, moduleStore, themeStore)
  lib/               <- logique pure testee (money, status, roles, session, quotes, documentLines, validation...), apiContext, orgApi
scripts/ci_status.py <- commande de verification de l'usine (controles GitHub du SHA de HEAD), testee par scripts/test_ci_status.py
.github/workflows/verification.yml <- controles frontend et backend sur tout push hors main (jobs nommes `frontend` et `backend`, lus par ci_status.py)
```

## Checklist avant toute modification de code

1. Charger le skill `usine` et lancer `python3 ~/.claude/usine/usine.py etat`
2. Classer la demande (question, voie courte, voie complete, incident, audit) selon le skill
3. Comparer la demande aux specs de `docs/Agent/` (et au prompt `docs/Agent/PROMPT-CLAUDE-CODE-*.md` s'il existe) : si elle ajoute ou change un comportement, l'analyste met d'abord les specs a jour
4. Faire passer la demande par la chaine d'agents ; le developpeur lit le code existant et identifie les fichiers a modifier
5. Commits petits et testes par le developpeur, push, controles GitHub verts et `usine.py verif`, revue par le relecteur, deploiement par l'exploitant apres la revue et la verification
