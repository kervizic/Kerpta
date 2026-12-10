# Interface Utilisateur

React 19 + Vite 6 + TypeScript strict + Tailwind CSS v4 + shadcn/ui (Radix) + composants @fluid + TanStack Router/Query + Zustand.

Philosophie : aussi simple que Google Search ou un iPhone. Une action, un écran. Rien de superflu.

> **Refonte en cours** : le détail (règles, kit de blocs, étapes, décisions) est dans
> `docs/Agent/19 - Refonte UI.md`, qui prime sur ce document en cas d'écart. Ce document décrit le
> système en place au 2026-12-10 (étapes 0 à 3 faites, étape 4 en cours). Les pages pas encore
> réécrites (toutes sauf Devis et la coque) utilisent encore le pont `src/lib/formStyles.ts`.

---

## Design tokens

Tout est dans `frontend/src/index.css` (Tailwind v4 : pas de `tailwind.config.js`). On n'utilise
que les tokens : jamais de hex, de `gray-*`, d'`orange-*` ni de taille arbitraire (`text-[..]`)
dans une page ou un bloc.

### Couleurs

Thème shadcn standard, **gris neutres** (base `neutral`), orange Kerpta en accent uniquement
(action principale, élément actif, focus). Mode sombre par la classe `.dark` sur `<html>`
(`themeStore`) : les tokens basculent seuls, les composants n'ont pas de variante `dark:` à écrire.

| Token | Clair | Sombre | Usage |
|---|---|---|---|
| `background` | `#fafafa` | `#0a0a0a` | fond de page |
| `foreground` | `#0a0a0a` | `#fafafa` | texte principal |
| `card` | `#ffffff` | `#171717` | surfaces (sections, overlays) |
| `muted` | `#f5f5f5` | `#262626` | fonds discrets |
| `muted-foreground` | `#737373` (passe à `#6b6b6b` à l'étape 4, décision du 2026-12-10) | `#a3a3a3` | texte secondaire |
| `primary` | `#ff9900` | `#ff9900` | accent Kerpta |
| `primary-foreground` | `#461a00` | `#461a00` | texte sur accent (contraste 6.97) |
| `border` | `#e5e5e5` | blanc 10 % | bordures |
| `ring` | `#d86f00` | `#ff9900` | anneau de focus |
| `destructive` | `#dc2626` | `#f87171` | actions destructives |

- Palette de marque `kerpta-50..950` dans `@theme` (`kerpta-500` = `#ff9900`).
- Texte orange sur fond clair : ton `brand` (`brand-fg` `#ad5200`), car `#ff9900` sur blanc ne
  fait que 2.14 de contraste.
- Deux couleurs de texte seulement : `foreground` et `muted-foreground`. Pas de paliers d'opacité.

### Tons sémantiques

Cinq tons, pas un de plus : `neutral`, `info`, `success`, `warning`, `danger`, plus `brand`.
Chacun a trois variables, en clair et en sombre : `--{ton}-bg`, `--{ton}-fg`, `--{ton}-border`
(classes `bg-success-bg text-success-fg border-success-border`). Tous atteignent l'AA (fg sur bg).

Règle des statuts (registre unique `src/lib/status.ts`, consommé par `StatusBadge`) :
brouillon = neutral ; envoyé / en cours = info ; validé / accepté / payé / actif = success ;
partiel / expiré / en attente = warning ; refusé / en retard / résilié = danger ; annulé = neutral
atténué.

### Typographie

- **Inter** variable (axes `wght` et `opsz`), auto-hébergée : `public/fonts/InterVariable.woff2`
  et `InterVariable-Italic.woff2` (licence OFL `Inter-LICENSE.txt`), préchargée dans `index.html`.
  Plus de Google Fonts.
- **Sarpanch** réservée au logo (`font-sarpanch`) : « KER » en `muted-foreground`, « PTA » en
  `primary`.
- Échelle : les six rôles @fluid (`display`, `title`, `subtitle`, `body`, `caption`, `micro`,
  `src/lib/type-scale.ts`), exposés en classes `text-<rôle>`. Trois graisses (normal, semibold,
  bold pour l'affichage). Pas de capitales forcées, pas d'interlettrage.

### Espacements et rayons

- Échelle Tailwind, grille de 4 px, une seule largeur de page (bloc `Page`).
- Rayons : la paire imbriquée @fluid (conteneur / intérieur). Pas d'ombres ajoutées dans les pages.

---

## Layout global

Coque : `src/components/app/AppShell.tsx` (session, organisations, modules) +
`src/components/app/shell/` (`AppFrame`, `Sidebar` sur le bloc @fluid `sidebar-app`,
`OrgSwitcher`, `Logo`, `nav.ts` = règles de visibilité, `routes.tsx` = routage par chemin dans
`/app/$`).

```
┌──────────────────────────────────────────────────────┐
│  Barre latérale      │  Zone principale              │
│  [Logo KERPTA]       │  Page : titre, sous-titre,    │
│  [Organisation ▾]    │         actions               │
│  ▸ Tableau de bord   │                               │
│  Ventes              │  Sections / DataList          │
│   Clients, Catalogue,│                               │
│   Devis, Suivi,      │                               │
│   Contrats, Factures,│                               │
│   Import IA          │                               │
│  Achats / RH / Compta│                               │
│  Configuration       │                               │
│  [Thème] [Profil]    │                               │
└──────────────────────────────────────────────────────┘
```

- Variante `sidebar` à plat du bloc @fluid (pas `inset`, pour éviter carte dans carte).
- Repliable en desktop (bouton ou touche `[`), le logo reste visible replié.
- Sous 1024 px : la barre devient un tiroir (pas de barre de navigation en bas d'écran).
- Sélecteur d'organisation en haut : miniature du logo de l'organisation (`logo_thumb_b64`) ou
  initiales.
- Sections et entrées filtrées par module actif (`module_config` de l'organisation), permission
  et rôle (`nav.ts`, testé). Achats, RH et Comptabilité ouvrent pour l'instant une page
  « module en cours de développement ». Sans organisation, la coque n'affiche que l'onboarding,
  quel que soit le chemin (sauf les deux pages Config Kerpta pour un super-admin).
- Pied : bascule clair / sombre, profil, déconnexion.

---

## Composants

Trois niveaux, à respecter :

1. `src/components/ui/` : composants @fluid (et le `skeleton` shadcn) installés par URL de
   registre. **Jamais modifiés** : on les enveloppe ou on les compose.
2. `src/components/blocks/` : le kit de blocs Kerpta (export unique `index.ts`) : `Button`,
   `IconButton`, `Page`, `Section`, `DataList` (+ filtres), `Overlay`, `ConfirmDialog`, `Field`,
   `FieldGrid`, contrôles (`TextInput`, `NumberInput`, `MoneyInput`, `DateInput`, `SelectInput`,
   `ComboboxInput`, `TextareaInput`, `SwitchInput`), `LineEditor`, `Totals`, `StatusBadge`,
   `ToneBadge`, `Money`, `DateText`, `SettingsList`, `EmptyState`, `ErrorState`, `Skeleton`,
   `Toaster` / `toast`, `Tabs`, `FileDrop`, `FileButton`. `LegacyLayer` est temporaire (étape 4).
3. `src/components/app/` : blocs métier (coque, `quotes/`, bientôt `documents/`).

Les pages (`src/pages/`) sont des assemblages de blocs : aucune classe de couleur, de taille, de
rayon ni d'ombre. Démonstration de chaque bloc dans tous ses états, clair et sombre : page
publique `/kit` ; aperçu d'un écran complet sur données fictives : `/kit?ecran=devis`.

### Icônes

`lucide-react` uniquement. Tout bouton icône a un `aria-label` et une info-bulle (`IconButton`).

### Badge de statut

Toujours `StatusBadge` branché sur `lib/status.ts`, jamais de texte brut ni de couleur locale.

### Listes (`DataList`)

Pilotées par une définition de colonnes : tableau en desktop (`hidden md:block`), cartes en
mobile (`md:hidden`), filtres, tri, sélection multiple et actions groupées, pagination, états
chargement / vide / erreur intégrés. Toute la ligne est cliquable et focusable (Entrée ouvre).

### Overlays

Toute navigation intra-page ouvre un `Overlay` (créer, voir, modifier), jamais une nouvelle page :
en-tête (titre, statut, actions), corps en `Section` (rendue à plat dans un overlay), pied collant.
Focus initial dans le corps, Échap ferme l'overlay le plus haut, empilement possible.

### Éditeur de lignes et totaux

`LineEditor` (désignation, quantité, unité, prix, remise, TVA, totaux ; tableau en desktop, cartes
en mobile) et `Totals` (HT, remise, TVA par taux, TTC). Totaux recalculés côté client par
`src/lib/money.ts`, calqué sur le backend (formule unique décidée le 2026-12-10, spec 19
section 8).

### Tableau de bord (`pages/app/DashboardPage.tsx`, étape 6)

`Page` « Tableau de bord », actions « Nouveau devis » et « Nouvelle facture » (fenêtres de
création ouvertes par-dessus), puis trois `Section` : « Factures à encaisser » et « Devis en
attente de réponse » (nombre en description, 5 documents en `DataList`, lien « Voir les… »,
marque « Échéance dépassée » / « Validité dépassée » en `ToneBadge`), « À finaliser » (trois
nombres en `DescriptionList`, chacun menant à sa page). Aucun montant agrégé : chaque montant est
le TTC enregistré d'un document. Une ligne ouvre la fenêtre du document. Chaque section suit la
visibilité de son entrée dans la barre latérale ; `EmptyState` si aucune n'est visible. Règle
détaillée : spec 01, section Tableau de bord. La cible à indicateurs (CA, encaissements,
impayés, dépenses, trésorerie 12 mois, fil d'activité, alertes) n'est pas construite.

### Écrans d'entrée (hors coque)

Connexion (`/login`), retour de connexion (`/callback`) et invitation (`/invite/{jeton}`) :
colonne centrée étroite, logo de la coque, titre h1, une seule `Section`
(`components/app/entry/EntryFrame.tsx`) ; les vues (`LoginView`, `CallbackView`, `InviteView`)
ne lisent ni store ni stockage, les pages portent les effets. Thème enregistré suivi dès le
premier affichage. Écart connu : ce h1 (`text-title`) n'a pas le style du h1 du bloc `Page`.

### Onboarding

Dans la coque : `Page` « Bienvenue sur Kerpta » et une étape à la fois
(`components/app/onboarding/`) : choix en `ChoiceList` (« Créer mon entreprise », « Rejoindre une
structure »), création (recherche SIREN / SIRET, encadré `Notice` de l'entreprise trouvée,
formulaire Nom, Régime TVA, Email, Téléphone), rejoindre (recherche, `PickList`, message de 500
caractères maximum), « Demande envoyée ».

### Vitrine (`/`)

Barre collante (`components/landing/SiteHeader.tsx`) : logo, badge AGPL-3.0, liens
Fonctionnalités, Installation, GitHub (masqués sous 640 px), badge Bêta, bascule clair / sombre
(`IconButton`), « Se connecter ». Puis un bloc `Page` : titre, sous-titre et actions (installation,
GitHub), encadré bêta privée, fonctionnalités existantes et ligne « À venir », installation
(`CodeBlock` copiable), pied de page. Texte dans `components/landing/content.ts`, aucun appel à
l'API ; ni tarifs ni statistiques.

---

## Interactions

### Feedback
- Toast (`sonner`, coin bas-droit) pour toute action confirmée.
- Squelettes de chargement (`Skeleton`), pas de spinner bloquant.
- Pas de confirmation pour les actions réversibles ; `ConfirmDialog` pour les destructions
  définitives (plus aucun `confirm()` / `alert()` natif dans le code réécrit).
- Mouvement : `motion` (`motion/react`) et ressorts @fluid, uniquement sur `transform` et
  `opacity`, racine sous `MotionConfig reducedMotion="user"`.

### Raccourcis clavier
En place : `[` replie la barre latérale, `Esc` ferme l'overlay le plus haut, `Entrée` ouvre la
ligne focalisée d'une liste.

Prévus (non implémentés) :

| Touche | Action | Contexte |
|---|---|---|
| `N` | Nouvelle facture | Liste factures |
| `N` | Nouveau devis | Liste devis |
| `⌘S` | Sauvegarder | Formulaire ouvert |
| `⌘Enter` | Sauvegarder + envoyer | Formulaire ouvert |
| `?` | Aide raccourcis | Partout |

### Mobile
- Barre latérale en tiroir sous 1024 px.
- Listes en cartes empilées sous `md` (768 px).
- Overlays plein écran, pied d'actions sur plusieurs rangées si besoin.
- Pas de fonctionnalité cachée sur mobile : parité complète avec le desktop.

### États vides
Jamais une page vide. `EmptyState` : icône, message humain, action primaire quand elle existe.

---

## Règles à ne pas enfreindre

- ✗ Valeur en dur dans une page ou un bloc : pas de hex, pas de `gray-*`, pas d'`orange-*`, pas de `text-[..]`
- ✗ Import de `formStyles.ts` dans du code nouveau (pont en voie de suppression, étape 7)
- ✗ Modifier `src/components/ui/`
- ✗ Une autre bibliothèque d'icônes que `lucide-react`
- ✗ Menus déroulants à plus de 2 niveaux
- ✗ Icônes sans label sur les actions importantes
- ✗ Formulaires avec plus de 10 champs visibles simultanément
- ✓ Un seul exemplaire de chaque chose : ce qui manque s'ajoute au kit, jamais dans la page
- ✓ Données via les hooks TanStack Query de `src/hooks/` (pas de fetch direct, pas de `useEffect` de chargement)
- ✓ Logique pure dans `src/lib/`, testée par vitest
- ✓ Animations : ressorts @fluid, `transform` / `opacity` seulement, réduction des animations respectée
- ✓ Contraste WCAG AA minimum (4.5:1 sur texte normal), en clair et en sombre
