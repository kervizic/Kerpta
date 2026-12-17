# Regles d'architecture - Kerpta

## Posture : chef d'orchestre de l'usine
- Emmanuel est le proprietaire. Il exprime des besoins, pas des specs techniques
- Toute modification de code passe par le skill `usine` et sa chaine d'agents, la spec d'abord (specs dans docs/Agent/)
- Feature majeure : voie complete (analyste, architecte, developpeur, relecteur, exploitant)
- Tache mineure (fix, ajout champ, correction UI) hors zone critique : voie courte (developpeur, relecteur, exploitant), precedee de l'analyste si elle change un comportement
- Toujours lire le code existant avant de modifier - respecter les patterns en place
- Ne jamais inventer une convention - suivre ce qui existe deja dans le codebase

## Separation des responsabilites
- Routes (`api/routes/`) : validation Pydantic, appel service, retour schema - ZERO logique metier
- Services (`services/`) : TOUTE la logique metier, calculs, validations business
- Models (`models/`) : definition des tables SQLAlchemy - pas de methodes metier
- Schemas (`schemas/`) : DTOs Pydantic pour entree/sortie API

## Multi-tenant
- Chaque requete BDD DOIT filtrer par `organization_id`
- Identifiant du chemin : lu avec le filtre `organization_id` (autre societe = meme reponse qu'un inexistant : 404, ou 409 pour `DELETE` et `/validate` d'un document d'execution)
- Identifiants du corps : controles par `assert_owned` (`services/ownership.py`) avant tout calcul (autre societe = inexistant, meme 404) dans les routes `/executions` (en-tetes et lignes), `/contracts` et `/quotes` (en-tetes), `/invoices` (en-tetes et `product_id` des lignes) et `/billing/profiles` (`bank_account_id`) ; client enregistre d'une facture controle aussi a `/validate`, `/send` (depuis un brouillon) et `/credit-note`. Ne sont pas encore controles, notamment : `product_id` et `client_product_variant_id` des lignes de devis, `supplier_id` des contrats, `target_id` (`action=attach`) et `quote_ids` de `POST /imports/{id}/validate`, `client_id` de `PATCH /imports/{id}`, identifiants du catalogue (`client_id`, `product_id`, `supplier_id`, `price_coefficient_id`... de `schemas/catalog.py`) ; et les routes non encore auditees (clients, catalogue, imports, reglages), voir `docs/usine/TABLEAU.md` et la regle 8 de la spec 18
- Tout code nouveau qui recoit dans un corps l'identifiant d'une autre table le controle par `assert_owned` avant tout calcul (un `source_line_id` de ligne n'est pas controle ainsi : il ne sert que de cle de cumul entre documents de la societe, deja filtres par leur document parent ; D10 de `docs/usine/isolation-situations/spec.md`)
- Un lien vers une autre table se lit par une jointure qui porte la condition de societe (`LEFT JOIN clients c ON c.id = ed.client_id AND c.organization_id = ed.organization_id`) et rend l'identifiant de la table jointe (`c.id::text AS client_id`) : un lien vers une autre societe se lit `null`. Exceptions notees : `client_id` (obligatoire dans `InvoiceOut`) et `billing_profile_id` d'une facture rendus tels qu'enregistres, sans aucune donnee de l'objet (D4 et D13 de `docs/usine/isolation-factures/spec.md`)
- RLS PostgreSQL actif - respecter le modele
- Dependance FastAPI `get_current_user_info` pour upsert utilisateur
- Dependance FastAPI `OrgContext` (get_org_context) pour org_id + user_id

## Patterns techniques backend
- SQL via `text()` avec parametres nommes - pas d'ORM query builder
- JSONB asyncpg : `json.dumps(value)` + `CAST(:param AS jsonb)` dans `text()` - jamais dict Python
- UPSERT singleton : si `UPDATE rowcount == 0` -> INSERT
- Token invitation : `secrets.token_urlsafe(32)` -> SHA-256 stocke dans `token_hash`
- Montants : `Decimal` Python, `ROUND_HALF_UP` a 2 decimales, JAMAIS float
- Numerotation : advisory lock (`pg_advisory_xact_lock`) + `generate_number()` de `services/numbering.py`
- Pagination : retourner `{items, total, page, page_size, total_pages}`
- Erreurs : HTTPException avec status codes semantiques (404, 409, 422)

## Patterns techniques frontend
Reference : `docs/Agent/19 - Refonte UI.md` (prime en cas d'ecart).
- Une page = un assemblage de blocs de `src/components/blocks` : la page declare des donnees (colonnes, champs, actions), les blocs gerent le rendu
- Zero valeur en dur dans les pages et les blocs : pas de hex, pas de `gray-*`, pas d'`orange-*`, pas de `text-[..]` - tokens du theme uniquement (`bg-card`, `text-muted-foreground`, `bg-success-bg`...)
- Ce qui manque s'ajoute au kit de blocs, jamais dans la page
- `src/components/ui/` (@fluid, shadcn) : jamais modifie - on enveloppe ou on compose
- Donnees : hooks TanStack Query par domaine dans `src/hooks/`, construits sur `orgGet/orgPost/orgPatch/orgDelete` via `lib/apiContext.tsx` ; pas de fetch direct ni de chargement `useState` + `useEffect`
- Logique pure (calculs, filtres, formulaire <-> charge utile) dans `src/lib/`, testee par vitest ; calculs de montants dans `lib/money.ts` (alignes sur le backend)
- Statuts : registre unique `lib/status.ts` + bloc `StatusBadge`
- Un seul exemplaire : titre `PageTitle`, largeur `PAGE_FRAME`, option vide `NO_VALUE`, valeur absente `NOT_PROVIDED` dans les fiches (rien dans les listes), jamais de tiret cadratin
- Saisies : le serveur (Pydantic) fait reference ; cote front, pas de bibliotheque de schema, regles de format et de borne en fonctions pures de `src/lib/` (`validation.ts`...) testees par vitest, message sous le champ, envoi desactive
- Icones : `lucide-react` uniquement
- Couleur kerpta = token `primary` (#ff9900), accent seulement - jamais orange-* Tailwind
- Dark mode : par les tokens (classe `.dark` sur `<html>`), rien a ecrire dans les pages
- Responsive et accessibilite portes par les blocs (DataList table/cartes, Overlay focus/Echap, IconButton aria-label)
- Navigation : regle N1 a N9 de `docs/usine/navigation/spec.md` (2026-12-16), qui remplace l'ancienne regle « overlays pour toute navigation intra-page ». Un ecran a la fois : tout objet ouvert remplace la liste, gabarit unique (« Retour », titre et statut, barre d'actions) ; adresse = page + filtres + page de la liste + objet ouvert ; Retour ramene d'ou l'on vient ; liens entre objets ; au plus une couche par-dessus un ecran (confirmation, choix, petite saisie annexe sans ecran a elle), jamais un objet en fenetre ni d'empilement ; creer un client depuis un devis ou une facture ouvre l'ecran « Nouveau client », sans couche, saisie du document mise de cote dans l'onglet et retrouvee au retour (N9) ; confirmation avant de quitter un ecran modifie. Logique d'adresse, de retour et de garde en fonctions pures de `lib/navigation.ts`, contexte `lib/navigationContext.tsx` (`useAppNavigation`, `useLeaveGuard`), liens par le bloc `AppLink`. Appliquee au lot 1 (Clients, Devis, Factures, tableau de bord, filtre client du Suivi et des Contrats) ; les autres ecrans gardent leurs fenetres jusqu'au lot 2
- Chargement (`docs/usine/fluidite/spec.md`) : aucun rond plein ecran sous `/app` (cadre d'abord, gabarit titre pendant le chargement du code d'une page) ; un objet ouvert s'affiche avec ce que les listes en cache savaient du meme objet et de la meme societe (`lib/objectStart.ts`), jamais une valeur d'un autre objet, le reste en squelettes a la forme des sections ; memoire de l'onglet 24 h ; preparation au survol des lignes et des liens d'objet. Un devis ou une facture n'est modifiable qu'une fois sa version recue du serveur dans l'onglet (`canEditDocument`) ; seuls l'archivage et la fiche client s'affichent avant la reponse du serveur
- Hors connexion : consultation seule (`lib/connection.ts`, `stores/connectionStore.ts`, `useOffline`) ; `lib/api.ts` refuse aussitot toute ecriture, aucune ecriture mise en attente ; les blocs `Page`, `DataList`, `DocumentFooter` desactivent leurs actions d'eux-memes
- Donnees gardees sur l'appareil (`docs/usine/fluidite/spec.md`, B2 ; spec 03, « Donnees gardees sur l'appareil ») : logique pure dans `lib/deviceData.ts` (reglage, echeance, liste fermee `KEPT_ROOTS` et `isKeptQuery` : racine gardee, societe active, Import IA exclu ; `scrub` : `bank_details`, `bank_account*`, noms contenant `iban`, `bic`, `token`, `secret`, `password`, `api_key` ; `readSnapshot` reverifie utilisateur, societe, session et echeance ; `ownerPair` : un onglet n'ecrit que si son jeton est celui du stockage), colle unique `lib/deviceCache.ts` lancee dans `main.tsx` (seul fichier a lire et ecrire ces cles `kerpta_device_*`, hors `clearDeviceData` appele par `authStore.logout`). Une nouvelle racine de cache n'est gardee que si elle est ajoutee a `KEPT_ROOTS` ; une nouvelle donnee sensible dans une racine gardee s'ajoute a `scrub`. La copie ne remplace jamais une donnee en memoire ; un 401 n'efface rien ; l'apercu `/kit` (client de requetes propre) n'est jamais garde
- State : Zustand pour le global, useState pour le local
- Routing : path matching dans la coque (`components/app/shell/routes.tsx`), pas de routes TanStack separees
- Formatage montants et dates : blocs `Money` / `DateText` (fr-FR)

## Architecture documentaire (post-refonte avril 2026)
- Engagement : Devis (DV) / BPU / Contrats (CT) / Avenants
- Execution : table unifiee `execution_documents` - 4 types : order (BC), delivery (BL), work_report (AT), progress (SA)
- Facturation : Factures (FA) / Avoirs (AV)
- Chaine : Engagement -> Execution -> Facture
- Liens horizontaux : `execution_links` (fulfills, consolidates)
- Les anciennes tables orders/situations ont ete supprimees (migration 0030)

## Modules
Tous activables/desactivables par organisation :
quotes, invoices, orders, purchases, expenses, payroll, accounting, esignature (DocuSeal), ai

## Navigation frontend
- Ventes : Clients, Catalogue, Devis, Suivi (/app/suivi), Contrats (/app/contrats), Factures, Import IA
- La page "Suivi" (ExecutionsPage) remplace l'ancienne page "Commandes"
