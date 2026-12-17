# Interface Utilisateur

React 19 + Vite 6 + TypeScript strict + Tailwind CSS v4 + shadcn/ui (Radix) + composants @fluid + TanStack Router/Query + Zustand.

Philosophie : aussi simple que Google Search ou un iPhone. Une action, un écran. Rien de superflu.

> **Refonte terminée côté code** : le détail (règles, kit de blocs, étapes, décisions) est dans
> `docs/Agent/19 - Refonte UI.md`. Ce document décrit le code de la branche `beta` au
> 2026-12-11 (étapes 0 à 7). L'étape 7 est déployée sur le serveur de test le 2026-12-11
> (`2f549d9`) et vérifiée à l'écran sans session ; les parcours connectés restent à essayer.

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
| `muted-foreground` | `#6b6b6b` | `#a3a3a3` | texte secondaire |
| `primary` | `#ff9900` | `#ff9900` | accent Kerpta |
| `primary-foreground` | `#461a00` | `#461a00` | texte sur accent (contraste 6.97) |
| `border` | `#e5e5e5` | blanc 10 % | bordures |
| `ring` | `#d86f00` | `#ff9900` | anneau de focus |
| `destructive` | `#dc2626` | `#f87171` | actions destructives |

- Palette de marque `kerpta-50..950` dans `@theme` (`kerpta-500` = `#ff9900`).
- Texte orange sur fond clair : ton `brand` (`brand-fg` `#ad5200`), car `#ff9900` sur blanc ne
  fait que 2.14 de contraste.
- Deux couleurs de texte seulement : `foreground` et `muted-foreground`. Pas de paliers d'opacité.
  Seule exception, le logotype (voir Typographie).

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
- **Sarpanch** réservée au logo (`font-sarpanch`) : « KER » en `logo` (`#888888`, jeton de
  marque du `@theme`, identique en clair et en sombre, utilisé par le seul bloc `Logo`), « PTA »
  en `primary`. Décision du 2026-12-16, spec 19 section 15.
- Échelle : les six rôles @fluid (`display`, `title`, `subtitle`, `body`, `caption`, `micro`,
  `src/lib/type-scale.ts`), exposés en classes `text-<rôle>`. Trois graisses (normal, semibold,
  bold pour l'affichage). Pas de capitales forcées, pas d'interlettrage.
- Retours à la ligne, en couche de base d'`index.css` : `text-wrap: pretty` sur les paragraphes
  (pas de mot seul en dernière ligne), `balance` sur les titres `h1` à `h6`. La description d'une
  `Section` est bornée à `max-w-md` (environ 75 caractères par ligne).

### Focus

Un seul anneau de focus pour tous les blocs : `FOCUS_RING` de `components/blocks/tokens.ts`
(1 px, token `ring`), affiché au clavier ; sur les champs texte, nombre, montant et zone de
texte, les navigateurs traitent tout focus comme `:focus-visible`, l'anneau y apparaît donc aussi
au clic. Les champs à bordure utilisent `FIELD_FOCUS_RING`, qui en dérive (le bord reste au repos
pendant le focus). La carte sélectionnée d'une `ChoiceList` est marquée par son bord, pas par un
anneau, pour que l'anneau de focus reste visible. Les composants @fluid de `components/ui/`
(listes déroulantes, entrées de la barre latérale, onglets) dessinent leur contour par un calque
qui suit l'élément. Contraste mesuré de l'anneau : au moins 3,25:1 en clair, 8,37:1 en sombre.

### Espacements et rayons

- Échelle Tailwind, grille de 4 px, une seule largeur de page : `PAGE_MAX_WIDTH` et `PAGE_FRAME`
  de `components/blocks/tokens.ts`, repris par le bloc `Page`, les fenêtres plein écran et la
  barre du haut de la vitrine.
- Un seul style de titre d'écran : `PageTitle` (bloc `Page`, `text-display` gras), seul `<h1` du
  code, utilisé aussi par les écrans d'entrée.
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
- Pied : bascule clair / sombre, profil ; menu du profil : e-mail, « Données sur cet appareil »
  (voir « Données gardées sur l'appareil »), déconnexion.
- Clavier : les entrées d'un groupe replié sont retirées de l'ordre de tabulation (`inert` sur le
  `SidebarMenu` replié, `components/app/shell/Sidebar.tsx`) ; le contour de focus des entrées est
  dessiné par le calque mobile du bloc @fluid. Noms accessibles du bloc `sidebar-app` en
  français (« Organisation », « Changer d'organisation », « Utilisateur », « Ouvrir le menu du
  compte »). Restent en anglais, portés par `components/ui/` sans propriété pour les changer :
  « Resize or collapse sidebar » (rail), « Sidebar » (titre masqué du tiroir mobile), infobulles
  « Expand » / « Collapse », « Toggle Sidebar » (masqué aux lecteurs d'écran).

---

## Composants

Trois niveaux, à respecter :

1. `src/components/ui/` : composants @fluid (et le `skeleton` shadcn) installés par URL de
   registre. **Jamais modifiés** : on les enveloppe ou on les compose.
2. `src/components/blocks/` : le kit de blocs Kerpta (export unique `index.ts`) : `Button`,
   `IconButton`, `Page`, `Section`, `DataList` (+ filtres), `Overlay`, `ConfirmDialog`, `Field`,
   `FieldGrid`, contrôles (`TextInput`, `NumberInput`, `MoneyInput`, `DateInput`, `SelectInput`
   et sa valeur d'option vide `NO_VALUE`, `ComboboxInput`, `TextareaInput`, `SwitchInput`),
   `LineEditor` (prop `errors` : message sous la remise d'une ligne), `ProgressLineEditor`,
   `Totals`, `StatusBadge`, `ToneBadge`, `Money`, `DateText`, `DescriptionList` (et
   `NOT_PROVIDED`), `SettingsList`, `SettingRow`, `SwitchList`, `ChoiceList`, `PickList`,
   `SuggestInput`, `ColorInput`, `AutoSave` (`CommitInput`, `CommitMoneyInput`, `CommitTextarea`,
   `SaveIndicator`, `useSaveStatus`, `useCheckedCommit`), `EmptyState`, `ErrorState`, `Skeleton`,
   `Toaster` / `toast`, `Tabs`, `FileDrop`, `FileButton`, `FilePreview`, `Notice`, `Meter`,
   `Bars`, `CodeBlock`, `Disclosure`, `TextLink`, `AppLink`, `SectionSkeleton` ; largeurs et
   graisses dans `tokens.ts`.
3. `src/components/app/` : blocs métier par domaine (`shell/`, `documents/` dont
   `ObjectFrame` (écran ou fenêtre), `DocumentSkeleton` et `DocumentPanels.tsx` /
   `useDocumentPanels` (couche unique depuis un écran du lot 1 : fiche article, profil ;
   fenêtres empilées depuis les fenêtres du lot 2),
   `quotes/`, `invoices/`, `executions/`, `contracts/`, `clients/`, `catalog/`, `imports/`,
   `settings/`, `entry/`, `onboarding/`, `dashboard/`).

### Valeur absente

- Fiche, description, champ en lecture (`DescriptionList`, lignes en lecture des réglages,
  détail d'un import) : « Non renseigné » (`NOT_PROVIDED`).
- Colonne de liste, carte mobile, montant (`Money`), date (`DateText`), badge de confiance de
  l'import : rien n'est affiché ; dans une carte mobile, pas de séparateur « · » orphelin.
- Phrase et nom accessible : la valeur absente est omise et la phrase s'adapte (« Télécharger le
  PDF de la facture » pour une facture sans numéro, « L2 » pour une ligne sans description).
- Aucun tiret cadratin ni demi-cadratin dans le frontend, hors fichiers installés depuis les
  registres (commentaires et séparateurs de saisie de plage de dates, jamais affichés).

### Validation des saisies

Le serveur (Pydantic) reste la référence. Côté front, aucune bibliothèque de schéma : chaque
règle de format ou de borne est une fonction pure de `src/lib/` testée par vitest
(`validation.ts`, et `onboarding.ts`, `apiKeys.ts`, `billing.ts`, `storage.ts`,
`organization.ts`, `catalog.ts`, `clients.ts`, `imports.ts`, `session.ts` pour leurs domaines),
qui rend le message affiché sous le champ ; un champ obligatoire vide désactive l'action
d'envoi. Une valeur refusée n'est ni enregistrée ni envoyée (sur un champ enregistré à la sortie :
ni appel, ni indicateur « Sauvegardé »). Règles de `validation.ts` :

| Saisie | Règle | Message |
|---|---|---|
| Remise % d'une ligne (devis, factures, suivi hors situations) | vide ou 0 à 100 | « La remise doit être comprise entre 0 et 100 % » |
| Remise globale (devis, factures, avoirs ; `globalDiscountError`, mêmes règles et même ordre que le serveur, spec 01 « Remise globale ») | type « aucune » : non contrôlée ; sinon vide (lu 0) ou, dans cet ordre : nombre lisible, positif ou nul, au plus 2 décimales non nulles (« 10.500 » accepté), pourcentage au plus 100, montant au plus le total HT des lignes avant remise en valeur absolue (document sans ligne : tout montant non nul refusé) | « La remise globale doit être un nombre. » ; « La remise globale ne peut pas être négative. » ; « La remise globale a au plus 2 décimales. » ; « La remise globale en pourcentage doit être comprise entre 0 et 100. » ; « La remise globale ne peut pas dépasser le total HT des lignes. » |
| Motif de la TVA à 0 % (facture, avoir ; `vatExemptionState` de `lib/invoices.ts`, règle serveur : spec 01 « Motif de la TVA à 0 % ») | champ affiché dès qu'une ligne est à 0 % (taux vide lu 0) ; lecture seule si la structure est en franchise (« Franchise en base de TVA ») ou si la facture n'est plus un brouillon. Motif absent, ou « Autre opération exonérée » sans référence : « Valider » désactivé, « Enregistrer » permis. Référence de plus de 300 caractères : « Enregistrer » et « Valider » désactivés | « Choisissez le motif de la TVA à 0 % pour valider la facture. » ; « Indiquez la référence de l'exonération pour valider la facture. » ; « La référence de l'exonération ne peut pas dépasser 300 caractères. » |
| Taux de TVA (Réglages, Vente) | nombre de 0 à 20, au plus 2 décimales, sans doublon (« 2,1 » = « 2.10 ») | « Le taux doit être un nombre entre 0 et 20 » ; « Ce taux existe déjà » |
| Date d'expiration d'un devis | vide ou pas avant la date d'émission | « La date d'expiration ne peut pas précéder la date d'émission » |
| Date d'échéance d'une facture ou d'un import | vide ou pas avant la date d'émission | « La date d'échéance ne peut pas précéder la date d'émission » |
| Email de l'organisation, d'un client (création, fiche), onboarding | vide ou format adresse email (une seule fonction `emailError`) | « Email invalide » |
| Site web de l'organisation | vide ou `http(s)://` suivi d'un nom de domaine | « Adresse web invalide (https://...) » |
| Pénalités de retard, escompte (profil de facturation) | vide ou positif ou nul | « Le taux ne peut pas être négatif » |
| Capital social | vide ou positif ou nul | « Le capital ne peut pas être négatif » |

Lecture des nombres stricte : virgule ou point décimal, signe moins ; « abc », « 12. » et « .5 »
sont refusés (et reçoivent le message de la règle). Un document dont une valeur enfreint une règle
ne s'enregistre plus (PDF « Enregistrer et télécharger » compris) tant qu'elle n'est pas corrigée ;
les documents en lecture seule ne sont pas contrôlés. Non contrôlés côté front : email d'un
contact client, associés (parts, détention, dates), IBAN, téléphones.
Défaut connu (au tableau) : une remise globale saisie avec une virgule (« 10,50 ») est acceptée par la
règle mais envoyée au serveur comme 10 (lecture par `toDecimal` / `parseFloat` dans la charge utile).

### Type de document d'un devis

La liste « Type de document » (création, modification) et le filtre « Type » de la liste des
devis ne proposent pas « Attachement » (`quoteTypeOptions` de `lib/quotes.ts`), sauf dans la
fenêtre d'un devis existant de ce type, qui le garde. Réglages > Documents et le backend
inchangés.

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

### Navigation et écrans d'objet

Règle du 2026-12-16 (demande d'Emmanuel), détaillée dans `docs/usine/navigation/spec.md`
(règles N1 à N9, gabarit, adresses). Elle remplace l'ancienne règle « toute navigation
intra-page ouvre un `Overlay`, jamais une nouvelle page ».

- **Un écran à la fois** : un objet ouvert (client, devis, facture, avoir ; puis contrat,
  document de suivi, article, import) remplace la liste dans la zone principale, la barre
  latérale reste.
- **Gabarit unique** : « Retour » en haut, titre (`PageTitle`) et badge de statut, actions
  d'en-tête en boutons icône, sections, barre d'actions collée en bas ; même largeur que les
  pages.
- **L'adresse dit tout** : page, filtres, page de la liste, onglets et objet ouvert
  (`/app/devis/<id>`, `/app/devis?client=<id>&statut=draft`...). Recharger ou coller une
  adresse rouvre le même écran ; Retour (écran ou navigateur) ramène d'où l'on vient.
- **Liens** : un nom qui désigne autre chose (client d'un document, devis d'origine...) mène à
  son écran ; depuis un client, Devis, Factures, Contrats et Suivi mènent aux listes filtrées
  sur ce client (étiquette « Client : nom » retirable).
- **Au plus une couche** par-dessus un écran : confirmation, choix dans une liste, petite
  saisie annexe qui n'a pas d'écran à elle (ajouter ou modifier un contact du client). Jamais
  un objet en fenêtre, jamais d'empilement. Exception transitoire jusqu'au lot 2 : fiche
  article et profil de facturation ouverts en une couche depuis un devis ou une facture.
- **Créer ce qui manque sans perdre sa saisie** (N9) : « Nouveau client » depuis un devis ou
  une facture modifiable ouvre l'écran normal `/app/clients/nouveau`, sans question ; la saisie
  du document est mise de côté dans la mémoire de session de l'onglet. « Créer » revient au
  document, saisie intacte et client créé choisi ; Retour y revient, saisie intacte.
- **Modification non enregistrée** : quitter l'écran (Retour, lien, barre latérale, Échap,
  changement d'organisation, déconnexion) demande « Quitter sans enregistrer ? » (« Rester »,
  « Quitter sans enregistrer ») ; recharger : avertissement du navigateur ; session expirée :
  aucune question.
- **Clavier** : à l'ouverture d'un écran de l'application, focus sur son titre ; Échap sur un
  écran d'objet fait Retour, sauf dans un champ ou avec une couche ouverte ; au retour sur une
  liste, focus sur la ligne d'origine et position de défilement retrouvée.
- **Changer d'organisation** ramène à la liste de la section, sans filtre.

Construction : logique d'adresse en fonctions pures (`lib/navigation.ts`), contexte de
navigation (`lib/navigationContext.tsx`, garde de N6 par `useBlocker` de TanStack Router),
bloc `Page` étendu (`onBack`, `status`, `footer`, `backOnEscape`), bloc `AppLink` (vrai lien,
ouvrable dans un nouvel onglet), étiquette `ClientFilterTag`, cadre `ObjectFrame` (écran sur le
lot 1, fenêtre là où le lot 2 ouvre encore un objet).

Application : lot 1 (Clients, Devis, Factures, tableau de bord, filtre client du Suivi et des
Contrats), livré sur `beta` (vérification à l'écran à faire après mise en ligne). Pour Suivi,
Contrats, Catalogue, Import IA et Réglages, jusqu'au lot 2, l'ancien comportement reste en
place : `Overlay` pour créer, voir, modifier (en-tête titre, statut, actions ; corps en
`Section` rendue à plat ; pied collant ; focus initial dans le corps ; Échap ferme l'overlay le
plus haut ; empilement possible, y compris d'un client ou d'un devis ouvert depuis ces
fenêtres).

### Éditeur de lignes et totaux

`LineEditor` (désignation, quantité, unité, prix, remise, TVA, totaux ; tableau en desktop, cartes
en mobile) et `Totals` (HT avant remise, remise, HT, TVA par taux sur sa base nette, TTC). Totaux
recalculés côté client par `src/lib/money.ts`, calqué sur le backend (formule unique décidée le
2026-12-10, spec 19 section 8 ; remise globale : spec 01).

### Tableau de bord (`pages/app/DashboardPage.tsx`, étape 6)

`Page` « Tableau de bord », actions « Nouveau devis » et « Nouvelle facture » (écrans de
création `/app/devis/nouveau`, `/app/factures/nouveau`), puis trois `Section` : « Factures à encaisser » et « Devis en
attente de réponse » (nombre en description, 5 documents en `DataList`, lien « Voir les… »,
colonne Statut en `StatusBadge` portant le statut affiché rendu par le serveur, « En retard » ou
« Expiré » compris ; aucune comparaison de date dans le navigateur), « À finaliser » (trois
nombres en `DescriptionList` menant aux listes filtrées : `/app/devis?statut=draft`,
`/app/factures?statut=draft`, `/app/factures?statut=validated` ; en squelette sur trois
colonnes pendant le chargement). Aucun montant agrégé : chaque montant est
le TTC enregistré d'un document. Une ligne ouvre l'écran du document (aucune fenêtre). Chaque section suit la
visibilité de son entrée dans la barre latérale ; `EmptyState` si aucune n'est visible. Règle
détaillée : spec 01, section Tableau de bord. La cible à indicateurs (CA, encaissements,
impayés, dépenses, trésorerie 12 mois, fil d'activité, alertes) n'est pas construite.

### Écrans d'entrée (hors coque)

Connexion (`/login`), retour de connexion (`/callback`) et invitation (`/invite/{jeton}`) :
colonne centrée étroite, logo de la coque, titre h1, une seule `Section`
(`components/app/entry/EntryFrame.tsx`) ; les vues (`LoginView`, `CallbackView`, `InviteView`)
ne lisent ni store ni stockage, les pages portent les effets. Thème enregistré suivi dès le
premier affichage. Le titre est le `PageTitle` du bloc `Page` (même style que toutes les pages) ;
le retour de connexion est titré « Connexion ».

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
- Squelettes de chargement (`Skeleton`), pas de spinner bloquant. Sous `/app`, aucun rond de
  chargement plein écran : à l'actualisation, le cadre s'affiche d'abord (`ShellSkeleton`, puis
  la coque sans attendre la liste des sociétés si la société active est connue de l'appareil ;
  sélecteur de société et entrées de la barre latérale en squelette tant qu'elle manque) ;
  pendant le téléchargement du code d'une page, son gabarit avec le titre de la section ; le
  code des pages de la barre latérale est préchargé après le premier affichage. Le rond plein
  écran reste pour les pages publiques.
- Un objet (devis, facture, avoir, client) ouvert depuis une liste ou le tableau de bord
  s'affiche aussitôt avec ce que la liste savait du même objet, dans la même société (titre
  complet, statut, client, TTC) ; le reste en squelettes à la forme des sections (en-tête,
  tableau des lignes, récapitulatif : `SectionSkeleton`, `DocumentSkeleton`), barre d'actions
  présente. Jamais une valeur d'un autre objet. Nouveau devis, facture ou client : formulaire
  complet et ligne vide sans attendre ; à l'arrivée des profils, le profil par défaut est
  appliqué sur les seuls champs non saisis.
- Mémoire de l'onglet : ce qui a été chargé reste 24 h et s'affiche aussitôt au retour, puis se
  met à jour. Survoler, focaliser ou toucher une ligne d'une liste ou du tableau de bord, ou un
  lien vers un objet du lot 1, prépare sa lecture (sauf donnée de moins de 30 s ou hors
  connexion).
- Un devis ou une facture modifiable n'est saisissable qu'une fois sa version relue auprès du
  serveur dans l'onglet ; avant, il s'affiche en lecture.
- Affichage immédiat seulement pour archiver une sélection (Devis, Factures) et pour les champs
  et contacts de la fiche client : un refus du serveur remet la valeur ou les lignes d'origine.
  Tout ce qui touche un numéro, un montant, un statut ou crée un document attend la réponse.
- Pas de confirmation pour les actions réversibles ; `ConfirmDialog` pour les destructions
  définitives (plus aucun `confirm()` / `alert()` natif dans le code réécrit).
- Mouvement : `motion` (`motion/react`) et ressorts @fluid, uniquement sur `transform` et
  `opacity`, racine sous `MotionConfig reducedMotion="user"`.

### Hors connexion

Hors connexion = le navigateur se dit hors ligne, ou la dernière requête n'a pas atteint le
serveur, jusqu'à la prochaine réponse (même en erreur). Consultation seule : toute écriture est
refusée aussitôt, jamais mise en attente ; `Page` affiche en tête « Hors connexion :
consultation seule. Les modifications redeviennent possibles au retour du réseau. » et
désactive ses actions et sa barre d'actions, `DataList` ses actions de sélection,
`DocumentFooter` ses boutons, la fiche client ses champs et contacts. La barre du haut affiche
« Hors connexion - données du JJ/MM/AAAA à HH:MM » (date de la donnée principale de l'écran). Un
écran sans donnée affiche « Pas de connexion. Cet écran n'a pas été gardé sur cet appareil. »
avec « Réessayer ». Au retour du réseau (événement du navigateur, ou relance des lectures
actives toutes les 10 s tant que le navigateur se dit en ligne et que le serveur n'a pas
répondu), les écrans se mettent à jour et les actions redeviennent possibles. Limite connue :
les écrans du lot 2 (Suivi, Contrats, Catalogue, Import IA, Réglages) ne désactivent que leur
pied et les actions du bloc `Page`.

### Données gardées sur l'appareil

Référence : `docs/usine/fluidite/spec.md`, B2.

- Réglage par appareil (navigateur) et par utilisateur, dans le menu du profil (pied de la barre
  latérale) : « Données sur cet appareil » > « Désactivé », « 1 jour », « 7 jours (conseillé) »,
  « 30 jours » (l'actif coché), puis « Effacer les données de cet appareil ». Désactivé pour un
  utilisateur qui ne l'a jamais choisi sur l'appareil. Le réglage reste après une déconnexion.
- Activé : après actualisation ou réouverture, ce qui a été vu s'affiche aussitôt (même sans
  réseau, avec la mention de date de la barre du haut), puis se met à jour auprès du serveur ; la
  copie ne remplace jamais une donnée déjà en mémoire de l'onglet. Affichée seulement pour le
  même utilisateur, avec une session ouverte, dans la société active. Un devis ou une facture
  affiché depuis la copie reste en lecture jusqu'à sa relecture auprès du serveur.
- Durée comptée depuis la dernière réponse réussie du serveur pour cet utilisateur ; vérifiée à
  l'ouverture, au retour sur l'onglet et à chaque écriture. Échue : les copies de cet
  utilisateur (toutes ses sociétés) sont effacées.
- Effacement de toutes les copies de l'appareil : à la déconnexion (mémoire de l'onglet vidée
  aussi), au passage sur « Désactivé », par « Effacer » (confirmation « Effacer les données de
  cet appareil ? Elles seront rechargées depuis le serveur. », « Annuler » / « Effacer » ; le
  réglage ne change pas). Après « Effacer », une échéance ou « Désactivé » (puis réactivation dans
  le même onglet), seules les données relues ensuite du serveur sont gardées. Une session expirée (401) n'efface rien.
- Gardé, par (utilisateur, société) : listes, détails (200 au plus, les plus récents) et
  compteurs des Devis, Factures et avoirs, Clients, tableau de bord ; taux de TVA, unités,
  colonnes, types de devis, régime de TVA, profils de facturation, modes de règlement (libellés
  seuls) ; liste des sociétés et modules
  actifs. Jamais : jeton au-delà de l'existant, clés, configuration IA, stockage, Réglages,
  coordonnées bancaires (`bank_details`, tout champ `bank_account*`, tout champ dont le nom
  contient `iban`, `bic`, `token`, `secret`, `password`, `api_key`), comptes bancaires, PDF et
  fichiers, Suivi, Contrats, Catalogue, Import IA, requêtes en erreur ou en cours.
- Un onglet n'écrit que tant que son jeton est celui du stockage du navigateur (déconnexion,
  session expirée ou nouvelle connexion dans un autre onglet : il cesse d'écrire, sans message).
- Données non chiffrées : sur un appareil déverrouillé, elles se lisent jusqu'à l'échéance ; seuls
  le verrouillage, la déconnexion ou « Effacer » protègent. Quota du navigateur dépassé (environ
  5 Mo) : rien n'est gardé pour la paire concernée.

### Raccourcis clavier
En place : `[` replie la barre latérale, `Esc` ferme la couche ou l'overlay le plus haut, et sur
un écran d'objet du lot 1 fait Retour (hors champ de saisie, sans couche ouverte), `Entrée`
ouvre la ligne focalisée d'une liste ou suit un lien.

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
- Écrans d'objet du lot 1 sur toute la largeur, « Retour » en haut (seul moyen de revenir dans
  l'application installée sur iPhone ou iPad), barre d'actions en bas ; overlays du lot 2 plein
  écran ; pied d'actions sur plusieurs rangées si besoin.
- Pas de fonctionnalité cachée sur mobile : parité complète avec le desktop.

### États vides
Jamais une page vide. `EmptyState` : icône, message humain, action primaire quand elle existe.

---

## Règles à ne pas enfreindre

- ✗ Valeur en dur dans une page ou un bloc : pas de hex, pas de `gray-*`, pas d'`orange-*`, pas de `text-[..]`
- ✗ Bibliothèque de schéma de formulaire côté front (règles de saisie dans `src/lib/`, voir « Validation des saisies »)
- ✗ Tiret cadratin ou demi-cadratin, y compris comme valeur absente
- ✗ Modifier `src/components/ui/`
- ✗ Une autre bibliothèque d'icônes que `lucide-react`
- ✗ Menus déroulants à plus de 2 niveaux
- ✗ Icônes sans label sur les actions importantes
- ✗ Formulaires avec plus de 10 champs visibles simultanément
- ✗ Ouvrir un objet dans une fenêtre ou empiler deux couches, sur tout écran passé à la règle « Navigation et écrans d'objet » (lot 1, puis lot 2)
- ✓ Un seul exemplaire de chaque chose : ce qui manque s'ajoute au kit, jamais dans la page
- ✓ Données via les hooks TanStack Query de `src/hooks/` (pas de fetch direct, pas de `useEffect` de chargement)
- ✓ Logique pure dans `src/lib/`, testée par vitest
- ✓ Animations : ressorts @fluid, `transform` / `opacity` seulement, réduction des animations respectée
- ✓ Contraste WCAG AA minimum (4.5:1 sur texte normal), en clair et en sombre
