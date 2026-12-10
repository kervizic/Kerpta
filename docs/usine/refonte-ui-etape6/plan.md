# Plan - Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine

Spec : `docs/usine/refonte-ui-etape6/spec.md` (prête, validée le 2026-12-10). Inventaire de
non-régression : `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md`. Référence :
`docs/Agent/19 - Refonte UI.md`. Plan écrit le 2026-12-10 sur `beta` (commit `c714171`).

**Décisions du propriétaire : aucune en attente.** Aucune route, aucun schéma, aucune dépendance,
aucune donnée ne change. Les choix réversibles pris ici sont listés en fin de plan (section
« Décisions prises par l'architecte ») ; trois d'entre eux sont à reporter dans la spec par
l'analyste (section « Renvois à l'analyste »), sans bloquer le développement.

## Approche retenue

1. Écrans hors coque (connexion, retour de connexion, invitation) : une **vue pure** par écran
   (`components/app/entry/`) posée dans un cadre centré commun `EntryFrame` (logo de la coque +
   `Section`), et une **page conteneur** mince (`pages/`) qui porte les effets (stockage,
   navigation, redirections). Les aperçus affichent les vues avec des données fictives : aucun
   effet ne peut fuir. Les règles (lecture du retour, destination, libellés) vont dans `lib/`.
2. Onboarding et tableau de bord : **vraies pages dans la coque**, sur `ApiAdapter` comme les
   étapes 3 à 5 ; les effets sur la session passent par des props ou le contexte de la coque.
3. Garde « sans organisation » : une règle pure dans `nav.ts`, appliquée avant toute
   correspondance de chemin dans `AppRoutes`.
4. Tableau de bord : routes de liste existantes (`page_size` 5 ou 1, `total`), clés de cache sous
   `quotes` / `invoices` pour que les mutations existantes le rafraîchissent sans code de plus.
5. Vitrine : texte en constantes dans le front, sections neuves sur les blocs, puis suppression de
   l'ancien code dans un commit à part (barrière de 800 lignes, suppressions comprises).

## Approches écartées

**Présentation centrée partagée**
- Bloc générique du kit (`blocks/CenteredPage`, logo en emplacement) : une seule famille
  d'écrans l'utilise, il faudrait sa démonstration dans `/kit` ; on généralise au deuxième cas
  réel. Même choix que `components/app/settings/SettingsPage` à l'étape 5.
- Option « centrée » sur le bloc `Page` : modifie le bloc utilisé par toutes les pages pour trois
  écrans, risque de régression partout.

**Garde « sans organisation » (P8)**
- Redirection dans `AppShell` vers `/app/onboarding` : l'adresse change, une navigation de plus,
  et la page demandée peut se monter un instant et lancer ses appels avant la redirection, ce que
  le critère interdit (« aucun appel aux routes de devis ou de factures »).
- Contrôle dans chaque page : recopié dans 12 pages.

**Source des indicateurs du tableau de bord**
- Une seule liste par domaine avec `page_size=100` puis filtrage et comptage côté front : faux au
  delà de 100 documents (`le=100` côté serveur).
- Point d'API d'agrégats (`/dashboard/summary`) : changement backend exclu par la spec (option B
  écartée par Q1).

**Aperçus des écrans d'entrée**
- Pages réelles alimentées par un adaptateur de session injecté (stockage, navigation,
  `window.location`, lecture du fragment) : contrat nouveau et large, états transitoires
  (« Connexion en cours… ») impossibles à figer sans bricolage, et un oubli dans l'adaptateur
  écrirait `supabase_access_token` depuis `/kit`. La coque suit déjà le modèle retenu (`Sidebar`
  est une vue nourrie par props).

**Vitrine**
- Garder la lecture de `GET /platform/content` et corriger `seed.py` : écartée par Q2.
- Réécriture des fichiers `Landing*` en place, section par section : états intermédiaires
  mêlant contenu servi par l'API et contenu écrit dans le front ; chaque réécriture en place
  compte ses suppressions et dépasse vite 800 lignes.

## Contrats

Tous côté frontend. Chemins relatifs à `frontend/src/`. Aucun contrat d'API ne change.

### `lib/roles.ts` (nouveau, T1)
```ts
/** Registre unique des libelles de role (P5). */
export const ROLE_LABELS: Readonly<Record<string, string>>
// owner 'Propriétaire', admin 'Administrateur', accountant 'Comptable', commercial 'Commercial',
// employee 'Employé', custom 'Personnalisé', member 'Membre'
/** '' si absent ; cle inconnue : premiere lettre en capitale (comportement du selecteur). */
export function roleLabel(role: string | null | undefined): string
```
`OrgSwitcher.tsx` perd son `ROLE_LABELS` local et réexporte ou importe `roleLabel` de `lib/roles`.

### `lib/session.ts` (nouveau, T1)
```ts
export const PENDING_INVITE_KEY = 'pending_invite_token'
export interface ProvidersResponse { providers: string[]; auth_url: string; setup_completed: boolean }
export interface InvitePreview { org_id: string; org_name: string; role: string; custom_permissions: string[] | null;
  expires_at: string; is_email_targeted: boolean; target_email: string | null }
export interface InviteAccepted { org_id: string; org_name: string; role: string }
export const PROVIDER_LABELS: Readonly<Record<string, string>>   // 9 libelles actuels
export function providerLabel(provider: string): string            // cle brute si inconnue
/** null si authUrl vide (aucune redirection, comme aujourd'hui). */
export function authorizeUrl(authUrl: string, provider: string, origin: string): string | null
export type CallbackResult =
  | { kind: 'error'; message: string }                 // error_description decode, sinon code
  | { kind: 'session'; token: string; user: AuthUser }
/** hash sans '#'. Sans access_token : { kind: 'error', message: 'Jeton de connexion absent.' } */
export function parseCallbackHash(hash: string): CallbackResult
/** Jeton d'invitation acceptable : /^[A-Za-z0-9_-]{16,128}$/ (secrets.token_urlsafe). */
export function isInviteToken(value: string): boolean
/** '/invite/<jeton>' si jeton valide, sinon '/app'. Seule destination possible apres connexion. */
export function postLoginDestination(pending: string | null): string
/** Organisation active apres rechargement : preferee si presente, sinon courante si presente, sinon premiere. */
export function pickActiveOrg(orgIds: readonly string[], current: string | null, preferred?: string | null): string | null
```
`decodeJwtPayload` quitte `CallbackPage` pour ce fichier (non exporté ou exporté pour les tests).

### `stores/authStore.ts` (T1)
```ts
fetchOrgs: (preferredOrgId?: string) => Promise<void>   // utilise pickActiveOrg ; sans argument : inchange
```
P6 : création et acceptation appellent `fetchOrgs(orgId)`. Clés de stockage inchangées.

### `hooks/useAuth.ts` (nouveau, T2 et T3)
```ts
useAuthProviders(enabled: boolean)            // useQuery ['auth-providers'], GET /config/providers
useInvitation(token: string, enabled: boolean) // useQuery ['invitation', token], GET /invitations/{t}, retry: false
useAcceptInvitation()                          // useMutation(token) -> POST /invitations/{t}/accept : InviteAccepted
```
Construits sur `useApi()` (comme tous les hooks) ; aucune clé de cache ne contient l'organisation
(ces routes n'en dépendent pas).

### `components/app/entry/` (nouveau, T2 et T3) : vues pures, aucune lecture de store ni de stockage
```ts
EntryFrame(props: { title?: string; children: ReactNode; footer?: ReactNode })
// min-h-svh bg-background, colonne centree etroite, <Logo /> de la coque, h1 = title, une Section, footer dessous
type LoginState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; providers: string[] }
LoginView(props: { state: LoginState; onProvider: (p: string) => void; onRetry: () => void; onBack: () => void })
CallbackView(props: { error: string | null; onRetry: () => void })
type InviteState =
  | { kind: 'loading' } | { kind: 'invalid'; message: string }
  | { kind: 'preview'; invite: InvitePreview; accepting: boolean } | { kind: 'accepted'; orgName: string }
InviteView(props: { state: InviteState; onAccept: () => void; onLater: () => void; onBackToApp: () => void })
```
Les pages `LoginPage`, `CallbackPage`, `InvitePage` deviennent des conteneurs (effets, puis la vue).

### Coque (T5)
```ts
// components/app/shell/nav.ts
export function isNavItemVisible(rules: NavRules, href: string): boolean   // via visibleSections
/** Vrai : seul l'onboarding s'affiche. Exception : pages Config Kerpta pour le super-admin (voir decisions). */
export function needsOnboarding(path: string, hasOrgs: boolean, isPlatformAdmin: boolean | null): boolean
// components/app/shell/access.tsx : Access devient le contexte de la coque
export interface Access extends NavRules {
  orgId: string | null
  navigate: (href: string) => void   // AppFrame : onNavigate ; apercu : toast
  modulesReady: boolean              // modules de l'organisation active charges
}
// components/app/shell/AppFrame.tsx : AppFrameProps + modulesReady?: boolean (defaut true)
// components/app/shell/routes.tsx : AppRoutesProps + isPlatformAdmin, onOrganizationCreated: (orgId: string) => void
```
`modulesReady` dans `AppShell` : `moduleStore.orgId === activeOrgId && !moduleStore.loading`.

### Onboarding (T6, T7, T8)
```ts
// lib/onboarding.ts
export type OnboardingStep = 'choice' | 'create' | 'join' | 'join-sent'
export function initialOnboardingStep(action: string | null): OnboardingStep  // create | join | choice
export const JOIN_MESSAGE_MAX = 500
export const ORG_SEARCH_MIN = 2
export const FRANCHISE_CA_MAX = 36800          // N7 : seuil conserve tel quel
export const LEGAL_FORM_FROM_LABEL: Readonly<Record<string, string>>  // 14 libelles actuels
export const ONBOARDING_VAT_REGIMES: readonly { value: string; label: string }[]  // libelles actuels de l'onboarding
export interface CreateOrgForm { name: string; legalForm: string; vatRegime: string; email: string; phone: string }
export function sirenInputError(input: string): string | null      // 'Saisissez au moins 9 chiffres (SIREN ou SIRET)'
export function prefillFromCompany(c: CompanySearchResult): Pick<CreateOrgForm, 'name' | 'legalForm' | 'vatRegime'>
export function createOrgErrors(form: CreateOrgForm): Partial<Record<keyof CreateOrgForm, string>>
// 'Le nom est obligatoire', 'Email invalide' (meme modele que lib/storage.ts ftpErrors)
export interface CreateOrgPayload { name: string; siret: string | null; siren: string | null; legal_form: string | null;
  vat_regime: string | null; accounting_regime: null; email: string | null; phone: string | null; ape_code: string | null;
  address: { voie: string | null; code_postal: string | null; commune: string | null; pays: 'France' } | null }
export function buildCreateOrgPayload(sirenInput: string, form: CreateOrgForm, company: CompanySearchResult): CreateOrgPayload
export interface OrgSearchResult { org_id: string; org_name: string; org_siret: string | null; org_siren: string | null }
// lib/clients.ts : CompanySearchResult + ca?: number | null (champ deja renvoye par /companies/search)
// hooks/useOrganization.ts
useCompanySearch()        // useMutation(q) -> GET /companies/search?q= (espaces retires) : CompanySearchResult[]
useOrganizationSearch()   // useMutation(q) -> GET /organizations/search?q= : OrgSearchResult[]
useCreateOrganization()   // useMutation(payload) -> POST /organizations : { org_id; org_name; role }
useJoinRequest()          // useMutation({ orgId, message }) -> POST /organizations/{id}/join-requests { message | null }
// pages/app/OnboardingPage.tsx
export default function OnboardingPage(props: { initialStep: OnboardingStep; onCreated: (orgId: string) => void })
```
Charge utile de `POST /organizations` identique à l'actuelle (inventaire 44), `name` venant du
champ Nom (P9). Recherche d'entreprise : un seul appel, comme aujourd'hui (on ne réutilise pas
`useCompanyLookup` des clients, qui appelle aussi `/companies/{siren}`).

### Tableau de bord (T9, T10)
```ts
// lib/dashboard.ts
export const DASHBOARD_LIST_SIZE = 5
export const RECEIVABLE_STATUSES = ['sent', 'partial', 'overdue'] as const
/** date 'YYYY-MM-DD' strictement anterieure a today 'YYYY-MM-DD' ; null -> false. */
export function isPastDate(date: string | null | undefined, today: string): boolean
/** Fusion de listes, tri created_at decroissant (null en dernier), size premiers. */
export function mostRecent<T extends { created_at: string | null }>(lists: readonly (readonly T[])[], size: number): T[]
export function countLabel(n: number, singular: string, plural: string): string   // '1 devis en brouillon'
// lib/quotes.ts : Quote + expiry_date?: string | null (deja renvoye par GET /quotes)
// hooks/useInvoices.ts (cles ['invoices', org, 'summary', ...])
useReceivables(enabled: boolean): { rows: Invoice[]; count: number; isLoading: boolean; isError: boolean; refetch: () => void }
//   3 GET /invoices { status, is_credit_note: false, page_size: 5 } ; count = somme des total ; rows = mostRecent(..., 5)
useInvoiceCount(status: 'draft' | 'validated', enabled: boolean): { count: number | undefined; isLoading; isError; refetch }
//   GET /invoices { status, page_size: 1 } -> total (avoirs compris : la page Factures les liste aussi)
// hooks/useQuotes.ts (cles ['quotes', org, 'summary', ...])
usePendingQuotes(enabled: boolean)    // GET /quotes { status: 'sent', page_size: 5 }
useQuoteCount(status: 'draft', enabled: boolean)
```
`enabled` = `access.modulesReady && isNavItemVisible(access, '/app/devis' | '/app/factures')`.
Requêtes par chargement : 5 sur `/invoices`, 2 sur `/quotes`, aucune si la section est masquée.

### Aperçus (T4, T11)
- `/kit?ecran=connexion|retour-connexion|invitation` : `pages/kit/KitEntryPreview.tsx`, vues
  seules, données de `pages/kit/previewEntry.ts`. État choisi par `&etat=` :
  connexion `chargement|fournisseurs|aucun|erreur` (défaut `fournisseurs`) ; retour-connexion
  `en-cours|erreur` ; invitation `chargement|apercu|nominative|invalide|acceptee` (défaut `apercu`).
- `/kit?ecran=onboarding|tableau-de-bord` : `KitScreenPreview` (coque + vraie page).
  Onboarding `&etat=choix|creation|rejoindre` (étape de départ ; « entreprise trouvée » et
  « demande envoyée » s'atteignent en saisissant un SIREN à 9 chiffres ou en envoyant une
  demande). Tableau de bord `&etat=documents|vide|erreur` (`erreur` : `/invoices` refusé,
  `/quotes` normal).
- `pages/kit/PreviewLinkGuard.tsx` : enveloppe des deux aperçus qui intercepte en phase de
  capture tout clic sur un lien interne (`a[href^="/"]`, dont le logo) et le remplace par un
  toast. Les liens externes s'ouvrent dans un nouvel onglet et ne quittent pas `/kit`.

### Vitrine (T12, T13)
- `components/landing/content.ts` : textes et données (fonctionnalités existantes, ligne « À
  venir », prérequis, 4 étapes et leurs commandes reprises de `backend/app/platform/seed.py`,
  liens du pied). Accents rétablis.
- `components/landing/SiteHeader.tsx`, `SiteHero.tsx`, `SiteFeatures.tsx`, `SiteInstall.tsx`,
  `SiteFooter.tsx` ; `pages/LandingPage.tsx` les assemble et ne fait plus aucun appel.
- Supprimés en T13 : `components/landing/Landing*.tsx` (6), `components/ThemeToggle.tsx`,
  `components/TrustpilotWidget.tsx` (lien Trustpilot repris dans `SiteFooter`).

## Tâches

Règles communes à toutes les tâches :
- Un commit par tâche, en français, sur `beta`, pas de worktree (consigne de l'orchestrateur).
  En-tête de licence dans chaque nouveau fichier. Aucun `console.log`.
- Taille : lignes ajoutées **et supprimées** (calcul de `usine.py`), tests et `.md` non comptés.
- Le développeur coche dans `19e` les points qu'il couvre, avec le fichier qui les porte (`.md`,
  hors barrière).
- Grep de conformité sur les fichiers touchés avant de commiter : 0 `#hex`, `rgba`, `gray-`,
  `slate-`, `amber-`, `green-`, `red-`, `emerald-`, `kerpta-`, `text-[`, `dark:`, `formStyles`.
- **Vérification commune** (rien ne tourne en local) : relecture par `usine-relecteur`, puis
  envoi sur `beta` et, par l'exploitant, `git pull origin beta && docker compose build frontend`
  sur le serveur de test. Le Dockerfile lance `npm run test` (vitest) puis `tsc -b && vite build` :
  un test rouge ou une erreur de type fait échouer le build, dont le journal donne le résultat des
  tests. `docker compose build` ne remplace pas le conteneur servi : ce n'est pas un déploiement.
  Le déploiement (`up -d --build frontend`) n'a lieu qu'aux points de contrôle indiqués.
- Zones critiques : **aucune tâche ne touche `lib/money.ts` ni `lib/documentLines.ts`** (ni le
  backend). Le tableau de bord affiche des totaux enregistrés et n'en calcule aucun. Si une tâche
  semble devoir les toucher, le développeur s'arrête et le signale.

### T1 - Ajouter le registre des rôles et les règles de session
- Périmètre : `lib/roles.ts` (nouveau), `lib/session.ts` (nouveau), `stores/authStore.ts`
  (`fetchOrgs(preferredOrgId?)` via `pickActiveOrg`), `components/app/shell/OrgSwitcher.tsx`
  (libellés depuis `lib/roles`). Tests : `lib/roles.test.ts`, `lib/session.test.ts`.
- Taille estimée : 170 lignes.
- Fait quand : contrats `lib/roles.ts` et `lib/session.ts` respectés ; le sélecteur affiche
  « Propriétaire » via le registre ; `fetchOrgs()` sans argument se comporte comme avant.
  Points 19e : 26 (registre), 18 (lecture du jeton déplacée, rien de changé).
- Tests à écrire (vitest, `lib/`) : `parseCallbackHash` (erreur avec description encodée, erreur
  sans description, jeton absent, jeton valide : id, email, nom de repli, avatar ; jeton
  malformé -> utilisateur vide sans exception) ; `postLoginDestination` (null -> `/app`, `abc...`
  valide -> `/invite/...`, valeurs refusées : `../x`, `//evil.example`, `a b`, chaîne vide, 200
  caractères) ; `authorizeUrl` (URL exacte du critère, `redirect_to` encodé, authUrl vide -> null) ;
  `providerLabel` ; `roleLabel` (les 5 rôles du critère, owner = Propriétaire, inconnu, vide) ;
  `pickActiveOrg` (préférée présente, préférée absente, courante invalide, liste vide).
- Vérification : relecture ; build Docker frontend (tests verts).
- Zone critique : non (à relire de près : `postLoginDestination`, seule source de destination P4).
- Dépend de : -

### T2 - Refaire la connexion et le retour de connexion sur un cadre centré commun
- Périmètre : `components/app/entry/EntryFrame.tsx`, `LoginView.tsx`, `CallbackView.tsx`
  (nouveaux) ; `pages/LoginPage.tsx` et `pages/CallbackPage.tsx` réécrits en conteneurs ;
  `hooks/useAuth.ts` (nouveau, `useAuthProviders`) ; `router.tsx` (`LoadingScreen` en tokens :
  `bg-background`, rond en `border-primary`).
- Taille estimée : 590 lignes (310 ajoutées, 280 supprimées).
- Fait quand : critères « Connexion et retour de connexion » de la spec ; `LoginPage` ne rend
  rien et part sur `/app` si un jeton existe (requête désactivée) ; `setup_completed` faux ->
  `window.location.href = '/setup/'` ; erreur -> message et « Réessayer » qui relance la requête
  (P2) ; un bouton par fournisseur, même icône lucide `LogIn` (P3) ; texte « Aucun fournisseur de
  connexion configuré. » ; pas de capitales forcées ; « Retour au site » ; `CallbackPage` : erreur
  ou session via `parseCallbackHash`, `login`, `replaceState('/callback')`, lecture puis
  effacement de `sessionStorage.pending_invite_token`, navigation vers `postLoginDestination`
  (P4) ; icône lucide au lieu de « ✕ ». Plus d'import de `formStyles` dans ces fichiers.
  Points 19e : 1, 4 à 21 ; 2 et 3 en partie (connexion, retour).
- Tests à écrire : aucun nouveau (règles couvertes en T1) ; si une règle nouvelle apparaît dans
  un conteneur, elle va dans `lib/session.ts` avec son test.
- Vérification : relecture (dont la règle P4 : seule destination possible `/invite/{jeton
  valide}` ou `/app`) ; build Docker frontend. Visuel en T4.
- Zone critique : non (ouverture de session : relecture attentive demandée par la spec).
- Dépend de : T1

### T3 - Refaire l'écran d'invitation
- Périmètre : `components/app/entry/InviteView.tsx` (nouveau), `pages/InvitePage.tsx` réécrit
  en conteneur, `hooks/useAuth.ts` (`useInvitation`, `useAcceptInvitation`).
- Taille estimée : 420 lignes.
- Fait quand : critères « Invitation » ; sans session : jeton en sessionStorage (clé
  `PENDING_INVITE_KEY`) puis `/login`, requête désactivée ; aperçu en `DescriptionList`
  (Organisation, Rôle attribué via `roleLabel`, Expire le via `DateText`) ; nominative :
  `Notice` ton avertissement ; « Accepter l'invitation » désactivé pendant l'envoi ; succès :
  « Vous avez rejoint {organisation} », `fetchOrgs(org_id)` (P6), `/app` après 2 s ; échec
  (404, 410, 403, 409) : « Invitation invalide », message du serveur (`httpError`), « Retour à
  l'application » ; erreur réseau : « Erreur de connexion » ; « Plus tard » (P7) -> `/app` sans
  appel. Points 19e : 22 à 30 ; 2 et 3 en partie (invitation).
- Tests à écrire : aucun nouveau (libellés et destination en T1).
- Vérification : relecture ; build Docker frontend. Visuel en T4.
- Zone critique : non.
- Dépend de : T1, T2 (`EntryFrame`, `hooks/useAuth.ts`)

### T4 - Ajouter les aperçus connexion, retour de connexion et invitation
- Périmètre : `pages/kit/KitEntryPreview.tsx`, `pages/kit/previewEntry.ts`,
  `pages/kit/PreviewLinkGuard.tsx` (nouveaux) ; `pages/KitPage.tsx` (trois écrans ajoutés à la
  liste, aiguillage vers `KitEntryPreview`, phrase de description listant les écrans et leurs
  `&etat=`).
- Taille estimée : 200 lignes.
- Fait quand : les 11 états d'entrée s'affichent par `&etat=` ; refus hors de `/kit` comme
  `KitScreenPreview` ; `Toaster` monté (hors coque) ; chaque action des vues (`onProvider`,
  `onRetry`, `onAccept`, `onLater`...) produit un toast ; aucune lecture ni écriture de stockage,
  aucun appel réseau ; données fictives sans nom, email ou jeton réel (domaine `exemple.fr`).
- Tests à écrire : aucun (pas de logique ; les vues sont des assemblages).
- Vérification : relecture ; build Docker frontend. **Point de contrôle 1** : déploiement
  `docker compose up -d --build frontend` sur le serveur de test, `curl` 200 sur `/login`,
  `/callback`, `/kit?ecran=connexion`, `retour-connexion`, `invitation` ; contrôle à vue par
  l'orchestrateur (navigateur automatisé) des 11 états en clair et sombre, onglets Réseau et
  Stockage vides d'écriture.
- Zone critique : non.
- Dépend de : T2, T3

### T5 - Garder l'onboarding seul sans organisation et étendre le contexte de la coque
- Périmètre : `components/app/shell/nav.ts` (`isNavItemVisible`, `needsOnboarding`),
  `nav.test.ts`, `access.tsx` (`navigate`, `modulesReady`), `AppFrame.tsx` (prop
  `modulesReady`, valeur du contexte), `routes.tsx` (garde évaluée avant `EXACT`, `PREFIX` et
  `PLACEHOLDERS` ; prop `isPlatformAdmin`), `components/app/AppShell.tsx` (calcul de
  `modulesReady`, passage de `isPlatformAdmin`).
- Taille estimée : 70 lignes.
- Fait quand : sans organisation, `/app`, `/app/devis`, `/app/factures`, `/app/clients`...
  rendent l'onboarding et aucune page métier n'est montée (donc aucun appel) ; avec organisation,
  rien ne change ; un super-admin sans organisation garde l'accès à `/app/config/api-keys` et
  `/app/config/ai` (voir décisions) ; `useAccess()` expose `navigate` et `modulesReady` ;
  l'aperçu existant fonctionne sans modification (défauts). Points 19e : 31, 54.
- Tests à écrire (vitest, `nav.test.ts`) : `needsOnboarding` (sans organisation sur `/app`,
  `/app/devis`, `/app/factures` ; avec organisation sur `/app/onboarding` et `/app/devis` ;
  super-admin sans organisation sur les deux pages Config Kerpta et sur `/app/devis`) ;
  `isNavItemVisible` (module Factures coupé, permission `invoices:read` absente, rôle employee).
- Vérification : relecture ; build Docker frontend. Contrôle connecté au point de contrôle 2.
- Zone critique : non (aucun fichier d'isolation backend ; la garde est une règle d'affichage).
- Dépend de : -

### T6 - Ajouter la logique pure et les hooks de l'onboarding
- Périmètre : `lib/onboarding.ts` (nouveau), `lib/onboarding.test.ts`, `lib/clients.ts`
  (`ca?` dans `CompanySearchResult`), `hooks/useOrganization.ts` (4 hooks du contrat).
- Taille estimée : 160 lignes.
- Fait quand : contrat respecté ; aucune règle de l'ancien onboarding perdue (seuil, table des
  14 formes juridiques, message de moins de 9 chiffres, charge utile). Les hooks ne sont pas
  encore utilisés (branchés en T7 et T8).
- Tests à écrire (vitest) : `sirenInputError` (« 12345678 » refusé, « 362 521 879 » accepté) ;
  `prefillFromCompany` (dénomination, sigle de repli, forme reconnue et inconnue, CA 0, 36 800,
  36 801, null) ; `createOrgErrors` (nom vide après `trim`, email « abc », email vide accepté) ;
  `buildCreateOrgPayload` (SIRET 14 chiffres avec espaces -> `siret` 14 et `siren` 9, SIREN 9 ->
  `siret` null, `address.pays = "France"`, adresse absente -> null, champs vides -> null) ;
  `initialOnboardingStep`.
- Vérification : relecture ; build Docker frontend (tests verts).
- Zone critique : non.
- Dépend de : -

### T7 - Construire les étapes de l'onboarding avec le kit
- Périmètre : `components/app/onboarding/ChoiceStep.tsx`, `CreateStep.tsx`, `JoinStep.tsx`,
  `JoinSentStep.tsx` (nouveaux, non encore branchés).
- Taille estimée : 340 lignes.
- Fait quand : `ChoiceStep` en `ChoiceList` (clavier : flèches, Entrée, Espace), texte
  « j'en deviens le propriétaire » (P5) ; `CreateStep` : champ SIREN ou SIRET + « Rechercher »
  (Entrée aussi), aide Pappers / Societe.com en `TextLink`, encadré `Notice` succès, puis Nom
  prérempli modifiable avec erreur sous le champ (P9), Régime TVA, Email, Téléphone, « Créer ma
  structure », erreurs serveur affichées ; « Recherchez votre SIREN pour continuer. » avant
  recherche ; `JoinStep` : recherche (bouton désactivé sous 2 caractères), résultats en
  `ChoiceList` ou `PickList`, « Changer », message limité à 500 caractères affiché et appliqué
  (`maxLength`, aide « 500 caractères maximum ») (P11), message du serveur (dont 429) affiché ;
  textes sans notification ni email (P10) ; `JoinSentStep` : « Demande envoyée », texte vrai,
  « Créer ma propre structure à la place ». Tout en `Section`, `Field`, contrôles du kit.
  Aucune lecture de store : les étapes reçoivent leurs callbacks.
- Tests à écrire : aucun nouveau (logique en T6).
- Vérification : relecture ; build Docker frontend.
- Zone critique : non.
- Dépend de : T6

### T8 - Brancher le nouvel onboarding et supprimer l'ancien
- Périmètre : `pages/app/OnboardingPage.tsx` réécrit (`Page` « Bienvenue sur Kerpta » +
  étapes de T7, props du contrat, plus de mode autonome ni de `react-hook-form`) ;
  `components/app/shell/routes.tsx` (passage de `initialStep` et `onCreated`, `key` sur l'action
  pour remonter l'étape quand le sélecteur change `?action=`) ; `components/app/AppShell.tsx`
  (`onOrganizationCreated` = `fetchOrgs(id)` puis `navigate('/app')`).
- Taille estimée : 690 lignes (620 supprimées).
- Fait quand : critères « Onboarding » de la spec ; organisation créée active même si
  l'utilisateur en avait une autre (P6) ; `?action=create|join` ouvre l'étape ; `grep -rl
  formStyles frontend/src` ne liste plus `OnboardingPage`. Points 19e : 32 à 52 (33 abandonné).
- Tests à écrire : aucun nouveau.
- Vérification : relecture ; build Docker frontend. **Point de contrôle 2** : déploiement du
  frontend ; Emmanuel ou l'orchestrateur, connecté sur le serveur de test : création d'une
  organisation de test (SIREN fictif refusé, SIREN connu accepté), passage automatique sur la
  nouvelle organisation, `/app/devis` sans organisation (compte neuf) -> onboarding. Ce qui ne
  peut pas être testé connecté est dit non vérifié dans la note de livraison.
- Zone critique : non.
- Dépend de : T5, T7

### T9 - Ajouter la logique et les hooks du tableau de bord
- Périmètre : `lib/dashboard.ts` (nouveau), `lib/dashboard.test.ts`, `lib/quotes.ts`
  (`expiry_date?` dans `Quote`), `hooks/useInvoices.ts` (`useReceivables`, `useInvoiceCount`),
  `hooks/useQuotes.ts` (`usePendingQuotes`, `useQuoteCount`).
- Taille estimée : 140 lignes.
- Fait quand : contrat respecté ; clés sous `['invoices', org, 'summary', ...]` et
  `['quotes', org, 'summary', ...]`, donc invalidées par toutes les mutations existantes (dont
  « Marquer payée ») ; `enabled` faux -> aucune requête ; une requête en erreur met le hook en
  erreur et `refetch` relance les requêtes du hook.
- Tests à écrire (vitest) : `isPastDate` (hier, aujourd'hui, demain, null) ; `mostRecent`
  (fusion de 3 listes, 7 éléments -> 5, `created_at` null en dernier, ordre stable) ;
  `countLabel` (0, 1, 2). Cas du critère : 3 factures envoyées dont une échue hier -> une seule
  marquée.
- Vérification : relecture ; build Docker frontend (tests verts).
- Zone critique : non (aucun calcul de montant).
- Dépend de : T5 (`isNavItemVisible` pour l'appelant ; les hooks eux-mêmes n'en dépendent pas)

### T10 - Remplacer l'état vide par le tableau de bord
- Périmètre : `pages/app/DashboardPage.tsx` (nouveau), `components/app/dashboard/columns.tsx`
  (colonnes des deux listes, marque « Échéance dépassée » / « Validité dépassée » en
  `ToneBadge`), `components/app/shell/routes.tsx` (`DashboardPlaceholder` retiré, page en
  `lazy`).
- Taille estimée : 290 lignes.
- Fait quand : critères « Tableau de bord (option A) » ; `Page` « Tableau de bord » avec
  « Nouveau devis » / « Nouvelle facture » (`QuoteOverlay` / `InvoiceOverlay` montés dans la
  page, même modèle `{ id, seq }` que `QuotesPage` et `InvoicesPage`) ; trois `Section` : listes
  en `DataList` (états chargement, vide, erreur et « Réessayer » du bloc, `onRowClick` ouvre la
  fenêtre), lien « Voir les factures » / « Voir les devis » et nombres de « À finaliser » en
  `Button` tertiaire appelant `useAccess().navigate` ; visibilité par `isNavItemVisible` et
  `modulesReady` ; `EmptyState` si aucune section ; aucun total ni somme affiché ; date du jour
  par `toISODate(new Date())`. Fichier de page sous 300 lignes. Point 19e : 53.
- Tests à écrire : aucun nouveau (règles en T5 et T9).
- Vérification : relecture ; build Docker frontend. Visuel en T11 ; contrôle connecté au point
  de contrôle 3 (dont « Marquer payée » qui fait sortir la facture de la section).
- Zone critique : non.
- Dépend de : T5, T9

### T11 - Ajouter les aperçus onboarding et tableau de bord
- Périmètre : `pages/kit/KitScreenPreview.tsx` (écrans `onboarding` et `tableau-de-bord`,
  enveloppe `PreviewLinkGuard`, lecture de `&etat=`, adaptateur dérivé pour `vide` et `erreur`) ;
  `pages/kit/previewOnboarding.ts` (nouveau : `/organizations/search`, `POST /organizations`,
  `POST /organizations/{id}/join-requests`) branché dans `previewApi.ts` ; `pages/KitPageData.ts`
  ou `previewApi.ts` (dates de validité sur quelques devis envoyés, échéances autour d'aujourd'hui
  sur quelques factures) ; `pages/KitPage.tsx` (liste et description).
- Taille estimée : 180 lignes.
- Fait quand : critères « Aperçus » pour ces deux écrans ; « Créer ma structure » et « Envoyer
  ma demande » donnent un toast ou l'état « Demande envoyée » sans toucher au store ; les liens
  du tableau de bord donnent un toast ; l'aperçu `devis` et les autres restent identiques (dates
  ajoutées sans effet visible ailleurs que sur les colonnes de date).
- Tests à écrire : aucun.
- Vérification : relecture ; build Docker frontend. **Point de contrôle 3** : déploiement du
  frontend ; `curl` 200 sur `/kit?ecran=onboarding` et `tableau-de-bord` ; contrôle à vue des
  états ; contrôle connecté du tableau de bord sur le serveur de test (sections, ouverture d'une
  ligne, création d'un devis puis envoi, « Marquer payée », changement d'organisation, rôle
  sans droit de vente si un compte de test existe, sinon dit non vérifié).
- Zone critique : non.
- Dépend de : T4 (`PreviewLinkGuard`), T8, T10

### T12 - Réécrire la vitrine sur les blocs, avec un texte écrit dans le front
- Périmètre : `components/landing/content.ts`, `SiteHeader.tsx`, `SiteHero.tsx`,
  `SiteFeatures.tsx`, `SiteInstall.tsx`, `SiteFooter.tsx` (nouveaux) ; `pages/LandingPage.tsx`
  réécrit (assemblage, plus aucun `fetch`).
- Taille estimée : 480 lignes.
- Fait quand : critères « Vitrine » de la spec ; barre : `Logo`, badge « AGPL-3.0 », liens
  Fonctionnalités / Installation / GitHub (masqués sous 640 px comme aujourd'hui), badge « Bêta »,
  bascule clair / sombre en `IconButton` avec nom accessible (P14), « Se connecter » (`/app` si
  jeton, sinon `/login`) ; héros : bandeau bêta privée en `Notice` avertissement, titre sans
  dégradé, sous-titre, texte « L'inscription sera bientôt disponible… », deux boutons (`Button`
  `asChild` sur `<a>`), pas de statistiques (P13) ; fonctionnalités : devis, factures Factur-X,
  suivi d'exécution, contrats et situations, clients et catalogue avec recherche d'entreprise,
  import IA, puis « À venir : achats, paie, comptabilité », un seul accent ; pas de Tarifs ;
  installation : prérequis, lien GitHub, licence, 4 étapes en `CodeBlock copyable` (bouton
  toujours visible, atteignable au clavier) ; pied : logo, slogan, lien Trustpilot, GitHub,
  Documentation, Signaler un bug (icône seule avec nom accessible sous 640 px), mention de
  licence. Aucun « € », « Premium », « Commencer gratuitement ». Titres en `text-display` /
  `text-title` (aucun jeton typographique nouveau). Points 19e : 2 et 3 (vitrine), 55 à 63.
- Tests à écrire : aucun (contenu statique ; le seul choix, `/app` ou `/login`, est une ligne).
- Vérification : relecture du texte contre les écrans existants (chaque fonctionnalité citée
  existe) ; build Docker frontend. Visuel au point de contrôle 4.
- Zone critique : non.
- Dépend de : -

### T13 - Supprimer l'ancienne vitrine
- Périmètre : suppression de `components/landing/LandingNav.tsx`, `LandingHero.tsx`,
  `LandingFeatures.tsx`, `LandingPricing.tsx`, `LandingOpenSource.tsx`, `LandingFooter.tsx`,
  `components/ThemeToggle.tsx`, `components/TrustpilotWidget.tsx`.
- Taille estimée : 730 lignes (suppressions seules).
- Fait quand : plus aucune référence à ces fichiers ; `grep -rl formStyles frontend/src` ne
  renvoie que `lib/formStyles.ts`.
- Tests à écrire : aucun.
- Vérification : relecture (grep des imports) ; build Docker frontend. **Point de contrôle 4** :
  déploiement du frontend, `curl` 200 sur `/` et absence d'appel à `/api/v1/platform/content`
  (onglet Réseau du navigateur automatisé).
- Zone critique : non.
- Dépend de : T12

### T14 - Vérifier l'étape entière et prendre les captures
- Périmètre : aucun code. Orchestrateur, exploitant, puis analyste pour la clôture.
- Fait quand :
  1. Greps des critères communs sur tous les fichiers créés ou modifiés par T1 à T13 (hors
     `components/ui/` et données fictives) : 0 hex ou `rgba`, 0 `gray-|slate-|amber-|green-|red-|
     emerald-|kerpta-`, 0 `text-[`, 0 `dark:`, 0 `formStyles` ; `grep -rl formStyles
     frontend/src` -> `lib/formStyles.ts` seul ; aucune icône hors `lucide-react` ;
     `index.html` et favicon inchangés (`git diff c714171 -- frontend/index.html frontend/public`).
  2. `19e` : 63 points, aucun `[ ]` ; bilan mis à jour.
  3. Détecteur `impeccable` sur les 5 aperçus et la vitrine : seul le « PTA » orange du logo.
  4. Serveur de test : build vert, `curl` 200 sur `/`, `/login`, `/callback`, `/kit` et les 5
     aperçus ; aucun conteneur en redémarrage (`docker ps`).
  5. Clavier seul sur chaque aperçu et la vitrine (Tab dans l'ordre, focus visible, Entrée /
     Espace, Échap ferme la fenêtre la plus haute du tableau de bord).
  6. Captures (voir ci-dessous).
  7. Analyste : clôture (spec 19 section « Écarts décidés pendant l'étape 6 » et étape cochée,
     specs 00, 01, 03, 05, 07, 08, `CLAUDE.md` section structure et étape en cours, équivalents
     `docs/Humain/`), puis tableau de l'usine.
- Vérification : compte rendu de l'orchestrateur avec la liste des captures et ce qui n'a pas pu
  être vérifié connecté.
- Zone critique : non.
- Dépend de : T1 à T13

**Prise des captures** (navigateur automatisé MCP côté orchestrateur, sur l'URL du serveur de
test, sans session) :
- Tailles : 1440 x 900 (desktop) et 390 x 844 (mobile). Thème : la page lit
  `localStorage.kerpta_theme` au chargement ; poser `'dark'` ou `'light'` par script puis
  recharger (ou cliquer la bascule de l'aperçu ou de la vitrine).
- Obligatoires (24) : `/`, `/kit?ecran=connexion`, `retour-connexion`, `invitation`,
  `onboarding`, `tableau-de-bord`, chacune en desktop et 390 px, clair et sombre, pleine page.
- États (desktop clair, une capture chacun) : connexion `chargement`, `aucun`, `erreur` ;
  retour-connexion `erreur` ; invitation `chargement`, `nominative`, `invalide`, `acceptee` ;
  onboarding `creation` après saisie de « 123456789 » et « Rechercher », `rejoindre` après envoi
  (« Demande envoyée ») ; tableau de bord `vide`, `erreur`, et une ligne ouverte.
- À 390 px, vérifier en plus l'absence de défilement horizontal
  (`document.documentElement.scrollWidth <= innerWidth`) sur chaque capture obligatoire.
- Les fichiers sont joints au compte rendu ; aucune capture d'écran connecté ne contient de
  donnée réelle d'un client.

## Ordre et points de contrôle

```
T1 -> T2 -> T3 -> T4 [contrôle 1 : entrée]
T5, T6 -> T7 -> T8 [contrôle 2 : onboarding]
T9 -> T10 -> T11 [contrôle 3 : tableau de bord et aperçus]
T12 -> T13 [contrôle 4 : vitrine]
T14
```
T5, T6, T9 et T12 n'ont pas de dépendance amont : ils peuvent être pris plus tôt, mais un seul
développeur à la fois (pas de code en parallèle).

## Décisions prises par l'architecte (réversibles)

- Pages Config Kerpta (`/app/config/api-keys`, `/app/config/ai`) restent accessibles à un
  super-admin sans organisation : elles ne dépendent pas d'une organisation, la barre latérale
  les propose déjà, et l'intention de P8 vise les pages dont les appels échouent.
- « À finaliser » compte les avoirs en brouillon ou validés avec les factures : la page
  Factures, vers laquelle mène le nombre, les liste aussi. « Factures à encaisser » les exclut
  (spec).
- Libellé d'un rôle inconnu : clé avec majuscule initiale (comportement du sélecteur), au lieu
  de la clé brute de l'ancienne invitation.
- États des aperçus choisis par `&etat=` dans l'adresse (pas de sélecteur à l'écran).
- Liens internes neutralisés dans les aperçus par `PreviewLinkGuard`, y compris le logo (les
  aperçus des étapes 3 à 5 en profitent).
- `react-hook-form`, `@hookform/resolvers` et `zod` ne sont plus importés dans `src/` après T8.
  On ne les retire pas ici (changement de dépendances) : ajouté au tableau pour l'étape 7.

## Renvois à l'analyste (non bloquants, à reporter dans la spec)

1. Exception P8 pour les pages Config Kerpta du super-admin (point 31 de `19e` coché `[~]`).
2. Paramètre `&etat=` des aperçus et neutralisation des liens internes : précision du critère
   « Chaque état listé est consultable ».
3. Comptage des avoirs dans « À finaliser ».

## Décisions du propriétaire

Aucune. Rien d'irréversible, pas de dépendance, pas de contrat d'API ni de schéma modifié.

## Risques

| Risque | Effet | Comment on le saura | Parade |
|---|---|---|---|
| Modules chargés après les organisations | `/invoices` appelé une fois alors que le module Factures est coupé | Onglet Réseau, organisation avec Factures désactivé (contrôle 3) | `modulesReady` dans le contexte, `enabled` des hooks (T5, T9) |
| Destination après connexion détournée par un jeton forgé en sessionStorage | Redirection vers un chemin inattendu | Tests `postLoginDestination` (T1), relecture T2 | Seule destination `/invite/{jeton conforme}` ou `/app` |
| Garde P8 trop large ou trop étroite | Page métier montée sans organisation, ou super-admin bloqué | Tests `needsOnboarding` (T5), contrôle 2 avec un compte neuf | Règle pure unique, évaluée avant toute correspondance |
| Barrière de taille sur T8 et T13 (suppressions comptées) | Commit refusé | `usine.py` au commit | Estimations 690 et 730 ; si dépassement, sortir `AppShell` de T8 dans un commit propre |
| Données fictives modifiées (T11) | Aperçu `devis`, `factures` changés | Contrôle à vue des aperçus existants au contrôle 3 | Ajout de dates seulement, aucun statut ni montant changé |
| Statuts `partial` et `overdue` jamais posés (H2) | « Factures à encaisser » ne montre que les envoyées | Attendu ; dit dans la note de livraison | Requêtes déjà prévues pour le jour où ils le seront |
| Aucun compte de test sans droit de vente ou sans organisation | Critères employee et P8 non vérifiés connectés | Note de livraison | Couverts par les tests de règles (T5) ; dits non vérifiés sinon |
| Tests vitest seulement dans le build Docker | Un test rouge n'est vu qu'au build | Journal de `docker compose build frontend` | Build après chaque tâche, avant le déploiement |
| Texte de la vitrine | Emmanuel le corrige après relecture | Sa relecture sur le serveur de test (en attente au tableau) | Texte isolé dans `content.ts` : retouche d'un seul fichier |
