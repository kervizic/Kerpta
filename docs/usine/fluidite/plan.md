# Plan - Fluidité de l'affichage et données gardées sur l'appareil

Spec : `docs/usine/fluidite/spec.md` (`762b89d`), suite de `docs/usine/navigation/spec.md` (T1 à T7 et T9 acceptés, dernier code `88cad39`). Questions 1 à 4 de la spec : réponses par défaut appliquées (demande d'Emmanuel d'avancer). Plan écrit sur `beta` à `762b89d`, code lu : `lib/query.ts`, `router.tsx`, `AppShell.tsx`, `shell/routes.tsx`, `shell/AppFrame.tsx`, `shell/Sidebar.tsx`, `authStore.ts`, `moduleStore.ts`, `lib/api.ts`, `lib/orgApi.ts`, `lib/apiContext.tsx`, `useQuotes.ts`, `useInvoices.ts`, `useClients.ts`, `useQuoteForm.ts`, `QuoteOverlay.tsx`, `InvoiceOverlay.tsx`, `ClientOverlay.tsx`, `ObjectFrame.tsx`, `DocumentFooter.tsx`, `ReadOnlyScope.tsx`, `blocks/Page.tsx`, `blocks/States.tsx`, `blocks/AutoSave.tsx`, `blocks/DataList.tsx` (lignes), `QuotesPage.tsx`, `DashboardPage.tsx` (appels), `KitScreenPreview.tsx` (client de requêtes propre à l'aperçu), `.captures/scripts/capture_step7_apres.py`. TanStack Query au verrou : 5.108.7 (`dehydrate`, `hydrate`, `onlineManager` exportés).

## Approche retenue

1. **Persistance : `dehydrate` / `hydrate` du paquet déjà installé, lecture synchrone de `localStorage` avant le premier rendu.** Une copie par (utilisateur, société), filtrée par une liste fermée de racines de clés et nettoyée des champs bancaires et secrets par des fonctions pures ; une petite colle (`lib/deviceCache.ts`) restaure au démarrage et au changement d'utilisateur ou de société, et écrit au plus une fois par seconde.
2. **Ouverture immédiate : ni `placeholderData` ni `initialData`, une « donnée de départ » distincte lue une fois dans le cache des listes du même objet et de la même société** (`findListed` puis `quoteStart` / `invoiceStart` / `clientStart`), qui ne remplit que titre, statut, client et TTC ; le reste de l'écran est un squelette à la forme des sections. Le formulaire n'est construit que depuis la version du serveur reçue dans l'onglet (`dataUpdatedAt >= TAB_STARTED_AT`).
3. **Hors connexion : un état de connexion (navigateur + dernière requête) dans un petit store, alimenté par `lib/api.ts`**, qui refuse aussitôt toute écriture hors connexion ; mutations TanStack en `networkMode: 'always'` (jamais mises en attente), requêtes laissées en `online` (mises en pause, reprises au retour du réseau).
4. Cadre sans rond : `Suspense` propre à `/app` avec un squelette de coque, coque affichée sans attendre la liste des sociétés, gabarit titré pendant le chargement du code d'une page, code des pages de la barre latérale préchargé après le premier affichage.
5. C'est le plus court : aucune dépendance, aucun changement du serveur, aucune modification de `components/ui/`, la logique testable est entièrement dans `src/lib/` (trois fichiers de tests rouges), et la navigation (garde, saisie mise de côté de T9, `useLeaveGuard`) n'est touchée qu'au point de construction du formulaire.

## Approches écartées

**Persistance par le module officiel** (`@tanstack/react-query-persist-client` + `@tanstack/query-sync-storage-persister`, deux paquets de quelques Ko).
- Ce qu'il change : `PersistQueryClientProvider` à la racine, un « persister » unique avec `maxAge`, `buster`, limitation d'écriture.
- Ce qu'il coûte : deux dépendances (contraire à D1 et CA4.3, il faudrait faire changer la spec) ; restauration asynchrone (`isRestoring`) : le premier rendu se fait sans données, l'inverse de B1.11 et B2.3 ; une seule clé de stockage pour tout le client, donc la séparation par utilisateur et par société, le nettoyage des IBAN et la liste fermée restent à écrire nous-mêmes dans `dehydrateOptions` et `serialize`, et le persister doit être recréé à chaque changement d'utilisateur ou de société.
- Ce qu'il rend difficile : l'échéance comptée depuis la dernière réponse du serveur (B2.4), qui n'est pas son `maxAge` (compté depuis l'écriture). Il ne retire presque aucune ligne de ce que la spec exige.

**Persistance en IndexedDB** (sans dépendance, API native) : asynchrone comme ci-dessus, donc premier rendu vide ; plus de code (ouverture de base, transactions). Gardée en repli si le quota de `localStorage` (environ 5 Mo par origine) se révèle insuffisant (risque noté).

**Ouverture par `initialData` depuis la liste** : écrit l'objet partiel dans le cache sous la clé du détail ; il est alors pris pour un détail complet (lignes absentes lues comme « aucune ligne », totaux à 0,00 affichés : fausse information, contraire à D2), il serait gardé sur l'appareil tel quel, et `staleTime` / `initialDataUpdatedAt` doivent être réglés pour forcer la relecture.

**Ouverture par `placeholderData` depuis la liste** : n'écrit pas dans le cache et donne `isPlaceholderData`, mais le type impose un `QuoteDetail` complet : il faudrait fabriquer des lignes vides et des totaux, que l'écran afficherait (0,00 €) ou qu'il faudrait masquer partout par `isPlaceholderData`. La donnée de départ séparée est plus courte et ne peut pas se faire passer pour le détail.

**Coque chargée sans découpage** (import direct d'`AppShell` dans `router.tsx`) : supprime l'attente du code de la coque mais alourdit la vitrine et la connexion de tout le code de l'application. Écartée au profit d'un squelette de coque léger.

## Contrats

### 1. Cache : `frontend/src/lib/queryCache.ts` (nouveau, pur)

```ts
import type { QueryKey } from '@tanstack/react-query'

export type CacheEntry = readonly [QueryKey, unknown]
export type DetailRoot = 'quotes' | 'invoices' | 'clients'
export const PREFETCH_FRESH_MS = 30_000

/** [root, org, 'detail', id] : la clé que lisent useQuote, useInvoice, useClient et la préparation au survol. */
export function detailKey(root: DetailRoot, org: string | null, id: string): QueryKey
/** Objet `id` trouvé dans une entrée [root, org, ...] autre que 'detail' : `data.items` (listes, tableau de bord) ou `data` tableau (options de clients). null si org null, autre société, ou absent. */
export function findListed<T extends { id: string }>(entries: readonly CacheEntry[], root: DetailRoot, org: string | null, id: string): T | null
/** Faux hors connexion ; faux si la donnée a moins de 30 s ; vrai sinon (absente comprise). */
export function shouldPrefetch(input: { offline: boolean; updatedAt: number | undefined; now: number }): boolean

// T2
/** Retire `ids` de `items`, `total` diminué du nombre réellement retiré ; undefined -> undefined. */
export function withoutRows<T extends { items: { id: string }[]; total: number }>(data: T | undefined, ids: readonly string[]): T | undefined
/** Fusion superficielle d'un PATCH dans une fiche, ou dans l'élément `id` d'une liste (contacts). */
export function withPatch<T extends object>(data: T | undefined, patch: Record<string, unknown>): T | undefined
export function withItemPatch<T extends { id: string }>(items: T[] | undefined, id: string, patch: Record<string, unknown>): T[] | undefined
/** Version reçue du serveur dans cet onglet : pas une donnée de remplacement, et reçue après le démarrage de l'onglet. */
export function isConfirmed(input: { updatedAt: number; tabStartedAt: number; isPlaceholder: boolean }): boolean
```

`lib/query.ts` exporte `TAB_STARTED_AT = Date.now()` (lu au chargement du module) ; `gcTime` passe à 24 h (T1) ; `mutations: { networkMode: 'always' }` (T2).

### 2. Donnée de départ : `frontend/src/lib/objectStart.ts` (nouveau, pur)

```ts
export interface ObjectStart {
  title: string                       // « Devis DV-2026-0012 », « Facture PF-... », « Avoir AV-... », nom du client ; sinon « Devis », « Facture », « Client »
  status: string | null
  clientName: string | null
  totalTtc: Quote['total_ttc'] | Invoice['total_ttc'] | null
}
export function quoteStart(listed: Quote | null): ObjectStart
export function invoiceStart(listed: Invoice | null): ObjectStart
export function clientStart(listed: { id: string; name: string } | null): ObjectStart
```

Titres factorisés (un seul exemplaire, utilisé par la donnée de départ et par l'écran chargé) : `quoteTitle(q: Pick<Quote, 'number'>)` dans `lib/quotes.ts`, `invoiceTitle(i: Pick<Invoice, 'is_credit_note' | 'number' | 'proforma_number'>)` dans `lib/invoices.ts` (reprend `invoiceTypeLabel` et `invoiceNumber`).

Profil par défaut à l'arrivée des profils (B1.6, CA2.4), dans `lib/billing.ts` :

```ts
/** `apply` pose le profil par défaut sur la base, qui devient la nouvelle base ; chaque champ du formulaire
 *  encore égal à l'ancienne base (non saisi) prend la valeur de la nouvelle, les champs saisis sont gardés.
 *  Sans profil par défaut : rien ne change. */
export function seedDefaultProfile<F extends object>(
  form: F, baseline: F,
  profiles: readonly { id: string; is_default?: boolean | null }[],
  apply: (form: F, profileId: string) => F,
): { form: F; baseline: F }
```

`useQuoteForm` et `useInvoiceForm` l'appellent à l'arrivée des profils sur une création, avec leur fonction d'application de profil existante en `apply` (profil, pied de page, mode de règlement, délai, échéance recalculée depuis la date d'émission, RIB : `docs/Agent/19b`, points 32 et 33) ; le choix explicite d'un profil garde `applyProfile`. Reste relevé en revue (au tableau) : le formulaire est remplacé par valeur (`setForm(next)`), pas par fonction de mise à jour, et une échéance changée dans la fraction de seconde qui précède l'arrivée des profils peut être recalculée.

### 3. Coque : `frontend/src/components/app/shell/nav.ts` (complété, pur)

```ts
/** Titre de la section d'un chemin pour le gabarit d'attente : libellé de la barre latérale ou du module annoncé ; « Tableau de bord » par défaut. */
export function pageTitleFor(path: string): string
/** Chemins des pages visibles dans la barre latérale (tableau de bord, sections, configuration), pour le préchargement du code. */
export function sidebarHrefs(rules: NavRules): string[]
/** 'routes' : la page peut se monter (sociétés connues, ou société active connue de l'appareil) ; 'waiting' : gabarit d'attente. */
export function shellContent(orgs: readonly unknown[] | null, activeOrgId: string | null): 'routes' | 'waiting'
```

`shell/routes.tsx` : une table `PAGE_IMPORTS: Record<string, () => Promise<{ default: ComponentType }>>` d'où sont tirés les `lazy` existants, et `preloadPages(hrefs: string[]): void` (appelle les imports, sans effet de bord sur le rendu). `PageFallback` devient `Page` avec `title={pageTitleFor(path)}` et un squelette.

### 4. Hooks (T1)

`frontend/src/hooks/useObjectCache.ts` (nouveau, générique, utilisé par les trois domaines) :

```ts
/** Objet lu une fois à l'ouverture dans les listes en cache de la société active (findListed). */
export function useListed<T extends { id: string }>(root: DetailRoot, id: string | null): T | null
/** Préparation : prefetchQuery(detailKey(root, org, id), get(url(id))) si shouldPrefetch. */
export function usePrefetchDetail(root: DetailRoot, url: (id: string) => string): (id: string) => void
```

`useQuote`, `useInvoice`, `useClient` passent à `detailKey(...)` (même clé qu'aujourd'hui, valeur inchangée). Exports ajoutés : `useQuoteStart(id)`, `usePrefetchQuote()` (`useQuotes.ts`), `useInvoiceStart(id)`, `usePrefetchInvoice()` (`useInvoices.ts`), `useClientStart(id)`, `usePrefetchClient()` (`useClients.ts`).

### 5. Kit de blocs (T1, T2)

- `DataList` : prop `onRowIntent?: (row: T) => void`, appelée sur survol, focus et toucher d'une ligne (table et cartes). T2 : actions de sélection désactivées hors connexion.
- `AppLink` : prop `onIntent?: () => void` (survol, focus, toucher) pour les liens vers un objet du lot 1 (client d'un document, devis ou facture d'origine).
- `States.tsx` : `SectionSkeleton({ title, shape, children? })`, `shape: 'fields' | 'table' | 'totals'` : une `Section` titrée dont le contenu est un squelette à la taille de la section (grille de champs, en-tête de tableau puis trois lignes, colonne de totaux à droite) ; `children` = faits connus affichés au-dessus (client, TTC). T2 : `ErrorState` inchangé, les écrans lui passent le texte de `loadState`.
- `DocumentSkeleton({ start: ObjectStart })` (`components/app/documents/`, T1) : corps d'un devis ou d'une facture en attente, commun aux deux écrans : `SectionSkeleton` « En-tête » (`fields`, avec client et TTC de la donnée de départ s'ils sont connus), « Lignes » (`table`), « Récapitulatif » (`totals`).
- `Page` (T2) : hors connexion, `Notice` « Hors connexion : consultation seule... » sous l'en-tête, et `actions` / `footer` désactivés. Le pied est rendu dès qu'un `footer` est fourni, même vide : barre d'actions présente à l'ouverture (B1.10).
- Ces blocs lisent l'état de connexion par `useOffline()` (contrat 6), comme `Page` lit déjà `useInApp()`.

### 6. Connexion : `frontend/src/lib/connection.ts` (nouveau, pur) et `frontend/src/stores/connectionStore.ts` (nouveau)

```ts
export interface ConnectionState { navigatorOnline: boolean; reachable: boolean }    // reachable : faux après une erreur réseau, vrai à la réponse suivante
export type ConnectionEvent = 'browser-online' | 'browser-offline' | 'network-error' | 'server-response'
export function nextConnection(s: ConnectionState, e: ConnectionEvent): ConnectionState   // 'browser-online' ne rend pas reachable ; toute réponse HTTP (4xx, 5xx compris) le rend
export function isOffline(s: ConnectionState): boolean
/** Vrai quand le navigateur se dit en ligne et que le serveur n'a pas répondu depuis l'erreur réseau : il faut sonder. */
export function shouldProbe(s: ConnectionState): boolean

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export function sendDecision(method: HttpMethod, offline: boolean): 'send' | 'refuse'      // GET toujours 'send' ; écriture hors connexion : 'refuse', jamais d'attente

export type WriteAction =
  | 'create' | 'save' | 'send' | 'validate' | 'accept' | 'invoice' | 'duplicate' | 'archive'
  | 'mark-paid' | 'credit-note' | 'delete' | 'import' | 'client-field' | 'contact' | 'pdf'
/** immediate vrai : archive, client-field, contact (B1.9) ; faux pour toutes les autres, qui ne touchent pas le cache avant la réponse. */
export const WRITE_ACTIONS: Record<WriteAction, { immediate: boolean }>
export function actionAllowed(action: WriteAction | 'read', offline: boolean): boolean

export const OFFLINE_NOTICE = 'Hors connexion : consultation seule. Les modifications redeviennent possibles au retour du réseau.'
export const OFFLINE_EMPTY = 'Pas de connexion. Cet écran n’a pas été gardé sur cet appareil.'
export const MENTION_DELAY_MS = 2_000
export function formatDataDate(ms: number): string                       // « 16/12/2026 à 14:32 », heure de l'appareil
export function connectionMention(i: { offline: boolean; updatedAt: number | null; confirmed: boolean; waitedMs: number }): string | null
export function loadState(i: { hasData: boolean; isError: boolean; offline: boolean }): 'ready' | 'loading' | 'offline-empty' | 'error'

/** B1.7 : modifiable seulement en ligne, sur la version du serveur de l'onglet, statut modifiable ; création : en ligne. */
export function canEditDocument(i: { isNew: boolean; editableStatus: boolean; confirmed: boolean; offline: boolean }): boolean
```

`connectionStore` (Zustand, aucun import de `lib/api`) : `state: ConnectionState`, `lastOkAt: number | null`, `screen: { updatedAt: number; confirmed: boolean } | null`, `report(e: ConnectionEvent, ok?: boolean)`, `setScreen(...)` ; écoute `online` / `offline` du navigateur ; `useOffline(): boolean`. Retour du réseau (B2.7) : à l'événement `online`, et toutes les 10 s (`PROBE_INTERVAL_MS`) si `shouldProbe(state)`, `queryClient.refetchQueries({ type: 'active' })` relit les écrans actifs ; la première réponse rend le serveur joignable. Ce branchement (au chargement du module) n'est pas testé, seule `shouldProbe` l'est (`connectionProbe.test.ts`). `lib/api.ts` (`request`) : `sendDecision` avant `fetch` (refus = `ApiError` levée aussitôt, message d'erreur habituel par `httpError`), `network-error` sur exception de `fetch`, `server-response` sur toute réponse, `lastOkAt` sur réponse `ok`. `hooks/useScreenData.ts` (nouveau) : `useScreenData(queries: { dataUpdatedAt: number; data: unknown }[])` publie la plus ancienne date de la donnée principale de l'écran (liste, objet ; tableau de bord : ses requêtes) et la retire au démontage ; `loadView(hasData, isError, offline, errorText)` rend `{ state, loading, error }` (texte d'erreur : `OFFLINE_EMPTY` hors connexion sans donnée, sinon celui de l'écran) ; `useScreenLoad(query, errorText)` réunit pour un écran `useScreenData`, `useOffline`, `confirmed` (`isConfirmed` sur la donnée de la requête) et `loadView`. `shell/ConnectionMention.tsx` (nouveau) : texte de `connectionMention` dans la barre du haut (`SidebarInsetTopbar`, enfant, sans modifier le composant).

### 7. Données gardées : `frontend/src/lib/deviceData.ts` (nouveau, pur) et `frontend/src/lib/deviceCache.ts` (nouveau, colle)

Stockage du navigateur (contrat de la spec, noms choisis ici) :

| Clé `localStorage` | Valeur | Effacée par |
|---|---|---|
| `kerpta_device_setting:<userId>` | `off`, `1`, `7`, `30` | jamais (préférence de l'appareil) ; `off` seulement si choisi |
| `kerpta_device_seen:<userId>` | date en ms de la dernière réponse réussie du serveur | effacement global, échéance |
| `kerpta_device_data:<userId>:<orgId>` | `DeviceSnapshot` en JSON | effacement global, échéance, `off` |

Clés existantes inchangées (`supabase_access_token`, `kerpta_user`, `kerpta_active_org`, sections de la barre latérale, thème) et jamais effacées par ce sujet ; la saisie mise de côté de T9 est dans `sessionStorage`, non touchée.

```ts
export type Retention = 'off' | '1' | '7' | '30'
export const SETTING_PREFIX = 'kerpta_device_setting:'
export const SEEN_PREFIX = 'kerpta_device_seen:'
export const DATA_PREFIX = 'kerpta_device_data:'
export const MAX_DETAILS = 200                                      // détails gardés au plus, les plus récents
export const KEPT_ROOTS: readonly string[]                          // 'quotes', 'invoices', 'clients', 'quote-document-types', 'billing-profiles', 'vat-rates', 'units', 'document-columns', 'org-vat-regime', 'payment-methods'
export function settingKey(userId: string): string
export function seenKey(userId: string): string
export function dataKey(userId: string, orgId: string): string
export function readRetention(raw: string | null): Retention        // autre valeur ou absence -> 'off'
export function retentionMs(r: Retention): number                   // 'off' -> 0
export function isExpired(lastResponseAt: number | null, r: Retention, now: number): boolean   // vrai si 'off', aucune réponse, ou now - last >= durée
/** Seuil de réception après un changement de réglage : 'off' -> now (seules les données relues ensuite seront gardées) ; autre durée -> previous inchangé. */
export function eraseThreshold(previous: number, r: Retention, now: number): number
/** Requête réussie reçue au seuil ou après (status 'success' et dataUpdatedAt >= threshold). */
export function isReceivedSince(state: { status: string; dataUpdatedAt: number }, threshold: number): boolean
export function isKeptQuery(key: QueryKey, orgId: string): boolean   // racine dans KEPT_ROOTS, key[1] === orgId, et key[2] ni 'lines' ni 'mapper' (Import IA rangé sous 'quotes', exclu)
/** Paire sous laquelle l'onglet lit et écrit, seulement si son jeton est encore celui du stockage (storedToken) ; sinon null. */
export function ownerPair(state: { token: string | null; user: { id: string } | null; activeOrgId: string | null }, storedToken: string | null): { userId: string; orgId: string } | null
export function scrub<T>(value: T): T                               // retire récursivement `bank_details`, toute clé commençant par `bank_account` et toute clé /iban|bic|token|secret|password|api_key/i
export interface DeviceSnapshot {
  v: 1; userId: string; orgId: string; savedAt: number
  queries: DehydratedState                                          // requêtes réussies gardées, nettoyées
  orgs: OrgMembership[] | null; modules: Record<string, boolean> | null
}
export function buildSnapshot(i: { userId: string; orgId: string; now: number; queries: DehydratedState; orgs: OrgMembership[] | null; modules: Record<string, boolean> | null }): DeviceSnapshot
export function readSnapshot(raw: string | null, expect: { userId: string; orgId: string; hasSession: boolean; retention: Retention; lastResponseAt: number | null; now: number }): DeviceSnapshot | null
  // null si : JSON faux, v différent, autre utilisateur ou société, sans session, réglage 'off', échéance passée ; requêtes d'une autre société retirées
export function clearDeviceData(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): void   // toutes les clés DATA_PREFIX et SEEN_PREFIX, tous utilisateurs ; jamais SETTING_PREFIX
```

`lib/deviceCache.ts` (non pur ; importe directement `authStore`, `connectionStore` et `moduleStore`, et `hasSession` de `lib/api.ts`, sans cycle au livré) :

```ts
export function startDeviceCache(qc: QueryClient): void   // appelée dans main.tsx avant le rendu
export function getRetention(userId: string): Retention
export function setRetention(userId: string, r: Retention): void   // erasedAt = eraseThreshold(...) ; 'off' -> clearDeviceData ; autre durée -> écriture immédiate, échéance vérifiée
export function clearAllDeviceData(): void                         // bouton « Effacer »
```

Comportement de la colle (livré) :
- Paire courante = `ownerPair(authStore, localStorage[supabase_access_token])` : un onglet dont le jeton n'est plus celui du stockage (déconnexion ou 401 ailleurs, autre connexion) ne lit ni n'écrit plus, sans message.
- Restauration synchrone au démarrage et à chaque changement de (jeton, utilisateur, société active) : échéance vérifiée, `readSnapshot`, puis `hydrate` des seules requêtes absentes de la mémoire de l'onglet (jamais par-dessus une donnée en mémoire) ; si `orgs` est encore `null`, `authStore.setState({ orgs, permissions })` avec les permissions de la société active de la copie ; si le `moduleStore` n'est pas déjà sur cette société, `moduleStore.setState({ config, orgId, loading: false })` (la coque relance aussitôt `loadModules`, qui repasse `loading` à vrai). Au changement de paire, une écriture en attente est abandonnée.
- Écriture `dehydrate` (requêtes réussies reçues après le dernier effacement : `isReceivedSince(state, erasedAt)`) + `buildSnapshot` au plus une fois par seconde sur les événements du cache, et au passage de l'onglet en arrière-plan ; rien si le réglage est `off` ; `lastOkAt` du `connectionStore` recopié dans `seenKey` avant le contrôle d'échéance ; modules gardés seulement s'ils sont chargés pour la société active.
- Échéance vérifiée au démarrage, au retour sur l'onglet (`visibilitychange`) et à chaque écriture : échue, seules les copies et la date de l'utilisateur concerné sont effacées (toutes ses sociétés), et `erasedAt` est posé.
- `setRetention(off)` : `erasedAt` posé (`eraseThreshold`) et `clearDeviceData` (toutes les copies) ; autre durée : `erasedAt` inchangé, écriture immédiate (échéance vérifiée). `clearAllDeviceData` : `clearDeviceData` et `erasedAt` posé ; réglage inchangé.
- Quota dépassé : copie de la paire retirée, rien d'autre (aucun `console.log`). L'aperçu `/kit` a son propre `QueryClient` : jamais gardé.

`authStore.logout` : `clearDeviceData(localStorage)` et `queryClient.clear()` (mémoire de l'onglet vidée : avec 24 h de mémoire, un autre compte ne doit rien voir, CA3.6). Une réponse 401 (`handle401`) n'efface rien.

Menu du profil (`shell/Sidebar.tsx`) : props optionnelles `retention?: Retention`, `onRetentionChange?`, `onClearDeviceData?` (absentes dans l'aperçu : pas d'entrée) ; entrée « Données sur cet appareil » en sous-menu (`DropdownSub`, `DropdownSubContent checkedIndex` de `components/ui/dropdown`, non modifié) : « Désactivé », « 1 jour », « 7 jours (conseillé) », « 30 jours », puis « Effacer les données de cet appareil » qui ouvre `ConfirmDialog` (texte et boutons de B2.5).

## Tâches

Taille comptée hors tests et documentation (`taille_max` 800). Rien en local : chaque commit est vérifié par les contrôles GitHub (`frontend`, `backend`) après envoi. Chaque tâche fait deux commits : (1) tests rouges seuls, job `frontend` rouge (fonctions absentes : `tsc`), SHA rouge dans la note ; (2) code, mêmes tests verts sans modification, tests existants verts sans modification de leurs attentes (CA4.2). Si un commit de code dépasse 800 lignes, le développeur le coupe en deux commits ordonnés de la même tâche, sans dérogation. Aucune zone critique touchée (`money.ts`, `documentLines.ts`, backend inchangés). Aucun fichier de `backend/`, de `components/ui/` ni `package.json` modifié (CA5.1, CA4.3).

### T1 - Ouvrir chaque écran sans page grise ni rond de chargement
- Périmètre : `lib/queryCache.ts` (partie T1), `lib/objectStart.ts` (nouveaux) ; `lib/query.ts` (`gcTime` 24 h, `TAB_STARTED_AT`) ; `lib/quotes.ts` (`quoteTitle`), `lib/invoices.ts` (`invoiceTitle`), `lib/billing.ts` (`seedDefaultProfile`) ; `hooks/useObjectCache.ts` (nouveau), `useQuotes.ts`, `useInvoices.ts`, `useClients.ts` (clé `detailKey`, données de départ, préparation) ; `blocks/DataList.tsx` (`onRowIntent`), `blocks/AppLink.tsx` (`onIntent`), `blocks/States.tsx` (`SectionSkeleton`), `blocks/index.ts` ; `quotes/QuoteOverlay.tsx`, `quotes/useQuoteForm.ts`, `invoices/InvoiceOverlay.tsx`, `invoices/useInvoiceForm.ts`, `invoices/InvoiceHeaderFields.tsx`, `quotes/QuoteHeaderFields.tsx` ou `documents/ClientField.tsx` (lien client et lien d'origine avec `onIntent`), `clients/ClientOverlay.tsx` (titre, sections en squelette) ; `pages/app/QuotesPage.tsx`, `InvoicesPage.tsx`, `ClientsPage.tsx`, `DashboardPage.tsx` (`onRowIntent`, « À finaliser » en squelette sur trois colonnes) ; `shell/nav.ts` (contrat 3), `shell/routes.tsx` (`PAGE_IMPORTS`, `preloadPages`, `PageFallback` titré), `shell/ShellSkeleton.tsx` (nouveau, importe seulement `ui/skeleton` et `cn`), `router.tsx` (`Suspense` propre à `/app` avec `ShellSkeleton` ; `LoadingScreen` reste pour les pages publiques), `AppShell.tsx` (plus de `Loader2` ; `shellContent` ; `preloadPages(sidebarHrefs(rules))` après le premier affichage, en `requestIdleCallback` ou `setTimeout`), `shell/Sidebar.tsx` (sélecteur et entrées en squelette tant que `orgs === null`).
- Fait quand : B1.1 à B1.6, B1.8 (hors critère « hors connexion », branché en T2 : T1 passe `!navigator.onLine`), B1.10, B1.11, D4, D5, D7 ; écran d'objet sans formulaire = gabarit complet (Retour, titre de départ, badge, `SectionSkeleton` « En-tête » avec client et TTC connus, « Lignes » en tableau, « Récapitulatif » en totaux, pied présent vide) ; aucune valeur d'un autre objet (clé `key={route.id}` conservée) ; contrôle « valeurs en dur » vrai sur les fichiers touchés.
- Tests à écrire (commit rouge, `frontend/src/lib/objectStart.test.ts` et `frontend/src/components/app/shell/shellLoading.test.ts`, nouveaux) :
  - CA2.1 : entrées de cache construites dans le test (`[['quotes', O1, 'list', {...}], { items: [Q1...] }]`, et `['quotes', O1, 'summary', 'pending', 'sent']`) ; `quoteStart(findListed(..., 'quotes', O1, Q1))` donne titre, statut `sent`, client, TTC `1200.00`, et l'objet rendu n'a que les quatre champs ; facture brouillon « Facture PF-... », validée « Facture FA-... », avoir « Avoir AV-... » ; client par `['clients', O1, 'list', ...]` et par `['clients', O1, 'options']` (tableau) ;
  - CA2.2 : détail complet de Q1 sous `['quotes', O1, 'detail', Q1]` et listes sans Q2 : départ de Q2 = `{ title: 'Devis', status: null, clientName: null, totalTtc: null }`, aucune valeur de Q1 dans `JSON.stringify` ; Q1 dans une liste de O2 seulement, société O1 : départ vide ; `org` null : vide ;
  - CA2.4 : `emptyQuoteForm`, `emptyInvoiceForm` (une ligne vide, formulaire complet) et `emptyCreateClientForm` sans aucune donnée serveur ; `seedDefaultProfile` sur un formulaire avec client et lignes saisis : seuls `billingProfileId` (et `footer` s'il était vide) changent, `footer` saisi gardé, sans profil par défaut formulaire identique ;
  - CA2.5 : `detailKey('quotes', O1, Q1)` égal à la clé de `useQuote` (même tableau que l'existant `['quotes', O1, 'detail', Q1]`) ; `shouldPrefetch` faux hors connexion, faux à 29 999 ms, vrai à 30 000 ms et sans donnée ;
  - `pageTitleFor` (`/app/devis/xyz` -> « Devis », `/app/journal` -> « Journal », `/app` -> « Tableau de bord ») ; `shellContent` (sociétés `null` + société active -> `routes`, `null` + aucune -> `waiting`, liste vide -> `routes`) ; `sidebarHrefs` respecte modules et permissions comme `visibleSections`.
- Taille estimée : 600 lignes (tests non comptés, environ 250).
- Zone critique : non
- Dépend de : -

### T2 - Écrire seulement sur la version du serveur, actions immédiates et hors connexion
- Périmètre : `lib/connection.ts` (nouveau), `lib/queryCache.ts` (partie T2), `stores/connectionStore.ts` (nouveau), `lib/api.ts` (`sendDecision`, événements de connexion), `lib/query.ts` (`mutations.networkMode: 'always'`) ; `hooks/useScreenData.ts` (nouveau) ; `hooks/useQuotes.ts`, `useInvoices.ts` (archivage immédiat : `onMutate` annule les lectures `[root, org, 'list']`, garde les données, applique `withoutRows` ; `onError` les remet ; `onSettled` relit), `useClients.ts` (`useUpdateClient` et `useContactMutations.update` : `withPatch` / `withItemPatch` sur la fiche ou les contacts, remise sur refus, puis relecture ; la valeur enregistrée revient dans `CommitInput` par sa resynchronisation existante) ; `useObjectCache.ts` (`shouldPrefetch` lit `useOffline`) ; `quotes/useQuoteForm.ts`, `invoices/useInvoiceForm.ts` (formulaire construit une fois quand `isConfirmed`, saisie mise de côté de T9 reprise à ce moment comme aujourd'hui ; avant, affichage en lecture depuis la donnée disponible) ; `quotes/QuoteOverlay.tsx`, `invoices/InvoiceOverlay.tsx` (`readOnly = !canEditDocument(...)`, `loadState`, PDF par `actionAllowed`), `clients/ClientOverlay.tsx` (champs et contacts dans un `<fieldset disabled>` à `display: contents` hors connexion, `loadState`) ; `blocks/Page.tsx` (`Notice`, actions et pied désactivés hors connexion), `blocks/DataList.tsx` (actions de sélection désactivées hors connexion), `documents/DocumentFooter.tsx` (actions désactivées hors connexion) ; `shell/ConnectionMention.tsx` (nouveau), `shell/AppFrame.tsx` (mention dans la barre du haut) ; pages `QuotesPage.tsx`, `InvoicesPage.tsx`, `ClientsPage.tsx`, `DashboardPage.tsx` (`useScreenData`, `loadState`, boutons « Nouveau » et « Import IA » par `actionAllowed`).
- Fait quand : B1.7, B1.9, B2.7, D3, D6, D13, D14 ; aucune écriture partie seule au retour du réseau (mutations jamais en pause, `api.ts` refuse) ; garde de modification (N6), `useLeaveGuard` et saisie mise de côté inchangés (le relecteur compare `isDirty` avant et après : la base n'est posée qu'avec le formulaire).
- Tests à écrire (commit rouge, `frontend/src/lib/connection.test.ts`, nouveau) :
  - CA2.3 : `canEditDocument` sur la table (nouveau / modifiable / non modifiable) x (confirmé / non) x (en ligne / hors connexion) ; `isConfirmed` : donnée de remplacement -> faux, `updatedAt` antérieur à `tabStartedAt` (copie de l'appareil) -> faux, égal ou après -> vrai ;
  - CA2.6 : `withoutRows` sur une liste de trois devis, `[Q1, Q2]` -> un devis, `total` diminué de 2, liste d'origine non modifiée (objet gardé identique, `toEqual` sur une copie prise avant) ; `withPatch` puis remise de la copie : valeur enregistrée ; `WRITE_ACTIONS` : `immediate` vrai exactement pour `archive`, `client-field`, `contact` ;
  - CA2.13 : `nextConnection` : navigateur hors ligne -> hors connexion ; `network-error` -> hors connexion ; puis `server-response` (avec un 4xx et un 5xx simulés par l'appelant) -> en ligne ; `browser-online` seul après `network-error` -> toujours hors connexion ;
  - CA2.14 : `actionAllowed` pour chaque `WriteAction` : vrai en ligne, faux hors connexion ; `'read'` toujours vrai ; `OFFLINE_NOTICE` exact ; `sendDecision` : `GET` -> `send` hors connexion, `POST`, `PUT`, `PATCH`, `DELETE` -> `refuse` hors connexion, `send` en ligne ;
  - CA2.15 : `formatDataDate` sur une date locale construite (`new Date(2026, 11, 16, 14, 32)`) -> « 16/12/2026 à 14:32 » ; `connectionMention` : hors connexion -> « Hors connexion - données du 16/12/2026 à 14:32 » ; en ligne non confirmée à 1 999 ms -> `null`, à 2 000 ms -> « Données du 16/12/2026 à 14:32 » ; confirmée -> `null` ; `loadState` hors connexion sans donnée -> `offline-empty`, et `OFFLINE_EMPTY` exact.
- Taille estimée : 470 lignes (tests non comptés, environ 200).
- Zone critique : non
- Dépend de : T1

### T3 - Garder les données sur l'appareil
- Périmètre : `lib/deviceData.ts`, `lib/deviceCache.ts` (nouveaux) ; `main.tsx` (`startDeviceCache(queryClient)` avant le rendu) ; `stores/authStore.ts` (`logout` : `clearDeviceData(localStorage)` et `queryClient.clear()`) ; `shell/Sidebar.tsx` (menu du profil, contrat 7) ; `AppShell.tsx` (réglage lu et écrit pour l'utilisateur courant, effacement ; la déconnexion passe déjà par `confirmLeave` puis `logout`).
- Fait quand : B2.1 à B2.6, B2.8 (rien de plus que la spec), D8 à D12, D15 ; données de (U1, O1) affichées au premier rendu après actualisation si le réglage est actif ; changement de société : copie de la nouvelle société restaurée ; écran gardé en lecture tant que sa version n'est pas relue (repose sur T2) ; aucun IBAN, BIC, clé ni PDF dans `localStorage` (relu par le relecteur sur `KEPT_ROOTS`).
- Tests à écrire (commit rouge, `frontend/src/lib/deviceData.test.ts`, nouveau ; stockage en mémoire, `QueryClient` réel du paquet construit dans le test puis `dehydrate`, sans composant) :
  - CA2.7 : `readRetention` sur `off`, `1`, `7`, `30`, `'14'`, `''`, `null` ; `settingKey(U1) !== settingKey(U2)`, réglage écrit pour U1 et lu pour U2 -> `off` ;
  - CA2.8 : `isExpired` : dernière réponse `new Date(2026, 11, 9, 10, 0)`, 7 jours : à `16/12 09:59` faux, à `10:00` vrai ; 1 jour et 30 jours de même ; `null` -> vrai ; 30 jours puis 1 jour avec une réponse il y a 2 jours -> vrai ;
  - CA2.9 : `clearDeviceData` sur un stockage contenant les clés de deux utilisateurs et deux sociétés, les clés d'`authStore` et les réglages : plus aucune clé `kerpta_device_data:` ni `kerpta_device_seen:`, réglages et clés d'`authStore` présents ; une réponse 401 n'appelle rien (aucune fonction d'effacement dans `handle401` : vérifié par le relecteur, pas de test de composant) ;
  - CA2.10 : `dataKey(U1, O1)` différent de `dataKey(U2, O1)` et de `dataKey(U1, O2)` ; instantané écrit pour (U1, O1), `readSnapshot` attendu (U2, O1) ou (U1, O2) -> `null`, (U1, O1) sans session -> `null` ;
  - CA2.11 : cache rempli par `setQueryData` sur `quotes`, `invoices` (avec `bank_details` `{ iban: 'FR7630006000011234567890189', bic: 'AGRIFRPP' }`), `billing-profiles` (avec `bank_account_iban`, `bank_account_bic`), `bank-accounts`, `config/api-keys` ou équivalent, `ai-config`, `storage`, `imports`, `catalog`, `contracts`, `executions`, une requête en erreur (`fetchQuery` rejeté) et une en cours ; `buildSnapshot` garde devis, factures sans `bank_details`, profils sans champs bancaires et rien d'autre ; `JSON.stringify` du résultat ne contient ni `iban`, ni `bic`, ni `token`, ni `secret`, ni `password`, ni `api_key` (casse ignorée), ni l'IBAN d'exemple ; un devis avec `refresh_token` le perd ; plus de `MAX_DETAILS` détails : les plus récents gardés ;
  - CA2.12 : `readSnapshot` -> `null` pour `off`, échéance passée, autre utilisateur, autre société, JSON faux, `v: 2` ; sinon instantané rendu, `dataUpdatedAt` des requêtes conservé (date de réception) et `hydrate` dans un `QueryClient` neuf rend les données sous les mêmes clés.
- Taille estimée : 420 lignes (tests non comptés, environ 250).
- Zone critique : non (à relire de près : séparation par utilisateur et société, filtre de ce qui est gardé, comme la fiche le demande pour l'isolation).
- Dépend de : T2

### T4 - Préparer les captures de navigation et de fluidité (sans commit)
- Périmètre : `.captures/scripts/capture_navigation.py` (nouveau, dossier ignoré par git : `.gitignore` ligne 61, `.captures/`). Aucun fichier du dépôt modifié, aucun commit, aucune barrière de l'usine concernée. Peut être écrit par un développeur de l'usine sans commit (le chef d'orchestre ne code pas, `CLAUDE.md`) ; le chef d'orchestre le lance après la mise en ligne.
- Modèle : `.captures/scripts/capture_step7_apres.py` (Playwright Python synchrone, `BASE = "https://kerpta.fr"`, contexte par taille et thème, thème par `localStorage`, journal des requêtes `/api/` et des erreurs de console, `json` de résultats). Usage : `python3 -I capture_navigation.py <dossier_navigation> <dossier_fluidite>` ; sorties par défaut `.captures/navigation/` et `.captures/fluidite/` (voir écart E1).
- Contenu :
  - aperçus `/kit` (sans session) pour Tableau de bord, Clients, Devis, Factures, Suivi, Contrats : liste, objet (`&adresse=/app/devis/<id>` des données fictives, lu dans `pages/kit/previewDocuments.ts`), création ; 390, 768, 1440 px ; clair et sombre ; mesures de la spec navigation CA3.1 à CA3.3, CA3.6 (gabarit, titre, badge, barre d'actions, aucun défilement horizontal, focus) ;
  - fluidité sur les aperçus (adaptateur factice à 180 ms par appel, sans serveur) : capture immédiate après le clic sur une ligne puis à 100 et 300 ms (CA3.1 : titre avec numéro, badge, Retour, sections et barre d'actions présents, jamais une zone faite de seules barres) ; vidéo (`record_video_dir`) de « Retour puis autre devis » pour CA3.2 image par image ; « Nouveau devis » (CA3.3) ; réseau du navigateur ralenti par CDP (`Network.emulateNetworkConditions`, profil « 3G lente ») pour le chargement du code d'une page jamais visitée (gabarit titré) ; décalage de mise en page cumulé par `PerformanceObserver('layout-shift')` injecté à l'ouverture d'un devis et du tableau de bord (CA3.4, seuil 0,1) ; `context.set_offline(True)` : `Notice` de consultation seule, actions désactivées, « Pas de connexion... » sur un écran jamais vu (CA3.5, partie sans session) ;
  - parties connectées (CA3.4 actualisation sur `/app/devis/<id>`, CA3.5 option à 7 jours, CA3.6 changement de compte et contenu de `localStorage`) : seulement si une session de test est fournie au lancement par variable d'environnement (jamais écrite dans le script ni dans les sorties, jamais affichée) ; sans elle, le script écrit « non vérifié » pour ces critères. Contrôle de `localStorage` : aucune chaîne `iban`, `bic`, `token` hors `supabase_access_token`, aucun PDF.
- Fait quand : script présent, lancé une fois contre `/kit` après mise en ligne ; résultats remis à l'analyste pour la clôture (CA3 dit « non vérifié » tant que ce n'est pas fait).
- Tests à écrire : aucun.
- Zone critique : non
- Dépend de : T3 (pour le lancement ; l'écriture peut se faire en parallèle de T1 à T3)

Clôture (hors tâches de code, par l'analyste, CA6.2) : spec de la fonctionnalité (écarts ci-dessous), specs 03, 19, 00, `navigation/spec.md`, inventaires 19a, 19b, 19c, 19e, `CLAUDE.md`, `.claude/rules/architecture.md` et `testing.md`, `TABLEAU.md`. La structure des dossiers ne change pas (nouveaux fichiers dans `lib/`, `hooks/`, `stores/`, `shell/` existants) : pas de tâche d'architecture à part.

## Décisions du propriétaire

Aucune ne bloque le code : pas de dépendance, pas de migration, pas de changement du serveur, pas de contrat public nouveau autre que le stockage du navigateur décrit par la spec.

- **Mise en ligne sur le serveur de test** pour CA3 (captures de T4) : attend son autorisation écrite, avec la ligne `AUTORISATION-HORS-PERIMETRE:` de sa main. Recommandation : autoriser le déploiement du frontend seul une fois T3 relu et vert (`beta` ne porte aucune migration au-delà de `0032`, déjà appliquée au serveur de test d'après `CLAUDE.md`).
- **Session de test pour les captures connectées** (CA3.4 à CA3.6) : à fournir par Emmanuel au lancement si il veut ces critères vérifiés ; sinon ils restent « non vérifiés ». Recommandation : un compte de test sans données réelles.

Décisions prises à sa place (réversibles) : `localStorage` plutôt qu'IndexedDB ; donnée de départ séparée plutôt que `placeholderData` ; blocs `Page`, `DataList`, `DocumentFooter` lisant l'état de connexion par `useOffline()` ; mémoire de l'onglet et copie de l'appareil vidées à la déconnexion (`queryClient.clear()` en plus de la spec, pour CA3.6) ; au plus 200 détails gardés par société ; mention du tableau de bord datée par la plus ancienne de ses requêtes ; noms des clés de stockage du contrat 7.

## Écarts entre la spec et le faisable

- **E1. Dossier des captures** : la spec (CA3) dit `.captures/fluidite/`, la demande `.captures/navigation/`. Le script écrit la navigation dans `.captures/navigation/` et la fluidité dans `.captures/fluidite/`. À reporter dans la spec à la clôture.
- **E2. Copie de l'appareil limitée par la mémoire de l'onglet** : la copie est ce que la mémoire contient au moment de l'écriture ; un onglet ouvert plus de 24 h oublie (et donc ne garde plus) ce qui n'a pas été revu depuis 24 h, même avec 7 ou 30 jours. Le reste de B2 est tenu. Repli si Emmanuel le juge gênant : `gcTime` égal à la durée choisie.
- **E3. « Dernière requête » (B2.7)** : seules les requêtes de `lib/api.ts` (`apiClient`, `orgClient`, `adminClient`) comptent ; les téléchargements de PDF (`orgDownload`, `orgBlob`) et la Base adresse nationale ne changent pas l'état de connexion. Les PDF sont désactivés hors connexion, donc sans effet visible.
- **E4. Quota de `localStorage`** (environ 5 Mo pour toute l'origine, tous utilisateurs) : au-delà, la copie de la paire (utilisateur, société) n'est pas écrite ; l'écran reste fluide dans l'onglet, mais rien n'est gardé pour cette paire. La spec ne le dit pas ; à noter à la clôture.
- **E5. CA2.9, « une réponse 401 n'efface rien »** : vérifiable seulement par lecture du code (`handle401` n'appelle aucune fonction d'effacement), pas par un test de logique pure sans socle de composant. Le relecteur le vérifie.
- **E6. CA3 sur les aperçus** : sans serveur, l'aperçu ne montre ni l'actualisation connectée, ni la copie de l'appareil (pas de session, client de requêtes propre à `/kit`) ; ces points demandent une session sur le serveur de test (décision ci-dessus).

## Risques

- **Formulaire bloqué en lecture** : si `TAB_STARTED_AT` est lu après la première réponse (module chargé tard) ou si une relecture renvoie des données identiques sans changer `dataUpdatedAt`, l'écran resterait en lecture. TanStack met à jour `dataUpdatedAt` à chaque réponse même identique ; `TAB_STARTED_AT` est dans `lib/query.ts`, chargé par `main.tsx`. On le saura aux captures (un brouillon ouvert doit devenir modifiable en moins d'une seconde) ; point de relecture de T2.
- **Garde de modification et saisie mise de côté (T9)** : la construction du formulaire est déplacée au moment où la version est confirmée ; une erreur ferait perdre la reprise de la saisie ou rendrait l'écran « modifié » à l'ouverture. Les tests de `navigationDraft.test.ts` et `navigation.test.ts` doivent rester verts sans modification ; le relecteur relit `useQuoteForm` et `useInvoiceForm` ligne à ligne.
- **Fuite entre comptes ou sociétés** : même gravité que l'isolation. Trois barrières : clé de stockage par (utilisateur, société), `readSnapshot` qui revérifie utilisateur, société et session, `isKeptQuery` qui exige `key[1] === orgId` ; plus `queryClient.clear()` à la déconnexion. Couvert par CA2.10 à CA2.12 ; à l'écran par CA3.6 (session requise).
- **Champ secret inconnu** : un champ bancaire au nom inattendu passerait la liste fermée s'il est dans une racine gardée ; le garde-fou par motif le couvre pour `iban`, `bic`, `token`, `secret`, `password`, `api_key`. Toute nouvelle donnée sensible dans les devis, factures, clients ou profils devra être ajoutée à `scrub`.
- **Préchargement au survol** : lectures en plus sur `GET /quotes/{id}`, `/invoices/{id}`, `/clients/{id}` (au plus une par objet toutes les 30 s). Visible dans le journal `/api/` des captures.
- **Squelette de coque et `Suspense`** : un `Suspense` mal placé remettrait le rond plein écran à l'actualisation. Vu par T4 (capture sous 3G lente) ; sans session, seul l'aperçu le montre.
- **Blocs dépendants d'un store** : `Page`, `DataList`, `DocumentFooter` lisent `useOffline()` ; dans `/kit`, l'état est celui du navigateur (hors ligne simulé par Playwright), ce qui est voulu. Un test de bloc futur devra fournir ce store.
- **Vérification à l'écran absente** : tout CA3 reste « non vérifié » tant qu'aucune mise en ligne n'est autorisée ; les tests ne couvrent que la logique pure.

## État (2026-12-17)

T1 (`194a9af` à `6f62c32`), T2 (`bb709ad` à `833d46a`) et T3 (`97fe2ee` tests rouges `deviceData.test.ts`, `d6e917e` code, `cb5a452` tests rouges `deviceOwner.test.ts`, `4344bfe` correction) livrés, relus et acceptés, non déployés ; contrats 2, 5, 6 et 7 mis à jour pour décrire le code livré (`seedDefaultProfile`, `DocumentSkeleton`, `shouldProbe` et relance, `loadView` / `useScreenLoad`, `ownerPair`, `isKeptQuery` sans l'Import IA, `scrub` sur `bank_account*`, colle). Tests ajoutés en plus du plan : `profileSeed.test.ts` (T1), `connectionProbe.test.ts` (T2), `deviceOwner.test.ts` (T3). T3 bis (`93fe455` tests rouges `deviceRetention.test.ts`, `d47b141` code) livré, relu et accepté, non déployé : passage sur `off` qui pose `erasedAt` (`eraseThreshold`, filtre `isReceivedSince`), `payment-methods` ajouté à `KEPT_ROOTS` ; contrat 7 mis à jour. T4 : script prêt, non lancé (attend la mise en ligne).

Écarts de T3 au plan, acceptés en revue :
- `scrub` retire aussi tout champ `bank_account*` (au-delà du motif `iban|bic`).
- `deviceCache.ts` importe trois stores (`authStore`, `connectionStore`, `moduleStore`) au lieu de s'abonner à des stores passés en argument.
- Échéance : seule la copie de l'utilisateur concerné est effacée ; déconnexion, `off` et « Effacer » effacent toutes les copies de l'appareil.
- Après « Effacer » ou une échéance, seules les données reçues ensuite sont gardées (`erasedAt`) ; le passage sur `off` le pose aussi depuis T3 bis.
- Restauration jamais par-dessus une donnée en mémoire ; permissions de la société active posées depuis la copie (au pire plus restrictives, le serveur reste la référence) ; modules relus aussitôt par la coque (relevé au tableau).
- Écriture en attente abandonnée au changement de société ou d'utilisateur.
- Un onglet cesse d'écrire en silence si son jeton n'est plus celui du stockage (`ownerPair`, correction `4344bfe`) ; Import IA (`['quotes', org, 'lines' | 'mapper', ...]`) exclu (même correction).
