# Plan - Refonte UI étape 7 : clôture

Spec : `docs/usine/refonte-ui-etape7/spec.md` (prête, avancée sans validation préalable à la
demande d'Emmanuel du 2026-12-11), annexe `inventaire-saisies.md`. Référence :
`docs/Agent/19 - Refonte UI.md`. Plan écrit le 2026-12-11 sur `beta` (commit `94ff193`), sans
worktree (consigne de l'orchestrateur).

**Décisions du propriétaire : aucune en attente.** Tout est frontend, réversible par retour au
commit précédent ; aucune route, aucun schéma, aucune donnée ne change ; aucune dépendance
ajoutée (9 retirées, listées par la spec). Les choix réversibles pris ici sont en fin de plan ;
quatre points sont renvoyés à l'analyste sans bloquer le développement.

## Approche retenue

1. **Suppressions d'abord, en un seul commit sous la barrière** : fichiers morts, CSS morte,
   dépendances, `vite.config.ts` et verrou ensemble, pour que le build ne voie jamais un état
   où un paquet retiré est encore cité. Le verrou est régénéré par `npm` dans un conteneur
   éphémère `node:22-alpine` sur le serveur de test (même image que le build), sans rien écrire
   sur son disque.
2. **Un seul exemplaire de chaque chose** : constantes et petits blocs partagés dans le kit
   (`PageTitle`, `PAGE_FRAME`, `NO_VALUE`, `NOT_PROVIDED`), listes de libellés dans `src/lib/`.
3. **Validation** : toutes les règles Z1 à Z10 dans un seul module pur `lib/validation.ts`, testé ;
   les écrans n'affichent que le message rendu (`Field error`, prop `errors` de `LineEditor`) et
   désactivent l'envoi. Les champs enregistrés à la sortie passent par un seul petit crochet du
   kit (`useCheckedCommit`). Aucune règle dans `money.ts` ni `documentLines.ts` (zone critique
   évitée).
4. **Deux lots de déploiement** (cohérence et nettoyage, puis saisies), avec un build de contrôle
   (sans `up`) juste après le commit le plus risqué (dépendances).
5. **Vérification finale par script Playwright** en deux phases, dont une phase « avant » prise
   avant tout déploiement de l'étape.

## Approches écartées

**Validation des saisies**
- Règles réparties par domaine (`quotes.ts`, `invoices.ts`, `organization.ts`, `clients.ts`...) :
  la règle d'email serait importée en travers des domaines ou recopiée (critère D9), les
  messages éparpillés ; et Z1/Z2 tomberaient naturellement dans `documentLines.ts`, zone
  critique, pour une règle qui ne calcule rien.
- Remettre une bibliothèque de schéma (Zod) : contraire à la règle retenue par la spec (D).
- Contrôle intégré à `CommitInput` (prop `validate` qui rend lui-même le message) : le message
  doit aller dans le `Field` parent (`FieldError`, `aria-describedby`), que le contrôle ne connaît
  pas ; il faudrait dupliquer le rendu d'erreur dans le contrôle.

**Verrou `package-lock.json` sans npm local**
- Édition à la main : `@daypicker/react` embarque son propre `react-day-picker` (chemin imbriqué
  `node_modules/@daypicker/react/node_modules/react-day-picker`) et dépend de `date-fns` ; retirer
  les entrées de premier niveau change le hissage des paquets. Trop facile à rater, invérifiable
  sans npm.
- Laisser le build réparer : le `Dockerfile` lance `npm install` (pas `npm ci`), donc un verrou
  incohérent ne casserait pas le build, mais le verrou commité resterait faux (critère A3) et le
  build ne serait plus reproductible.

**Session expirée sur une invitation (B10)**
- Mise de côté dans le gestionnaire central des 401 (`lib/api.ts`) : il faudrait importer
  `isInviteToken` de `lib/session.ts`, qui importe déjà `lib/api.ts` (cycle d'import), et le
  même code de 401 est recopié dans `lib/orgApi.ts`. Plus large que le besoin.

**Option vide des listes (B4)**
- Propriété `emptyLabel` dans `SelectInput` qui traduirait `''` elle-même : supprime la constante
  des pages mais change le contrat d'un contrôle utilisé partout. La spec demande une constante
  unique ; on généralisera si un troisième besoin apparaît.

**Titre de page (B1)**
- Recopier les classes du `h1` de `Page` dans `EntryFrame` : deux définitions, le critère B1
  veut un seul `<h1` dans le code.

## Contrats

Tous côté frontend, chemins relatifs à `frontend/src/`. Aucun contrat d'API ne change.

### Kit de blocs (`components/blocks/`, exportés par `index.ts`)
```ts
// tokens.ts
export const PAGE_MAX_WIDTH = 'max-w-6xl'                       // seule ecriture de max-w-6xl (B6)
/** Largeur et marges laterales d'une page : bloc Page et barre du haut de la vitrine. */
export const PAGE_FRAME = `mx-auto w-full ${PAGE_MAX_WIDTH} px-4 md:px-6`
// Page.tsx
/** Seul <h1 du code : text-display, WEIGHT.bold. Utilise par Page et EntryFrame (B1). */
export function PageTitle({ children }: { children: ReactNode }): JSX.Element
// Overlay.tsx : size 'full' -> PAGE_MAX_WIDTH ; SiteHeader -> PAGE_FRAME ; Page -> PAGE_FRAME
// Section.tsx : hasHeader = Boolean(title || description || actions) (B7)
// controls.tsx
/** Valeur de l'option vide d'un SelectInput (Radix refuse ""). Seule definition (B4). */
export const NO_VALUE = '__none__'
// DescriptionList.tsx
/** Valeur absente dans une fiche ou un champ en lecture (C). */
export const NOT_PROVIDED = 'Non renseigné'
// Money.tsx : Money et DateText sans valeur -> null (rien n'est rendu)
// AutoSave.tsx
/** Champ enregistre a la sortie : valeur refusee ni enregistree ni envoyee, message sous le champ. */
export function useCheckedCommit(
  rule: (value: string) => string | null,
  onValid: (value: string) => void,
): { error: string | undefined; onCommit: (value: string) => void }
// LineEditor.tsx : nouvelle prop facultative
errors?: Readonly<Record<string, string>>   // cle = EditorLine.key ; message sous la remise de la ligne, aria-invalid
```

### Composants de documents (`components/app/documents/`, `quotes/`, `invoices/`)
```ts
// DocumentPanels.tsx (ex LegacyPanels.tsx) : export function useDocumentPanels() (ex useLegacyPanels), meme retour
// DocumentLinesSection : errors?: Readonly<Record<string, string>> transmis a LineEditor
// DocumentOptionsFields : discountError?: string (sous « Taux de remise » / « Montant de la remise »)
// QuoteHeaderFields : expiryError?: string ; savedType: string | null (type enregistre du devis ouvert)
// InvoiceHeaderFields : dueError?: string
```
Dans chaque fenêtre éditable (devis, facture, document d'exécution, détail d'import) :
`const errors = readOnly ? null : documentErrors({...})` ; toute action qui enregistre ou envoie
(dont l'icône PDF « Enregistrer et télécharger ») est désactivée si `hasDocumentErrors(errors)`.

### `lib/validation.ts` (nouveau, T7)
```ts
// Lecture stricte : '' -> vide ; « 12 », « 12,5 », « 12.50 », « -3 » acceptes ; « abc », « 1,2,3 » -> non numerique.
// (toDecimal de money.ts n'est pas utilisable : il lit « abc » comme 0.)
export function emailError(value: string): string | null              // vide -> null ; 'Email invalide' (Z6, Z8, onboarding)
export function websiteError(value: string): string | null            // vide -> null ; http(s)://domaine.tld[/...] ; 'Adresse web invalide (https://...)' (Z7)
export function discountPercentError(value: string | number | null | undefined): string | null
//   vide -> null ; hors [0, 100] ou non numerique -> 'La remise doit être comprise entre 0 et 100 %' (Z1)
export function globalDiscountError(type: GlobalDiscountType, value: string): string | null
//   none -> null ; percent -> discountPercentError ; fixed < 0 -> 'Le montant de la remise ne peut pas être négatif' (Z2)
export function vatRateError(value: string, others: readonly string[]): string | null
//   vide, non numerique, > 2 decimales, hors [0, 20] -> 'Le taux doit être un nombre entre 0 et 20' ;
//   egal en valeur a un taux de others (« 2,1 » = « 2.10 ») -> 'Ce taux existe déjà' (Z3)
export function nonNegativeRateError(value: string): string | null    // vide -> null ; < 0 -> 'Le taux ne peut pas être négatif' (Z9)
export function capitalError(value: string): string | null            // vide -> null ; < 0 -> 'Le capital ne peut pas être négatif' (Z10)
export function expiryDateError(issueDate: string, expiryDate: string): string | null
//   une date vide -> null ; expiry < issue (dates ISO) -> 'La date d'expiration ne peut pas précéder la date d'émission' (Z4)
export function dueDateError(issueDate: string, dueDate: string): string | null
//   -> 'La date d'échéance ne peut pas précéder la date d'émission' (Z5)
export interface DocumentErrors { lines: Readonly<Record<string, string>>; discount: string | null; date: string | null }
export function documentErrors(input: {
  lines: readonly { key: string; discount_percent: string | number | null }[]
  discountType?: GlobalDiscountType; discountValue?: string
  issueDate?: string; expiryDate?: string; dueDate?: string
}): DocumentErrors
export function hasDocumentErrors(errors: DocumentErrors | null): boolean
```
Messages exacts : ceux de la spec (section D), apostrophe typographique comme dans le reste de
l'interface. `lib/onboarding.ts` perd `EMAIL_PATTERN` et appelle `emailError` (D9).

### Autres règles pures
```ts
// lib/organization.ts : VAT_REGIMES, seule liste (B5)
//   none 'Franchise en base de TVA', quarterly 'Trimestriel', monthly 'Mensuel', annual 'Annuel'
// lib/onboarding.ts : ONBOARDING_VAT_REGIMES supprime ; CreateStep importe VAT_REGIMES
// lib/quotes.ts (E)
export const RETIRED_QUOTE_TYPE = 'attachement'
/** Types proposes a la saisie : sans « attachement », sauf si c'est le type enregistre du devis ouvert. */
export function quoteTypeOptions(types: readonly { key: string; title: string }[], savedType: string | null): { value: string; label: string }[]
// hooks/useBilling.ts : FALLBACK_QUOTE_TYPES sans 'attachement' ; quoteColumns : filtre Type sans 'attachement'
// lib/invoices.ts (C5)
invoiceNumber(inv) -> '' si aucun numero (au lieu de '—')
export function invoicePdfLabel(inv): string   // 'Télécharger le PDF de FA-2026-0001' | 'Télécharger le PDF de la facture'
// lib/imports.ts : confidenceInfo(null).label -> '' ; nombre absent -> ''
// lib/session.ts (B9)
/** Resout quand promise est resolue ET au moins ms apres l'appel. */
export function atLeast<T>(promise: Promise<T>, ms: number): Promise<T>
```

### Session, organisations, modules (T5)
```ts
// CreateStep / OnboardingPage / AppRoutes : onCreated: (orgId: string) => unknown
//   (livre ainsi en T5, accepte en revue ; le plan disait Promise<void> | void)
//   CreateStep garde un drapeau (ref + etat) leve au clic, rabaisse seulement sur erreur :
//   un seul POST, bouton inactif jusqu'a la fin de onCreated (B8). AppShell passe la promesse.
// InvitePage (B10) : jeton conforme -> sessionStorage[PENDING_INVITE_KEY] = jeton des le montage,
//   avec ou sans session ; efface apres acceptation reussie, « Plus tard » et « Retour a l'application ».
//   Un 401 (handle401 -> /login) le trouve donc deja de cote ; CallbackPage le reprend (inchange).
// InvitePage (B9) : message des accept.isSuccess (inchange) ; navigate('/app') apres
//   atLeast(fetchOrgs(org_id), 2000).
// stores/moduleStore.ts (B11) : apres l'await, si get().orgId !== orgId, la reponse est ignoree
//   (succes comme echec).
```

## Tâches

Règles communes :
- Un commit par tâche, en français, sur `beta`, envoyé après relecture. En-tête de licence
  (avec `-`) dans chaque fichier créé ou renommé. Aucun `console.log`.
- Taille : lignes ajoutées et supprimées comptées par `usine.py` ; `*.md`, verrou, `*.svg` et
  `components/ui/*` non comptés ; tests non comptés.
- Grep de conformité sur les fichiers touchés avant de commiter (motifs du critère F6, plus
  `—`, `–`, `formStyles`).
- Rien ne tourne en local : le développeur vérifie par lecture et recherche ; tests et `tsc -b`
  tournent dans le build Docker du frontend sur le serveur de test (`RUN npm run test` puis
  `RUN npm run build`).
- Zone critique : aucune tâche ne modifie `lib/money.ts` ni `lib/documentLines.ts`. Si une tâche
  semble devoir le faire, le développeur s'arrête et le signale.
- Aucun fichier de `backend/` ni de `components/ui/` modifié (suppressions de T1 exceptées pour
  `components/ui/`).

### T1 - Supprimer le code mort, la CSS morte et les dépendances inutilisées
- Périmètre :
  - suppression de `lib/formStyles.ts`, `lib/formatting.ts`, `test/setup.ts` (et du dossier
    `test/`), `components/ui/data-table.tsx`, `card.tsx`, `banner.tsx`, `input-group.tsx`,
    `badge.tsx`, `context-menu.tsx`, `command-menu.tsx` (relevé confirmé par l'architecte :
    aucun import hors de ces fichiers, et aucun fichier ne devient orphelin après eux) ;
  - `index.css` : `@keyframes reveal-*` et toutes les règles `.reveal-*` (lignes ~538 à ~700, y
    compris les blocs `@supports (animation-timeline: view())` et `@media
    (prefers-reduced-motion)` s'ils ne contiennent que des règles `reveal`), puis le bloc
    `.typeset` (`@layer components`, lignes ~700 à ~1030, s'il ne contient que `.typeset`).
    **À garder** : `sf-reveal-*` et `sf-divider-*` (utilisés par `.scroll-fade` et
    `.scroll-divider`), `spinner-*` (bouton), scrollbars, tout le reste du thème ;
  - `package.json` : retrait de `zod`, `react-hook-form`, `@hookform/resolvers`,
    `react-day-picker`, `date-fns`, `@tanstack/react-table`, `@base-ui/react` (dépendances),
    `@testing-library/react`, `@testing-library/jest-dom` (développement) ;
  - `vite.config.ts` : retrait des entrées `vendor-forms` et `vendor-datepicker` de
    `manualChunks` et de `setupFiles` (on garde `globals: true` et `environment: "jsdom"`) ;
  - `package-lock.json` régénéré (procédure ci-dessous).
- Taille estimée : 630 lignes (formStyles et formatting 111, `index.css` environ 495,
  `package.json` et `vite.config.ts` environ 20 ; `components/ui/*` et verrou non comptés).
- **Régénération du verrou** (seule méthode admise ; ne jamais éditer le verrou à la main).
  Depuis `frontend/`, après avoir modifié `package.json` :
  ```
  tar -cf - package.json package-lock.json \
    | ssh -i ~/.ssh/kerpta_deploy claude@kerpta.fr \
      'docker run --rm -i node:22-alpine sh -c "mkdir /w && cd /w && tar -xf - && npm install --package-lock-only --ignore-scripts --no-audit --no-fund >&2 && cat package-lock.json"' \
    > package-lock.json.new
  ```
  (repli Tailscale : `claude@100.118.236.48`). Le conteneur est jetable (`--rm`), l'image est celle
  du build (déjà présente), rien n'est écrit sur le disque du serveur ; la sortie arrive dans le
  projet. Contrôles avant de remplacer `package-lock.json` par `package-lock.json.new` (script
  Python lancé avec `-I`) : JSON valide, `lockfileVersion` 3 ; `packages[""].dependencies` et
  `devDependencies` identiques à `package.json` ; aucun des 9 paquets en dépendance directe ;
  aucune version changée pour un paquet présent avant et après (seuls changements admis :
  entrées retirées, et déplacement de `react-day-picker` / `date-fns` hissés au premier niveau
  comme dépendances de `@daypicker/react`, ce qui est normal). Liste des différences jointe à la
  note de livraison. Si SSH ou Docker échoue : s'arrêter et le signaler (l'exploitant peut lancer
  la même commande et rendre le fichier ; le développeur commite).
- Fait quand : critères A1, A3, A4 (au sens du renvoi 2), A5 ; le script d'orphelins (fourni en
  T11) ne liste que `main.tsx` et `vite-env.d.ts` ; `/usr/bin/grep -rn "formStyles\|formatting'"
  frontend/src` vide ; `/usr/bin/grep -rn "reveal-\|typeset" frontend/src` ne renvoie que
  `sf-reveal` ; `vite.config.ts` ne cite plus aucun paquet retiré.
- Tests à écrire : aucun (suppression). Les tests existants doivent continuer de passer sans
  `setupFiles` (aucun n'utilise `@testing-library`).
- Vérification : relecture ; **build de contrôle obligatoire** par l'exploitant juste après
  l'envoi (`git pull origin beta && docker compose build frontend`, sans `up`) : `npm install`,
  vitest et `tsc -b && vite build` verts, nombre de tests rapporté.
- Zone critique : non.
- Dépend de : -

### T2 - Unifier l'option vide, les régimes de TVA et renommer les panneaux de document
- Périmètre : `components/blocks/controls.tsx` et `index.ts` (`NO_VALUE`) ; les 9 fichiers qui
  définissent `'__none__'` (`ClientOverlay`, `ClientCreateOverlay`, `LegalSection`,
  `ContactTaxSections`, `AiRolesSection`, `BillingProfileOverlay`, `InvoiceHeaderFields`,
  `ProfileField`, `CreateStep`) importent `NO_VALUE` ; `lib/organization.ts` (`VAT_REGIMES`
  nouveaux libellés), `lib/onboarding.ts` (`ONBOARDING_VAT_REGIMES` supprimé), `CreateStep`
  (importe `VAT_REGIMES`) ; `components/app/documents/LegacyPanels.tsx` renommé
  `DocumentPanels.tsx` (`git mv`), `useDocumentPanels`, `documents/index.ts`, et les 5 appelants
  (`QuoteOverlay`, `InvoiceOverlay`, `ExecutionOverlay`, `ImportDetailOverlay`,
  `CatalogImportSection`), variable locale `legacy` renommée `panels`.
- Taille estimée : 140 lignes (jusqu'à 250 si le renommage n'est pas vu comme tel par git).
- Fait quand : B4 (`/usr/bin/grep -rn "__none__" frontend/src` : une ligne, dans `controls.tsx`),
  B5 (une liste ; onboarding et Ma structure affichent les quatre libellés), A6 hors fichiers des
  registres (voir renvoi 1).
- Tests à écrire : `lib/onboarding.test.ts` et `lib/organization.test.ts` adaptés s'ils citent
  les anciens libellés ; un test qui fige les quatre libellés de `VAT_REGIMES`.
- Vérification : relecture ; build au lot 1.
- Zone critique : non.
- Dépend de : T1 (`CreateStep` et `ContactTaxSections` ne sont pas touchés par T1, mais un seul
  développeur à la fois)

### T3 - Unifier le titre, la largeur de page et la description de Section
- Périmètre : `components/blocks/tokens.ts` (`PAGE_MAX_WIDTH`, `PAGE_FRAME`), `Page.tsx`
  (`PageTitle`, `PAGE_FRAME`), `Overlay.tsx` (`PAGE_MAX_WIDTH`), `Section.tsx` (B7),
  `index.ts` ; `components/app/entry/EntryFrame.tsx` (`PageTitle`) ;
  `components/landing/SiteHeader.tsx` (`PAGE_FRAME`), `components/landing/content.ts` (lien
  « Documentation » et import `BookOpen` retirés, B13) ; `pages/KitPage.tsx` (démonstration
  d'une `Section` avec description seule, B7).
- Taille estimée : 80 lignes.
- Fait quand : B1 (une seule occurrence de `<h1` dans `frontend/src`, dans `Page.tsx` ; titres
  d'entrée en `text-display` gras, mise en page centrée inchangée), B6 (`max-w-6xl` écrit une
  fois), B7, B13.
- Tests à écrire : aucun (aucune logique).
- Vérification : relecture ; mesures B1, B6, B7 en T11.
- Zone critique : non.
- Dépend de : T2

### T4 - Corriger le focus, les noms accessibles et la largeur de la barre latérale
- Périmètre : `components/sidebar-app/workspace-header.tsx` et `user-footer.tsx` (noms
  accessibles seulement : « Organisation », « Changer d'organisation », « Utilisateur »,
  « Ouvrir le menu du compte ») ; `components/app/shell/Sidebar.tsx`, `OrgSwitcher.tsx`,
  `AppFrame.tsx` (noms passés par propriété aux composants de `components/ui/` qui l'acceptent ;
  contour de focus) ; correction B12 là où est la cause si elle est hors `components/ui/`.
- Démarche imposée :
  1. B2 : regarder la capture « avant » de T11 (focus de la barre latérale). Le contour des
     lignes est dessiné par un calque mobile de `sidebar-menu.tsx`, pas par l'élément. Si ce
     calque n'apparaît pas au clavier : ajouter un anneau visible par `className` sur
     `SidebarMenuButton` et le déclencheur du sélecteur (`focus-visible:ring-2
     focus-visible:ring-ring`, tokens seulement). S'il apparaît déjà : ne rien ajouter (pas de
     double anneau) et le signaler (renvoi 4 : mesure de B2 à adapter).
  2. B3 : relever chaque nom anglais de l'arbre d'accessibilité de la coque (« Toggle Sidebar »,
     « Peek sidebar », « Resize or collapse sidebar », « Sidebar », « Close »...) ; le remplacer
     si le composant accepte `aria-label` ou une propriété équivalente ; sinon le lister avec
     fichier et ligne dans la note de livraison (écart de clôture).
  3. B12 : reproduire dans l'aperçu `tableau-de-bord` (lecture du code de la barre latérale et
     de l'`Overlay` : rétablissement du focus, `ResizeObserver`, largeur mémorisée). Corriger si
     la cause est hors `components/ui/` ; sinon écrire la cause dans la note de livraison.
- Taille estimée : 60 lignes.
- Fait quand : B2, B3, B12 (ou leurs écarts écrits).
- Tests à écrire : aucun (rendu ; mesures en T11).
- Vérification : relecture ; mesures en T11.
- Zone critique : non.
- Dépend de : T3, et la phase « avant » de T11 (captures déjà prises)

### T5 - Fiabiliser la création d'organisation, l'invitation et le chargement des modules
- Périmètre : `components/app/onboarding/CreateStep.tsx`, `pages/app/OnboardingPage.tsx`,
  `components/app/shell/routes.tsx`, `components/app/AppShell.tsx` (B8) ; `lib/session.ts`
  (`atLeast`), `pages/InvitePage.tsx` (B9, B10) ; `stores/moduleStore.ts` (B11, et son en-tête
  sans tiret cadratin).
- Taille estimée : 70 lignes.
- Fait quand : contrats de la section « Session, organisations, modules » ; un double clic
  rapide sur « Créer ma structure » n'envoie qu'une création ; `pending_invite_token` ne reçoit
  jamais autre chose qu'un jeton conforme (`isInviteToken`) et `postLoginDestination` n'est pas
  modifiée ; l'aperçu (`KitScreenPreview`) compile sans changement (fonction synchrone acceptée).
- Tests à écrire (vitest) : `lib/session.test.ts` : `atLeast` avec faux minuteurs (promesse
  résolue à 500 ms -> résolution à 2 000 ms ; à 3 000 ms -> 3 000 ms ; valeur transmise) ;
  `stores/moduleStore.test.ts` (nouveau, `vi.mock('@/lib/api')` avec promesses contrôlées) :
  chargement A puis B, réponse de A en dernier -> `config` et `orgId` de B, `loading` faux ;
  réponse de A en erreur après B -> état de B inchangé.
- Vérification : relecture attentive de `InvitePage` (règle de la spec : jeton conforme seulement,
  destination après connexion inchangée) ; build au lot 1 ; B8, B10 mesurés en T11.
- Zone critique : non (ouverture de session : relecture attentive demandée par la spec).
- Dépend de : T4

### T6 - Rendre la valeur absente et retirer les tirets cadratins du frontend
- Périmètre :
  - kit : `DescriptionList.tsx` (`NOT_PROVIDED` au lieu de `—`), `Money.tsx` (`Money` et
    `DateText` sans valeur -> rien), `index.ts` ;
  - fiches et champs en lecture : `settings/org/SyncRow.tsx`, `imports/ImportDetailOverlay.tsx`
    (valeurs absentes passées `null` à `DescriptionList`, montant absent -> `null` et non un
    élément vide), options « Non renseigné » des listes de `ContactTaxSections` et
    `LegalSection` -> `NOT_PROVIDED` ;
  - listes : `clientColumns`, `quoteColumns`, `invoiceColumns`, `contractColumns`,
    `executionColumns`, `productColumns`, `importColumns`, `dashboard/columns`,
    `CompanyInfoSections` -> cellule vide (`''` ou `null`) ;
  - phrases et noms accessibles : `lib/invoices.ts` (`invoiceNumber`, `invoicePdfLabel`) et
    `pages/app/InvoicesPage.tsx` ; `imports/LineMapper.tsx` (« L2 » sans description, parties
    jointes par `filter(Boolean).join(' · ')`), `CatalogImportSection.tsx`,
    `ClientAddressSection.tsx`, `EtablissementChoice.tsx` (description absente -> omise) ;
    `lib/imports.ts` ;
  - tirets restants hors registres : en-têtes de `stores/authStore.ts`, `themeStore.ts`,
    `data/countries.ts`, commentaire de `authStore.ts` ; `frontend/index.html` (titre « Kerpta -
    Comptabilité française », description, `og:title`, commentaires) ; `public/manifest.json`
    (`name`) ; commentaires de `frontend/Dockerfile`, `nginx.conf`, `scripts/generate-icons.py`
    (y compris le texte affiché par `print`). `moduleStore.ts` est traité en T5.
- Taille estimée : 260 lignes.
- Fait quand : C1 (recherche par motif ci-dessous vide hors registres), C3 à C5 dans le code ;
  aucune cellule ni carte mobile ne produit de `·` en tête, en fin ou doublé.
  ```
  /usr/bin/grep -rnE "—|–|&mdash;|&ndash;|\\\\u2014|\\\\u2013" frontend --exclude-dir=node_modules --exclude=package-lock.json \
    | /usr/bin/grep -vE "src/components/ui/|src/components/sidebar-app/|src/hooks/use-(fluid-hover|keyboard-nav-gate|merge-split|touch-primary)|src/lib/(elevated|font-weight|icon-context|key-cap|omit|popup|shape-context|sidebar-menu-grid|size-context|springs|surface-classes|surface-context|type-scale)\."
  ```
- Tests à écrire : `lib/invoices.test.ts` (`invoiceNumber` sans numéro -> `''`,
  `invoicePdfLabel` avec et sans numéro), `lib/imports.test.ts` (`confidenceInfo(null)`, nombre
  absent).
- Vérification : relecture ; **fin du lot 1** (voir « Ordre et déploiement »).
- Zone critique : non (`Money.tsx` est un bloc d'affichage, `lib/money.ts` n'est pas touché).
- Dépend de : T5

### T7 - Écrire les règles de validation et de types de devis
- Périmètre : `lib/validation.ts` (nouveau), `lib/validation.test.ts` (nouveau) ;
  `lib/onboarding.ts` (`createOrgErrors` appelle `emailError`) ; `lib/quotes.ts`
  (`RETIRED_QUOTE_TYPE`, `quoteTypeOptions`), `lib/quotes.test.ts`.
- Taille estimée : 140 lignes (tests non comptés).
- Fait quand : contrats `lib/validation.ts` et `lib/quotes.ts` respectés ; une seule expression
  de format d'email dans `src/lib/` (D9) ; les fonctions ne sont pas encore branchées (T8 à T10),
  sauf l'onboarding.
- Tests à écrire (vitest, un `describe` par règle, cas imposés par D2) : nominal, bornes (remise
  0 et 100, taux 0 et 20, même date), hors borne (remise -1, 100,01, 150 ; taux 20,01, 25, -1 ;
  veille), vide, non numérique (« abc »), virgule et point (« 2,1 » = « 2.10 » pour le doublon),
  plus de deux décimales (« 5,555 ») ; email (« abc », « a@b », « a@b.fr », vide) ; site
  (« monsite », « www.monsite.fr », « https://monsite.fr », « http://monsite.fr/page », vide) ;
  `documentErrors` (une ligne fautive parmi trois -> une seule clé ; remise globale « fixed »
  -1) ; `quoteTypeOptions` (E3 : sans « attachement » pour un nouveau devis, présent seulement si
  `savedType === 'attachement'`, ordre conservé) ; `createOrgErrors` inchangé (tests existants).
- Vérification : relecture ; build au lot 2.
- Zone critique : non.
- Dépend de : T6

### T8 - Contrôler les saisies des documents de vente
- Périmètre : `components/blocks/LineEditor.tsx` (prop `errors`, message sous la remise en
  tableau et en carte mobile, `aria-invalid`) ; `components/app/documents/DocumentLinesSection.tsx`,
  `DocumentOptionsFields.tsx` ; `quotes/QuoteHeaderFields.tsx` (`expiryError`),
  `quotes/QuoteOverlay.tsx` ; `invoices/InvoiceHeaderFields.tsx` (`dueError`),
  `invoices/InvoiceOverlay.tsx` ; `executions/ExecutionOverlay.tsx` (lignes) ;
  `imports/ImportDetailOverlay.tsx` (échéance Z5 : message sous le champ, enregistrement et
  validation désactivés).
- Taille estimée : 150 lignes.
- Fait quand : Z1, Z2, Z4, Z5 appliquées ; une valeur refusée n'est ni enregistrée ni envoyée
  (toutes les actions qui écrivent sont désactivées, PDF compris) ; documents en lecture seule
  non contrôlés ; « Remise % » des lignes d'import : aucune saisie éditable n'existe (renvoi 3).
- Tests à écrire : aucun nouveau (règles en T7).
- Vérification : relecture ; D3, D4 mesurés en T11.
- Zone critique : non (aucun calcul modifié ; `LineEditor` affiche un message).
- Dépend de : T7

### T9 - Retirer le type « Attachement » de la saisie des devis
- Périmètre : `quotes/QuoteHeaderFields.tsx` (options par `quoteTypeOptions(types, savedType)`),
  `quotes/QuoteOverlay.tsx` (passe `detail.data?.document_type ?? null`) ;
  `quotes/quoteColumns.tsx` (filtre Type sans « Attachement ») ; `hooks/useBilling.ts`
  (`FALLBACK_QUOTE_TYPES`) ; un devis fictif de type `attachement`, en brouillon, pour E2
  (livré dans `pages/kit/previewApi.ts` : devis `q8`).
- Taille estimée : 50 lignes.
- Fait quand : E1 à E3 ; colonne Type de la liste toujours « Attachement » pour ce devis ;
  `ContractOverlay` et Réglages > Documents inchangés ; E4 (aucun fichier `backend/`).
- Tests à écrire : aucun nouveau (règle en T7).
- Vérification : relecture ; E1, E2 mesurés en T11.
- Zone critique : non.
- Dépend de : T8 (mêmes fichiers de devis)

### T10 - Contrôler les saisies des réglages et des clients
- Périmètre : `components/blocks/AutoSave.tsx` (`useCheckedCommit`) et `index.ts` ;
  `settings/org/ContactTaxSections.tsx` (email Z6, site Z7), `settings/org/LegalSection.tsx`
  (capital Z10) ; `settings/billing/VatRoundingSections.tsx` (Z3 : message sous le champ,
  enregistrement refusé ; `others` = taux existants hors celui modifié) ;
  `settings/billing/BillingProfileOverlay.tsx` (pénalités et escompte Z9, bouton désactivé) ;
  `clients/ClientCreateOverlay.tsx` et `clients/ClientOverlay.tsx` (email Z8).
- Taille estimée : 110 lignes.
- Fait quand : Z3, Z6 à Z10 appliquées ; sur un champ enregistré à la sortie, une valeur refusée
  ne déclenche aucun appel ni l'indicateur « Sauvegardé » ; email du contact client (Z11) non
  touché.
- Tests à écrire : aucun nouveau (règles en T7 ; le crochet n'a pas de logique propre au-delà
  de « règle puis enregistrement »).
- Vérification : relecture ; **fin du lot 2** ; D5 à D8 mesurés en T11.
- Zone critique : non.
- Dépend de : T7 (et T9, un seul développeur à la fois)

### T11 - Vérifier l'étape entière et prendre les captures
Exécutée par l'orchestrateur (Playwright Python sur https://kerpta.fr, sans session), avec
l'exploitant pour les `curl` et `docker ps`, puis l'analyste pour la clôture (section G, D1,
D10, `CLAUDE.md`, specs de référence, fiche, tableau).

Script : `.captures/scripts/capture_step7.py <phase> <dossier>` sur le modèle de
`capture_step6.py` (dossier `.captures/` ignoré par git). Sorties :
`.captures/step7/avant/` et `.captures/step7/apres/`, chacune avec un `report.json`.

**Phase « avant » : à lancer AVANT tout `docker compose up` de l'étape, donc avant le
déploiement du lot 1 (au plus tard avant que l'exploitant déploie T6 ; le plus simple est de la
lancer maintenant, avant T1).** Les builds de contrôle sans `up` ne changent pas le site servi.
Contenu (desktop 1440 x 900 et 390 x 844, clair) :
- B1 : `getComputedStyle` des `h1` (`fontSize`, `lineHeight`, `fontWeight`,
  `fontVariationSettings` : la graisse passe par l'axe variable) sur `connexion`,
  `retour-connexion`, `invitation`, `tableau-de-bord` ; capture de l'en-tête de chacun.
- B2 : dans `tableau-de-bord`, Tab jusqu'au sélecteur d'organisation puis sur chaque entrée de
  la barre latérale : `outline*`, `boxShadow` de l'élément focalisé et capture de la barre à
  chaque pas (au moins sélecteur et première entrée).
- B12 et B6 (référence) : largeur de la barre latérale avant et après ouverture d'une ligne du
  tableau de bord puis Échap ; bord gauche de la barre de la vitrine et du `h1` à 1440 px.

**Phase « après » : après le déploiement du lot 2.**
- Pages : les 19 aperçus (`/kit?ecran=` `devis`, `factures`, `suivi`, `contrats`, `clients`,
  `catalogue`, `imports`, `reglages-structure`, `reglages-documents`, `reglages-vente`,
  `reglages-stockage`, `reglages-modules`, `reglages-cles-api`, `reglages-ia`, `connexion`,
  `retour-connexion`, `invitation`, `onboarding`, `tableau-de-bord`), `/` et `/kit` : 21 pages.
- Tailles : `new_context(viewport={"width": 1440, "height": 900})` et `viewport={"width": 390,
  "height": 844}` (viewport émulé, jamais `--window-size`) ; le rapport vérifie
  `window.innerWidth == 390`. Thème par `add_init_script` (`localStorage.kerpta_theme`), clair et
  sombre.
- Pour chaque page x taille x thème (84 captures pleine page, H3, F3, F4) : capture ;
  `document.documentElement.scrollWidth - innerWidth` (0 attendu à 390 px, F3) ; présence de
  `.dark` sur `<html>` (F4) et luminance du fond de `body` (sombre en sombre, clair en clair) ;
  erreurs `pageerror` et `console` de type `error` (F7) ; requêtes contenant `/api/` (F8, zéro) ;
  `document.body.innerText` sans `—` ni `–` (C2).
- C2 et F3 avec fenêtre ouverte : dans `devis`, `factures`, `suivi`, `contrats`, `clients`,
  `catalogue`, `imports`, ouvrir la première ligne (desktop : première ligne du tableau ; 390 :
  première carte `[role=button]`), refaire innerText, scrollWidth et capture.
- F1 clavier (desktop clair) : Tab depuis le haut jusqu'au retour sur le premier élément atteint
  (plafond de sécurité 400 pas, signalé s'il est atteint) ; pour chaque pas : balise, rôle, nom,
  contour visible (`outlineStyle` non `none` et `outlineWidth` non nul, ou `boxShadow` non
  `none`), élément dans le viewport. Puis, par aperçu qui en a : Entrée sur un bouton (effet
  observé : fenêtre ou toast) et sur un lien (toast de `PreviewLinkGuard`, ou ancre de la
  vitrine) ; Espace sur une case à cocher (sélection de ligne d'une liste) et sur un interrupteur
  (`reglages-modules`) : `aria-checked` change ; Échap : dans `devis`, ouvrir un devis puis
  « Accepter » (deux fenêtres), Échap -> une fenêtre reste ; dans chaque aperçu qui ouvre une
  fenêtre, Échap ferme la plus haute (nombre de `[role=dialog]` avant / après).
- F2 contrastes : axe-core 4.10 injecté par `page.add_script_tag(url=...)` (CDN, aucune donnée
  envoyée), règle `color-contrast`, clair et sombre, desktop, sur les 21 pages et une fenêtre
  ouverte par aperçu de vente ; contours de focus : pendant le parcours F1, rapport de contraste
  calculé dans la page entre la couleur de l'`outline` (ou de l'ombre) et le fond effectif du
  parent (au moins 3:1). Outil nommé dans le rapport.
- B1 : mêmes mesures que la phase « avant » ; attendu : quatre `h1` identiques. B2 : idem ;
  attendu : contour sur chaque pas (ou renvoi 4). B12 : largeur identique avant et après Échap.
  B6 : même bord gauche à 1440 px.
- B3 : `page.locator("body").aria_snapshot()` sur `tableau-de-bord`, desktop et 390 (barre
  ouverte par son déclencheur), avec menu du compte puis sélecteur ouverts ; recherche des mots
  `Switch|Workspace|User|Open|Close|Clear|Toggle|Sidebar|Resize|Peek|Presets|Remove|menu` ;
  sortie comparée à la liste d'écarts de T4.
- B7 : capture de la démonstration `Section` de `/kit`.
- B8 : `onboarding&etat=creation`, saisir « 123456789 », « Rechercher », double clic sur « Créer
  ma structure » : un seul toast « Structure créée », bouton inactif ensuite.
- B10 : contexte avec `localStorage.supabase_access_token = 'jeton-faux'`, ouvrir
  `/invite/jeton-fictif_0123456789AB`, attendre `/login`, lire
  `sessionStorage.pending_invite_token` (attendu : `jeton-fictif_0123456789AB`). Seule mesure qui
  appelle l'API (401 attendu), hors F8.
- C3, C4, C5 : `imports` (détail d'un import sans référence : « Non renseigné ») ;
  `reglages-structure` (champ vide en lecture) ; `clients` (client sans email) et `catalogue`
  (article sans référence) : cellule vide, et à 390 px texte des cartes sans `·` en tête, en fin
  ou doublé ; arbre d'accessibilité de `factures` sans « Non renseigné », tiret seul ni « de »
  orphelin.
- D3 à D8 : `devis` (remise de ligne 150 -> message Z1 et « Enregistrer » inactif ; 100 -> pas de
  message ; expiration la veille de l'émission -> message Z4) ; `factures` (échéance la veille ->
  Z5) ; `reglages-vente` (taux 25, taux existant, puis 2,1 accepté ; « abc » ne peut pas être tapé
  dans le champ, à noter tel quel ; profil avec pénalités -1 refusé) ; `reglages-structure`
  (email « abc », site « monsite », capital -1 : message et indicateur sans « Sauvegardé ») ;
  `clients` (création avec email « abc », puis fiche).
- E1, E2 : `devis`, « Nouveau devis » : options de « Type de document » sans « Attachement » ;
  filtre Type de la liste sans « Attachement » ; ouvrir le devis fictif `attachement` : type
  affiché « Attachement », « Enregistrer » -> toast de succès.
- B13 : liens externes de la vitrine relevés dans le DOM puis `curl -sS -o /dev/null -w
  "%{http_code}" -L` sur chacun (200 ou 30x) ; plus de lien « Documentation ».
- F5, détecteur `impeccable`, lancé depuis la racine du dépôt (configuration `.impeccable/` :
  Inter ignorée) :
  ```
  ~/.claude/skills/impeccable/scripts/impeccable detect --json frontend/src > .captures/step7/apres/impeccable-sources.json; echo "code $?"
  for u in "/" "/kit" "/kit?ecran=devis" ... ; do   # les 21 pages
    for v in 1440x900 390x844; do
      ~/.claude/skills/impeccable/scripts/impeccable detect --json "https://kerpta.fr$u" --viewport $v
    done
  done > .captures/step7/apres/impeccable-rendu.json
  ```
  Code 0 : rien ; 2 : constats. Chaque constat est soit corrigé (voie courte), soit nommé comme
  faux positif connu (« PTA » orange du logo, police Inter). Un résultat vide est rapporté avec
  ce qui a été analysé.
- Recherches par motif dans le code (preuves jointes) : A1 ; A2 (script d'orphelins ci-dessous) ;
  A3, A4 (paquets de `package.json` contre imports de `src/`, `index.css`, `vite.config.ts` et
  scripts de `package.json`) ; A5 ; A6 hors registres ; A7 (`/usr/bin/grep -rn "/kit" frontend/src`
  : `router.tsx` et `pages/kit/`, plus les liens internes de `KitPage.tsx`) ; B1 (`<h1`) ; B4 ;
  B6 ; C1 (commande de T6) ; D9 ; E4 (`git diff 94ff193 --stat -- backend` vide) ; F6 (motifs de
  la spec hors exclusions).
- A2, script d'orphelins : parcourir `frontend/src` (`.ts`, `.tsx`, `.css`), résoudre les imports
  `@/` et relatifs (extensions `.ts`, `.tsx`, `/index.ts`, `/index.tsx`, imports dynamiques
  compris), lister les fichiers importés par aucun autre, hors tests. Attendu : `main.tsx`,
  `vite-env.d.ts`.
- H1, H2 (exploitant) : journal du build (vitest : fichiers et tests passés ; `tsc -b`) ; `curl`
  200 sur `/`, `/login`, `/callback`, `/kit` et les 19 aperçus ; `docker ps` sans redémarrage ;
  rien sur `main`.
- Fait quand : rapport JSON et captures des deux phases présents ; chaque critère A à F et H
  coché avec sa preuve, ou laissé `[ ]` avec la raison (« non vérifié connecté » pour B8 et B9
  réels, B10 reprise, création réelle) ; écarts listés pour la clôture.
- Zone critique : non.
- Dépend de : T1 à T10 (phase « après ») ; phase « avant » : aucune, et avant le lot 1

## Ordre et déploiement

```
T11 phase « avant » (captures sur le site actuel)       <- avant tout déploiement
Lot 1 : T1 -> [build de contrôle] -> T2 -> T3 -> T4 -> T5 -> T6 -> [déploiement 1]
Lot 2 : T7 -> T8 -> T9 -> T10 -> [déploiement 2]
T11 phase « après », puis clôture par l'analyste
```
- Chaque tâche : développeur, puis relecteur, puis envoi sur `beta`. Un seul développeur à la
  fois.
- **Build de contrôle après T1** (dépendances, verrou, `vite.config.ts`, suppressions) :
  l'exploitant lance `git pull origin beta && docker compose build frontend` sur le serveur de
  test, sans `up`. Le site servi ne change pas. En cas d'échec : correction par le développeur
  avant T2.
- **Déploiement 1** après la relecture de T6 : `git pull origin beta && docker compose up -d
  --build frontend` (frontend seul). Si le build échoue (vitest ou `tsc -b`), le conteneur en
  marche n'est pas remplacé : le journal désigne le fichier, le développeur corrige en voie
  courte, nouveau build. Puis `curl` 200 sur `/`, `/login`, `/callback`, `/kit` et les 19
  aperçus.
- **Déploiement 2** après la relecture de T10, même commande et mêmes contrôles.
- Si le budget l'exige, les deux lots peuvent être déployés en une fois après T10 : le build de
  contrôle après T1 reste obligatoire.

## Décisions prises par l'architecte (réversibles)

- Verrou régénéré par `npm install --package-lock-only` dans un conteneur `node:22-alpine`
  jetable du serveur de test, alimenté par l'entrée standard : rien n'est écrit sur son disque,
  même version de npm que le build.
- `react-day-picker` et `date-fns` restent dans le verrou comme dépendances de
  `@daypicker/react` ; ils sortent de `package.json`.
- `globals: true` et `environment: "jsdom"` gardés dans `vite.config.ts` (seul `setupFiles`
  part avec `test/setup.ts`).
- `NO_VALUE` et `NOT_PROVIDED` dans le kit (`controls.tsx`, `DescriptionList.tsx`) plutôt que
  dans `lib/` : ce sont des conventions d'affichage des contrôles et des fiches.
- `LegacyPanels` devient `DocumentPanels` / `useDocumentPanels` (il empile les fenêtres ouvertes
  depuis un document).
- Largeur de page : `PAGE_MAX_WIDTH` sert aussi aux fenêtres `size="full"`, qui avaient la même
  valeur.
- Valeur absente dans une fiche : rendue par `DescriptionList` ; un montant ou une date absents y
  sont passés `null` (sinon le bloc recevrait un élément vide et n'afficherait rien).
- B10 traité dans `InvitePage` (mise de côté au montage, effacement en fin de parcours) plutôt
  que dans le gestionnaire de 401.
- Règles Z1 à Z10 dans `lib/validation.ts` (hors zone critique) ; documents en lecture seule non
  contrôlés.
- Un devis existant dont les données violent une règle (remise 150 %, expiration antérieure) ne
  s'enregistre plus tant qu'on ne corrige pas la valeur : c'est le comportement demandé (« une
  valeur refusée n'est ni enregistrée ni envoyée »).

## Renvois à l'analyste (non bloquants)

1. **A6** : `components/ui/button.tsx` (registre, non modifiable) contient `legacySizeAliases` ;
   le critère doit exclure les fichiers des registres, comme C1 et F6.
2. **A4** : les outils de développement (`typescript`, `@types/*`, `vite`, `vitest`,
   `@vitejs/plugin-react`, `jsdom`, `eslint`, `@typescript-eslint/*`) ne sont pas « importés » ;
   reformuler en « importée dans `src/`, `index.css` ou `vite.config.ts`, ou utilisée par un
   script de `package.json` ». Constat pour le tableau : `npm run lint` est inutilisable (ESLint 9
   sans fichier `eslint.config.*`) ; `eslint` et `@typescript-eslint/*` ne servent donc à rien
   aujourd'hui (non retirés : hors liste de la spec).
3. **Z1 « lignes d'import »** : l'import IA n'a aucune saisie de remise de ligne (ni
   `LineMapper` ni `ImportDetailOverlay`) ; rien à contrôler. Seule Z5 (échéance) s'applique à
   l'import. À reporter dans `inventaire-saisies.md`.
4. **B2** : le contour de focus des lignes de la barre latérale est dessiné par un calque mobile
   de `components/ui/sidebar-menu.tsx`, pas par l'élément focalisé. Si T4 constate que ce calque
   s'affiche au clavier, la mesure de B2 doit lire le calque (capture) et non
   `outline`/`box-shadow` de l'élément ; sinon T4 ajoute un anneau mesurable.

## Décisions du propriétaire

Aucune. Rien d'irréversible : suppressions de fichiers et de dépendances, libellés, contrôles de
saisie et rendus se défont par un retour au commit précédent ; aucune donnée, aucun contrat
d'API, aucune dépendance ajoutée.

## Risques

| Risque | Effet | Comment on le saura | Parade |
|---|---|---|---|
| Verrou régénéré qui change d'autres versions | Comportement d'un paquet modifié sans le vouloir | Comparaison des versions avant / après (T1) | Remplacement refusé si une version change ; `--package-lock-only` garde les versions existantes |
| Règle CSS encore utilisée supprimée (`sf-reveal`, `spinner`, `scroll-fade`) | Défilement ou bouton de chargement sans animation | Recherche par motif (T1), captures (T11) | Liste de ce qu'on garde écrite dans T1 |
| Erreurs `tsc` ou tests rouges vus seulement au build | Lot non déployable | Build de contrôle après T1, journal des déploiements | Lots courts ; correction en voie courte avant de continuer |
| `manualChunks` modifié | Découpage du bundle différent | Rapport `bundle-stats.html` du build | Aucun effet fonctionnel attendu |
| Titres d'entrée plus grands (B1) | Retour à la ligne dans la colonne étroite à 390 px | Captures 390 px (T11) | Accepté par la règle « un seul style de titre » ; signalé s'il déborde |
| Anneau de focus doublé dans la barre latérale | Deux contours superposés | Captures B2 avant / après | Démarche de T4 : diagnostiquer avant d'ajouter |
| B12 causé dans `components/ui/` | Défaut non corrigé | Diagnostic T4, mesure T11 | Écart de clôture avec sa cause |
| Contrôles qui bloquent des documents existants | Un utilisateur ne peut plus enregistrer un devis ancien sans corriger une valeur | Message sous le champ | Comportement voulu par la spec ; dit dans la note de livraison |
| Saisie de taux à virgule (« 2,1 ») lue comme invalide | Taux légitime refusé | Tests de T7 (virgule et point) | Lecture stricte commune acceptant `,` et `.` |
| Jeton d'invitation laissé de côté après une visite sans suite | Reprise de l'invitation à la connexion suivante dans le même onglet | Relecture T5 | `sessionStorage` (onglet seulement), jeton conforme seulement, effacé à chaque fin de parcours |
| Mesures « avant » prises après le déploiement | Pas de comparaison B1 / B2 | Horodatage du dossier `avant/` contre le journal de l'exploitant | Phase « avant » lancée avant T1 |
| Barrière de 800 lignes sur T1 | Commit refusé | `usine.py` au commit | Estimation 630 ; si dépassement, sortir `index.css` dans un commit propre juste après |
