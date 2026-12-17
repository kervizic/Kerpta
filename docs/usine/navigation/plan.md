# Plan - Navigation simple et uniforme (lot 1)

Spec : `docs/usine/navigation/spec.md` (`97d94b7`, puis `0b0c259` pour N9). Questions 2 et 3 de la spec : réponses par défaut appliquées (avertissement sans conservation du brouillon, retour à l'écran d'origine après « Enregistrer »). Question 1 tranchée par Emmanuel le 2026-12-16 (D21) : plus de couche pour créer un client depuis un document, écran « Nouveau client » et saisie mise de côté (contrat 7, T9).

## Approche retenue

B. Le routage reste dans la coque : `shell/routes.tsx` continue de choisir la page par le chemin (`/app/clients`, `/app/devis`, `/app/factures` passent en préfixe), et chaque page lit l'adresse par un contexte de navigation, puis montre sa liste, un objet ou une création.
Toute la logique d'adresse (lecture tolérante, écriture propre, retour, filtres, garde, Échap) est en fonctions pures dans `src/lib/navigation.ts`, testées par vitest : c'est elle qui porte presque tous les critères CA2.
L'historique est celui du TanStack Router déjà installé, sans route nouvelle : `router.history.push/replace/back` avec un état d'entrée à nous (`kpFrom`, `kpFocus`), `useBlocker` pour N6 (Retour du navigateur compris, avertissement au rechargement) et `scrollRestoration` pour la position des listes.
Les écrans d'objet gardent leurs composants actuels (`QuoteOverlay`, `InvoiceOverlay`, `ClientOverlay`, `ClientCreateOverlay`) : un cadre unique `ObjectFrame` les rend en écran (bloc `Page` avec Retour et barre d'actions) sur le lot 1, ou en fenêtre là où le lot 2 les ouvre encore. Aucune dépendance, aucune migration, aucun fichier de `components/ui/` touché.
C'est l'approche qui change le moins de code : une seule source de vérité (l'adresse), les pages et l'aperçu `/kit` passent par le même contexte, et le lot 2 n'aura qu'à retirer le mode fenêtre.

## Approche écartée

A. Routes TanStack déclarées (`/app/devis`, `/app/devis/$id`... avec `validateSearch`, `useSearch`, `Link`).
- Ce qu'elle change : un arbre de routes qui double `shell/routes.tsx` (la coque, la garde d'onboarding et la remontée par organisation à reprendre route par route), contraire à la règle du projet « pas de routes TanStack séparées » (`CLAUDE.md`), qu'il faudrait faire changer.
- Ce qu'elle coûte : la sérialisation par défaut des paramètres de TanStack est en JSON (`?numero=%222026%22` pour un texte qui ressemble à un nombre) ; il faudrait de toute façon écrire `parseSearch` / `stringifySearch` maison pour l'ordre fixe et les défauts omis de la spec, donc la même logique pure, plus l'arbre. Les aperçus `/kit` montent une page hors de `/app/$` : ils ne profiteraient pas des routes et garderaient un second mécanisme.
- Ce qu'elle rend difficile : deux façons de router pendant tout le lot 2 (routes déclarées pour le lot 1, correspondance de chemin pour le reste).
Les deux approches gardent `useBlocker` et l'historique de TanStack, qui sont déjà dans le dépôt.

Variante écartée aussi : un nouveau bloc `Screen` à côté de `Page`. La spec dit « la page habituelle, plus Retour et la barre d'actions » (D1) : on étend `Page` au lieu d'en créer un second (N7).

## Contrats

### 1. Adresses (contrat public, celui de la spec)

Chemins et paramètres de la section « Adresses » de la spec, sans changement. Précisions d'implémentation :
- `/app/<section>/nouveau` : création ; `/app/<section>/<segment>` (un seul segment, autre que `nouveau`) : objet `<segment>`, quel qu'il soit (un identifiant faux donne « introuvable » à l'écran, conforme à la spec) ; deux segments ou plus : liste, adresse réécrite propre.
- `client` n'est accepté que s'il a la forme d'un UUID (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`).
- Correspondances avec les filtres de `DataList` (clés de colonnes existantes) : `nom` <-> `client` (devis, factures) ou `name` (clients) ; `numero` <-> `number` ; `type` : devis `devis|bpu` tel quel, factures `facture|avoir` <-> `'false'|'true'` ; `du`/`au` <-> `date: [du, au]` ; `statut` <-> `status` (codes de `STATUS_REGISTRY.quote` / `.invoice`, inconnus retirés) ; `paye` `non|partiel|oui` <-> `payment` `no|partial|yes`.
- `vue` n'est écrit que s'il diffère du défaut du rôle (`moi` pour `commercial`, sinon `tous`).
- `/app/factures?open=` : supprimé, sans redirection (D16).

### 2. Logique pure : `frontend/src/lib/navigation.ts` (nouveau)

```ts
export type FullSection = 'clients' | 'devis' | 'factures'          // lot 1 complet
export type Section = FullSection | 'suivi' | 'contrats'            // suivi et contrats : filtre client seul
export type Vue = 'tous' | 'moi'

export interface ListParams {
  client?: string; nom?: string; numero?: string; type?: string
  du?: string; au?: string; statut?: string[]; paye?: string
  vue?: Vue; archives?: boolean; page?: number                       // absent = défaut, jamais écrit
}
export type ListRoute = { section: Section; view: 'list'; params: ListParams }
export type AppRoute =
  | ListRoute
  | { section: FullSection; view: 'object'; id: string }
  | { section: FullSection; view: 'new' }

/** État d'une entrée d'historique posé par l'application (les clés __TSR_* de TanStack restent à côté). */
export interface EntryState { kpFrom?: string; kpFocus?: string }
export interface NavIntent { href: string; mode: 'push' | 'replace' }

export const SECTION_PATH: Record<Section, string>                  // '/app/devis'...
export function isUuid(value: string): boolean
export function parseRoute(pathname: string, search: string): AppRoute | null   // null : chemin hors des cinq sections
export function formatRoute(route: AppRoute): string                // ordre du tableau de la spec, défauts omis, pas de '?' vide
export function cleanHref(pathname: string, search: string): string | null      // adresse propre si différente de l'actuelle, sinon null
export function listHref(section: Section, params?: ListParams): string
export function objectHref(section: FullSection, id: string): string
export function newHref(section: FullSection): string
export function changeList(route: ListRoute, patch: Partial<ListParams>): NavIntent   // replace ; page remise à 1 sauf si patch.page
export function openObject(section: FullSection, id: string): NavIntent              // push
export function removeClientFilter(route: ListRoute): NavIntent                      // replace, page 1
export function clientLinks(clientId: string): Record<'devis' | 'factures' | 'contrats' | 'suivi', string>
export function defaultVue(role: string | undefined): Vue
export function vueParam(value: Vue, role: string | undefined): Vue | undefined     // undefined si = défaut du rôle
export function toFilterValues(section: Section, params: ListParams): Record<string, string | string[]>
export function fromFilterValues(section: Section, values: Record<string, string | string[]>): Partial<ListParams>
export function backIntent(pathname: string, state: EntryState): { kind: 'pop' } | { kind: 'replace'; href: string }
export function showBack(route: AppRoute | null, state: EntryState): boolean       // objet ou création : oui ; liste : si kpFrom
export function orgSwitchHref(pathname: string): string            // liste de la section, sans paramètre
export function todoHref(kind: 'draft-quotes' | 'draft-invoices' | 'validated-invoices'): string
export function isDirty<T>(baseline: T | null, current: T | null, readOnly: boolean, comparable: (form: T) => unknown): boolean
export function escapeAction(input: { objectScreen: boolean; inField: boolean; layerOpen: boolean }): 'back' | 'none'
```

`isDirty` compare `JSON.stringify(comparable(...))` ; les écrans passent les constructeurs de charge utile existants (`buildQuotePayload`, `buildInvoicePayload`, `buildCreateClientPayload`), qui ignorent les clés internes des lignes.

Paramètres envoyés au serveur (CA2.12), champs ajoutés aux types existants, sans changer le reste :
- `QuoteFilters.clientId?` -> `client_id` dans `buildQuoteListParams` ; `InvoiceFilters.clientId?` -> `client_id` dans `buildInvoiceListParams` ; `ContractFilters.clientId?` -> `client_id` dans `buildContractListParams` ; `ExecutionListQuery.clientId?` -> `client_id` dans `buildExecutionListParams`. Le filtre texte `nom` reste `client_search`.
- `InvoiceDetail.credit_note_for: string | null` (déjà rendu par l'API, `schemas/invoices.py` ligne 113).

### 3. Aperçus : `frontend/src/pages/kit/preview.ts` (complété)

Format d'adresse d'aperçu (choix de l'architecte, à reporter dans la spec à la clôture) : `/kit?ecran=<écran>&adresse=<adresse applicative encodée>`. `adresse` est omise quand elle vaut le chemin de l'écran : `/kit?ecran=devis` reste valide et ouvre la liste (CA3.1).

```ts
export const PREVIEW_PATHS: Record<'tableau-de-bord' | 'clients' | 'devis' | 'factures' | 'suivi' | 'contrats', string>
export function previewHref(appHref: string): string | null        // null : aucun aperçu ne sait afficher ce chemin
export function previewAppHref(search: string): string             // lit ecran et adresse ; défaut : chemin de l'écran
```

### 4. Contexte de navigation : `frontend/src/lib/navigationContext.tsx` (nouveau, comme `apiContext.tsx`)

```ts
export interface NavigationHost {                   // fourni par useBrowserHost (coque, ou aperçu /kit avec un HrefMapping)
  pathname: string; search: string; state: EntryState
  push(appHref: string, state: EntryState, force?: boolean): void     // force : sans garde (après enregistrement)
  replace(appHref: string, state: EntryState, force?: boolean): void
  back(force?: boolean): void
  hrefFor(appHref: string): string                  // adresse réelle d'un lien (nouvel onglet)
}
export interface GoOptions { replace?: boolean; focus?: string; fresh?: boolean; force?: boolean; draft?: string }
export interface AppNavigation {
  pathname: string; search: string; state: EntryState; route: AppRoute | null
  go(appHref: string, opts?: GoOptions): void
  back(opts?: { force?: boolean }): Promise<void>   // question de N6 ici, puis backIntent : pop si kpFrom, sinon replace vers la liste
  hrefFor(appHref: string): string
}
export function navigationOf(host: NavigationHost, confirmLeave: (move?: LeaveMove) => Promise<boolean>): AppNavigation  // exportée pour les tests
export function NavigationProvider(props: { host: NavigationHost; children: ReactNode }): JSX.Element
export function useAppNavigation(): AppNavigation
export function useInApp(): boolean                 // sous un NavigationProvider (faux pour la vitrine et /kit)
export function useLeaveGuard(dirty: GuardDirty, onAsk?: () => void, onLeave?: (move: LeaveMove) => void): void
export function LeaveGuard(props: { dirty: GuardDirty; onAsk?: () => void; onLeave?: (move: LeaveMove) => void }): null
export function useConfirmLeave(): () => Promise<boolean>               // changement d'organisation, déconnexion
export interface HrefMapping { appHref(realSearch: string): string; realHref(appHref: string): string | null; unavailable(appHref: string): void }
export function useBrowserHost(mapping?: HrefMapping): NavigationHost
```

Règles : `go` pose `kpFrom` = adresse courante (sauf `fresh` : barre latérale, N8) ; `focus` (et `draft`, contrat 7) réécrit d'abord l'entrée courante avec `kpFocus` (ligne à refocaliser au retour) ; `replace` garde `kpFrom` de l'entrée ; une adresse égale à l'adresse courante remplace au lieu d'ajouter. `force` est transmis à l'historique par `ignoreBlocker` sur `push`, `replace` et `back`. La garde est un seul `ConfirmDialog` (« Quitter sans enregistrer ? Les modifications de cet écran seront perdues. », « Rester », « Quitter sans enregistrer » ; fermé autrement = « Rester ») rendu par le fournisseur ; la décision est `leaveDecision(dirty, answer?)` de `lib/navigation.ts` (`'ask' | 'stay' | 'leave'`, réponse `'rester' | 'quitter'`). Elle est déclenchée par `useBlocker({ shouldBlockFn, enableBeforeUnload, disabled })` de `@tanstack/react-router` pour toute navigation d'historique (`withResolver` n'est pas utilisé : `shouldBlockFn` attend la réponse de la question), et par `useConfirmLeave` pour le changement d'organisation et la déconnexion (qui ne passent pas par l'historique avant d'avoir été acceptés). `enableBeforeUnload` n'agit qu'avec une session (`hasSession()`) : une session expirée ne demande rien (D20).

Hôte : `useBrowserHost` lit l'adresse brute dans `history.location` (par `useSyncExternalStore`, sans le ré-encodage du routeur). Dans la coque, sans `mapping` ; dans l'aperçu `/kit`, avec un `HrefMapping` qui traduit `/kit?ecran=...&adresse=...` en adresse applicative et inversement : `realHref` rend `null` pour un écran sans aperçu, et `unavailable` affiche alors « indisponible dans l'aperçu » (remplace `canOpen`, retiré). La coque passe à `AppFrame` une prop `navigate` (= `nav.go(href)`, nouvelle étape avec Retour), transmise au contexte `Access` des pages à la place de `onNavigate` de la barre latérale (qui, elle, ouvre un nouveau chemin, N8) ; sans `navigate` (aperçus), `Access.navigate` reste `onNavigate`.

### 5. Kit de blocs et coque

- `Page` (`blocks/Page.tsx`) : props ajoutées `onBack?: () => void` (bouton « Retour », icône `ArrowLeft`, seul sur sa ligne), `status?: ReactNode` (badge à côté du titre), `footer?: ReactNode` (barre d'actions `sticky bottom-0`, actions à droite, principale en dernier, retour à la ligne), `backOnEscape?: boolean` (Échap selon `escapeAction`). `PageTitle` reçoit `tabIndex={-1}` ; `Page` y met le focus au montage, sauf si le focus est déjà dans la page (ligne refocalisée par `DataList`). Plus de prop retirée : les listes actuelles ne changent pas.
- `AppLink` (nouveau bloc, `blocks/AppLink.tsx`, exporté par `@/components/blocks`) : vrai `<a href={hrefFor(to)}>`, clic simple -> `go(to)`, clic avec modificateur ou bouton du milieu laissé au navigateur ; variantes texte (`TextLink` interne sans icône externe) et bouton icône (`aria-label`), jetons existants et `FOCUS_RING`.
- `DataList` : prop `focusKey?: string` (au montage, focus sur la ligne de cette clé si elle est affichée ; le focus la fait défiler à l'écran).
- `ObjectFrame` (nouveau, `components/app/documents/ObjectFrame.tsx`, transitoire jusqu'au lot 2) : `mode: { kind: 'screen'; onBack: () => void } | { kind: 'window'; open: boolean; onOpenChange: (open: boolean) => void; size?: OverlaySize }`, plus `title`, `description`, `status`, `actions`, `footer`, `children` ; rend `Page` (avec `backOnEscape`) ou `Overlay`.
- `DocumentFooter` : `closeLabel` / `onClose` deviennent facultatifs (absents en écran : pas de « Annuler » ni « Fermer », D6).
- `useDocumentPanels(mode)` : en écran, « Voir le client » navigue (lien) et la fiche client n'est plus empilée ; création de client, fiche article et profil restent une couche ; `close()` exposé pour `useLeaveGuard`. En fenêtre (Suivi, Contrats, Import IA) : inchangé.
- `ClientField` : prop `viewHref?: (clientId: string) => string` ; si fournie, « Voir le client » est un `AppLink` icône, sinon `onView` comme aujourd'hui.
- `shell/routes.tsx` : `/app/clients`, `/app/devis`, `/app/factures` passent de `EXACT` à `PREFIX`, et le test de préfixe utilise `matches()` (aujourd'hui `startsWith` : `/app/devis-fournisseur` ouvrirait les devis).
- `shell/AppFrame.tsx` : le conteneur de la zone principale passe de `overflow-hidden` à `overflow-x-clip` (un ancêtre `overflow-hidden` empêche la barre d'actions de coller au bas de l'écran).
- `router.tsx` : `scrollRestoration: true`.
- Supprimé : `api.openPage('/app/factures?open=...')` dans `useSaveQuote` (la mutation rend `invoiceId`, l'écran navigue) et `initialTarget` de `InvoicesPage`. `ApiAdapter.openPage` reste (utilisé par `useStorage`).
- Nommage : les fichiers `*Overlay.tsx` du lot 1 gardent leur nom jusqu'au lot 2, qui retirera le mode fenêtre et les renommera (`*Screen.tsx`) ; renommer maintenant gonflerait les diffs sans rien changer au comportement.

### 6. Serveur

Aucun changement de `backend/app/` ni de migration (CA5.1). Test de caractérisation `backend/tests/test_list_client_filter.py` (nouveau, CA5.2).

### 7. Saisie mise de côté (N9, section D de la spec ; T9)

Où la garder (D21) :
- Retenu : `sessionStorage` de l'onglet, une seule entrée (`kerpta.navigation.draft`), plus un jeton dans l'état de l'entrée d'historique du document (`EntryState.kpDraft`). Lisible depuis les deux écrans (le document pour se restaurer, « Nouveau client » pour sa garde et pour noter le client créé), survit au rechargement, propre à l'onglet, effacée avec lui (D.5) ; le jeton l'attache à son étape d'historique : un « Nouveau devis » ouvert par la barre latérale n'a pas le jeton et ne la reprend jamais.
- Écarté : tout dans l'état d'historique. Le document est l'entrée précédente : « Nouveau client » ne peut ni lire s'il est modifié (garde de D.4) ni y écrire le client créé avant le retour ; il faudrait un second canal pour ces deux points, donc deux mécanismes au lieu d'un.
- Une seule clé plutôt qu'une clé par utilisateur et organisation : une seule saisie peut être en attente ; l'utilisateur et l'organisation sont dans l'enregistrement, toute lecture qui ne correspond pas l'efface (D.6) au lieu de laisser des restes sous d'autres clés.

`frontend/src/lib/navigation.ts` (ajouts, logique pure ; le stockage est un paramètre, `window.sessionStorage` en vrai, un objet en mémoire dans les tests) :

```ts
export interface EntryState { kpFrom?: string; kpFocus?: string; kpDraft?: string }  // kpDraft : jeton posé sur l'entrée du document
export type LeaveMove = 'back' | 'other' | 'reload'   // Retour (écran ou navigateur) ; tout autre départ ; rechargement
export type DraftKind = 'quote' | 'invoice'
export interface DraftOwner { userId: string; orgId: string }   // '' si absent (aperçus /kit)
export interface DocumentDraft<T> extends DraftOwner {
  v: 1; token: string; kind: DraftKind; docId: string | null; href: string   // href : adresse du document
  form: T; baseline: T; dirty: boolean
  createdClientId?: string
}
export interface DraftStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
export const DRAFT_KEY = 'kerpta.navigation.draft'

export function writeDraft(storage: DraftStorage, draft: DocumentDraft<unknown>): boolean        // false si le stockage refuse
export function parseDraft(text: string | null): DocumentDraft<unknown> | null                   // tolérant : JSON faux, v != 1, champ manquant -> null
export function draftFor<T>(storage: DraftStorage, owner: DraftOwner, entry: { token?: string; kind: DraftKind; docId: string | null }): DocumentDraft<T> | null
  // autre utilisateur ou organisation : effacée, null ; jeton, type ou document différent : null (gardée)
export function pendingDraft(storage: DraftStorage, owner: DraftOwner, kpFrom?: string): DocumentDraft<unknown> | null
  // pour « Nouveau client » : la saisie dont href = kpFrom ; autre propriétaire : effacée, null
export function markClientCreated(storage: DraftStorage, clientId: string): void
export function dropDraft(storage: DraftStorage): void
export function restoreDraft<T extends { clientId: string }>(draft: DocumentDraft<T> | null, editable: boolean): { form: T; baseline: T } | null
  // null si absente ou document non modifiable ; form.clientId = createdClientId s'il existe, rien d'autre ne change (D.2)
export function draftGuardDirty(input: { formDirty: boolean; pendingDirty: boolean; move: LeaveMove }): boolean
  // formDirty || (move === 'other' && pendingDirty) : Retour revient au document, le rechargement garde la saisie
```

`frontend/src/lib/navigationContext.tsx` (modifié) :
- `entryState()` lit `kpDraft` ; `GoOptions.draft?: string` : jeton posé d'abord sur l'entrée courante (comme `focus`), puis ajout.
- Garde : `useLeaveGuard(dirty: boolean | ((move: LeaveMove) => boolean), onAsk?, onLeave?: (move: LeaveMove) => void)` et `LeaveGuard` avec la prop `onLeave` ; appels actuels inchangés. `confirmLeave(move: LeaveMove = 'other')` : question si `dirty(move)`, puis `onLeave(move)` quand on part. `navigationOf(...).back` passe `'back'`. `useBlocker` : `shouldBlockFn: ({ action }) => ...confirmLeave(action === 'BACK' ? 'back' : 'other')`, `enableBeforeUnload: () => hasSession() && dirty('reload')`, `disabled` seulement si la garde vaut `false`.
- `useDocumentDraft<T extends { clientId: string }>(kind: DraftKind, docId: string | null): { draft: DocumentDraft<T> | null; createClient(form: T, baseline: T, dirty: boolean): void }` : `draft` lu une fois à la création de l'écran (`useState`, propriétaire de `authStore`, jeton `nav.state.kpDraft`), effacé par un effet ensuite (lecture puis effacement : sûr sous `StrictMode`, présent dans `main.tsx`). `createClient` écrit la saisie (jeton `crypto.randomUUID()`, `href` = adresse courante), puis `go(newHref('clients'), { force: true, draft: token })` ; si `writeDraft` rend `false`, `go` sans `force` (question de N6, rien n'est perdu en silence).
- `usePendingDraft(): { guard(formDirty: boolean): (move: LeaveMove) => boolean; onLeave(move: LeaveMove): void; created(clientId: string): void }` : saisie lue par `pendingDraft` avec `kpFrom` ; `onLeave('other')` l'efface (D.4 : les deux saisies abandonnées) ; `created` appelle `markClientCreated` s'il y a une saisie, sinon rien (D.7).

Branchements : `useQuoteForm` et `useInvoiceForm` reçoivent `draft?: DocumentDraft<...> | null` (création : formulaire et référence pris de `restoreDraft(draft, true)`, profil par défaut non réappliqué ; modification : `restoreDraft(draft, isQuoteEditable(status))`, resp. `isInvoiceEditable`, sinon le document chargé). `QuoteOverlay` et `InvoiceOverlay` en écran : « Nouveau client » = `createClient(form, baseline, dirty)` ; en fenêtre (devis ouvert depuis un contrat) : `panels.newClient` inchangé. `ClientCreateOverlay` (mode écran) : lit `usePendingDraft()` lui-même, garde `pending.guard(formDirty)` et `onLeave`, et appelle `pending.created(id)` après la création ; `ClientsPage` n'est pas modifié par T9 (vue création : `onCreated` = `back({ force: true })`, comme en T4).

Le panneau de création de client en couche (`useDocumentPanels`, cas `new-client`, mode fenêtre de `ClientCreateOverlay`) **reste** : il sert encore à `ExecutionOverlay` (Suivi, lot 2) et à `QuoteOverlay` ouvert en fenêtre par `ContractOverlay` (Contrats, lot 2), conformément à D.8. L'Import IA ne l'utilise pas (`ImportDetailOverlay` et `CatalogImportSection` n'appellent que `viewClient`). Il sera retiré au lot 2.

## Tâches

Taille comptée hors tests et documentation (`taille_max` 800). Rien ne tourne en local : chaque tâche est vérifiée par les contrôles GitHub de son commit poussé. Aucune tâche ne touche une zone critique de la fiche (`money.ts` et `documentLines.ts` inchangés, aucun service backend).

### T1 - Écrire les tests rouges de la navigation
- Périmètre : `frontend/src/lib/navigation.test.ts`, `frontend/src/pages/kit/previewNavigation.test.ts` (nouveaux) ; aucun code.
- Fait quand : tests de CA2.1 à CA2.12 écrits contre les contrats 2 et 3 ; commit poussé, job `frontend` rouge (fonctions absentes : `tsc` puis vitest), SHA rouge noté dans la note de livraison.
- Tests à écrire (vitest, fonctions pures) :
  - CA2.1 `parseRoute` sur les sept adresses ; CA2.2 lecture de toutes les valeurs (via `parseRoute` et `toFilterValues`, « Partiellement » = `payment: 'partial'`) ; CA2.3 écriture exacte, aller-retour `formatRoute(parseRoute(a)) = a` sur une table d'adresses propres et `parseRoute(formatRoute(s)) = s` sur une table d'états, liste vide sans `?` ;
  - CA2.4 tolérance et `cleanHref` (chaque cas rend l'adresse propre) ; CA2.5 `clientLinks`, `removeClientFilter`, `changeList` (page 1, `replace`), `openObject` (`push`) ;
  - CA2.6 parcours rejoué sur un historique simulé dans le test (tableau d'entrées + `backIntent`) ; CA2.7 `showBack` ; CA2.8 `isDirty` sur devis, facture et création de client avec les constructeurs de charge utile réels (`quoteToForm`, `emptyQuoteForm`, `buildQuotePayload`...), lecture seule, base remise après enregistrement ;
  - CA2.9 `escapeAction` ; CA2.10 `orgSwitchHref` ; CA2.11 `todoHref` ; CA2.12 `buildQuoteListParams`, `buildInvoiceListParams`, `buildContractListParams`, `buildExecutionListParams` avec et sans `clientId`, `nom` -> `client_search` ;
  - aperçus : `previewHref` / `previewAppHref` (aller-retour, `/kit?ecran=devis` -> `/app/devis`, chemin sans aperçu -> `null`).
- Zone critique : non
- Dépend de : -

### T2 - Écrire la logique pure de navigation et envoyer client_id
- Périmètre : `lib/navigation.ts` (nouveau), `lib/quotes.ts`, `lib/invoices.ts`, `lib/contracts.ts`, `lib/executions.ts` (champ `clientId` et `credit_note_for`), `pages/kit/preview.ts` ; `backend/tests/test_list_client_filter.py` (nouveau).
- Fait quand : tests de T1 verts sans modification ; tests vitest existants verts sans modification (CA4.2) ; CA5.2 vert dès ce commit, dit dans la note.
- Tests à écrire : pytest `test_list_client_filter.py` avec `db`, `main_client`, `two_orgs` (et `invoice_orgs`), sans toucher aux fichiers existants : pour `GET /quotes`, `/invoices`, `/contracts`, `/executions`, `client_id` = client de A (avec un second client de A porteur d'un document, pour prouver l'exclusion) rend les seuls documents de ce client, `total` égal au nombre rendu ; `client_id` = client de B : liste vide, `total` 0, rien de B ; UUID jamais inséré : liste vide.
- Taille estimée : 300 lignes.
- Zone critique : non
- Dépend de : T1

### T3 - Poser le socle de navigation et le gabarit d'écran
- Périmètre : `lib/navigationContext.tsx` (nouveau), `components/app/AppShell.tsx` (hôte réel, barre latérale en `fresh`, changement d'organisation par `useConfirmLeave` puis `orgSwitchHref`, `Access.navigate` = `go`), `shell/routes.tsx`, `shell/AppFrame.tsx`, `router.tsx`, `blocks/Page.tsx`, `blocks/AppLink.tsx` (nouveau), `blocks/DataList.tsx` (`focusKey`), `blocks/index.ts`, `documents/ObjectFrame.tsx` (nouveau), `documents/DocumentFooter.tsx`, `documents/index.ts`. Aucun écran converti : comportement visible inchangé.
- Fait quand : contrats 4 et 5 en place ; CA2.10 branché ; N8 (barre latérale sans Retour) ; avertissement de N6 au rechargement par `enableBeforeUnload` ; contrôle « valeurs en dur » vrai sur les fichiers touchés (CA3.7).
- Tests à écrire : aucun nouveau (logique déjà couverte par T1 ; pas de socle de test de composant, D17) ; `nav.test.ts` existant doit rester vert.
- Taille estimée : 400 lignes.
- Zone critique : non
- Dépend de : T2

### T4 - Passer Clients à la navigation par adresse
- Périmètre : `pages/app/ClientsPage.tsx` (liste, fiche, création selon `route`), `clients/ClientOverlay.tsx` (cadre `ObjectFrame`, titre = nom, plus de « Fermer », section « Documents » en tête avec liens `AppLink` selon `isNavItemVisible`, ligne Suivi), `clients/ClientCreateOverlay.tsx` (cadre double : écran `/app/clients/nouveau` ou couche ; garde `isDirty` avec `buildCreateClientPayload` ; après « Créer » en écran : `back({ force: true })`), `clients/ClientFilterTag.tsx` (nouveau : étiquette « Client : nom » / « Client introuvable », croix « Retirer le filtre Client : nom », composée de `ToneBadge` et `IconButton`, nom lu par `useClient`).
- Fait quand : A.1, A.2, A.3 ; liste `nom` et `page` dans l'adresse, focus et position au retour (`kpFocus`, `focusKey`) ; fenêtre de contact inchangée (19c-31) ; fiche client en fenêtre encore ouverte depuis les écrans du lot 2 avec le même contenu.
- Tests à écrire : aucun nouveau (règles couvertes par T1 : CA2.1, CA2.5, CA2.8 création de client).
- Taille estimée : 300 lignes.
- Zone critique : non
- Dépend de : T3

### T5 - Passer Devis à la navigation par adresse
- Périmètre : `pages/app/QuotesPage.tsx` (liste pilotée par l'adresse : filtres, `vue`, `archives`, `page`, `client` + `ClientFilterTag`, Retour si `kpFrom` ; objet et création), `quotes/QuoteOverlay.tsx` (cadre `ObjectFrame`, titres de la spec, `useLeaveGuard`, après Enregistrer, Envoyer, Accepter, Dupliquer : `back({ force: true })`, Facturer : `go(objectHref('factures', invoiceId), { force: true })`), `quotes/useQuoteForm.ts` (base de comparaison posée au chargement ou après le profil par défaut), `hooks/useQuotes.ts` (`useSaveQuote` rend `invoiceId`, `api.openPage` retiré), `documents/DocumentPanels.tsx` (mode écran, `close`), `documents/ClientField.tsx` (`viewHref`), `quotes/QuoteHeaderFields.tsx`.
- Fait quand : A.4 à A.7 pour les devis ; B (lien client) ; C (création, retour, Facturer ouvre la facture sans rechargement) ; D (une couche) ; E (N6) ; F (Échap) ; fenêtre de devis encore ouverte depuis `ContractOverlay` (lot 2) avec « Fermer ».
- Tests à écrire : aucun nouveau (CA2.2 à CA2.8 de T1) ; lister dans la note tout test existant dont une attente change (CA4.2 : seulement `?open=` ou titre de fenêtre).
- Taille estimée : 320 lignes.
- Zone critique : non
- Dépend de : T4

### T6 - Passer Factures et avoirs à la navigation par adresse
- Périmètre : `pages/app/InvoicesPage.tsx` (comme T5, `type` et `paye` en plus, `initialTarget` et `?open=` supprimés), `invoices/InvoiceOverlay.tsx` (cadre, titres « Facture FA-... », « Facture PF-... », « Avoir AV-... », « Avoir PF-... », garde, retours de C, « Créer un avoir » ouvre l'avoir créé), `invoices/useInvoiceForm.ts` (base de comparaison), `invoices/InvoiceHeaderFields.tsx` (lignes « Devis d'origine » et « Facture d'origine » en `AppLink`, numéro lu par `useQuote` / `useInvoice`, absentes si illisibles), `hooks/useInvoices.ts` (`credit-note` rend l'`id`).
- Fait quand : A pour les factures ; B complet (client, devis d'origine, facture d'origine ; document d'exécution source reste du texte) ; C (avoir, Envoyer et Marquer payée restent sur la facture) ; E ; F.
- Tests à écrire : aucun nouveau (T1) ; note CA4.2 comme T5.
- Taille estimée : 320 lignes.
- Zone critique : non
- Dépend de : T5

### T7 - Relier le tableau de bord, le Suivi, les Contrats et les aperçus
- Périmètre : `pages/app/DashboardPage.tsx` (lignes et « Nouveau » en navigation, « À finaliser » par `todoHref`, plus aucune fenêtre), `pages/app/ExecutionsPage.tsx` et `pages/app/ContractsPage.tsx` (`client` lu, `clientId` envoyé, `ClientFilterTag`, Retour si `kpFrom`, le reste inchangé), `hooks/useExecutions.ts` et `hooks/useContracts.ts` si la clé de cache doit porter `clientId`, `pages/kit/KitScreenPreview.tsx` (hôte d'aperçu : adresse lue par `previewAppHref`, page choisie par chemin, `canOpen` = `previewHref` non nul, sinon message « indisponible dans l'aperçu »), `pages/kit/PreviewLinkGuard.tsx` (laisse passer les liens `/kit?`), `pages/kit/previewApi.ts` (filtre `client_id` des quatre listes, `id` rendu par `credit-note`, `invoice_id` par `/quotes/{id}/invoice`), `pages/kit/previewClients.ts` et `previewDocuments.ts` (identifiants de clients fictifs au format UUID, un client relié à des devis, factures, un contrat, un document de suivi).
- Fait quand : CA2.11 branché ; D10 et D12 ; CA3.1 réalisable (à vérifier à l'écran) ; anciennes adresses `/kit?ecran=<écran>` inchangées.
- Tests à écrire : aucun nouveau (aperçus couverts par T1) ; `preview.test.ts` existant vert sans modification.
- Taille estimée : 330 lignes.
- Zone critique : non
- Dépend de : T6

### T9 - Créer un client depuis un document sans couche, saisie mise de côté
- Périmètre : contrat 7. `lib/navigation.ts`, `lib/navigationContext.tsx`, `components/app/quotes/useQuoteForm.ts`, `components/app/invoices/useInvoiceForm.ts`, `quotes/QuoteOverlay.tsx`, `invoices/InvoiceOverlay.tsx`, `pages/app/ClientsPage.tsx`, `clients/ClientCreateOverlay.tsx`, `documents/DocumentPanels.tsx` (commentaire : la couche de création ne sert plus qu'aux fenêtres du lot 2). Remplace, pour la création de client, le « D (une couche) » de T5 et T6. Rien d'autre ne change (fiche article, profil : une couche, D22).
- Deux commits : (1) tests rouges seuls, `frontend/src/lib/navigationDraft.test.ts` (nouveau ; aucun test existant modifié), job `frontend` rouge (`tsc` : fonctions absentes), SHA rouge dans la note ; (2) code, mêmes tests verts sans modification, tests existants verts (CA4.2).
- Fait quand : CA2.13 à CA2.17 verts ; D.1 à D.8 réalisés ; CA3.2 vrai pour la création de client depuis le lot 1 ; CA3.8 réalisable (vérifié à l'écran en T8, différé) ; contrôle « valeurs en dur » vrai sur les fichiers touchés (CA3.7).
- Tests à écrire (vitest, stockage en mémoire, hôte factice de `navigationContext.test.ts` recopié dans le nouveau fichier) :
  - CA2.13 : depuis `/app/devis/Q1` modifié, `/app/devis/nouveau`, `/app/factures/F1`, `/app/factures/nouveau`, `navigationOf(...).go(newHref('clients'), { force: true, draft: T })` remplace l'entrée courante avec `kpDraft: T` puis ajoute `/app/clients/nouveau` avec `force`, `confirmLeave` jamais appelé ; `parseDraft(JSON relu de writeDraft(d))` égal à `d` (formulaires réels : `quoteToForm`, `emptyQuoteForm`, `invoiceToForm`, `emptyInvoiceForm` avec des lignes), `baseline` comprise ;
  - CA2.14 : `markClientCreated(C2)` puis `draftFor` avec le bon jeton : `restoreDraft` rend le formulaire mis de côté avec `clientId = C2` seul changé, `isDirty(baseline, form, false, buildQuotePayload)` vrai (et facture) ; après `dropDraft`, `draftFor` rend `null` ; Retour de « Nouveau client » vers le document : `draftGuardDirty({ formDirty: false, pendingDirty: true, move: 'back' })` faux ;
  - CA2.15 : sans `markClientCreated`, formulaire identique, `clientId` inchangé (vide s'il l'était) ; `draftGuardDirty({ formDirty: true, ..., move: 'back' })` vrai ; `navigationOf` avec `confirmLeave` qui répond `false` : `host.back` non appelé (l'adresse reste `/app/clients/nouveau`) ;
  - CA2.16 : `move: 'other'` avec `pendingDirty` vrai et formulaire client vide : vrai ; `pendingDirty` faux et formulaire vide : faux ; `move: 'reload'` avec `pendingDirty` vrai : faux ;
  - CA2.17 : `draftFor` avec une autre organisation, un autre utilisateur : `null` et entrée effacée ; jeton absent (Nouveau devis par la barre latérale) : `null` ; `restoreDraft(d, false)` : `null` ; `pendingDraft` sans saisie ou avec `kpFrom` différent : `null` ; `parseDraft` sur JSON faux, `v: 2`, `null` : `null`.
- Taille estimée : 230 lignes de code (tests non comptés, environ 250).
- Zone critique : non (`money.ts`, `documentLines.ts` inchangés).
- Dépend de : T7

### T8 - Vérifier le lot 1 et noter ce qui reste à voir à l'écran
- Périmètre : aucun code. Note de livraison de l'ensemble.
- Fait quand : contrôles GitHub `frontend` et `backend` verts sur le dernier commit de `beta`, `usine.py verif` enregistré (CA6.1) ; relecture du diff complet contre CA3.7 (aucun fichier de `components/ui/` modifié, `package.json` inchangé, aucune valeur en dur) et CA5.1 (`git diff --stat` vide sous `backend/app/` et `backend/migrations/`) ; liste des points des inventaires 19a, 19b, 19c réécrits (tableau « Non-régression » de la spec) remise à l'analyste pour la clôture (CA4.1, CA6.2).
- Captures `.captures/navigation/` (CA3.1 à CA3.6 et CA3.8, 390, 768 et 1440 px, clair et sombre) : **différées**, aucun déploiement n'est autorisé pour ce passage ; CA3 est dit « non vérifié » dans la note et le compte rendu.
- Tests à écrire : aucun.
- Zone critique : non
- Dépend de : T9

## Décisions du propriétaire

Aucune ne bloque : pas de dépendance nouvelle, pas de migration, pas de changement du serveur. Le seul contrat public nouveau (les adresses) est celui que la spec décrit, et Emmanuel a demandé d'avancer sans la valider.

- Mise en ligne du lot 1 sur le serveur de test, pour le juger à l'écran : attend son autorisation écrite. Rappel : `beta` porte la migration `0032`, non autorisée ; un `git pull` de `beta` sur le serveur l'appliquerait. Recommandation par défaut : ne pas déployer tant que `0032` n'est pas tranchée, ou autoriser explicitement les deux ensemble.

Décisions prises à sa place (réversibles) : saisie mise de côté dans `sessionStorage` avec un jeton dans l'état d'historique (contrat 7) ; couche de création de client gardée pour les seules fenêtres du lot 2 ; approche B ; format des adresses d'aperçu `/kit?ecran=...&adresse=...` ; segment d'objet accepté tel quel (seul `client` exige un UUID) ; `Page` étendu plutôt qu'un bloc nouveau ; fichiers `*Overlay.tsx` renommés au lot 2 seulement ; `scrollRestoration` de TanStack pour la position des listes.

## Risques

- **API de TanStack non vérifiable en local** (`useBlocker` avec `withResolver` et `enableBeforeUnload`, `history.push(path, state, { ignoreBlocker })`, `scrollRestoration`, version 1.171) : une signature différente casse `tsc`. On le saura au job `frontend` de T3 ; repli prévu : drapeau `force` lu par `shouldBlockFn` au lieu d'`ignoreBlocker`.
- **Retour du navigateur pendant une couche ouverte** (création de client par-dessus un devis modifié) : sans `onAsk`, la confirmation s'empilerait sur la couche (contraire à N5). `useLeaveGuard(dirty, panels.close)` la ferme d'abord. Visible seulement à l'écran (CA3.5).
- **Barre d'actions collante et position des listes** : dépendent du conteneur qui défile (fenêtre supposée, déduit du code de `SidebarInset`, non essayé). Si ce n'est pas la fenêtre, `scrollRestoration` ne restaure rien et `sticky` ne colle pas. On le saura aux captures ; correction locale à `AppFrame`.
- **Préfixe des routes** : passer les trois sections en préfixe sans `matches()` ferait ouvrir les devis sur `/app/devis-fournisseur`. Point de relecture de T3.
- **Pages remontées** : la page de section reste montée entre liste et objet (même composant) ; l'écran d'objet doit porter `key = id` pour repartir d'un formulaire propre (Dupliquer, lien d'un devis vers un autre). Point de relecture de T5 et T6.
- **Écrans du lot 2** : `ContractOverlay`, `ExecutionOverlay`, `ImportDetailOverlay`, `CatalogImportSection` ouvrent encore devis et clients en fenêtre ; le mode fenêtre de `ObjectFrame`, `DocumentFooter` et `useDocumentPanels` doit rester intact. Un oubli se verrait seulement à l'écran ; le relecteur vérifie chaque appel restant à `QuoteOverlay`, `ClientOverlay`, `useDocumentPanels`.
- **Saisie mise de côté (T9)** : `action` de `shouldBlockFn` (1.171.0 au verrou) sert à reconnaître Retour du navigateur ; s'il manque, `tsc` le dit au job `frontend`, repli : comparer `next.pathname` à `href` de la saisie (exact dans la coque, les adresses de document n'ont pas de paramètres ; dans les aperçus la question serait posée à tort). Onglet dupliqué par le navigateur : `sessionStorage` et l'historique sont recopiés, la saisie est alors visible dans le double (écart à D.5, voir compte rendu). `sessionStorage` refusé (navigation privée stricte, quota) : `writeDraft` rend `false`, la question de N6 est posée. Rien de cela ne se voit avant les captures (CA3.8).
- **Liens partagés vers une autre organisation** : « introuvable » ou liste vide (G, hors périmètre), comme la spec le dit.
- **Vérification à l'écran absente** : tout CA3 reste non vérifié tant qu'aucun déploiement n'est autorisé ; les tests ne couvrent que la logique pure (D17).

## État (clôture du 2026-12-17)

T1 à T7 et T9 livrés, relus et acceptés (code `93e9904` à `88cad39`) ; T8 différée (CA3 à l'écran après mise en ligne). Contrats 4 et 7 ci-dessus mis à jour pour décrire le code livré.
