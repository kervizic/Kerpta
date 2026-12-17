# 19 - Refonte UI (feuille de route)

Décision du 2026-12-09 (Emmanuel) : l'application n'est pas en service, on repart d'une base saine.
Le frontend est **réécrit à neuf**, pas retouché page par page. On garde ce que l'application FAIT
(fonctions, appels API, règles métier), on refait COMMENT elle est construite et présentée.

Skills à utiliser pendant tout le chantier : `impeccable` (qualité de design, audit, polish) et
`fluid-functionalism` (composants @fluid, mouvement, survols).

Cette spec remplace la section "Architecture frontend" de CLAUDE.md et la spec 03 là où elles
divergent. `formStyles.ts` (pont des anciennes pages) a été supprimé à l'étape 7.

**État au 2026-12-11** : les étapes 0 à 7 sont livrées sur `beta`. L'étape 7 (commits
`1375374` à `f7c47aa`, puis corrections `c8cc99d` à `2f549d9`) est déployée sur le serveur de
test le 2026-12-11 (service frontend seul, `2f549d9` en ligne, build Docker vert : vitest 25
fichiers, 305 tests) et vérifiée à l'écran sans session ; rien sur `main`. Restent les essais
connectés et quelques vérifications à la main (section 14).

---

## 1. Règle d'or : la simplicité

Le moins de styles différents possible, d'une page à l'autre et d'un titre à l'autre.

1. **Un seul exemplaire de chaque chose.** Un bouton, un champ, un tableau, un overlay, un badge,
   un titre de page, un titre de section. Si un écran a besoin de quelque chose qui n'existe pas,
   on l'ajoute au kit, jamais dans la page.
2. **Une page = un assemblage de blocs.** Une page ne contient ni classe de couleur, ni taille de
   texte, ni rayon, ni ombre. Elle déclare des données (colonnes, champs, actions) et les passe
   aux blocs. Cible : moins de 300 lignes par fichier de page.
3. **Zéro valeur en dur.** Pas de `text-[10px]`, pas de `#hex`, pas de `gray-500` dans les pages
   ni dans les blocs métier. Uniquement les tokens du thème.
4. **Le mouvement sert à comprendre**, jamais à décorer. Ressorts @fluid uniquement, uniquement
   sur `transform` et `opacity`, et respect de "réduire les animations".
5. **Outil métier** : sobre, dense juste ce qu'il faut, lisible. L'orange Kerpta reste un accent
   (action principale, élément actif), le reste est neutre.
6. **Un écran à la fois** (règle de navigation du 2026-12-16, section 16) : tout objet ouvert
   remplace la liste avec un gabarit unique, l'adresse dit ce qui est affiché, Retour ramène
   d'où l'on vient, jamais deux couches l'une sur l'autre.

## 2. Fondations

### Stack cible
- React 19, Vite 6, TypeScript strict (inchangés)
- Tailwind CSS v4 (plugin `@tailwindcss/vite`, thème en CSS avec `@theme`, plus de `tailwind.config.js`)
- shadcn/ui initialisé (`components.json`), saveur **Radix** (ne jamais mélanger avec Base UI)
- `motion` (import `motion/react`), racine enveloppée dans `MotionConfig reducedMotion="user"`
- Composants du registre `@fluid` installés dans `src/components/ui/`. On ne modifie PAS un
  composant installé : on l'enveloppe ou on le compose.
- Police d'interface : Inter variable (axe `opsz`), auto-hébergée dans `public/fonts/`. Sarpanch
  reste réservée au logo.
- Icônes : `lucide-react` est la seule source d'icônes (aucune autre bibliothèque, aucun SVG
  d'icône dessiné à la main). Le favicon et les icônes d'application (générés depuis Sarpanch au
  build) ne changent pas.

### Tokens (thème shadcn standard, pas de jeu de tokens parallèle)
- `--primary` = orange Kerpta `#ff9900` (la palette `kerpta-50..950` existante est conservée comme
  échelle de marque), `--primary-foreground` choisi pour un contraste AA.
- Neutres, surfaces, bordures : variables shadcn, gris neutres standard (base `neutral`)
  (`background`, `foreground`, `card`, `muted`, `muted-foreground`, `border`, `ring`...), en clair
  et en sombre.
- `--muted-foreground` en clair : `#6b6b6b` (un cran plus foncé que le `#737373` standard, voir
  section 8). En sombre : `#a3a3a3`, inchangé.
- `--color-logo` = `#888888` (classe `text-logo`), déclaré dans le `@theme` d'`index.css` à côté
  de l'échelle `kerpta` : gris propre au logo, celui de « KER » avant la refonte et du fond des
  icônes d'application (`BG_COLOR` de `scripts/generate-icons.py`). Même valeur en clair et en
  sombre (pas de variable `.dark`). Un seul usage : « KER » du bloc `Logo`
  (`components/app/shell/Logo.tsx`) ; aucun autre composant ne s'en sert. Décision du
  2026-12-16, section 15.
- **Cinq tons sémantiques, pas un de plus** : `neutral`, `info`, `success`, `warning`, `danger`
  (plus `brand`). Chaque ton a un fond, un texte, une bordure, en clair et en sombre.
- Texte : deux couleurs (`foreground`, `muted-foreground`). Pas de paliers d'opacité. Seule
  exception, le logotype : « KER » en `logo`, « PTA » en `primary`.
- Typographie : les six rôles @fluid, trois graisses (normal, semibold, bold pour l'affichage
  uniquement). Pas de capitales forcées, pas d'interlettrage. Taille minimale 12 px.
- Rayons : la paire imbriquée @fluid (conteneur / intérieur). Rien d'autre.
- Espacements : échelle Tailwind, grille de 4 px, une seule largeur de page.

### Registre des statuts (un seul fichier)
`src/lib/status.ts` : pour chaque type de document (devis, facture, exécution, contrat, import),
la table `statut -> { label, ton }`. Aujourd'hui cette table est recopiée dans 6 fichiers avec des
couleurs différentes pour le même sens. Règle unique : brouillon = neutral, envoyé / en cours =
info, validé / accepté / payé / actif = success, partiel / expiré / en attente = warning,
refusé / en retard / résilié = danger, annulé = neutral atténué.

## 3. Le kit de blocs

Emplacements : `src/components/ui/` (shadcn et @fluid, non modifiés), `src/components/blocks/`
(blocs Kerpta génériques), `src/components/app/` (blocs métier), `src/pages/` (assemblages).

| Bloc | Rôle | Remplace |
|---|---|---|
| `AppShell` + `Sidebar` | Coque unique (bloc @fluid `sidebar-app`), sélecteur d'organisation, thème | AppShell, AppSidebar actuels |
| `Page` | En-tête unique : titre, sous-titre, actions. Une seule largeur. Écran d'objet (section 16) : `onBack` (« Retour »), `status` (badge), `footer` (barre d'actions collée en bas, présente même vide), `backOnEscape`. Hors connexion : `Notice` de consultation seule, actions et pied désactivés (section 17) | PageLayout et ses 3 largeurs |
| `AppLink` | Vrai lien vers un écran de l'application (nouvel onglet possible), texte ou bouton icône ; `onIntent` prépare l'objet visé (section 17) | boutons « Voir le client » |
| `SectionSkeleton` | `Section` titrée en squelette à la forme du contenu (`fields`, `table`, `totals`) | `Skeleton` de 8 barres des écrans d'objet |
| `Section` | Carte avec titre de section et contenu. Un seul style de titre de section. | CARD, SECTION, titres ad hoc |
| `DataList` | Liste générique pilotée par une définition de colonnes : tableau en desktop, cartes en mobile, filtres, tri, sélection multiple, actions groupées, pagination, états chargement / vide / erreur intégrés ; `focusKey` (ligne refocalisée au retour), `onRowIntent` (préparation au survol, focus, toucher) ; actions de sélection désactivées hors connexion | les 8 tableaux recopiés + ColumnFilter + MobileFilterPanel |
| `Overlay` | Un seul panneau pour créer, voir, modifier : en-tête (titre, `StatusBadge`, actions), corps en `Section`, pied collant. Gestion du focus, Échap, empilement. Depuis la règle de navigation du 2026-12-16 (section 16), réservé aux couches courtes sur les écrans passés à la règle ; ouvre encore les objets des écrans du lot 2 jusqu'à leur passage | ModalOverlay, OVERLAY_*, les modales locales |
| `ConfirmDialog` | Confirmation des actions destructives | les 11 `confirm()` / `alert()` natifs |
| `Field` + contrôles | Libellé, contrôle, aide, erreur. Contrôles : texte, nombre, montant, date, select, combobox, textarea, interrupteur | INPUT, SELECT, TEXTAREA, LABEL, InputField locaux |
| `LineEditor` | Éditeur de lignes de document (désignation, quantité, unité, prix, remise, TVA, totaux), tableau en desktop, cartes en mobile | les éditeurs recopiés dans Devis, Factures, Exécutions, Contrats |
| `Totals` | Bloc HT / TVA par taux / TTC | totaux recopiés |
| `StatusBadge` | Badge de statut branché sur `lib/status.ts` | STATUS_LABELS x6, StatusBadge locaux |
| `Money`, `DateText` | Affichage formaté fr-FR | les `toLocaleString` épars |
| `SettingsList` | Liste CRUD de paramètres (unités, taux de TVA, moyens de paiement, comptes bancaires, profils...) | les sections recopiées des pages de réglages |
| `EmptyState`, `ErrorState`, `Skeleton`, `Toast` | Retours d'état homogènes | ToastBanner, spinners et messages ad hoc |
| `ClientCombobox`, `ProductCombobox`, `UnitCombobox` | Blocs métier construits sur le combobox @fluid | versions actuelles |
| `Tabs` | Onglets @fluid (segmented) | onglets recopiés du catalogue |

Accessibilité incluse dans les blocs, pas dans les pages : `focus-visible` partout, `aria-label`
et info-bulle sur tout bouton icône, navigation clavier complète des listes et overlays,
contrastes AA en clair et en sombre.

### Données et logique
- Un fichier de hooks TanStack Query par domaine dans `src/hooks/` (`useQuotes.ts`,
  `useInvoices.ts`...), construits sur `orgGet/orgPost/orgPatch/orgDelete`. Plus de chargement
  manuel `useState` + `useEffect` dans les pages.
- Calculs de lignes (HT, TVA, TTC, prix unitaire depuis TTC) regroupés dans `src/lib/money.ts`,
  couverts par des tests vitest (obligatoires pour tout calcul financier). Une seule formule, alignée
  sur le backend (section 8) : elle remplace les deux formules divergentes héritées de Devis et Factures.
- Logique pure (paramètres de liste, formulaire <-> charge utile, colonnes) dans `src/lib/`, testée
  par vitest ; les composants ne font qu'afficher.
- Les contrats d'API ne changent pas. Le backend n'est pas touché par ce chantier.

## 4. Étapes

Une étape = un sujet `cc-run` = un worktree = une fusion sur `beta` = un déploiement VPS vérifié.
On ne passe à la suivante que si le build Docker du frontend passe sur le VPS.

| # | Étape | Contenu | Critère de fin |
|---|---|---|---|
| 0 | Assainir | Dépôt propre, code mort supprimé (`OrdersPage.tsx`, section "types de commande" qui appelle une route disparue), doublons de docs, `package-lock.json`, état du VPS | `git status` propre, VPS debout |
| 1 | Stack | Tailwind v4, shadcn init (Radix), motion, Inter, tokens. Les anciennes pages continuent de compiler (pont temporaire dans `formStyles.ts`) | build VPS OK, l'application s'affiche comme avant |
| 2 | Kit | Tous les blocs du tableau ci-dessus + `lib/status.ts` + `lib/money.ts` et ses tests + page publique `/kit` qui montre chaque bloc dans tous ses états, clair et sombre | `/kit` visible sur le VPS, captures desktop et mobile. **Faite le 2026-12-09** (voir CHECKPOINT.md) |
| 3 | Pilote | Nouvelle coque (AppShell, Sidebar) + écran Devis entièrement réécrit avec le kit. Passe `impeccable` (audit puis polish) | validation visuelle d'Emmanuel. **Faite** : livrée le 2026-12-09 (inventaire `19a`, aperçu `/kit?ecran=devis`), validée d'avance par Emmanuel le 2026-12-10 (« continue d'avancer ») : l'arrêt pour validation est levé |
| 4a | Ventes (documents) | **Livrée le 2026-12-10** (inventaire `19b` : 109/110 à la livraison, le point 110, en suspens côté backend, est couvert depuis le sujet `docs/usine/source-facture/`, `300a8de` sur `beta`, non déployé ; détails section 9 et CHECKPOINT.md). Factures, Suivi, Contrats (inventaire `19b`). Composants communs aux documents à lignes dans `src/components/app/documents/`. Raccordement du Suivi dans Contrats, type et numéro du document d'exécution source dans Factures. Formule de TVA unique et `--muted-foreground` `#6b6b6b` (section 8). Aperçus `/kit?ecran=factures`, `suivi`, `contrats` | chaque écran passe l'audit, build VPS OK |
| 4b | Ventes (référentiels) | **Livrée le 2026-12-10** (inventaire `19c` : 142 points, 0 en suspens ; détails section 10 et CHECKPOINT.md). Clients, Catalogue, Import IA ; fiche client, création de client et fiche article réécrites et empilées depuis les documents. `LegacyLayer` ne sert plus qu'au profil de facturation (Réglages, étape 5). Aperçus `/kit?ecran=clients`, `catalogue`, `imports` | idem |
| 5 | Réglages | **Livrée le 2026-12-10** (inventaire `19d` : 130 points, 0 en suspens, 3 défauts backend signalés ; détails section 11 et CHECKPOINT.md). Ma structure, Documents, Vente, Stockage, Modules, Clés API, IA, sur `SettingsList` et `Section`, disposition commune `components/app/settings/`. Aperçus `/kit?ecran=reglages-structure`, `-documents`, `-vente`, `-stockage`, `-modules`, `-cles-api`, `-ia` | idem |
| 6 | Entrée et vitrine | **Livrée le 2026-12-10 sur `beta`** (inventaire `19e` : 63 points, 0 en suspens ; spec `docs/usine/refonte-ui-etape6/spec.md` ; détails section 12). Connexion, retour de connexion et invitation dans un cadre centré commun (`components/app/entry/`) ; onboarding dans la coque (`components/app/onboarding/`), seul affiché sans organisation ; tableau de bord réel sans montant agrégé (`pages/app/DashboardPage.tsx`) ; vitrine réécrite sur les blocs, texte écrit dans le front (`components/landing/`). Plus aucun import de `formStyles.ts`. Aperçus `/kit?ecran=connexion`, `retour-connexion`, `invitation`, `onboarding`, `tableau-de-bord` | idem ; parcours connectés à vérifier (spec de l'étape) |
| 7 | Clôture | **Livrée et déployée sur le serveur de test le 2026-12-11** (commits `1375374` à `f7c47aa`, corrections `c8cc99d` à `2f549d9` après la vérification à l'écran ; spec `docs/usine/refonte-ui-etape7/spec.md` ; détails sections 13 et 14). Ancien code, CSS morte et 9 dépendances supprimés ; un seul titre d'écran, une seule largeur, une seule option vide, une seule liste de régimes de TVA ; focus et noms accessibles de la coque, un seul anneau de focus pour tous les blocs ; valeur absente sans tiret ; règles de saisie `lib/validation.ts` ; « Attachement » retiré de la saisie des devis ; retours à la ligne équilibrés ; CLAUDE.md, règles et specs à jour. `/kit` gardé à son adresse, sans aucun lien. Vérifiée à l'écran sans session (21 pages, 1440 et 390 px, clair et sombre) ; essais connectés à faire | zéro valeur en dur hors `components/ui` (vérifié dans le code), rapport final (section 14) ; build Docker du serveur vert (vitest 305 tests) |

## 5. Contraintes d'exécution

- Rien ne tourne en local : pas de serveur de dev, pas de build, pas de `tsc`, pas de
  `node_modules`. `tsc`, vitest et le build tournent chez GitHub à chaque envoi (workflow
  `Verification`, spec 07) ; un déploiement exige ces contrôles verts. Le build Docker du
  conteneur `frontend` sur le VPS reste celui de l'image servie.
- Exception limitée aux générateurs de fichiers, sans installation : résolution du verrou par
  `npm install --package-lock-only`, et récupération des sources des composants @fluid et shadcn
  par leur URL de registre (les fichiers sont écrits dans `src/components/ui/`).
- Branche `beta` uniquement, jamais `main`, jamais `.github/workflows/`.
- Aucune fonction retirée sans accord. Toute fonction de l'écran d'origine doit se retrouver dans
  l'écran réécrit : avant de supprimer un ancien fichier, dresser la liste de ses fonctions et la
  cocher.
- Aucune dépendance hors de cette liste sans demander : `tailwindcss@4`, `@tailwindcss/vite`,
  `motion`, paquets Radix requis par les composants installés, `tw-animate-css` si shadcn l'exige
  (liste étendue pendant l'étape 2, voir section 6).
- Si une étape demande une décision (changement cassant, choix d'architecture non couvert ici),
  s'arrêter et poser la question dans le rendu.

## 6. Écarts décidés pendant l'étape 2 (2026-12-09)

- Gris : gris neutres standard shadcn (base `neutral`) au lieu des gris bleutés (décision Emmanuel).
- Dépendances ajoutées en plus de la liste de la section 5, toutes exigées par les composants
  @fluid ou décidées par Emmanuel : `@base-ui/react` (input-group @fluid, même en saveur Radix),
  `@daypicker/react` 10 (calendar et date-picker @fluid), `@tanstack/react-table` (data-table @fluid),
  `sonner` (Toast), `tailwind-merge` 3, `vitest` 5, `zod` 4 et `@hookform/resolvers` 7.
  Retirés à l'étape 7 (plus importés) : `@base-ui/react`, `@tanstack/react-table`, `zod`,
  `@hookform/resolvers` (section 13).
- `lucide-react` est la seule source d'icônes (confirmé le 2026-12-10, section 8). Les composants @fluid sont écrits dans
  `src/components/ui/` par URL de registre (pas de CLI) ; le bloc `sidebar-app` est installé dans
  `src/components/sidebar-app/` pour l'étape 3.
- Dépendances montées (versions majeures) : `tailwind-merge` 2 -> 3, `vitest` 2 -> 5, `zod` 3 -> 4,
  `@hookform/resolvers` 3 -> 7 (et `react-hook-form` plancher 7.55).
- `DataList` est construit sur la `Table` @fluid (et non sur `DataTable`, trop riche pour le besoin) ;
  il n'a pas de cadre propre et se pose dans une `Section`.
- L'accent @fluid (`--fluid-accent`) et l'anneau de focus (`--focus-ring`) suivent les tokens
  Kerpta (`--primary`, `--ring`) : un seul accent orange.
- ~~`lib/money.ts` conserve l'écart de calcul de TVA entre Devis et Factures derrière
  `vatFormula: 'quote' | 'invoice'`~~ : remplacé par la formule unique décidée le 2026-12-10
  (section 8). L'option `vatFormula` a été supprimée à l'étape 4a (elle existait encore dans le code
  à la fin de l'étape 3 : `LineEditor`, `QuoteOverlay`, `KitPage`).


## 7. Écarts décidés pendant l'étape 3 (2026-12-09, validés avec l'étape le 2026-12-10)

- Accès API des hooks par contexte (`lib/apiContext.tsx`) : `orgGet/orgPost/...` par défaut, adaptateur
  factice uniquement dans l'aperçu `/kit?ecran=devis` (`pages/kit/`). Les clés de cache incluent l'organisation active.
- Logique pure hors des composants : `lib/quotes.ts` (paramètres de liste, formulaire <-> charge utile),
  `lib/documentLines.ts` (type de ligne, colonnes). `LineEditor` les réexporte.
- Coque : variante `sidebar` à plat du bloc @fluid (et non `inset`) pour éviter carte dans carte ; tiroir
  sous 1024 px comme avant ; logo, sélecteur d'organisation, sections repliables, profil et thème en pied.
- Une `Section` posée dans un `Overlay` se rend à plat (titre + filet), automatiquement.
- Kit enrichi : `ConfirmDialog` accepte des champs, `FileDrop` / `FileButton`, `DateText` horodaté, ligne
  « Total HT avant remise » et montant de remise dans `Totals`, `DateInput` sans croix par défaut,
  `LegacyLayer` (hôte temporaire des anciens panneaux, à supprimer à l'étape 4).
- Fiche client, création de client et fiche article restent les anciens composants (réécrits avec
  Clients et Catalogue à l'étape 4), ouverts par-dessus l'overlay via `LegacyLayer` ; indisponibles dans l'aperçu.

## 8. Décisions du 2026-12-10 (Emmanuel)

- **Icônes** : `lucide-react` seule source d'icônes, dans les blocs comme dans les pages. Favicon et
  icônes d'application inchangés.
- **Gris** : gris neutres shadcn confirmés. `--muted-foreground` en clair passe de `#737373` à
  `#6b6b6b` pour tenir l'AA partout : 5.11 sur `background` `#fafafa`, 5.33 sur `card` `#ffffff`,
  4.89 sur `muted` `#f5f5f5` (au lieu de 4.54 / 4.74 / 4.35). Sombre inchangé (`#a3a3a3`).
  Changement de code fait à l'étape 4 (`src/index.css`, `:root`).
- **Formule de TVA unique côté front, alignée sur le backend** (`backend/app/services/quotes.py`) :
  - HT ligne = ROUND_HALF_UP(quantité x prix unitaire x (1 - remise / 100)) à 2 décimales ;
  - TVA ligne = ROUND_HALF_UP(HT ligne x taux / 100) à 2 décimales ;
  - totaux (HT, TVA par taux, TTC) = sommes des lignes sans remise globale ; avec une remise
    globale, règle commune de la spec 01 (« Remise globale ») : remise répartie par taux, TVA de
    chaque taux recalculée sur sa base nette ; `VatBreakdown` = base et TVA après remise, plus la
    remise du taux (`discount`, présente seulement si la remise s'applique) ;
  - calcul en entiers (centimes), sans flottants intermédiaires ;
  - l'option `vatFormula` est supprimée. Implémentation et tests vitest (cas des demi-centimes :
    89,00 HT à 5,5 % -> 4,90 ; 0,35 HT à 10 % -> 0,04) à l'étape 4.
- **Dépendances** : `tailwind-merge` 3, `vitest` 5, `zod` 4, `@hookform/resolvers` 7 (faites à
  l'étape 2) ; `zod` et `@hookform/resolvers` retirés à l'étape 7.
- **Étape 3 validée d'avance** (« continue d'avancer ») : arrêt pour validation levé, étape cochée.
  Les points « non vérifiés connecté » de CHECKPOINT.md restent à tester par Emmanuel.
- **Aperçus publics** `/kit?ecran=<écran>` : vraie coque + vraie page sur l'adaptateur factice
  `src/pages/kit/previewApi.ts` (données en mémoire, aucun appel réseau, QueryClient isolé, refusé
  hors de `/kit`). Existant : `devis`. Prévus à l'étape 4 : `factures`, `suivi`, `contrats`.
- **Découpage de l'étape 4** :
  - 4a : Factures, Suivi, Contrats. Inventaire de non-régression `19b` (même forme que `19a`).
    Composants communs aux documents à lignes (en-tête, options, pied, colonnes...) dans
    `src/components/app/documents/`. Raccordement du Suivi dans Contrats (onglet des documents
    d'exécution du contrat, route `GET /api/v1/contracts/{id}/executions`) et affichage du type et
    du numéro du document d'exécution source dans Factures (`invoices.execution_document_id`).
  - 4b : Clients, Catalogue, Import IA.
- **Retrait du type `attachement` des devis : reporté, à décider.** Il touche le schéma backend
  (`organizations.quote_document_types`, `quotes.document_type`) et les données existantes, alors
  que ce chantier ne touche pas le backend (section 3). Étape 7 : retiré de la saisie côté front
  seulement (section 13) ; le retrait des données reste à décider.


## 9. Écarts décidés pendant l'étape 4a (2026-12-10, sans validation, réversibles)

- **Composants communs** (`src/components/app/documents/`) : `ClientField`, `ProfileField`,
  `DocumentLinesSection`, `DocumentOptionsFields`, `DocumentSummarySection`, `DocumentFooter`,
  `ReadOnlyScope`, `useLegacyPanels`. Devis, factures, documents d'exécution et contrats ont la
  même disposition : `Overlay` plein écran, sections « En-tête », « Lignes », « Options (ou Notes)
  et récapitulatif », pièces jointes, pied « Annuler / Fermer » à gauche puis actions, l'action
  principale en dernier.
- **Kit enrichi** : `Notice` (message à ton), `DescriptionList` (informations en lecture),
  `Meter` (jauge du budget), `ProgressLineEditor` (lignes de situation, même présentation que
  `LineEditor`), `LineEditor.zeroVatAction`, onglets `Tabs` défilants quand ils débordent.
- **Consultation lisible** : en lecture seule, les champs restent désactivés mais à pleine
  opacité (`ReadOnlyScope`) ; à 50 % le texte tombait sous AA.
- **Logique pure partagée** : `lib/documentLines.ts` (lignes API <-> formulaire, actualisation
  depuis le catalogue, article hors catalogue), `hooks/useProducts.ts` (`createMissingProducts`),
  `lib/invoices.ts`, `lib/executions.ts`, `lib/contracts.ts`, testés.
- **TVA** : `lib/money.ts` calcule en centimes entiers (BigInt) la règle du backend. Écart
  « remise globale » clos (sujet `docs/usine/remise-globale/`, `beta` `6638d4c`) : l'écran, la
  base, le PDF et le Factur-X appliquent la même règle (spec 01), croisée par des valeurs
  attendues communes (`lib/globalDiscount.cases.json`, lues par vitest et pytest).
- **Suivi** : les chemins sont ceux du routeur (`/executions`), l'ancienne page doublait le
  préfixe `/api/v1`. Un brouillon se modifie (`PATCH`, route existante), lignes d'une
  situation brouillon comprises : le serveur recalcule « % précédent » et « déjà facturé »
  (spec 18, règle 4) ; le « % cumulé » hors bornes est signalé sous le champ et bloque l'envoi
  (`progressLineErrors`, `lib/validation.ts`).
- **Contrats** : section « Suivi » (`GET /contracts/{id}/executions`) et « Nouvelle situation »
  par `POST /executions/from-contract/{id}` à la place des routes `/situations` supprimées.
  Devis et documents de suivi s'ouvrent en overlay empilé.
- **Factures** : « Créer un avoir » demande confirmation ; champ « Pied de page » ajouté comme
  pour les devis ; « Nouveau profil » / « Modifier le profil » ouvrent l'ancien BillingProfileModal
  dans `LegacyLayer`.
- Le type `attachement` des devis n'est pas retiré (0 devis de ce type sur le VPS le 2026-12-10).


## 10. Écarts décidés pendant l'étape 4b (2026-12-10, sans validation, réversibles)

- **TVA des situations** : le front calcule les totaux d'une situation comme la future facture
  (`calcProgressTotals` sur `calcTotals`). Écart clos côté code le 2026-12-12 (sujet
  `docs/usine/tva-situations/`, `3811abe` et `5ece5a1` sur `beta`, non déployés) : le backend
  enregistre désormais les mêmes totaux, TVA comprise (spec 18, règle métier 9), croisés par
  vitest sur les mêmes valeurs. Les situations enregistrées avant gardent `total_vat = 0` et
  TTC = HT (aucune correction de données, décision d'Emmanuel en attente).
- **Kit enrichi** : `AutoSave` (`useSaveStatus`, `SaveIndicator`, `CommitInput`, `CommitTextarea`,
  `CommitMoneyInput` : enregistrement à la sortie du champ), `ChoiceList` (choix en cartes, groupe
  radio), `SuggestInput` (suggestions d'adresse), `TextLink`, `PickList` (résultats groupés et
  dépliables posés dans la page, flèches haut / bas), `FilePreview` (aperçu PDF ou image),
  `CodeBlock` (prompt et JSON). `SettingsList` : libellé du badge par défaut paramétrable.
  `ClientField` : libellé et caractère obligatoire paramétrables. `ApiAdapter.blob` (fichier binaire
  authentifié) et `ApiAdapter.external` (Base adresse nationale).
- **Fiches** : fiche client et fiche article en sauvegarde automatique champ par champ (comme
  avant), avec indicateur « Sauvegardé / Erreur ». Les sous-listes (contacts, variantes, achats,
  paliers) passent par `SettingsList` : suppression confirmée (elle ne l'était pas).
- **Import IA** : « Importer dans le catalogue » réparé côté front (identifiant de ligne et format
  réel des suggestions : la fonction ne pouvait pas marcher). Recherche de ligne et « Importer un
  devis » en liste posée sous le champ, et non en menu flottant. Fichier source à côté des données
  en desktop. Avertissement quand aucune ligne n'est mappée (le document serait créé sans lignes).
- **Catalogue** : colonne « État » (badge Archivé) seulement avec les archives ; prix TTC hors des
  cartes mobiles (ambigu sans libellé), visible dans la fiche.



## 11. Écarts décidés pendant l'étape 5 (2026-12-10, sans validation, réversibles)

- **Disposition commune** (`src/components/app/settings/`) : `SettingsPage` (Page + Sections ; accès
  réservé, chargement, erreur et indicateur de sauvegarde automatique rendus par la disposition) et
  `SettingsFormOverlay` (Overlay d'édition, pied « Annuler » puis « Enregistrer », « Ajouter » à la
  création, erreur en tête). Les sept pages font de 25 à 128 lignes.
- **Droits par contexte** : `components/app/shell/access.tsx` (`useAccess`) fourni par la coque ;
  l'aperçu passe des droits fictifs. Seules Modules (propriétaire) et les deux pages Config Kerpta
  (super-admin) filtrent, comme avant.
- **API** : `ApiAdapter` reçoit `put` et `admin` (client `/api/admin`) ; plus aucun appel direct
  `apiClient` / `fetch` dans les réglages (le logo partait sans en-tête d'organisation).
- **Kit enrichi** : `SwitchList` (interrupteurs @fluid en liste), `SettingRow` (réglage fin avec
  « Réinitialiser » et action), `ColorInput` (couleur PDF, enregistrée à la sortie), `Disclosure`
  (aide dépliable, remplace `InfoHint`), `Bars` (histogramme d'usage) ; `SettingsList` :
  `itemBadges`, `itemActions`, détail sur plusieurs lignes, `deleteDescription`, actions à la ligne
  en mobile ; `ChoiceList` : choix désactivé ; `CodeBlock` copiable ; une `Section` posée dans une
  `Section` se rend à plat (pas de carte dans la carte).
- **Enregistrement** : listes de libellés, taux de TVA et types de devis enregistrés à chaque
  ajout / modification (plus de bouton « Enregistrer » global) ; libellés, couleurs et espacements
  des PDF enregistrés à la sortie du champ (à chaque frappe avant) ; suppressions confirmées.
- **Secrets** : aucun secret, même masqué, n'est placé dans un champ ni affiché. Le secret OAuth
  masqué n'est plus renvoyé (il écrasait le vrai secret) et une clé de fournisseur IA vide n'est
  plus envoyée en modification (elle l'effaçait).
- **Supprimés** : `BillingProfileModal` (remplacé par `settings/billing/BillingProfileOverlay`,
  aussi ouvert depuis les factures), `ModalOverlay`, `PageLayout`, `CompanyInfoCard` (option
  `hideIdentity` de `CompanyInfoSections`), `InfoHint`, `LegacyLayer`.


## 12. Écarts décidés pendant l'étape 6 (2026-12-10, décision déléguée, réversibles)

Spec de l'étape : `docs/usine/refonte-ui-etape6/spec.md` (écarts détaillés en fin de spec).

- **Écrans d'entrée hors coque** : vue pure par écran (`components/app/entry/LoginView`,
  `CallbackView`, `InviteView`) dans un cadre centré commun `EntryFrame` (logo de la coque, titre,
  une `Section`) ; les pages `LoginPage`, `CallbackPage`, `InvitePage` ne portent que les effets.
  Pas de bloc générique du kit (une seule famille d'écrans l'utilise). `router.tsx` importe le
  store du thème : le thème enregistré s'applique dès le premier rendu, hors de la coque.
- **Règles de session** (`lib/session.ts`, testées) : la seule destination après connexion est
  `/invite/{jeton conforme}` (16 à 128 caractères parmi lettres, chiffres, `_`, `-`) ou `/app`.
  Le jeton mis de côté est effacé après ouverture de la session, conservé si le retour est en
  erreur. Un jeton d'adresse non conforme sur `/invite/` n'est ni mis de côté ni envoyé.
- **Registre des rôles** `lib/roles.ts` : owner = « Propriétaire » partout (sélecteur, invitation,
  onboarding).
- **Organisation créée ou rejointe active d'office** : `authStore.fetchOrgs(preferredOrgId)`.
- **Garde sans organisation** (`nav.ts`, `needsOnboarding`, testée) : seul l'onboarding s'affiche,
  quel que soit le chemin, sauf les deux pages Config Kerpta pour un super-admin. Le contexte de la
  coque (`useAccess`) expose aussi `navigate` et `modulesReady`.
- **Tableau de bord** (option A de la spec) : factures à encaisser, devis en attente, à finaliser,
  sans montant agrégé ; routes de liste existantes, clés de cache sous `quotes` / `invoices` pour
  que les mutations existantes le rafraîchissent. « À finaliser » compte les avoirs. Depuis le
  sujet `statuts-derives` (`7ec7c28`) : une requête par statut (`RECEIVABLE_STATUSES` = `sent`,
  `partial`, `overdue` ; `PENDING_QUOTE_STATUSES` = `sent`, `expired`, `lib/dashboard.ts`),
  fusionnées par `mergeStatusLists` (nombre = somme des `total`) ; colonne Statut sur les deux
  listes, plus aucune comparaison de date dans le navigateur (`isPastDate` et les marques
  « Échéance dépassée » / « Validité dépassée » retirés). Les aperçus `/kit` imitent la règle du
  serveur (`pages/kit/preview.ts`, `previewQuoteStatus`, `previewInvoiceStatus`), réservée à
  l'adaptateur factice.
- **Vitrine** : texte dans `components/landing/content.ts`, plus aucun appel à
  `/api/v1/platform/content` ; ni tarifs ni statistiques ; en-tête porté par le bloc `Page`
  (titre, sous-titre, actions), donc encadré bêta après le titre et pas de badge de héros.
  Supprimés : `components/landing/Landing*.tsx`, `components/ThemeToggle.tsx`,
  `components/TrustpilotWidget.tsx`.
- **Aperçus** : état choisi par `&etat=` dans l'adresse ; `pages/kit/PreviewLinkGuard.tsx`
  neutralise les liens internes (logo compris) de tous les aperçus d'écran.
- **Onboarding sans `react-hook-form`** : `react-hook-form`, `@hookform/resolvers` et `zod` ne sont
  plus importés dans `src/` ; leur retrait du `package.json` et le sort de la règle « Zod pour
  toute entrée utilisateur » de `CLAUDE.md` sont renvoyés à l'étape 7 (décision d'Emmanuel).
- **Laissés en l'état, à reprendre à l'étape 7** : deux styles de h1 (`EntryFrame` en
  `text-title`, bloc `Page` pour les autres) ; « — » (tiret cadratin) comme valeur vide dans
  `Money`, `DescriptionList` et les colonnes, contraire à la règle du projet ; largeur `max-w-6xl`
  recopiée de `Page` dans `SiteHeader` ; `Section` n'affiche pas sa description sans titre ni
  actions ; constante `'__none__'` (option vide d'un `SelectInput`) recopiée dans 9 fichiers ; libellés de régime de TVA en double
  (`lib/onboarding.ts`, `lib/organization.ts`). Tous traités à l'étape 7 (section 13).


## 13. Écarts décidés pendant l'étape 7 (2026-12-11, décision déléguée, réversibles)

Spec de l'étape : `docs/usine/refonte-ui-etape7/spec.md` (critères, preuves, écarts détaillés) ;
plan : `plan.md` ; inventaire des saisies : `inventaire-saisies.md`.

- **Supprimés** : `lib/formStyles.ts`, `lib/formatting.ts`, `test/setup.ts` (et `setupFiles` de
  `vite.config.ts`), composants @fluid inutilisés `data-table`, `card`, `banner`, `input-group`,
  `badge`, `context-menu`, `command-menu` (réinstallables par leur URL de registre), CSS morte
  `.reveal-*` et `.typeset` d'`index.css`. Dépendances retirées : `zod`, `react-hook-form`,
  `@hookform/resolvers`, `react-day-picker`, `date-fns`, `@tanstack/react-table`, `@base-ui/react`
  (exécution), `@testing-library/react`, `@testing-library/jest-dom` (développement) ;
  `react-day-picker` et `date-fns` restent dans le verrou comme dépendances de `@daypicker/react`.
  Aucune dépendance ajoutée.
- **Un seul exemplaire** : `PageTitle` (seul `<h1` du code, `text-display` gras) pour le bloc
  `Page` et les écrans d'entrée ; `PAGE_MAX_WIDTH` / `PAGE_FRAME` (`tokens.ts`) pour `Page`, les
  fenêtres plein écran et la barre de la vitrine ; `NO_VALUE` (`controls.tsx`) pour l'option vide
  d'une liste ; `VAT_REGIMES` (`lib/organization.ts`) : « Franchise en base de TVA »,
  « Trimestriel », « Mensuel », « Annuel », pour l'onboarding et Ma structure ; `emailError`
  (`lib/validation.ts`) pour toute adresse email.
- **Renommé** : `components/app/documents/LegacyPanels.tsx` (`useLegacyPanels`) devient
  `DocumentPanels.tsx` (`useDocumentPanels`).
- **Écrans d'entrée** : le retour de connexion reçoit le titre « Connexion » (choix du
  développeur, la spec n'en fixait pas) ; titres en 28 px dans une colonne `max-w-sm`, mesurés
  identiques au titre de `Page` à 1440 et 390 px ; sur deux lignes, ils sont équilibrés par
  `text-wrap: balance`.
- **Barre latérale** : cause du focus invisible trouvée : les entrées des groupes repliés étaient
  atteignables par Tab (`aria-hidden` sans `inert` dans `ui/sidebar-core.tsx`) ; corrigé par
  `inert` sur le `SidebarMenu` replié (`shell/Sidebar.tsx`). Le contour des entrées est dessiné
  par le calque mobile du bloc @fluid. Noms accessibles de `sidebar-app` en français. Restent en
  anglais dans `components/ui/` (aucune propriété pour les changer, à signaler au registre
  @fluid) : rail « Resize or collapse sidebar », titre masqué « Sidebar » du tiroir mobile,
  infobulles « Expand » / « Collapse », « Toggle Sidebar » (masqué aux lecteurs d'écran) ;
  « Peek sidebar » n'est pas utilisé.
- **Session et organisations** : `CreateStep` n'envoie qu'une création et reste inactif jusqu'à
  la fin du rechargement des organisations ; contrat `onCreated` typé `(orgId) => unknown` (le
  plan disait `Promise<void> | void`). `InvitePage` met de côté le jeton conforme dès le montage
  (avec ou sans session, donc aussi avant un 401) et l'efface après acceptation, « Plus tard » ou
  « Retour à l'application » ; s'il échoue sans clic sur « Retour », le jeton reste dans
  `sessionStorage` de l'onglet (risque accepté). Arrivée sur le tableau de bord par
  `atLeast(fetchOrgs, 2000)` (`lib/session.ts`). `moduleStore` ignore une réponse arrivée pour
  une organisation qui n'est plus active.
- **Valeur absente** : « Non renseigné » (`NOT_PROVIDED`) dans les fiches et champs en lecture ;
  rien dans les colonnes, cartes, `Money`, `DateText` ; phrases adaptées (`invoicePdfLabel`).
  `ContractOverlay` reçoit une garde pour une date absente. Plus aucun tiret cadratin ni
  demi-cadratin hors registres ; titre du navigateur « Kerpta - Comptabilité française ».
- **Saisies** : règles Z1 à Z10 dans `lib/validation.ts` (spec 03, « Validation des saisies »).
  Lecture stricte des nombres : « 12. » et « .5 » refusés, avec un message bref pendant la
  frappe ; une saisie non numérique reçoit « ne peut pas être négatif » (Z2 montant, Z9, Z10),
  message inexact ; même chose pour un capital « 1e5 ». Les situations (`progress`) n'ont pas de
  contrôle de remise de ligne (leurs lignes n'en ont pas de saisie : éditeur `ProgressLineEditor`).
  Limites connues : dans l'import, fermer la fenêtre avec une échéance en erreur perd les
  modifications faites depuis l'erreur ; colonne Remise (`w-20`) étroite pour le message ; si la
  colonne Remise est masquée par le type de devis après une saisie fautive, le devis reste bloqué
  sans message visible ; profil de facturation en « mentions manuelles » : taux masqués mais
  envoyés, un taux négatif ancien bloque l'enregistrement sans message visible.
- **Type « attachement »** : retiré des choix à la saisie et du filtre de la liste
  (`quoteTypeOptions`, `FALLBACK_QUOTE_TYPES`) ; un devis existant de ce type le garde. Devis
  fictif `q8` de l'aperçu passé en `attachement`. Non traité : « Dupliquer » un devis
  `attachement` (backend `POST /quotes/{id}/duplicate`) recrée un devis `attachement` ;
  `ContractOverlay` / `contractQuoteColumns` afficheraient la clé brute `attachement` avec la
  liste de repli du front. Réglages > Documents et backend inchangés.
- **Vitrine** : lien « Documentation » retiré du pied.
- **`/kit`** : gardé à son adresse (Emmanuel s'en sert), aucun lien n'y mène.
- **Règle de validation** de `CLAUDE.md` : « Zod (frontend) » remplacé par la règle de la spec 03.
- **Corrections après la vérification à l'écran** (`c8cc99d` à `2f549d9`, relues) : un seul
  anneau de focus pour tous les blocs, `FOCUS_RING` de `blocks/tokens.ts` (1 px, token `ring`),
  et `FIELD_FOCUS_RING` qui en dérive pour les champs à bordure (les champs texte n'avaient
  qu'un bord gris au focus) ; carte sélectionnée de `ChoiceList` marquée par son bord seul, pour
  que l'anneau reste visible ; `text-wrap: pretty` sur les paragraphes et `balance` sur les
  titres, en couche de base d'`index.css` ; description de `Section` bornée à `max-w-md`
  (environ 75 caractères).
- **Faux positifs nommés du détecteur `impeccable`** : « side-tab » d'`index.css` (bordure
  transparente de la poignée de défilement, ignorée dans `.impeccable/config.json`, pour tout le
  fichier) ; police Inter (décision du 2026-12-09) ; « PTA » orange du logo (logotype) ;
  contraste de l'interrupteur désactivé de `reglages-ia` (composant inactif) ; « nested-cards »
  de l'aperçu du pied de page PDF (`FooterPreview.tsx`, figure qui imite une feuille) à 390 px.
- **Déploiement** : fait par l'orchestrateur sur le marqueur écrit par Emmanuel, l'exploitant
  refusant un marqueur transmis par un agent ; barrière de l'usine respectée.


## 14. Rapport final (2026-12-11)

**Livré** : sur `beta`, commits `1375374` (T1) à `f7c47aa` (T10), puis six corrections issues de
la vérification à l'écran (`c8cc99d`, `0bd1e55`, `7224c9c`, `e906115`, `e7178d6`, `2f549d9`),
chacun relu et accepté, contrôles GitHub verts. Aucun fichier `backend/` modifié par l'étape.
Rien sur `main`.

**Déployé** sur le serveur de test le 2026-12-11, service frontend seul, sur autorisation écrite
d'Emmanuel : quatre déploiements (`bb622bc`, `7224c9c`, `e906115`, `2f549d9`, en ligne), chacun
après `usine.py verif` et revue acceptée ; build Docker vert à chaque fois (vitest 25 fichiers,
305 tests ; `tsc -b && vite build`). `api` et `worker` ni reconstruits ni redémarrés. `/`,
`/login`, `/callback`, `/kit` et les 19 aperçus répondent 200.

**Vérifié à l'écran sans session** (Playwright sur https://kerpta.fr, viewport émulé, preuves
dans `.captures/step7/apres/`, hors git) : 84 captures (21 pages, 1440 et 390 px, clair et
sombre) et 14 fenêtres ouvertes ; aucun défilement horizontal à 390 px ; `.dark` exactement en
sombre ; aucun tiret cadratin ou demi-cadratin affiché ; aucune erreur de console ; aucun appel
`/api/` ; titres d'entrée identiques au titre de `Page` (28 px, 34 px, graisse 700), un `h1` par
écran ; bord gauche de la vitrine aligné ; largeur de la barre stable après Échap ; noms
accessibles de la coque en français (hors deux noms de `components/ui/`) ; mêmes régimes de TVA
à l'onboarding et dans Ma structure ; description seule d'une `Section` ; double clic sur
« Créer ma structure » = une création ; jeton d'invitation mis de côté sur une session refusée ;
valeur absente (import, listes, noms accessibles des factures) ; saisies refusées (remise 150,
taux 25 et doublon, email, adresse web, pénalités -1, email client à la création) ;
« Attachement » absent d'un nouveau devis et gardé par un devis existant ; contrastes (axe-core
4.10.2, deux écarts expliqués) et anneau de focus d'au moins 3,25:1 ; parcours Tab des 21 pages ;
Entrée, Espace et Échap sur un échantillon ; `impeccable` sur le rendu (faux positifs nommés,
section 13).

**Non vérifié, à faire à la main** (critères `[ ]` de la spec de l'étape) : position du calque de
focus de la barre et entrées Clients à Ma structure capturées une à une ; lien Trustpilot (403
aux robots) ; « Non renseigné » d'un champ vide de Ma structure (aucun dans l'aperçu) ; messages
des dates Z4 et Z5 (sélecteurs @fluid) ; capital -1 (champ en lecture dans l'aperçu) ; email dans
la fiche d'un client ; filtre Type de la liste des devis ; Entrée, Espace et Échap sur chaque
aperçu.

**Vérifié dans le code** (recherches de l'orchestrateur le 2026-12-11, `.captures/step7/statique/`,
hors git) : plus de `formStyles` ni `formatting` ; aucun fichier orphelin hors `main.tsx` et
`vite-env.d.ts` ; les 9 paquets absents de `package.json` et `vite.config.ts` ; plus de
`.reveal-*` ni `.typeset` ; plus de `Legacy` hors registres ; `/kit` cité seulement par le
routeur, les pages du kit et des commentaires ; un seul `<h1`, un seul `'__none__'`, un seul
`max-w-6xl`, une seule expression d'email ; zéro tiret cadratin ou demi-cadratin hors registres ;
zéro valeur en dur hors exclusions (hex, `rgb`/`hsl`, classes de palette, `text-[`, `rounded-[`,
`shadow-[`, `dark:`) ; détecteur `impeccable` sur les sources : un seul constat, faux positif
(`index.css`, bordure transparente de la poignée de défilement).

**Reste à vérifier connecté** (en plus de l'étape 6) : création d'organisation réelle (un seul
envoi), parcours d'invitation réel et reprise après session expirée, enregistrement réel des
saisies contrôlées.

**Bilan chiffré** (mesuré par l'analyste sur `beta` à `f7c47aa`, lignes comptées par fichier) :
- Pages applicatives (`pages/app/`) : 16 fichiers, 1 297 lignes, la plus longue 209
  (`DashboardPage`) ; toutes sous 300. Avant la refonte des réglages (fiche de l'usine,
  2026-12-10) : `OrgSettingsPage` 1 779 lignes et `DocumentSettingsPage` 1 280, aujourd'hui 60
  et 35.
- Kit `components/blocks/` : 34 fichiers (plus `index.ts`), 3 663 lignes ; plus gros
  `DataList` 596, `LineEditor` 421.
- Tests vitest : 24 fichiers (11 le 2026-12-10), 300 tests, tous passés chez GitHub sur
  `c7d2e6a`.
- Dépendances : 9 retirées, aucune ajoutée ; restent 22 d'exécution et 14 de développement.
- `frontend/src` : 289 fichiers, 47 353 lignes, dont 16 332 dans `components/ui/` (registres) et
  2 900 de tests.

**Renvois** (tableau de l'usine) : défauts backend (dont `users.last_login_at`), Z11 à Z13,
retrait des données `attachement`, `npm run lint` inutilisable (ESLint 9 sans
`eslint.config.*`), variables `--fs-*-compact` / `--lh-*-compact` devenues inutiles dans le bloc
@fluid d'`index.css`, noms anglais de `components/ui/` à signaler au registre @fluid, limites des
saisies listées en section 13 ; constats de la vérification à l'écran (total de ligne négatif
affiché pendant une remise hors bornes, survol des cartes `ChoiceList` en sombre, en-tête
dupliqué de `Section`, `text-pretty` redondant de `SettingRow`, ignorance « side-tab » trop
large, nom accessible du bouton « Créer ma structure » en chargement, lien Trustpilot).


## 15. Décisions du 2026-12-16 (Emmanuel, voie courte)

Deux petites demandes, écrites avant le code. Critères non encore construits ni vérifiés.

### Gris du logo

Demande : « LE logo n'est pas le bon (bons gris) si ? ». Avant la refonte, « KER » était en
`#888888` (valeur en dur) ; depuis l'étape 7, il suit `muted-foreground` (`#6b6b6b` en clair,
`#a3a3a3` en sombre). Décision : « KER » retrouve `#888888`, par un jeton de marque `logo`
(section 2, Tokens), identique en clair et en sombre. « PTA » (`primary`), la police Sarpanch,
la taille et les icônes d'application ne changent pas.

Contraste de « KER » (calculé, non mesuré à l'écran) : 3,39:1 sur `#fafafa`, 3,54:1 sur
`#ffffff`, 5,06:1 sur `#171717`, 5,59:1 sur `#0a0a0a` ; au-dessus de 3:1 (texte de grande
taille), et un logotype est de toute façon hors exigence de contraste (WCAG 1.4.3). Un constat de
contraste d'`impeccable` ou d'axe-core sur « KER » est un faux positif nommé, comme « PTA ».

Livré le 2026-12-16 (`57aed5f`), relu et accepté.

- [x] S1-CA1. Le `@theme` d'`index.css` déclare `--color-logo: #888888;` ; `--color-logo`
  n'est déclaré ni dans `:root` ni dans `.dark`.
- [x] S1-CA2. Dans `Logo.tsx`, « KER » porte `text-logo` et plus `text-muted-foreground` ; le
  fichier ne contient ni hex, ni `text-[`, ni classe de palette (`gray-*`...).
- [x] S1-CA3. « PTA » garde `text-primary` ; `font-sarpanch`, `text-display` et le lien vers `/`
  sont inchangés.
- [ ] S1-CA4. À l'écran, en clair puis en sombre, la couleur calculée de « KER » vaut
  `rgb(136, 136, 136)` à chaque emplacement du logo : barre latérale, barre du haut (mobile ou
  barre repliée), écrans d'entrée (`EntryFrame`), en-tête et pied de la vitrine. À vérifier
  après mise en ligne.
- [x] S1-CA5. Une recherche de `text-logo` dans `frontend/src` ne trouve que `Logo.tsx`.
- [x] S1-CA6. Ni `scripts/generate-icons.py`, ni `public/`, ni le `Dockerfile` ne sont modifiés.

### Date de dernière synchronisation (Ma structure)

Besoin : après un clic sur « Actualiser » des informations légales, savoir que les données
viennent d'être relues à la source et quand. Constat dans le code (2026-12-16) :
« Actualiser » interroge déjà la source à chaque appel, sans lire le cache de 24 h, et respecte
les champs manuels ; il pose `last_enriched_at`, rendu par l'API mais jamais affiché. Ce qui
manque : l'affichage de la date, et les tests qui fixent ce comportement. Comportement serveur :
spec 00, « Actualisation des informations légales » ; inventaire : `19d`, points 108, 113 et
113a.

Écran : la description de la section « Informations légales » affiche « Dernière
synchronisation : le JJ/MM/AAAA à HH:MM » (heure locale du navigateur, comme `DateText`
`datetime`), ou « Jamais synchronisé » si `last_enriched_at` est vide. Le libellé est une
fonction pure de `lib/organization.ts`. La date suit la fiche relue après toute actualisation
réussie, celle du bouton comme l'automatique de l'ouverture (point 108).

Livré le 2026-12-16, relu et accepté : tests serveur `backend/tests/test_org_enrich.py`
(`57bf625`), libellé `lastSyncLabel` de `lib/organization.ts` et `LegalSection.tsx` (`7a2c987`).

- [x] S2-CA1. (pytest, base jetable) Une organisation de SIREN valide, une ligne `companies` de
  ce SIREN synchronisée il y a moins de 24 h avec une dénomination A, la source data.gouv simulée
  qui rend une dénomination B : après `enrich_single_org`, la source a été interrogée avec ce
  SIREN, `organizations.name` vaut B (pas A), et `last_enriched_at` est postérieur au début du
  test.
- [x] S2-CA2. (pytest, base jetable) Même montage avec `manual_fields` = `["name", "address",
  "capital"]` et INPI simulé qui rend un autre capital : `name`, `address` et `capital` sont
  inchangés ; un champ non manuel que la source modifie (par exemple `ape_code`) est mis à jour ;
  `last_enriched_at` est mis à jour.
- [x] S2-CA3. (pytest) La source data.gouv en erreur réseau sur toutes ses tentatives (simulées,
  sans attente réelle) : `enrich_single_org` échoue, et ni les champs ni `last_enriched_at` de
  l'organisation ne changent.
- [x] S2-CA4. (vitest) Le libellé rend « Dernière synchronisation : le 16/12/2026 à 14:30 » pour
  `2026-12-16T13:30:00Z` en fuseau `Europe/Paris`, et « Jamais synchronisé » pour `null`,
  `undefined` et `""` ; le test ne dépend pas du fuseau de la machine (GitHub tourne en UTC).
- [ ] S2-CA5. (écran) Dans Ma structure, la description de « Informations légales » affiche le
  libellé ; après un « Actualiser » réussi, la date affichée change sans recharger la page ; après
  un échec (message d'erreur), elle ne change pas. À vérifier après mise en ligne.
- [x] S2-CA6. Aucun changement de contrat d'API ni de schéma de base. Si S2-CA1 à S2-CA3 révèlent
  un écart avec la spec 00, c'est le code qui est corrigé.

Hors périmètre : bouton « Actualiser » d'une organisation sans SIREN (répond « Données à jour »
alors que rien n'est interrogé ; la date reste « Jamais synchronisé ») ; date propre à l'INPI ;
fréquence de l'actualisation automatique (inchangée, 24 h).


## 16. Navigation : un écran à la fois (2026-12-16, Emmanuel)

Demande (mot pour mot) : « non je trouve l'empilement brouillon et sutout mal adapté aux mobile
et tablettes ... Je veux un truc ultra simple et surtout uniforme. Je veux que le clic sur un
client ouvre le meme affichage que le clic sur un devis et autre. » Spec complète : `docs/usine/navigation/spec.md`
(règles N1 à N9, gabarit, adresses, critères, recensement de chaque écran).

Cette règle **remplace** « toute navigation intra-page ouvre un `Overlay`, jamais une nouvelle
page » (étapes 3 à 7, sections 3, 9 et 10 de cette spec ; spec 03 ; `CLAUDE.md` ;
`.claude/rules/architecture.md`) :

- tout objet ouvert remplace la liste dans la zone principale, avec un gabarit unique :
  « Retour », titre (`PageTitle`) et badge de statut, actions d'en-tête, sections, barre
  d'actions collée en bas ; les boutons « Annuler » et « Fermer » des fenêtres disparaissent ;
- l'adresse porte la page, les filtres, la page de la liste, les onglets et l'objet ouvert ;
  Retour (écran ou navigateur) ramène d'où l'on vient, recharger ne perd rien ;
- un nom qui désigne autre chose est un lien ; depuis un client, Devis, Factures, Contrats et
  Suivi mènent aux listes filtrées sur ce client ;
- au plus une couche par-dessus un écran (confirmation, choix, petite saisie annexe sans écran à
  elle, comme un contact), jamais un objet en fenêtre, jamais d'empilement ; sur les écrans
  passés à la règle, `useDocumentPanels` n'ouvre plus qu'une couche unique et transitoire (fiche
  article, profil de facturation, jusqu'au lot 2) ;
- créer ce qui manque sans perdre sa saisie (N9) : « Nouveau client » depuis un devis ou une
  facture ouvre l'écran normal `/app/clients/nouveau` ; la saisie du document est mise de côté
  dans la mémoire de session de l'onglet (`kerpta.navigation.draft`, jeton dans l'état
  d'historique) et retrouvée au retour, avec le client créé choisi après « Créer » ;
- quitter un écran modifié et non enregistré demande confirmation (« Rester », « Quitter sans
  enregistrer ») ; décision en fonction pure `leaveDecision` de `lib/navigation.ts` ;
- aucun nouveau style, aucune dépendance : blocs et jetons existants ; un bloc qui ne sert plus
  est supprimé.

Application par lots :

- **Lot 1** (livré sur `beta` le 2026-12-17, code `93e9904` à `88cad39`, non déployé) :
  Clients, Devis, Factures et avoirs (listes, écrans, créations, liens entre eux), tableau de
  bord, filtre client du Suivi et des Contrats. Construction : `lib/navigation.ts` (adresses,
  retour, garde, Échap, saisie mise de côté, en fonctions pures), `lib/navigationContext.tsx`
  (hôte d'historique TanStack Router, garde par `useBlocker`), `Page` étendu (`onBack`,
  `status`, `footer`, `backOnEscape`), `AppLink`, `DataList` (`focusKey`), `ObjectFrame`,
  `ClientFilterTag`. Aperçus : `/kit?ecran=<écran>&adresse=<adresse encodée>` (`adresse` omise
  pour la liste de l'écran).
- **Lot 2** (au tableau) : Suivi, Contrats, Catalogue, Import IA, Réglages, Config Kerpta.
  Jusque-là, ces écrans gardent leurs fenêtres, y compris l'ouverture empilée d'un client ou
  d'un devis depuis leurs fenêtres ; depuis un écran du lot 1, leurs objets (fiche article,
  profil de facturation) s'ouvrent en une seule couche.

Vérification à l'écran du lot 1 : différée à sa mise en ligne (aperçus `/kit`, 390, 768 et
1440 px, clair et sombre, captures `.captures/navigation/`).

## 17. Fluidité de l'affichage (2026-12-17, Emmanuel)

Spec : `docs/usine/fluidite/spec.md`. Livré sur `beta` (T1 `194a9af` à `6f62c32`, T2 `bb709ad`
à `833d46a`, T3 `97fe2ee` à `4344bfe`), non déployé ; vérification à l'écran après mise en ligne.

- **Plus de rond plein écran sous `/app`** : `Suspense` propre à `/app` avec `ShellSkeleton` ;
  coque affichée dès que la société active est connue de l'appareil (`shellContent` de
  `shell/nav.ts`), sélecteur et entrées de la barre latérale en squelette sans la liste des
  sociétés ; `PageFallback` = `Page` titrée (`pageTitleFor`) pendant le chargement du code ;
  code des pages de la barre latérale préchargé (`preloadPages(sidebarHrefs(...))`). Le
  `LoadingScreen` reste pour les pages publiques.
- **Objet ouvert avec ce que la liste savait** : donnée de départ (`lib/objectStart.ts`,
  `findListed` de `lib/queryCache.ts`) lue dans les listes en cache du même objet et de la même
  société : titre complet, statut, client, TTC, jamais rien d'autre ni d'un autre objet ;
  squelettes à la forme des sections (`SectionSkeleton` du kit, `DocumentSkeleton` de
  `documents/`), barre d'actions présente.
- **Nouveau document immédiat** : formulaire et ligne vide sans attendre ; profil par défaut
  appliqué à l'arrivée des profils sur les seuls champs non saisis (`seedDefaultProfile` de
  `lib/billing.ts`).
- **Mémoire de l'onglet** 24 h (`gcTime` de `lib/query.ts`) ; **préparation** au survol, focus
  ou toucher d'une ligne (`DataList`, `onRowIntent`) ou d'un lien (`AppLink`, `onIntent`), sauf
  donnée de moins de 30 s ou hors connexion.
- **Écritures sur la version du serveur** : un devis ou une facture modifiable n'est
  saisissable qu'une fois sa version reçue dans l'onglet (`isConfirmed`, `canEditDocument`) ;
  archivage et fiche client (champs, contacts) immédiats, remis sur refus ; le reste attend le
  serveur.
- **Hors connexion, consultation seule** (`lib/connection.ts`, `stores/connectionStore.ts`) :
  écritures refusées aussitôt par `lib/api.ts`, jamais mises en attente (mutations en
  `networkMode: 'always'`) ; `Page`, `DataList`, `DocumentFooter` et la fiche client
  désactivent leurs actions, `Page` affiche le `Notice` de consultation seule ; mention de date
  dans la barre du haut (`ConnectionMention`) ; écran sans donnée : « Pas de connexion... ».
  Retour du réseau : relecture des écrans actifs à l'événement `online`, et toutes les 10 s
  tant que le navigateur se dit en ligne sans que le serveur ait répondu (`shouldProbe`).
  Chaque écran lit son état par `useScreenLoad` / `loadView` (`hooks/useScreenData.ts`).
- **Données gardées sur l'appareil** (réglage par utilisateur dans le menu du profil, désactivé
  par défaut ; comportement : spec 03, « Données gardées sur l'appareil ») : fonctions pures de
  `lib/deviceData.ts` (`readRetention`, `isExpired`, `isKeptQuery` : racine de la liste fermée
  `KEPT_ROOTS`, société active, Import IA exclu ; `scrub` : `bank_details`, `bank_account*` et
  noms sensibles retirés ; `buildSnapshot`, `readSnapshot`, `clearDeviceData` ; `ownerPair` :
  l'onglet n'écrit que si son jeton est celui du stockage) ; colle `lib/deviceCache.ts`
  (`startDeviceCache` dans `main.tsx` avant le rendu : `hydrate` synchrone depuis
  `localStorage`, sans remplacer une donnée en mémoire, au démarrage et à chaque changement de
  jeton, utilisateur ou société ; écriture `dehydrate` au plus une fois par seconde et au
  passage en arrière-plan ; `getRetention`, `setRetention`, `clearAllDeviceData`). Clés
  `kerpta_device_setting:<user>`, `kerpta_device_seen:<user>`,
  `kerpta_device_data:<user>:<org>`. `authStore.logout` efface les copies et vide la mémoire de
  l'onglet. Aucune dépendance ajoutée (`dehydrate` / `hydrate` de TanStack Query).
