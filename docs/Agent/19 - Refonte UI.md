# 19 - Refonte UI (feuille de route)

Décision du 2026-12-09 (Emmanuel) : l'application n'est pas en service, on repart d'une base saine.
Le frontend est **réécrit à neuf**, pas retouché page par page. On garde ce que l'application FAIT
(fonctions, appels API, règles métier), on refait COMMENT elle est construite et présentée.

Skills à utiliser pendant tout le chantier : `impeccable` (qualité de design, audit, polish) et
`fluid-functionalism` (composants @fluid, mouvement, survols).

Cette spec remplace la section "Architecture frontend" de CLAUDE.md et la spec 03 là où elles
divergent. `formStyles.ts` disparaît en fin de chantier.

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

### Tokens (thème shadcn standard, pas de jeu de tokens parallèle)
- `--primary` = orange Kerpta `#ff9900` (la palette `kerpta-50..950` existante est conservée comme
  échelle de marque), `--primary-foreground` choisi pour un contraste AA.
- Neutres, surfaces, bordures : variables shadcn (`background`, `foreground`, `card`, `muted`,
  `muted-foreground`, `border`, `ring`...), en clair et en sombre.
- **Cinq tons sémantiques, pas un de plus** : `neutral`, `info`, `success`, `warning`, `danger`
  (plus `brand`). Chaque ton a un fond, un texte, une bordure, en clair et en sombre.
- Texte : deux couleurs (`foreground`, `muted-foreground`). Pas de paliers d'opacité.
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
| `Page` | En-tête unique : titre, sous-titre, actions. Une seule largeur. | PageLayout et ses 3 largeurs |
| `Section` | Carte avec titre de section et contenu. Un seul style de titre de section. | CARD, SECTION, titres ad hoc |
| `DataList` | Liste générique pilotée par une définition de colonnes : tableau en desktop, cartes en mobile, filtres, tri, sélection multiple, actions groupées, pagination, états chargement / vide / erreur intégrés | les 8 tableaux recopiés + ColumnFilter + MobileFilterPanel |
| `Overlay` | Un seul panneau pour créer, voir, modifier : en-tête (titre, `StatusBadge`, actions), corps en `Section`, pied collant. Gestion du focus, Échap, empilement. | ModalOverlay, OVERLAY_*, les modales locales |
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
  **comportement identique à l'existant**, couverts par des tests vitest (obligatoires pour tout
  calcul financier).
- Les contrats d'API ne changent pas. Le backend n'est pas touché par ce chantier.

## 4. Étapes

Une étape = un sujet `cc-run` = un worktree = une fusion sur `beta` = un déploiement VPS vérifié.
On ne passe à la suivante que si le build Docker du frontend passe sur le VPS.

| # | Étape | Contenu | Critère de fin |
|---|---|---|---|
| 0 | Assainir | Dépôt propre, code mort supprimé (`OrdersPage.tsx`, section "types de commande" qui appelle une route disparue), doublons de docs, `package-lock.json`, état du VPS | `git status` propre, VPS debout |
| 1 | Stack | Tailwind v4, shadcn init (Radix), motion, Inter, tokens. Les anciennes pages continuent de compiler (pont temporaire dans `formStyles.ts`) | build VPS OK, l'application s'affiche comme avant |
| 2 | Kit | Tous les blocs du tableau ci-dessus + `lib/status.ts` + `lib/money.ts` et ses tests + page publique `/kit` qui montre chaque bloc dans tous ses états, clair et sombre | `/kit` visible sur le VPS, captures desktop et mobile. **Faite le 2026-12-09** (voir CHECKPOINT.md) |
| 3 | Pilote | Nouvelle coque (AppShell, Sidebar) + écran Devis entièrement réécrit avec le kit. Passe `impeccable` (audit puis polish) | **arrêt : validation visuelle d'Emmanuel**. **Livrée le 2026-12-09, en attente de validation** (inventaire `19a`, aperçu `/kit?ecran=devis`, voir CHECKPOINT.md) |
| 4 | Ventes | Factures, Suivi, Contrats, Clients, Catalogue, Import IA. Raccordement Suivi dans Contrats et Factures, retrait du type `attachement` des devis | chaque écran passe l'audit |
| 5 | Réglages | Ma structure, Documents, Vente, Stockage, Modules, Clés API, IA, sur `SettingsList` et `Section` | idem |
| 6 | Entrée et vitrine | Onboarding, connexion, invitation, tableau de bord minimal, site vitrine | idem |
| 7 | Clôture | Suppression de `formStyles.ts` et de tout l'ancien code, retrait de `/kit` du menu public, mise à jour de CLAUDE.md, `.claude/rules/architecture.md` et spec 03, audit final | zéro valeur en dur hors `components/ui`, rapport final |

## 5. Contraintes d'exécution

- Rien ne tourne en local : pas de serveur de dev, pas de build, pas de `tsc`, pas de
  `node_modules`. Le build de référence est celui du conteneur `frontend` sur le VPS.
- Exception limitée aux générateurs de fichiers, sans installation : résolution du verrou par
  `npm install --package-lock-only`, et récupération des sources des composants @fluid et shadcn
  par leur URL de registre (les fichiers sont écrits dans `src/components/ui/`).
- Branche `beta` uniquement, jamais `main`, jamais `.github/workflows/`.
- Aucune fonction retirée sans accord. Toute fonction de l'écran d'origine doit se retrouver dans
  l'écran réécrit : avant de supprimer un ancien fichier, dresser la liste de ses fonctions et la
  cocher.
- Aucune dépendance hors de cette liste sans demander : `tailwindcss@4`, `@tailwindcss/vite`,
  `motion`, paquets Radix requis par les composants installés, `tw-animate-css` si shadcn l'exige.
- Si une étape demande une décision (changement cassant, choix d'architecture non couvert ici),
  s'arrêter et poser la question dans le rendu.

## 6. Écarts décidés pendant l'étape 2 (2026-12-09)

- Gris : gris neutres standard shadcn (base `neutral`) au lieu des gris bleutés (décision Emmanuel).
- Dépendances ajoutées en plus de la liste de la section 5, toutes exigées par les composants
  @fluid ou décidées par Emmanuel : `@base-ui/react` (input-group @fluid, même en saveur Radix),
  `@daypicker/react` 10 (calendar et date-picker @fluid), `@tanstack/react-table` (data-table @fluid),
  `sonner` (Toast), `tailwind-merge` 3, `vitest` 5, `zod` 4 et `@hookform/resolvers` 7.
- `lucide-react` est la seule source d'icônes. Les composants @fluid sont écrits dans
  `src/components/ui/` par URL de registre (pas de CLI) ; le bloc `sidebar-app` est installé dans
  `src/components/sidebar-app/` pour l'étape 3.
- `DataList` est construit sur la `Table` @fluid (et non sur `DataTable`, trop riche pour le besoin) ;
  il n'a pas de cadre propre et se pose dans une `Section`.
- L'accent @fluid (`--fluid-accent`) et l'anneau de focus (`--focus-ring`) suivent les tokens
  Kerpta (`--primary`, `--ring`) : un seul accent orange.
- `lib/money.ts` conserve l'écart de calcul de TVA entre Devis et Factures derrière
  `vatFormula: 'quote' | 'invoice'` ; arbitrage à faire par Emmanuel avant l'étape 4.


## 7. Écarts décidés pendant l'étape 3 (2026-12-09, sans validation, réversibles)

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
