# Contexte - Ce qui a été implémenté

Fichier de référence pour les sessions de développement. Liste tirée du code (branche `beta`,
2026-12-10, Alembic `0030` ; serveur de test en `0031` depuis le 2026-12-15 (mise en ligne de `ddad12d`) ;
tête du dépôt `0032` depuis le 2026-12-15, **non appliquée au serveur**) et de la base du VPS. Les intentions non codées sont dans la
roadmap (`08 - Roadmap.md`), pas ici.

---

## Projet Kerpta

SaaS de comptabilité français pour TPE/indépendants. Licence AGPL-3.0.
Stack : React 19 + Vite 6 + Tailwind v4 / FastAPI + SQLAlchemy 2 async (`text()`) / PostgreSQL 18.7
/ Redis 8.12 + Celery 5.4 / Supabase Auth (GoTrue) / Docker Compose sur VPS OVH.

### Structure de la documentation (`docs/`)

| Dossier | Usage |
|---|---|
| `docs/Agent/` | Specs de référence pour les agents IA (00 à 19, PCG-2026, prompts `PROMPT-CLAUDE-CODE-*.md`) |
| `docs/Humain/` | Versions en prose des mêmes sujets, ton plus simple |
| `docs/00 - AGENT.md` | Ancien résumé de contexte (historique) |

> **Règle de sync** : toute modification d'une spec `Agent/` est reportée dans la version
> `Humain/` correspondante quand elle existe.

---

## Modules

Activation par organisation : `organizations.module_config` (JSONB clé -> booléen, routes
`GET/PATCH /api/v1/organizations/{id}/modules`, owner seulement), clés de `MODULE_DEFINITIONS`
(`frontend/src/stores/moduleStore.ts`) : `ventes.*`, `achats.*`, `rh.*`, `compta.*`. Les colonnes
`module_*_enabled` de `organizations` existent encore mais ne pilotent pas le menu.
Types d'exécution activables : `organizations.enabled_exec_types`.

| Module | Backend | Écran |
|---|---|---|
| Clients (+ contacts, recherche SIREN, VIES) | oui | `ClientsPage` (réécrit, refonte étape 4b) |
| Catalogue (articles, variantes client, coefficients, liens achats, composants, remises quantitatives) | oui | `CatalogPage` (réécrit, étape 4b) |
| Devis | oui | `QuotesPage` (réécrit, étape 3) |
| Suivi (documents d'exécution BC / BL / AT / SA) | oui | `ExecutionsPage` (réécrit, étape 4a) |
| Contrats | oui | `ContractsPage` (réécrit, étape 4a) |
| Factures et avoirs (PDF + Factur-X) | oui | `InvoicesPage` (réécrit, étape 4a) |
| Import IA (OCR, extraction, mapping) | oui | `ImportsPage` (réécrit, étape 4b) |
| Réglages (structure, documents, vente, stockage, modules, clés API, IA) | oui | 7 pages (réécrites, étape 5) |
| Achats, RH / paie, notes de frais, comptabilité | modèles seulement | page « module en cours de développement » |
| Tableau de bord | routes de liste existantes (`GET /quotes`, `GET /invoices`), aucune route dédiée | `DashboardPage` (étape 6) : factures à encaisser, devis en attente, à finaliser ; aucun montant agrégé |
| Connexion, invitation, onboarding | oui | `LoginPage`, `CallbackPage`, `InvitePage`, `OnboardingPage` (réécrits, étape 6) |
| Vitrine publique (`/`) | route `/api/v1/platform/content` et table `platform_content` en place, plus lues par le front | `LandingPage` (étape 6) : texte écrit dans le front |
| Signature électronique (DocuSeal) | colonnes sur `quotes` seulement | non |
| Messagerie entrante | modèles + `services/mail_service.py`, sans route ni table en base | non |

---

## Tables (57 en base, schéma `public`)

Modèles SQLAlchemy (`backend/app/models/`) :

| Fichier | Tables |
|---|---|
| `organization.py` | `organizations`, `organization_logos`, `shareholders`, `shareholder_representatives` |
| `user.py` | `users`, `organization_memberships`, `invitations`, `organization_join_requests` |
| `platform.py` | `platform_config` (singleton : setup, IA, clés API dont le S3 de plateforme), `platform_admin_log`, `organization_storage_configs` |
| `platform_content.py` | `platform_content` (ancien contenu de la vitrine, plus lu par le front depuis l'étape 6) |
| `sirene.py` | `companies`, `establishments` |
| `client.py` | `clients`, `suppliers` |
| `contact.py` | `contacts` |
| `product.py` | `price_coefficients`, `products`, `client_product_variants`, `product_purchase_links`, `product_components`, `product_quantity_discounts` |
| `billing.py` | `bank_accounts`, `billing_profiles`, `payment_methods`, `custom_units` |
| `quote.py` | `quotes`, `quote_lines` |
| `contract.py` | `contracts` |
| `execution.py` | `execution_documents`, `execution_lines`, `execution_links` |
| `invoice.py` | `invoices`, `invoice_lines`, `payments` |
| `attachment.py` | `attachments`, `document_attachments` |
| `purchase.py` | `supplier_quotes`, `supplier_quote_lines`, `supplier_orders`, `supplier_order_lines`, `supplier_invoices`, `supplier_invoice_lines` |
| `expense.py` | `expenses` |
| `payroll.py` | `employees`, `payslips` |
| `accounting.py` | `journal_entries`, `journal_entry_lines`, `tax_declarations` |
| `ai_provider.py`, `ai_model.py`, `ai_usage_log.py`, `ai_categorization.py` | `ai_providers`, `ai_models`, `ai_usage_logs`, `ai_categorization_history` |

- Tables en base sans modèle (créées par migrations 0021 à 0029, manipulées en SQL) :
  `document_imports`, `document_import_lines`, `import_file_attachments`.
- Modèles sans table en base (aucune migration) : `mail_configs`, `mail_queue`,
  `mail_quarantine`, `mail_sender_list`, `employee_mail_addresses`.
- Supprimées par la migration `0030` : `orders`, `order_lines`, `order_types`, `order_quotes`,
  `order_invoices`, `situations`, `situation_lines`, et la colonne `invoices.situation_id`
  (remplacée par `invoices.execution_document_id`).
- Migration `0032` (dépôt seulement, non appliquée au serveur) : `invoices.vat_exemption_reason` et
  `vat_exemption_text`, nullables (motif de la TVA à 0 %, spec 02).
- Migration `0031` (appliquée au serveur de test le 2026-12-15) : numéros uniques par organisation. Les
  uniques globales sur `invoices.number`, `quotes.number`, `contracts.reference` et les trois `number`
  fournisseurs sont retirées ; chaque colonne de numéro (FA/AV, PF, DV, CT, PJ, BC/BL/AT/SA) est unique par
  `(organization_id, numéro)`, les numéros fournisseurs par `(organization_id, supplier_id, number)`. Détail :
  spec 02, « Numérotation : unicité et verrou ». Tant qu'elle n'est pas appliquée, le serveur garde les règles
  de `0030` : une deuxième société y serait bloquée à sa première facture, son premier devis et son premier contrat.

### Références restantes à des tables supprimées (bugs connus)

- `services/document_import.py` : la validation d'un import en commande écrit dans `orders` et
  `order_quotes`.
- `tasks/recurring_invoices.py` lit `orders` et écrit `order_invoices` (tâche de toute façon non
  planifiée : pas de Celery Beat).

---

## Routes API (`backend/app/main.py`)

| Préfixe | Fichier | Endpoints |
|---|---|---|
| `/health` | `main.py` | santé |
| `/setup` | `app/setup/router.py` | assistant de premier démarrage, installation neuve seulement : `GET /`, `GET /dbb`, `POST /dbb`, `POST /oauth`, `POST /api/finalize` ; tout `/setup*` en 404 une fois l'installation terminée (spec 07) |
| `/api/v1/platform` | `app/platform/router.py` | contenu de la vitrine (alimenté par `app/platform/seed.py`) : plus appelé par le front depuis l'étape 6, inutilisé |
| `/api/v1/config` | `app/config/router.py` | `me`, providers OAuth, clés API, OAuth, clés externes |
| `/api/v1/companies` | `app/companies/router.py` | recherche SIREN / SIRET, fiche |
| `/api/v1/organizations` | `app/organizations/router.py` | `me`, création, recherche, fiche, enrichissement, logo, demandes d'adhésion, modules, associés |
| `/api/v1/invitations` | `app/invitations/router.py` | lecture et acceptation par jeton |
| `/api/v1/billing` | `api/routes/billing.py` | style d'impression, colonnes, en-tête et pied de document, taux de TVA, arrondis, intitulés de devis, comptes bancaires (+ RIB), profils de facturation, moyens de paiement, unités |
| `/api/v1/clients` | `api/routes/clients.py` | CRUD, devis / factures / contrats du client, contacts |
| `/api/v1/catalog` | `api/routes/catalog.py` | articles (+ désarchivage), variantes, coefficients, liens achats, composants, remises quantitatives |
| `/api/v1/quotes` | `api/routes/quotes.py` | liste, lignes, CRUD, envoi, acceptation, facturation, refus, duplication, conversion en contrat, archivage et PDF groupés, PDF, données d'import |
| `/api/v1/executions` | `api/routes/executions.py` | CRUD, validation, facturation, duplication, archivage groupé, liens, chaîne, création depuis devis / exécution / contrat |
| `/api/v1/contracts` | `api/routes/contracts.py` | CRUD, devis liés, budget, exécutions du contrat |
| `/api/v1/invoices` | `api/routes/invoices.py` | CRUD, validation, envoi (statut seulement), paiement, avoir, archivage et PDF groupés, PDF, données d'import |
| `/api/v1/storage` | `api/routes/storage.py` | connexions de stockage (liste, connexion, test, suppression) |
| `/api/v1/attachments` | `api/routes/attachments.py` + `document_file_attachments.py` | pièces jointes (upload, liaison, par document / client) et fichiers de documents |
| `/api/v1/imports` | `api/routes/document_imports.py` | imports IA (liste, fiche, lignes, validation, rejet, fichier, catalogue et suggestions) |
| `/api/v1/ai` | `api/routes/ai.py` | `ocr` (PaddleX), `ocr-vlm` (LiteLLM), `extract-document`, `categorize`, `chat`, `generate`, `status` |
| `/api/admin/ai` | `api/routes/admin_ai.py` | super-admin : providers, modèles, rôles, configuration, test PaddleX, usage |

Statuts affichés : `GET /quotes`, `GET /quotes/{id}`, `GET /quotes/lines` (`quote_status`),
`GET /contracts/{id}/quotes`, `GET /invoices` et `GET /invoices/{id}` rendent, et filtrent par
`status` (`total` compris), un statut calculé à la lecture (`expired` pour les devis, `overdue` et
`partial` pour les factures) à la date du jour à Paris, par les expressions SQL de
`services/display_status.py`. Rien n'est écrit en base, aucune tâche planifiée. Les routes d'action
lisent la colonne. Règles : spec 01, sections Devis et Factures. `GET /quotes` et
`GET /quotes/lines` acceptent une liste de statuts séparés par des virgules (« Importer un devis »
de l'import IA envoie `draft,sent,expired,accepted`).

Listes Devis et Factures (sujet `recherche-client-listes`, `beta` `4344b51` à `a33d554`, relu,
contrôles verts, **non déployé** au 2026-12-16) : `GET /quotes` et `GET /invoices` rendent
`{items, total, page, page_size, total_pages}` ; comptage et éléments lisent les mêmes jointures
(`client_search` répond 200 ; `total` = somme des pages) ; liste des devis jointe aux clients avec
la condition de société, devis sans client ni rendus ni comptés. Règles : spec 01, « Liste des
devis » et « Liste des factures ». La liste du Suivi rend `total_pages` par sa propre ligne
(`executions.py`) ; les autres listes paginées (clients, catalogue, contrats, messagerie) ne le rendent pas.

Factur-X, TVA à 0 % et avoirs (sujet `facturx-tva-zero`, `beta` `e897ab0` à `eb72e94`, relu,
contrôles verts, migration `0032`, **non déployé** au 2026-12-15) : motif de la TVA à 0 % par facture
(`invoices.vat_exemption_reason`, `vat_exemption_text`), contrôlé à la validation (422 avant le
numéro) et figé avec lui (`check_vat_exemption`, `services/invoices.py`) ; catégories `AE`, `E`, `K`,
`G`, BG-23 du taux 0 % et mention au PDF et au Factur-X (`services/pdf.py`) ; avoirs déclarés en
positif dans le XML avec la facture d'origine (BT-25, BT-26) ; validateur Mustang-CLI 2.27.0 dans le
job `backend`. Règles : spec 01 « Motif de la TVA à 0 % », spec 06.

Remise globale (sujet `remise-globale`, `beta` `5a782fe` à `6638d4c`, relu, contrôles verts,
déployé sur le serveur de test le 2026-12-15 avec `ddad12d`) : les totaux enregistrés (`subtotal_ht`, `total_vat`, `total_ttc`) des devis,
factures, avoirs et documents d'exécution déduisent la remise globale, répartie par taux, TVA de
chaque taux recalculée sur sa base nette. Calcul unique `compute_document_totals` et contrôle
`check_global_discount` (`services/invoices.py`), appelés par `quotes.py`, `invoices.py`,
`executions.py` et `pdf.py` ; même règle à l'écran (`lib/money.ts`, `calcTotals`) ; bornes refusées
en 422 ; PDF (« Total HT avant remise », remise, TVA par taux sur base nette) et Factur-X (BG-20,
BT-107) alignés. Règle : spec 01 « Remise globale » ; Factur-X : spec 06 ; documents d'exécution :
spec 18.

Remise en montant sur les situations (sujet `remise-situations`, `beta` `be25d32` à `870124d`, relu,
contrôles verts, aucune migration, **non déployé** au 2026-12-15) : la remise en montant d'un devis
du marché devient dans chaque situation des lignes Remise (une par taux, `total_contract` négatif,
`source_line_id` synthétique par devis et taux, `is_discount` dérivé à la lecture), calculées et
complétées par le serveur (section « Remise du marché (situations) » de `services/executions.py`),
facturées à quantité -1 ; `InvoiceLineIn.quantity` accepte toute quantité non nulle. Écran :
`progressDiscountDefault` (`lib/money.ts`), `withDiscountDefaults` (`lib/executions.ts`), refus dans
`progressLineErrors`, bloc `ProgressLineEditor`. Règle : spec 18 « Remise en montant du marché dans les
situations ».

Remises de ligne dans les situations (sujet `remise-ligne-situations`, `beta` `1201613` à `857fa1c`,
relu, contrôles verts, aucune migration, **non déployé** au 2026-12-16) : le montant du marché
(`total_contract`) d'une ligne de situation créée depuis une ligne de devis est le HT enregistré de
cette ligne, remise de ligne déduite ; la ligne de situation et sa ligne de facture portent une
remise de ligne 0, refusée en 422 si elle est envoyée non nulle sur une ligne du marché ; au
pré-remplissage (`from-contract`, `from-quote`), une ligne déjà facturée au-delà de son cumul au
% précédent part au plus petit pourcentage qui couvre le déjà facturé (`_prefill_pct`). Code :
`services/executions.py` seul ; écran, PDF et Factur-X inchangés. Règle : spec 18 « Remise de ligne
d'une ligne du marché ».

Tâches Celery (`app/tasks/`) : `extract_document_task` (extraction d'un import par le modèle VL),
`generate_recurring_invoices` (voir bugs connus).

---

## Frontend (`frontend/src`)

- Routes TanStack (`router.tsx`) : `/` (vitrine, `components/landing/`, aucun appel à l'API),
  `/login`, `/callback`, `/invite/$token` (vues dans `components/app/entry/`), `/kit` (kit de
  blocs et aperçus `?ecran=...`), `/app/$` (coque). Pas de page `/signup` : la connexion OAuth
  crée le compte.
- Après connexion : `/invite/{jeton}` si un jeton d'invitation conforme a été mis de côté
  (`sessionStorage.pending_invite_token`), sinon `/app` (`lib/session.ts`).
- Routage interne de la coque (`components/app/shell/routes.tsx`) :
  - sans organisation, seul l'onboarding s'affiche, quel que soit le chemin (sauf
    `/app/config/api-keys` et `/app/config/ai` pour un super-admin) ;
  - `/app` : tableau de bord (`DashboardPage`), `/app/onboarding?action=create|join` :
    `OnboardingPage` ;
  - Ventes : `/app/clients`, `/app/catalogue/*`, `/app/devis`, `/app/suivi`, `/app/contrats/*`,
    `/app/factures`, `/app/imports` ;
  - Configuration : `/app/org/settings`, `/app/org/modules`, `/app/config/documents`,
    `/app/config/facturation`, `/app/config/stockage`, `/app/config/api-keys`, `/app/config/ai` ;
  - En attente (page « module en cours de développement ») : `/app/fournisseurs`,
    `/app/devis-fournisseur`, `/app/bons-commande`, `/app/achats`, `/app/frais`, `/app/salaries`,
    `/app/paie`, `/app/journal`, `/app/grand-livre`, `/app/balance`, `/app/tva`.
- Refonte UI (spec 19) : étapes 0 à 7 écrites ; toutes les pages sont sur le kit
  `components/blocks/` ; hooks TanStack Query par domaine dans `hooks/` (dont `useAuth.ts`,
  `useOrganization.ts`) ; accès API par `lib/apiContext.tsx` ; logique pure testée dans `lib/`
  (dont `money.ts`, `status.ts`, `session.ts`, `roles.ts`, `onboarding.ts`, `dashboard.ts`,
  `validation.ts`). L'ancien code (`formStyles.ts`, `formatting.ts`, composants @fluid
  inutilisés) et 9 dépendances inutilisées (dont `zod` et `react-hook-form`) sont supprimés.
  **État au 2026-12-11** : l'étape 7 (commits `1375374` à `f7c47aa`, corrections `c8cc99d` à
  `2f549d9`) est sur `beta`, relue et déployée sur le serveur de test (service frontend seul,
  `2f549d9` en ligne, build Docker vert : vitest 25 fichiers, 305 tests) ; vérifiée à l'écran
  sans session, essais connectés à faire. Un seul anneau de focus pour tous les blocs
  (`FOCUS_RING` de `components/blocks/tokens.ts`). Le serveur de test sert ce frontend avec
  l'`api` et le `worker` d'avant (non reconstruits) : l'écran « Rejoindre une structure » du
  sujet « recherche d'organisations » est en ligne sans son backend.
- Contrôles automatiques : tout envoi sur une branche autre que `main` lance chez GitHub le
  workflow `Verification` (jobs `frontend` et `backend`) ; la barrière de déploiement de l'usine
  exige ces contrôles verts sur le SHA (`scripts/ci_status.py`). Détail : spec 07.
- Validation des saisies : le serveur (Pydantic) fait référence ; côté front, règles de format et
  de bornes dans `lib/validation.ts` (remises 0 à 100 %, remise globale, taux de TVA 0 à 20, ordre des dates,
  email, adresse web, taux et capital positifs), message sous le champ, envoi désactivé.
- Stores Zustand : `authStore`, `moduleStore`, `themeStore`.

---

## Module Devis : titre configurable + BPU

| Table / Colonne | Type | Détail |
|---|---|---|
| `organizations.quote_document_types` | JSONB | Intitulés disponibles. Défaut : `["Devis","Attachement","BPU"]` |
| `quotes.document_type` | VARCHAR | Intitulé choisi à la création |
| `quotes.show_quantity` | BOOLEAN | Si `false` : masque la colonne quantité **et** tous les totaux |

Intitulé `attachement` (devenu un document d'exécution AT) : retiré de la saisie des devis côté
front seulement (étape 7 de la refonte) ; la liste « Type de document » et le filtre de la liste
ne le proposent plus, sauf pour un devis existant de ce type. Il reste dans la configuration de
l'organisation (Réglages > Documents), dans le schéma backend et dans les données ; dupliquer un
devis `attachement` (route `POST /quotes/{id}/duplicate`) recrée un devis `attachement` (non
traité).

---

## Catalogue Produits & Services

| Table | Rôle |
|---|---|
| `price_coefficients` | Multiplicateurs nommés (ex. "Matière ×1.2"), généraux ou client-spécifiques |
| `products` | `is_in_catalog`, `client_id` (article dédié client), `sale_price_mode`, `sale_price_coefficient_id`, `is_composite` |
| `client_product_variants` | Adaptation d'un article pour un client (ref, nom, prix), `price_mode` `inherit/fixed/coefficient`, `variant_index`, UNIQUE(product_id, client_id, variant_index) |
| `product_purchase_links` | Lien article <-> achat fournisseur, prix de vente depuis le prix d'achat |
| `product_components` | Articles composés (routes CRUD présentes) |
| `product_quantity_discounts` | Remises par quantité |

- `quote_lines.client_product_variant_id` -> FK `client_product_variants`.

---

## Référence de commande client sur facture

`invoices.purchase_order_id` a été supprimé (migration 0017). Le champ texte
`invoices.purchase_order_number` est conservé pour l'affichage PDF ; le lien vers une commande
passe par les documents d'exécution (`invoices.execution_document_id`).

---

## Stockage de fichiers

- Cible : stockage par organisation (`organization_storage_configs`, providers
  `s3/ftp/sftp/google_drive/onedrive/dropbox`), aucun fichier sur les serveurs Kerpta, pas de MinIO.
- Réel : l'envoi passe par **un S3 de plateforme** (`platform_config.api_keys->'s3'`,
  `services/storage.py`, `app/storage/s3.py`), seul adaptateur implémenté. Les identifiants sont en
  JSONB non chiffré. Détail : spec 07.

---

## Authentification : OAuth uniquement

- Supabase Auth (GoTrue v2.158.1) auto-hébergé, `GOTRUE_EXTERNAL_EMAIL_ENABLED=false`.
- Providers : Google, Microsoft (Azure), Apple, configurés par l'assistant `/setup`.
- `GOTRUE_DISABLE_SIGNUP=false` : la création de compte OAuth est ouverte ; l'accès à une
  organisation passe par création, invitation ou demande d'adhésion validée.
- JWT vérifiés côté API en HS256.

---

## Assistant de configuration (premier démarrage)

`platform_config` : `setup_completed`, `setup_step` (1 à 3), `instance_name`.

```
Onglet Base de données (POST /setup/dbb)  : DATABASE_URL écrit dans .env -> alembic upgrade head -> setup_step 2
Onglet OAuth (POST /setup/oauth)          : variables GOTRUE_* -> recréation de GoTrue -> setup_step 3
Onglet Administrateur (POST /setup/api/finalize) : jeton OAuth vérifié (HS256)
                                            -> is_platform_admin = true -> setup_completed = true
```

Page Jinja2 unique (`GET /setup/`, trois onglets) servie par FastAPI. L'assistant n'est ouvert que
pendant une installation **neuve** : base joignable, aucune ligne `platform_config` à
`setup_completed = true`, aucun super-admin. Sinon (erreur de lecture comprise), tout chemin
`/setup*` répond 404 avant tout routage (`SetupRedirectMiddleware`, `main.py`). Mot de passe de la
base jamais prérempli, aucune route de diagnostic. Plus de promotion automatique en super-admin
dans `require_platform_admin`. Détail : spec 07, « Premier démarrage » ; spec 05.

---

## IA

- Configuration super-admin (`/api/admin/ai`, page `/app/config/ai`) : providers, modèles, trois
  rôles (VL, Instruct, Thinking), URL LiteLLM, URL PaddleX, prompt d'extraction, suivi d'usage.
- Appels via LiteLLM (API compatible OpenAI). OCR brut : PaddleX Serving distant (PaddleOCR-VL).
  Extraction des imports : modèle VL via LiteLLM (`ocr_vlm`, tâche Celery).
- Le conteneur `litellm` n'est pas démarré sur le VPS (voir spec 07).

---

## Signature électronique : DocuSeal (prévu)

Colonnes présentes sur `quotes` : `signature_status` (`none / awaiting / viewed / signed /
refused`), `signature_request_id`, `signed_at`, `signed_pdf_url`. Aucun service, route ni
conteneur DocuSeal. Spécification : `11 - Signature Électronique.md`.

---

## Logo Organisation

| Table | Rôle |
|---|---|
| `organization_logos` | Logo 1-to-1 avec organizations, PK = organization_id, base64 en base (`logo_b64`, `logo_thumb_b64`) |

- Traitement Pillow (redimensionnement, PNG) ; miniature incluse dans `GET /organizations/me`
  (sélecteur d'organisation de la coque).
- Routes : `POST/GET/DELETE /api/v1/organizations/{id}/logo`.

---

## Base SIRENE centralisée

| Table | Rôle |
|---|---|
| `companies` | Cache SIREN national, PK = siren CHAR(9), status active/closed |
| `establishments` | Cache SIRET national, PK = siret CHAR(14), FK -> companies.siren |

- Sources : recherche-entreprises.api.gouv.fr et RNE INPI (`app/companies/`), VIES pour la TVA UE.
- `clients.company_siren`, `suppliers.company_siren`, `organizations.siren` -> FK nullable vers `companies.siren`.
- Règle métier : un établissement `closed` n'est pas sélectionnable comme `billing_siret`
  (contrôle backend dans `update_organization`).
- **Pas de synchronisation planifiée** : aucune tâche `sirene.sync_all` dans le code.
- Cache de 24 h (`_CACHE_TTL`, `_load_from_cache`) : lu seulement par `get_company_details`
  (`GET /companies/{siren}`, fiches INSEE des clients et établissements de Ma structure).

### Actualisation des informations légales d'une organisation

`POST /api/v1/organizations/{org_id}/enrich` (bouton « Actualiser » de Ma structure, et
automatiquement à l'ouverture de Ma structure si un SIREN est connu et que `last_enriched_at` est
vide ou a plus de 24 h) : membre seulement (sinon 403), rend `{ok: true, updated: <bool>}`.
Service `enrich_single_org`, puis `_enrich_org_row` (`app/companies/service.py`), aussi utilisé
par `enrich_all_orgs` (`POST /api/v1/config/enrich-orgs`, super-admin, et après l'enregistrement
d'identifiants INPI). Règles (fixées par `backend/tests/test_org_enrich.py`, critères S2-CA1 à
S2-CA3 de la spec 19, section 15) :
- **Toujours à la source** : chaque appel interroge recherche-entreprises.api.gouv.fr
  (`_fetch_details_from_api`, trois tentatives) puis, si des identifiants INPI sont enregistrés,
  le RNE de l'INPI ; le cache de 24 h n'est jamais lu. La réponse de data.gouv réécrit ensuite
  la ligne `companies` du cache (`_save_to_cache`).
- **Champs manuels intouchables** : un champ cité dans `organizations.manual_fields` n'est jamais
  écrit. Champs synchronisés : `siret` (siège), `vat_number` (calculé depuis le SIREN), `name`,
  `legal_form`, `ape_code`, `address` (data.gouv) ; `capital`, `capital_variable`,
  `objet_social`, `date_cloture_exercice`, `date_immatriculation_rcs` (INPI). L'écran ne propose
  le mode manuel que pour `name`, `legal_form`, `siren`, `siret`, `vat_number`, `ape_code`,
  `address` et `capital` ; le SIREN n'est jamais réécrit.
- **Date** : `last_enriched_at = NOW()` à chaque actualisation terminée, même si aucun champ ne
  change, si data.gouv ne trouve pas le SIREN ou le dit fermé, ou si l'INPI est absent ou en
  échec (ignoré en silence). Rendue par `GET /organizations/{org_id}` ; affichée dans Ma
  structure, description de « Informations légales » : « Dernière synchronisation : le
  JJ/MM/AAAA à HH:MM » (heure locale) ou « Jamais synchronisé » (`lastSyncLabel` de
  `lib/organization.ts`, point 113a de `19d`).
- **Échecs** : data.gouv injoignable après ses trois tentatives : erreur, rien n'est écrit, date
  inchangée. Organisation sans SIREN de 9 caractères : rien n'est interrogé ni écrit,
  `updated: false`, date inchangée.

### Sociétés étrangères et françaises manuelles

| `country_code` | `company_siren` | Mode |
|---|---|---|
| `FR` | renseigné | Données SIRENE |
| `FR` | NULL | FR manuel, propre à l'organisation |
| autre | NULL | Étranger, propre à l'organisation, VIES optionnel (UE) |

- Migration 0009 : `country_code CHAR(2) DEFAULT 'FR'` sur `clients` et `suppliers`.
