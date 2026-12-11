# Refonte UI étape 7 : clôture
Statut : livrée (environnement de test `beta`, déployée sur https://kerpta.fr le 2026-12-11,
service frontend seul ; rien sur `main`)

**État au 2026-12-11** : T1 à T10 écrites et acceptées par le relecteur (commits `1375374` à
`f7c47aa`), puis six corrections issues de la vérification à l'écran, chacune relue et acceptée
avec contrôles GitHub verts (`c8cc99d`, `0bd1e55`, `7224c9c`, `e906115`, `e7178d6`, `2f549d9`).
Les commits `2748cee` à `bb622bc`, intercalés sur `beta`, appartiennent à deux autres sujets
(intégration continue, recherche d'organisations) et ne font pas partie de l'étape.
Q1 levée : Emmanuel a écrit lui-même le marqueur `AUTORISATION-HORS-PERIMETRE: /opt/kerpta sur
kerpta.fr (git pull origin beta, docker compose build et up du service frontend)`. L'exploitant a
de nouveau refusé (il ne peut pas vérifier un marqueur qui lui arrive par un agent) ;
l'orchestrateur, qui a reçu le marqueur dans sa propre demande, a fait le déploiement, frontend
seul, après `usine.py verif` et revue acceptée sur chaque contenu. Quatre déploiements : `bb622bc`,
`7224c9c`, `e906115`, puis `2f549d9` (en ligne). Build Docker du frontend vert à chaque fois
(vitest 25 fichiers, 305 tests ; `tsc -b && vite build`). `api` et `worker` jamais reconstruits
ni redémarrés. Preuves à l'écran : `.captures/step7/` (hors git), mesurées par l'orchestrateur
avec Playwright sur https://kerpta.fr sans session (`apres/rapport.json`,
`apres/mesures_ciblees*.json`, captures). Dans `mesures_ciblees.json`, les clés en échec
(`F2_contours` relevé transparent, `D3_D4`, `D5`, `D6`) sont des essais du premier script,
remplacés par `mesures_ciblees_b.json`, qui fait foi pour ces clés. Les critères prouvés sont cochés avec leur preuve ; ceux
qui ne le sont qu'en partie, ou qui demandent une session réelle, restent `[ ]` avec leur raison.

**Avancé sans validation préalable, à la demande d'Emmanuel du 2026-12-11 (« Fini tout on fera
les tests après !! »).** Les décisions marquées « déléguée » ont été tranchées par l'orchestrateur
au nom d'Emmanuel ; celles marquées « analyste » sont prises par l'analyste, réversibles, et
listées en fin de spec. Livraison sur l'environnement de test (`beta`) uniquement, rien sur `main`.

Feuille de route : `docs/Agent/19 - Refonte UI.md` (étape 7). Annexe :
`docs/usine/refonte-ui-etape7/inventaire-saisies.md` (inventaire des saisies, point 4).

## Besoin
Emmanuel, propriétaire, veut une interface finie avant de faire ses essais : la refonte a été
faite écran par écran (étapes 0 à 6), il reste des morceaux de l'ancienne interface, des écarts de
cohérence relevés en route et des vérifications jamais faites. Règle d'or : un seul exemplaire de
chaque chose, le moins de styles différents possible d'une page et d'un titre à l'autre.

## Comportement attendu

Rien de nouveau pour l'utilisateur, sauf les corrections ci-dessous. Chemins relatifs à
`frontend/src/`.

### A. Plus rien de l'ancienne interface (point 1)
Relevé de l'analyste le 2026-12-11 par recherche d'import dans `src/` (l'architecte confirme
avant suppression) :

| Élément | Constat | Cible |
|---|---|---|
| `lib/formStyles.ts` | importé nulle part | supprimé |
| `lib/formatting.ts` (`fmtCurrency`, `fmtPrice`, `fmtCurrencyRounded`) | importé nulle part | supprimé |
| `components/ui/data-table.tsx`, `card.tsx`, `banner.tsx`, `input-group.tsx` | composants @fluid importés par aucun fichier hors `components/ui/` | supprimés (décision analyste) |
| `components/ui/badge.tsx`, `context-menu.tsx`, `command-menu.tsx` | importés seulement par `data-table.tsx` | supprimés avec lui |
| `index.css` : blocs `.reveal-*` (et leurs `@keyframes reveal-*`) et `.typeset` | utilisés seulement par `data-table.tsx` ou par rien | supprimés |
| `src/test/setup.ts` | fichier vide, seulement cité par `vite.config.ts` | supprimé avec sa ligne de configuration, ou gardé si l'architecte en montre l'usage |
| `components/app/documents/LegacyPanels.tsx` (`useLegacyPanels`) | nom hérité de `LegacyLayer` (supprimé à l'étape 5) ; n'héberge plus d'ancien panneau | renommé sans « Legacy » (décision analyste) |
| Dépendances `zod`, `react-hook-form`, `@hookform/resolvers`, `react-day-picker`, `date-fns` | importées nulle part dans `src/` (seulement citées dans `manualChunks` de `vite.config.ts`) | retirées de `package.json`, du verrou et de `vite.config.ts` |
| Dépendances de développement `@testing-library/react`, `@testing-library/jest-dom` | importées nulle part | retirées |
| Dépendances `@tanstack/react-table`, `@base-ui/react` | importées seulement par `data-table.tsx` et `input-group.tsx` | retirées avec eux |

Restent (vérifié) : `@daypicker/react` (calendrier), `class-variance-authority`, `motion`, les
paquets Radix importés, `sonner`, `tailwind-merge`, `clsx`, `zustand`, `lucide-react`,
`tw-animate-css` (`index.css`), `rollup-plugin-visualizer` (`vite.config.ts`), `jsdom`
(environnement vitest). Aucune dépendance ajoutée.

`/kit` et ses aperçus restent accessibles à leur adresse ; aucun menu, lien ni page ne pointe vers
`/kit` (déjà vrai le 2026-12-11 : seuls `router.tsx` et `pages/kit/preview.ts` citent ce chemin).

### B. Écarts de cohérence de l'étape 6 (point 2)
1. **Un seul style de titre de page.** Le titre des écrans d'entrée (connexion, retour de
   connexion, invitation) a la même taille, graisse et hauteur de ligne que le titre du bloc
   `Page` (mesuré le 2026-12-11 : 16 px graisse 550 contre 28 px graisse 700 ; l'écran de retour
   de connexion n'a aucun `h1`, il en reçoit un). La mise en page centrée des écrans d'entrée ne
   change pas.
2. **Focus visible dans la barre latérale** : le sélecteur d'organisation et chaque entrée de la
   barre latérale montrent un contour de focus quand on les atteint au clavier, dessiné par
   l'élément lui-même ou par un calque qui le suit. Mesuré le 2026-12-11 (`outline-style: none`
   partout) : « Kerpta, accueil » a une ombre de 2 px orange, les groupes (Ventes, Achats, RH,
   Comptabilité, Configuration...) une ombre de 1 px ; le sélecteur d'organisation et les
   entrées simples (Tableau de bord, Clients, Fournisseurs, Salariés, Journal, Ma structure)
   n'ont aucun contour ni ombre sur l'élément focalisé.
3. **Noms accessibles en français dans la coque** : « Switch workspace », « Workspace »,
   « User », « Open user menu » (bloc `components/sidebar-app/`) deviennent français (par exemple
   « Changer d'organisation », « Organisation », « Utilisateur », « Ouvrir le menu du compte »).
   Les noms anglais portés par `components/ui/` (« Close », « Clear », « Open », « Toggle
   Sidebar », « Resize or collapse sidebar », « Peek sidebar », « Sidebar », « Presets »,
   « Remove … ») sont remplacés quand le composant l'accepte par une propriété ; sinon ils sont
   listés dans les écarts de la clôture (le dossier `components/ui/` ne se modifie pas).
4. **Option vide d'une liste déroulante** : une seule constante, définie une fois (aujourd'hui
   `'__none__'` recopiée dans 9 fichiers).
5. **Régimes de TVA** : une seule liste de libellés, utilisée par l'onboarding et par Ma
   structure : « Franchise en base de TVA », « Trimestriel », « Mensuel », « Annuel » (décision
   analyste : terme juridique « franchise en base » ; « non assujetti » est retiré car une
   entreprise en franchise reste assujettie).
6. **Largeur de page** : une seule définition ; la barre du haut de la vitrine la reprend au lieu
   de recopier `max-w-6xl`.
7. **`Section`** affiche sa description même sans titre ni actions.
8. **« Créer ma structure »** ne peut envoyer qu'une création : le bouton reste inactif de
   l'envoi jusqu'à l'arrivée sur le tableau de bord, rechargement des organisations compris.
9. **Invitation acceptée** : « Vous avez rejoint {organisation} » s'affiche dès la réponse du
   serveur ; l'arrivée sur le tableau de bord (organisation rejointe active) a lieu 2 s après ce
   message, ou dès que la liste des organisations est rechargée si c'est plus long.
10. **Session expirée sur une invitation** : sur `/invite/{jeton conforme}` avec un jeton de
    session refusé par le serveur (401), le jeton d'invitation est mis de côté avant le renvoi
    vers `/login`, et l'invitation est reprise après la reconnexion (même règle que sans session).
11. **Changement rapide d'organisation** : les modules affichés (barre latérale, tableau de bord)
    sont toujours ceux de l'organisation active, même si les réponses du serveur arrivent dans le
    désordre.
12. **Aperçu, Échap** : après Échap sur une fenêtre ouverte depuis le tableau de bord de
    l'aperçu, la barre latérale garde sa largeur. Non reproduit le 2026-12-11 (256 px avant et
    après Échap) : rien à corriger tant qu'une mesure ne le montre pas ; le critère B12 reste une
    mesure de non-régression.
13. **Lien « Documentation » de la vitrine** : retiré du pied de page (décision analyste : il
    mène au wiki GitHub, probablement vide, et le lien GitHub voisin mène déjà au dépôt et à son
    README). Restent GitHub, « Signaler un bug », Trustpilot.

### C. Valeur absente (point 3, décision déléguée)
- **Fiches, descriptions, champs en lecture** (`DescriptionList`, ligne en lecture de Ma
  structure, détail d'un import...) : « Non renseigné » (décision analyste : majuscule, comme
  l'option « Non renseigné » des listes de Ma structure ; forme unique, sans accord).
- **Colonnes de liste et cartes mobiles** (`DataList`, tableaux de lignes, montants, dates,
  badges de confiance de l'import) : cellule vide ; dans une carte mobile, une valeur absente
  n'affiche ni texte ni séparateur « · » orphelin.
- **Phrases et noms accessibles** : la valeur absente est omise et la phrase s'adapte (par
  exemple « Télécharger le PDF de la facture » pour une facture sans numéro ; « L2 » pour une
  ligne de devis sans description dans le rapprochement d'import).
- Plus aucun tiret cadratin « — » ni demi-cadratin « – » (ni leurs échappements `—`,
  `–`, `&mdash;`, `&ndash;`) dans le frontend, données fictives, commentaires, en-têtes de
  licence, `index.html` (titre de l'onglet, description, `og:title`) et `public/manifest.json`
  compris. Seules exceptions : les fichiers installés depuis les registres (liste en tête des
  critères d'acceptation), qui ne se modifient pas ; aucun de leurs tirets n'est affiché (commentaires,
  et séparateurs acceptés à la saisie d'une plage de dates).

### D. Règle de validation des saisies (point 4, décision déléguée, adaptée par l'analyste)
Inventaire écran par écran : `inventaire-saisies.md`. Constat : le frontend n'utilise plus de
bibliothèque de schéma, mais tout n'est pas contrôlé par des fonctions de `src/lib/` (les champs
obligatoires sont contrôlés dans les composants) et 13 saisies ne sont contrôlées nulle part.

Règle retenue, qui remplace « Zod (frontend) pour toute entrée utilisateur » dans `CLAUDE.md` :
> Le serveur (Pydantic) reste la référence de validation. Côté frontend, aucune bibliothèque de
> schéma : toute règle de format ou de borne (email, SIREN, dates, pourcentages, taux...) est une
> fonction pure de `src/lib/`, testée par vitest, qui rend le message affiché sous le champ ; un
> champ obligatoire vide désactive l'action d'envoi.

Saisies contrôlées nulle part, corrigées dans cette étape (contrôle frontend seulement, le
backend n'est pas touché) ; une valeur refusée n'est ni enregistrée ni envoyée, et le message
s'affiche sous le champ :

| Id | Saisie | Règle | Message |
|---|---|---|---|
| Z1 | Remise % d'une ligne (devis, factures, suivi ; l'import n'a pas de saisie de remise de ligne) | 0 à 100 | « La remise doit être comprise entre 0 et 100 % » |
| Z2 | Remise globale | pourcentage 0 à 100 ; montant fixe positif ou nul | même message ; « Le montant de la remise ne peut pas être négatif » |
| Z3 | Taux de TVA (Réglages, Vente) | nombre de 0 à 20, au plus 2 décimales, pas deux fois le même | « Le taux doit être un nombre entre 0 et 20 » ; « Ce taux existe déjà » |
| Z4 | Date d'expiration d'un devis | vide ou égale ou postérieure à la date d'émission | « La date d'expiration ne peut pas précéder la date d'émission » |
| Z5 | Date d'échéance d'une facture et d'un import | vide ou égale ou postérieure à la date d'émission | « La date d'échéance ne peut pas précéder la date d'émission » |
| Z6, Z8 | Email de l'organisation (Ma structure), email d'un client (création, fiche) | vide ou au format adresse email (même règle que l'onboarding, une seule fonction) | « Email invalide » |
| Z7 | Site web de l'organisation | vide ou adresse `http://` ou `https://` avec un nom de domaine | « Adresse web invalide (https://...) » |
| Z9 | Pénalités de retard, taux d'escompte (profil de facturation) | vide ou positif ou nul | « Le taux ne peut pas être négatif » |
| Z10 | Capital social | vide ou positif ou nul | « Le capital ne peut pas être négatif » |

Signalés et renvoyés (au tableau) : Z11 email d'un contact client (n'apparaît sur aucun document
généré), Z12 associés (parts, détention, ordre des dates ; aucun PV n'est généré depuis
l'interface), Z13 clé de type de devis inutilisable (défaut backend).

### E. Type « attachement » des devis (point 5, décision déléguée)
- La liste « Type de document » d'un devis en création ou en modification ne propose plus
  « Attachement », même si l'organisation l'a dans ses types (`/billing/quote-document-types`,
  défaut du serveur), et la liste de repli du frontend ne le contient plus.
- Le filtre « Type » de la liste des devis ne propose plus « Attachement ».
- Un devis existant de type `attachement` reste lisible : sa liste « Type de document » montre
  « Attachement » (seule exception), la colonne Type de la liste l'affiche.
- Réglages > Documents (liste des types de devis et de leurs colonnes) : inchangé (décision
  analyste, voir Hors périmètre). Backend inchangé.

### F. Vérification d'ensemble (point 7)
Sur les 19 aperçus (`/kit?ecran=` `devis`, `factures`, `suivi`, `contrats`, `clients`,
`catalogue`, `imports`, `reglages-structure`, `reglages-documents`, `reglages-vente`,
`reglages-stockage`, `reglages-modules`, `reglages-cles-api`, `reglages-ia`, `connexion`,
`retour-connexion`, `invitation`, `onboarding`, `tableau-de-bord`), sur la vitrine `/` et sur
`/kit` : clavier complet, contrastes, 390 px par un viewport émulé, clair et sombre, détecteur
`impeccable`, zéro valeur en dur. Détail dans les critères.

### G. Specs et tableau (points 8 et 9)
Les specs de référence décrivent l'état final (liste plus bas). Le tableau de l'usine reçoit en
« À faire » les défauts backend connus qui n'y sont pas (section « Défauts backend à porter au
tableau »). Aucun défaut backend n'est corrigé.

## Critères d'acceptation

Preuves admises (même règle qu'à l'étape 6) : tests vitest du build Docker, mesures et captures
Playwright de l'orchestrateur sur https://kerpta.fr sans session, recherche par motif dans le
code pour les critères qui portent sur le code lui-même, compte rendu de l'exploitant. La lecture
du code n'est jamais la preuve d'un comportement. Un critère qui demande une vraie session reste
`[ ]` avec la mention « non vérifié connecté ».

**Tests vitest** : ils tournent chez GitHub à chaque envoi (workflow `Verification`, job
`frontend` : `tsc --noEmit`, `npm run test`, `npm run build`), et de nouveau dans le build Docker
du frontend au déploiement (`frontend/Dockerfile` : `RUN npm run test` avant `RUN npm run build`).
Preuve = le journal d'une exécution GitHub sur un SHA qui contient le code (nombre de fichiers et
de tests passés), ou le journal du build Docker rapporté par l'exploitant.

**Fichiers des registres** (exclus des recherches de valeurs en dur et de tirets) :
`components/ui/`, `components/sidebar-app/` (sauf ses noms accessibles, critère B3),
`hooks/use-fluid-hover.ts`, `use-keyboard-nav-gate.ts`, `use-merge-split.tsx`,
`use-touch-primary.tsx`, `lib/elevated.tsx`, `font-weight.ts`, `icon-context.tsx`,
`key-cap.tsx`, `omit.ts`, `popup.ts`, `shape-context.tsx`, `sidebar-menu-grid.ts`,
`size-context.tsx`, `springs.ts`, `surface-classes.ts`, `surface-context.tsx`, `type-scale.ts`,
et le bloc @fluid généré de `index.css`. L'architecte corrige cette liste s'il
établit qu'un de ces fichiers a été écrit pour Kerpta.

### A. Ancienne interface (point 1)
- [x] A1. `lib/formStyles.ts` et `lib/formatting.ts` n'existent plus ; `grep -rn "formStyles\|formatting'" frontend/src` ne renvoie rien. Preuve : `.captures/step7/statique/recherches.txt` (orchestrateur, 2026-12-11, recherche vide).
- [x] A2. Chaque fichier de `frontend/src` hors `main.tsx`, `router.tsx`, `index.css`, `vite-env.d.ts`, des tests et des fichiers d'entrée des pages est importé par au moins un autre fichier (liste des fichiers orphelins vide, produite par l'architecte ou le relecteur et jointe à la preuve). Preuve : `.captures/scripts/orphans_step7.py` (orchestrateur, 2026-12-11) ne liste que `main.tsx` et `vite-env.d.ts`.
- [x] A3. `package.json` ne contient plus `zod`, `react-hook-form`, `@hookform/resolvers`, `react-day-picker`, `date-fns`, `@testing-library/react`, `@testing-library/jest-dom`, `@tanstack/react-table`, `@base-ui/react` (sauf ceux que l'architecte montre importés) ; aucune dépendance ajoutée ; `package-lock.json` régénéré en cohérence ; `vite.config.ts` ne cite plus de paquet retiré. Preuve : `recherches.txt` (0 occurrence des 9 paquets dans `package.json` et `vite.config.ts`) ; lecture de l'analyste le 2026-12-11 : aucun des 7 paquets non hissés n'a d'entrée `node_modules/...` dans le verrou, `react-day-picker` et `date-fns` n'y figurent que comme dépendances de `@daypicker/react`. Cohérence du verrou éprouvée : `npm ci` (qui refuse un verrou incohérent avec `package.json`) puis `npm run build` passés chez GitHub sur `c7d2e6a` (exécution 48749575077).
- [x] A4. Chaque dépendance d'exécution restante de `package.json` est importée dans `src/`, `index.css` ou `vite.config.ts` ; chaque dépendance de développement restante est importée, ou citée par un fichier de configuration (`vite.config.ts`, `tsconfig*.json`...) ou par un script de `package.json` (recherche jointe à la preuve). Les outils de développement (TypeScript, `@types/*`, Vite, Vitest, ESLint...) ne sont jamais importés : seul compte qu'une config ou un script s'en serve. Constat à porter au tableau à la clôture : `npm run lint` est inutilisable (ESLint 9 sans fichier `eslint.config.*`), `eslint` et `@typescript-eslint/*` ne servent donc à rien aujourd'hui ; non retirés dans cette étape. Preuve : recherche du développeur et du relecteur de T1 (`1375374`, accepté) ; constat ESLint porté au tableau.
- [x] A5. `index.css` ne contient plus de classe utilisée par aucun fichier (`.reveal-*`, `.typeset` et leurs `@keyframes`). Preuve : `recherches.txt` (recherche vide).
- [x] A6. Aucun identifiant ni nom de fichier de `frontend/src` hors fichiers des registres ne contient `Legacy` ou `legacy` (par exemple `legacySizeAliases` de `components/ui/button.tsx` reste). Preuve : `recherches.txt` (vide hors registres).
- [x] A7. `/kit` et les 19 aperçus répondent 200 ; aucun lien vers `/kit` dans la coque, la vitrine ni les écrans d'entrée (recherche par motif : `/kit` n'apparaît que dans `router.tsx` et `pages/kit/`). Preuve : `recherches.txt` (`/kit` seulement dans `router.tsx`, `pages/KitPage*.tsx`, `pages/kit/` et des commentaires, aucun lien de menu) ; `apres/h2_curl.txt` (`/kit` et les 19 aperçus en 200 sur `2f549d9`).

### B. Cohérence (point 2)
- [x] B1. Le titre de la connexion, du retour de connexion et de l'invitation a la même taille de police, graisse et hauteur de ligne calculées que le titre de l'aperçu `tableau-de-bord` (mesure Playwright `getComputedStyle` sur les `h1`, desktop et 390 px) ; chacun des trois aperçus `connexion`, `retour-connexion`, `invitation` a exactement un `h1` (`retour-connexion` n'en a aucun le 2026-12-11). Le code ne contient qu'une définition de style de `h1` (recherche `<h1`). Preuve : `recherches.txt` (un seul `<h1`, `PageTitle` de `components/blocks/Page.tsx`) ; `apres/rapport.json`, clé `h1` : connexion, retour-connexion, invitation, tableau-de-bord (et devis, vitrine) à 1440 et 390 px en 28 px, hauteur de ligne 34 px, `font-variation-settings` « opsz 25, wght 700 », un seul `h1` par écran. Mesure « avant » : `.captures/step7/avant/`.
- [ ] B2. Au clavier dans la coque (aperçu `tableau-de-bord`), le sélecteur d'organisation et chaque entrée de la barre latérale atteints par Tab ont un contour de focus visible : `outline` ou `box-shadow` non nul sur l'élément focalisé, ou calque de focus visible qui recouvre l'élément focalisé (position et taille du calque mesurées, capture). Les entrées sans contour au relevé du 2026-12-11 (sélecteur d'organisation, Tableau de bord, Clients, Fournisseurs, Salariés, Journal, Ma structure) figurent nommément dans la mesure. **En partie** : le relevé Tab de F1 nomme les entrées de la barre, le sélecteur d'organisation et le menu du compte comme sans contour sur l'élément lui-même ; leur contour est dessiné par le calque @fluid, constaté visible sur capture en clair et en sombre pour « Changer d'organisation », « Tableau de bord », « Ventes » et « Ouvrir le menu du compte » (`apres/focus_{light,dark}_tableau-de-bord_*.png` ; avant : `avant/focus_barre_pas*.png`). Non fait : position et taille du calque mesurées ; capture nommée de Clients, Fournisseurs, Salariés, Journal et Ma structure. Cause trouvée en T4 (voir Écarts) : lignes des groupes repliés atteignables par Tab ; corrigée par `inert`.
- [x] B3. Aucun nom accessible anglais dans la coque, hors liste explicite des noms portés par `components/ui/` qui n'acceptent pas de propriété (relevé de l'arbre d'accessibilité Playwright de l'aperçu `tableau-de-bord`, desktop et 390 px, barre latérale ouverte, menu du compte et sélecteur ouverts). Preuve : `apres/mesures_ciblees.json`, clé `B3` : seuls noms anglais restants « Resize or collapse sidebar » (rail) et le titre masqué « Sidebar », portés par `components/ui/` et listés dans les écarts ; « Changer d'organisation » et « Ouvrir le menu du compte » en français.
- [x] B4. `'__none__'` (ou la constante qui le remplace) n'est défini qu'une fois dans `frontend/src` (recherche par motif). Preuve : `recherches.txt` (une occurrence, `NO_VALUE` de `components/blocks/controls.tsx`).
- [x] B5. Une seule liste de régimes de TVA dans `src/lib/` ; l'onboarding (aperçu `onboarding`, étape créer) et Ma structure (aperçu `reglages-structure`) affichent les mêmes quatre libellés, « Franchise en base de TVA » compris. Preuve : `VAT_REGIMES` de `lib/organization.ts` seule liste, importée par `CreateStep`, libellés figés par `organization.test.ts` (passé) ; `apres/mesures_ciblees.json`, clé `B5` : l'onboarding et Ma structure proposent « Franchise en base de TVA », « Trimestriel », « Mensuel », « Annuel » (plus l'option vide de chaque liste : « Sélectionner » à l'onboarding, « Non renseigné » dans Ma structure).
- [x] B6. `max-w-6xl` (ou la largeur qui le remplace) n'est écrit qu'à un endroit de `frontend/src` (recherche) ; la barre du haut de la vitrine et le contenu de la page ont le même bord gauche à 1440 px (mesure). Preuve : `recherches.txt` (`max-w-6xl` une fois, `PAGE_MAX_WIDTH` de `tokens.ts`) ; `apres/rapport.json` : bord gauche du `h1` de la vitrine à 168 px, égal au bord du contenu de l'en-tête (la mesure « avant » de 144 px était celle de la boîte de l'en-tête, dont le contenu commence à 168 px).
- [x] B7. Une `Section` avec une description et sans titre ni actions affiche la description (démonstration sur `/kit`, capture). Preuve : `apres/b7_section_description.png` ; `mesures_ciblees.json`, clé `B7` (« Section sans titre ni actions : sa description s'affiche seule. »).
- [x] B8. Dans l'aperçu `onboarding` (créer), un double clic rapide sur « Créer ma structure » ne déclenche qu'une création (compteur de l'adaptateur factice ou message de l'aperçu) et le bouton reste inactif jusqu'à la fin. Preuve : un seul toast « Structure créée (simulation) » après un double clic, bouton en chargement (`apres/b8_double_clic.png`). Création réelle : non vérifiée connecté.
- [x] B9. Règle du délai d'acceptation (2 s après le message, ou à la fin du rechargement des organisations si plus long) couverte par un test vitest ou par l'aperçu `invitation&etat=acceptee` mesuré ; parcours réel non vérifié connecté (aucune route ne crée d'invitation). Preuve : test `atLeast` de `lib/session.test.ts`, passé chez GitHub sur `c7d2e6a` (exécution 48749575077, vitest 300/300). Parcours réel : non vérifié connecté.
- [x] B10. Sans vraie session : avec `supabase_access_token=jeton-faux` dans le stockage local, ouvrir `https://kerpta.fr/invite/jeton-fictif_0123456789AB` mène à `/login` et `sessionStorage.pending_invite_token` vaut `jeton-fictif_0123456789AB` (mesure Playwright). Preuve : `apres/rapport.json` (arrivée sur `/login`, `pending_invite_token` = `jeton-fictif_0123456789AB`). Reprise après reconnexion : non vérifiée connecté.
- [x] B11. Test vitest : deux chargements de modules lancés pour A puis B, la réponse de A arrivant en dernier ; l'état final est celui de B. Preuve : `stores/moduleStore.test.ts`, passé chez GitHub sur `c7d2e6a` (exécution 48749575077, vitest 300/300).
- [x] B12. Aperçu `tableau-de-bord` : largeur de la barre latérale mesurée avant ouverture d'une fenêtre et après Échap identique (mesure Playwright, desktop). Preuve : `apres/rapport.json` (256 px avant et après Échap ; avant livraison : `avant/rapport.json`, même valeur).
- [ ] B13. Le pied de la vitrine n'a plus de lien « Documentation » ; chaque lien externe de la vitrine répond 200 ou 30x (`curl` de l'orchestrateur, liste jointe). **En partie** : plus de lien « Documentation » (`mesures_ciblees.json`, clé `B13`, `documentation` = 0) ; liens GitHub (dépôt, « Voir sur GitHub », « Signaler un bug ») en 200. Non prouvé : Trustpilot (`https://fr.trustpilot.com/review/kerpta.fr`) répond 403 à `curl` et au navigateur automatisé (protection anti-robots) ; à vérifier par Emmanuel dans son navigateur.

### C. Valeur absente (point 3)
- [x] C1. Aucun « — » ni « – » ni échappement `—`, `–`, `&mdash;`, `&ndash;` dans `frontend/` hors `node_modules`, `package-lock.json` et fichiers des registres (recherche par motif). Preuve : `recherches.txt` (recherche de T6, vide).
- [x] C2. Sur les 19 aperçus et la vitrine, en desktop et à 390 px, le texte affiché (`document.body.innerText`, fenêtres ouvertes comprises pour au moins un document par aperçu de vente) ne contient ni « — » ni « – » (mesure Playwright). Preuve : `apres/rapport.json` : zéro tiret cadratin ou demi-cadratin dans `innerText` sur les 84 pages mesurées (21 pages, 1440 et 390 px, clair et sombre) et les 14 fenêtres ouvertes (`apres/*_fenetre.png`).
- [ ] C3. Dans une fiche, une valeur absente s'affiche « Non renseigné » (aperçu `imports`, détail d'un import sans référence ; aperçu `reglages-structure`, champ vide en lecture) ; règle couverte par un test vitest si elle passe par une fonction de `src/lib/`. **En partie** : le détail d'un import sans référence affiche « Non renseigné » (`mesures_ciblees.json`, clé `C3`, 2 occurrences). Non observable : Ma structure n'a aucun champ vide en lecture dans les données de l'aperçu. Règle portée par le bloc `DescriptionList` (`NOT_PROVIDED`), pas par `src/lib/` : pas de test vitest attendu.
- [x] C4. Dans une liste, une valeur absente laisse la cellule vide (aperçu `clients` : client sans email ; aperçu `catalogue` : article sans référence) ; en carte mobile à 390 px, pas de « · » en tête, en fin ou doublé. Preuve : `mesures_ciblees.json`, clé `C4` : clients et catalogue à 390 px sans « Non renseigné » ni « · » mal placé. Écart relevé à la clôture hors listes : `LineMapper` laisse un « · » final quand `issue_date` manque (voir Écarts).
- [x] C5. Aucun nom accessible ne contient « Non renseigné », un tiret seul ou un « de » orphelin (relevé de l'arbre d'accessibilité de l'aperçu `factures`). Preuve : `mesures_ciblees.json`, clé `C5` (0 « Non renseigné », 0 tiret seul, 0 « de » orphelin) ; `invoicePdfLabel` testé dans `invoices.test.ts` (passé).

### D. Validation des saisies (point 4)
- [x] D1. `inventaire-saisies.md` est à jour du code livré (saisies Z1 à Z10 passées en code L). Fait à la clôture (analyste, 2026-12-11), d'après le code de `f7c47aa`.
- [x] D2. Chaque règle Z1 à Z10 est une fonction pure de `src/lib/` couverte par des tests vitest qui passent dans le build : cas nominal, bornes (0, 100, 20, même date), une valeur hors borne, vide. Preuve : fonctions de `lib/validation.ts`, tests de `validation.test.ts` (un `describe` par règle Z1 à Z10, vide, bornes et hors borne ; lu par l'analyste), passés chez GitHub sur `c7d2e6a` (exécution 48749575077, vitest 300/300, suivi de `npm run build` vert), puis dans le build Docker du serveur à chaque déploiement (vitest 25 fichiers, 305 tests).
- [x] D3. Aperçu `devis` : une remise de ligne à 150 affiche « La remise doit être comprise entre 0 et 100 % » et le devis ne s'enregistre pas ; à 100, pas de message. Preuve : `mesures_ciblees_b.json`, clé `D3_D4` (150 : message, Enregistrer inactif ; 100 : aucun message, Enregistrer actif) ; `apres/d3_remise_150.png`. Constat porté au tableau : à 150, le total de la ligne affiche provisoirement « -330,00 € » (jamais enregistré), et le message tient sur 5 lignes dans la colonne étroite.
- [ ] D4. Aperçu `devis` : une date d'expiration la veille de la date d'émission affiche le message de Z4 ; aperçu `factures` : même essai sur l'échéance (Z5). Non mesuré à l'écran : les dates sont des sélecteurs @fluid, pas des `input[type=date]`, que la mesure automatique n'a pas su remplir (`nb_dates` = 0). Règles Z4 et Z5 couvertes par `validation.test.ts` (passé au build), ce qui ne prouve pas l'affichage. À vérifier à la main.
- [x] D5. Aperçu `reglages-vente` : taux 25, taux « abc » et taux déjà présent refusés avec leur message ; taux 2,1 accepté. Preuve : `mesures_ciblees_b.json`, clé `D5_D8`, et `mesures_ciblees_c.json` : 25 -> « Le taux doit être un nombre entre 0 et 20 », action inactive ; 20 et 2,1 -> « Ce taux existe déjà » (les deux sont dans les données de l'aperçu) ; « abc » ne peut pas être tapé (champ vide après saisie : refus à la frappe, sans message) ; 8,5 accepté sans message. Écart de mesure : l'acceptation d'un décimal à virgule est prouvée sur 8,5 au lieu de 2,1, déjà présent.
- [ ] D6. Aperçu `reglages-structure` : email « abc » et site « monsite » refusés avec leur message, rien n'est enregistré (indicateur sans « Sauvegardé ») ; capital -1 refusé. **En partie** : email « abc » -> « Email invalide », site « monsite » -> « Adresse web invalide (https://...) », aucun « Sauvegardé » (`mesures_ciblees_b.json`, clé `D6`). Non testable dans l'aperçu : capital -1 (champ synchronisé INPI, en lecture) ; règle Z10 couverte par `validation.test.ts`.
- [ ] D7. Aperçu `clients` : création avec email « abc » refusée avec « Email invalide » ; même règle dans la fiche. **En partie** : création refusée, « Email invalide », « Créer » inactif (`mesures_ciblees.json`, clé `D7`). Non mesuré : la même saisie dans la fiche d'un client existant.
- [x] D8. Aperçu `reglages-vente` : profil avec pénalités à -1 refusé. Preuve : `mesures_ciblees_b.json`, clé `D5_D8` (« Le taux ne peut pas être négatif », Enregistrer inactif).
- [x] D9. Une seule fonction de format d'email dans `src/lib/`, utilisée par l'onboarding, Ma structure et les clients (recherche). Preuve : `recherches.txt` (une seule expression, `lib/validation.ts`) ; `emailError` importé par `lib/onboarding.ts`, `ContactTaxSections.tsx`, `ClientCreateOverlay.tsx`, `ClientOverlay.tsx` (recherche de l'analyste).
- [x] D10. `CLAUDE.md` ne mentionne plus Zod ; la règle de la section D y figure. Fait à la clôture (section Sécurité de `CLAUDE.md`) ; recherche « Zod » dans `CLAUDE.md` vide.

### E. Type attachement (point 5)
- [ ] E1. Aperçu `devis` : « Nouveau devis », la liste « Type de document » ne propose pas « Attachement » ; le filtre Type de la liste non plus (capture). **En partie** : les options de « Type de document » d'un nouveau devis sont Devis et BPU (`apres/rapport.json`). Non relevé : les options du filtre Type de la liste.
- [x] E2. Aperçu `devis` : un devis fictif de type `attachement` (ajouté aux données de l'aperçu) s'ouvre, son type affiche « Attachement », il s'enregistre sans changer de type. Preuve : `mesures_ciblees.json`, clé `E2` : DV-2026-0008 (devis fictif `q8`) s'ouvre, « Type de document » affiche « Attachement », l'enregistrement donne « Devis enregistré ». Limite : la charge utile envoyée n'est pas relue (l'adaptateur factice ne l'expose pas) ; le type enregistré est celui affiché par la liste.
- [x] E3. Règle de filtrage des types couverte par un test vitest (type `attachement` absent des choix, présent seulement si c'est le type du devis ouvert). Preuve : test `quoteTypeOptions` de `quotes.test.ts`, passé chez GitHub sur `c7d2e6a` (exécution 48749575077, vitest 300/300).
- [x] E4. Aucun fichier de `backend/` modifié par l'étape (diff de l'étape). Preuve : `recherches.txt` (diff `94ff193..f7c47aa` : aucun fichier `backend/`). Corrections de la reprise (`c8cc99d` à `2f549d9`) : `frontend/src` et `.impeccable/config.json` seulement, d'après l'orchestrateur et le relecteur ; diff non relu par l'analyste (pas d'accès à `git`).

### F. Vérification d'ensemble (point 7)
Sur les 19 aperçus, la vitrine `/` et `/kit` :
- [ ] F1. Clavier, desktop clair : Tab parcourt toutes les actions visibles dans l'ordre de lecture jusqu'à revenir au début (pas de limite de 12 pas), chaque élément atteint a un contour de focus visible (mesure `outline` / `box-shadow`) ; Entrée déclenche un bouton et un lien, Espace une case à cocher et un interrupteur (au moins un de chaque par aperçu qui en a) ; Échap ferme la fenêtre ouverte la plus haute (au moins une fenêtre par aperçu qui en ouvre). Relevé par aperçu joint à la preuve. **En partie.** Fait : Tab parcouru jusqu'au retour au début sur les 21 pages en desktop clair (plafond jamais atteint) ; tout élément atteint a un contour sur lui-même, sauf les entrées de la barre latérale, le sélecteur d'organisation, le menu du compte, les onglets de filtre (« Tous ») et les listes déroulantes, dont le contour est dessiné par un calque @fluid constaté visible sur capture en clair et en sombre (`apres/focus_{light,dark}_*.png`) ; les champs texte n'avaient qu'un bord gris, corrigé (`c8cc99d`, `0bd1e55`), et la carte sélectionnée de `ChoiceList` masquait le focus, corrigé (`7224c9c`). Entrée sur « Nouveau devis » ouvre la fenêtre ; Entrée sur un lien interne de l'aperçu donne le toast « Lien vers / : indisponible dans l'aperçu » ; Espace coche une case (false -> true) et bascule un interrupteur de `reglages-modules` (true -> false) ; avec deux fenêtres ouvertes (devis puis « Accepter »), Échap ferme la plus haute puis la suivante : compte de fenêtres ouvertes 1 -> 2 -> Échap 1 -> Échap 0 (`mesures_ciblees.json`, clé `F1_touches` ; preuve chiffrée `mesures_ciblees_c.json`, clé `echap`, refaite sur `2f549d9` avec le même résultat ; capture `apres/f1_deux_fenetres.png`, reprise le 2026-12-11 sur `2f549d9` par l'orchestrateur, la première ayant été effacée par un nettoyage). Non fait : Entrée, Espace et Échap essayés sur un échantillon d'aperçus, pas « au moins un de chaque par aperçu qui en a » ; contour des éléments à calque constaté par capture, pas mesuré.
- [x] F2. Contrastes : texte normal au moins 4,5:1, grand texte et contours de focus au moins 3:1, en clair et en sombre, mesurés par un outil automatique nommé dans la preuve ; aucun écart non expliqué. Preuve : axe-core 4.10.2, règle `color-contrast`, sur les 21 pages en clair et en sombre ; deux écarts, expliqués : « PTA » orange du logo (#ff9900 sur #fafafa, logotype, faux positif nommé) et description d'un interrupteur désactivé de `reglages-ia` (#b5b5b5 sur blanc, composant inactif, exempté par WCAG 1.4.3). Contours de focus (`mesures_ciblees_b.json`, clé `F2_contours`) : token `ring` rgb(216,111,0) en clair, 3,25:1 sur le fond, 3,39:1 sur carte et barre ; rgb(255,153,0) en sombre, 9,25:1 et 8,37:1.
- [x] F3. 390 px par viewport émulé (Playwright `viewport`, pas `--window-size`) : aucun défilement horizontal de la page (hors intérieur d'un bloc de commandes), toutes les actions atteignables ; les captures mobiles des étapes 2 à 6 sont refaites ainsi. Preuve : `apres/rapport.json` : `innerWidth` = 390 sur les 42 captures mobiles, `scrollWidth - innerWidth` = 0 partout, fenêtres ouvertes comprises ; captures `apres/*_390_{light,dark}.png`. « Toutes les actions atteignables » est déduit de l'absence de débordement et des captures, pas d'un parcours au clavier à 390 px.
- [x] F4. Clair et sombre : classe `.dark` présente sur les captures sombres et absente sur les claires ; aucun fond clair en sombre ni fond sombre en clair (captures). Preuve : `apres/rapport.json` : `.dark` présent exactement sur les 42 captures sombres ; fond de `body` rgb(10,10,10) en sombre, rgb(250,250,250) en clair.
- [x] F5. Détecteur `impeccable` réellement lancé sur les sources et sur le rendu ; commande et sortie jointes ; rien de signalé hors faux positifs connus nommés (« PTA » orange du logo, police Inter). Preuve. Sources (`impeccable detect --json frontend/src`) : le passage d'origine, `statique/impeccable-sources.json`, donne un seul constat « side-tab » à `index.css:518` (`border-right-width: 5px` de `::-webkit-scrollbar-thumb:vertical`, bordure transparente qui sert de marge à la poignée de défilement), faux positif nommé, ignoré dans `.impeccable/config.json` (`e7178d6` ; l'ignorance couvre tout `index.css` pour cette règle, voir Écarts) ; `apres/impeccable-sources.json` vaut `[]`, produit après cette ignorance. Rendu (42 passes, 21 pages à 1440 et 390 px, `apres/impeccable-rendu.txt`) : la première passe a relevé 23 mots seuls en dernière ligne, un `h1` de connexion déséquilibré et une ligne de 177 puis 88 caractères (ces constats ne sont pas conservés en fichier ; ils ne sont décrits que dans les notes de livraison de `e906115` et `2f549d9`), corrigés (`e906115` : `text-wrap: pretty` sur les paragraphes et `balance` sur les titres en couche de base ; `2f549d9` : description de `Section` bornée à `max-w-md`) ; la passe finale ne garde que trois faux positifs nommés : le logo (« PTA »), l'interrupteur inactif de `reglages-ia` (contraste d'un composant désactivé) et « nested-cards » sur `reglages-documents` à 390 px, qui est l'aperçu du pied de page PDF (`FooterPreview.tsx`, figure « Aperçu » qui imite une feuille).
- [x] F6. Zéro valeur en dur hors fichiers des registres, `index.css` (définition du thème), `lib/documentSettings.ts` et son test (valeurs par défaut des PDF) et `pages/kit/previewSettings.ts` (personnalisation fictive des PDF) : 0 couleur hexadécimale, 0 `rgb(`, `rgba(`, `hsl(`, 0 classe de palette Tailwind (`gray-`, `slate-`, `zinc-`, `neutral-`, `stone-`, `red-`, `orange-`, `amber-`, `yellow-`, `lime-`, `green-`, `emerald-`, `teal-`, `cyan-`, `sky-`, `blue-`, `indigo-`, `violet-`, `purple-`, `fuchsia-`, `pink-`, `rose-`, `kerpta-` suivis d'un nombre), 0 `text-[`, 0 `rounded-[`, 0 `shadow-[`, 0 `dark:` (recherche par motif jointe). Preuve : `.captures/step7/statique/f6.txt` (orchestrateur, 2026-12-11 : 0 sur chaque motif hors exclusions). Après la reprise : recherche des mêmes motifs dans `components/blocks/` par l'analyste (2026-12-11, sur `2f549d9`) : vide.
- [x] F7. Aucune erreur JavaScript dans la console sur les 21 pages, clair et sombre, desktop et 390 px. Preuve : `apres/rapport.json` : zéro `pageerror` et zéro erreur de console sur les 84 pages.
- [x] F8. Aucun appel à `/api/` depuis les aperçus et la vitrine (mesure réseau Playwright). Preuve : `apres/rapport.json` : zéro requête `/api/` sur les 84 pages.

### G. Specs, fiche, tableau (points 8 et 9)
- [x] G1. Les specs de référence de la liste plus bas décrivent l'état livré ; plus aucune ne dit « refonte en cours », ni ne demande ou n'interdit `formStyles.ts` comme s'il existait, ni ne cite Zod pour le frontend. Fait à la clôture : 00, 01, 03, 08, 19, 19b, 19c, 19d, 19e, `docs/00 - AGENT.md`, `docs/Humain/` 00, 01, 03, 08, `CLAUDE.md`, `.claude/rules/architecture.md` et `agents.md`, ligne d'avertissement du prompt EXECUTIONS. Recherche de l'analyste (« refonte en cours », `formStyles`, `Zod`) : ne restent que des mentions historiques (suppression faite, étapes passées) et le corps du prompt EXECUTIONS, couvert par son avertissement. À la clôture de la reprise (2026-12-11), 00, 03, 08, 19, `docs/Humain/` 00, 03, 08, `CLAUDE.md` et la fiche disent l'étape 7 déployée sur le serveur de test (`2f549d9`) et vérifiée à l'écran sans session ; plus aucune ne dit « pas déployé ». Hors liste et non modifié : `CHECKPOINT.md` (journal historique), mémoire de l'orchestrateur.
- [x] G2. `docs/Agent/19 - Refonte UI.md` : étape 7 cochée, section « Écarts décidés pendant l'étape 7 » et rapport final (ce qui est livré, ce qui reste à vérifier connecté, renvois). Fait (sections 4, 13, 14) : la ligne de l'étape 7 dit « livrée et déployée sur le serveur de test le 2026-12-11 » ; section 13 complétée des corrections de la reprise et des faux positifs nommés ; rapport final réécrit (vérifié à l'écran, non vérifié, à vérifier connecté).
- [ ] G3. `.claude/usine/fiche.md` : section 6 (état des lieux) remesurée à la date de la clôture (lignes backend et frontend, tests, fichiers les plus gros, commits) ; les mentions devenues fausses de la refonte en cours (section 2, ligne « Moins de 300 lignes » de la section 7) corrigées ; section 5 (zones critiques) et `config.json` non modifiés (diff). Fait : sections 2, 6 et 7 réécrites (sections 2 et 7 remises à jour après le déploiement du 2026-12-11), section 5 et `config.json` non touchés par l'analyste. Reste ouvert : les commits sur 30 jours ne sont pas remesurés (l'analyste n'a pas d'accès à `git log` ; valeur du 2026-12-10 laissée et signalée comme telle).
- [x] G4. `docs/usine/TABLEAU.md`, colonne « À faire » : chaque défaut de la section « Défauts backend à porter au tableau » y figure, et les relevés de l'étape 6 traités sont retirés de la liste (les renvoyés y restent avec leur raison). Fait à la clôture : les 12 défauts (dont `users.last_login_at` en tête, correction demandée par Emmanuel), Z11 à Z13, relevés des revues de l'étape 7 ; tous les relevés de l'étape 6 sont traités par l'étape et retirés. À la clôture de la reprise : demande d'autorisation retirée de « En attente du propriétaire », étape 7 en « Fait » avec ses commits et ce qui reste à vérifier (à la main et connecté), constats de la vérification à l'écran ajoutés en « À faire ».

### H. Livraison (point 10)
- [x] H1. Build Docker du frontend vert sur le serveur de test (journal : vitest et `tsc -b` passés, nombre de tests rapporté) ; déploiement sur `beta` du seul service frontend ; rien sur `main`. Preuve : quatre déploiements du seul service frontend (`bb622bc`, `7224c9c`, `e906115`, `2f549d9`, en ligne), chacun après `usine.py verif` et revue acceptée sur ce contenu ; build Docker vert à chaque fois : vitest 25 fichiers, 305 tests passés, `tsc -b && vite build` terminé (journaux `/tmp/build-frontend-step7*.log` sur le serveur). `api` et `worker` ni reconstruits ni redémarrés (`docker ps` : « Up 11 hours »). Rien sur `main`. Déploiement fait par l'orchestrateur, non par l'exploitant (voir Écarts).
- [x] H2. `curl` 200 sur `/`, `/login`, `/callback`, `/kit` et les 19 aperçus ; aucun conteneur en redémarrage. Preuve : `apres/h2_curl.txt` (tous en 200, titre « Kerpta - Comptabilité française ») ; conteneurs « Up ».
- [x] H3. Captures desktop et 390 px, clair et sombre, des 19 aperçus et de la vitrine, hors git. Preuve : `apres/*_{1440,390}_{light,dark}.png` (84 captures, 21 pages : 19 aperçus, vitrine, `/kit`) et fenêtres ouvertes `apres/*_fenetre.png` ; captures « avant » : `avant/`.

## Hors périmètre
- Tout changement backend, toute migration, `.env`, `docker-compose.yml`, le favicon et les icônes
  d'application, les gabarits PDF, la fermeture de l'inscription, l'intégration continue
  (`.github/workflows/`). Demande d'Emmanuel.
- Modifier un fichier de `components/ui/` : un nom anglais ou un défaut qu'on ne corrige pas sans
  le modifier est renvoyé avec sa cause.
- Retirer « Attachement » des Réglages > Documents (décision analyste) : la liste est enregistrée
  entière à chaque changement ; la masquer côté front l'effacerait de la configuration de
  l'organisation à la prochaine modification (changement de données). À reprendre avec le défaut
  Z13.
- Saisies Z11, Z12, Z13 : signalées et renvoyées (raison dans la section D).
- Déplacer dans `src/lib/` les contrôles « champ obligatoire » écrits dans les composants : la
  règle retenue les admet.
- Contrôle de la clé IBAN, du format des téléphones, des adresses des fournisseurs IA.
- Retirer `/kit` (Emmanuel s'en sert), l'indexer ou le protéger.
- Relecture du texte de la vitrine (en attente d'Emmanuel au tableau).

Retiré de la demande initiale, sans perte pour le besoin : aucun point retiré ; deux réductions,
la règle de validation adaptée au code au lieu d'un déplacement de tous les contrôles (section
D), et le lien « Documentation » retiré plutôt que remplacé par une nouvelle page.

## Contrats touchés
- Aucune route d'API, aucun schéma, aucune clé de stockage du navigateur ne change.
- Chemins publics inchangés ; `/kit?ecran=` garde ses 19 valeurs et ses `&etat=`.
- Ce que le frontend n'envoie plus : un devis de type `attachement` créé ou converti depuis
  l'interface ; une remise hors 0 à 100, un taux de TVA hors 0 à 20, une date d'expiration ou
  d'échéance antérieure à l'émission, un email ou une adresse web mal formés, un taux ou un
  capital négatif. Le serveur accepterait toujours ces valeurs d'un autre client.
- Libellés visibles changés : régimes de TVA, valeur absente, titre de l'onglet et `og:title`
  (« Kerpta - Comptabilité française »), nom du manifeste, noms accessibles de la coque.
- Build : dépendances retirées, `package-lock.json` régénéré (`npm install --package-lock-only`,
  exception de la spec 19, section 5), `vite.config.ts` (`manualChunks` cite aujourd'hui
  `react-hook-form`, `@hookform/resolvers`, `zod`, `react-day-picker`, `date-fns` : le build
  échouerait sans mise à jour).

## Zones critiques concernées
- « Montants et TVA » : `frontend/src/lib/money.ts`, `documentLines.ts` si les règles Z1, Z2 ou
  le rendu de la valeur absente des montants y sont écrits : test dans le même commit (barrière).
- Aucune zone backend. À relire de près : la mise de côté du jeton d'invitation sur un 401
  (B10) ne doit jamais faire de `pending_invite_token` autre chose qu'un jeton conforme
  (`isInviteToken`), ni changer la destination après connexion.

## Specs de référence concernées
- `docs/Agent/19 - Refonte UI.md` : étape 7, écarts, rapport final ; sections 6 et 8 (liste des
  dépendances : `zod`, `@hookform/resolvers`, `react-hook-form` retirés) ; section 12 (points
  « laissés en l'état » désormais traités ou renvoyés).
- `docs/Agent/03 - Interface Utilisateur.md` et `docs/Humain/03` : kit, valeur absente, titres,
  validation des saisies, type attachement.
- `docs/Agent/00 - Contexte Implémenté.md` et `docs/Humain/00` : état du frontend.
- `docs/Agent/08 - Roadmap.md` et `docs/Humain/08` : refonte terminée.
- `CLAUDE.md` : « Refonte UI en cours » et « étape 7 à venir », ligne `formStyles.ts`, structure
  de `lib/`, règle Zod (section Sécurité).
- `.claude/rules/architecture.md` et `.claude/rules/agents.md` : mentions de `formStyles.ts`.
- `.claude/usine/fiche.md` : sections 2, 6 et 7 (critère G3).
- `docs/Agent/PROMPT-CLAUDE-CODE-EXECUTIONS.md` : cite `formStyles` ; une ligne en tête dit que
  ce fichier n'existe plus et renvoie à la spec 19 (décision analyste, le prompt reste un
  document d'entrée).

## Défauts backend à porter au tableau (point 9)
Absents de `docs/usine/TABLEAU.md` le 2026-12-11. Sources : `CHECKPOINT.md` (étapes 4a à 5),
`19b`, `19d`, spec 19 section 10, et la lecture de l'analyste pour cette spec. Aucun n'est corrigé
ici.
1. **`users.last_login_at` pas mis à jour à chaque connexion** (constaté en base le 2026-12-10,
   demande d'Emmanuel : à corriger). Lecture de l'analyste : seul l'upsert de
   `core/security.py` `get_current_user_info` l'écrit, et il ne sert qu'aux routes de création
   d'organisation, d'acceptation d'invitation et de demande de rattachement.
2. Situations : `total_vat` enregistré à 0 (`executions.py`, `_calc_document_totals`), TTC = HT
   dans la liste du Suivi et les exports, alors que la facture issue applique la TVA.
3. Situations : un `PATCH` des lignes perdrait « % précédent » et « déjà facturé »
   (`ExecutionLineIn`) ; les lignes d'une situation existante sont en lecture seule côté front.
4. Import IA : valider en « commande » appelle `import_as_order`, qui écrit dans la table `orders`
   supprimée en 0030 ; même constat pour les factures récurrentes (`CHECKPOINT.md`, à revérifier).
5. Import IA : sans ligne mappée, le document est créé sans lignes (`corrected_json` seul) ;
   averti à l'écran.
6. Factures : `InvoiceOut` n'expose pas `execution_document_id` (point 110 de `19b`, en suspens).
7. Stockage : `POST /storage/connect` ne renvoie jamais `auth_url` (Google Drive, OneDrive,
   Dropbox) et enregistre une connexion vide ; `use_sftp` ignoré.
8. Clés API : `PUT /config/external-keys` remplace toute la configuration S3, un secret vide
   l'efface.
9. IA : `PUT /ai/providers/{id}` écrit `api_key` même vide (contourné côté front).
10. Devis : le schéma limite `document_type` à `devis`, `bpu`, `attachement`, alors que les
    Réglages permettent de créer d'autres types (refus 422 à l'enregistrement d'un devis de ce
    type ; lu dans le code, non essayé). Inventaire Z13.
11. Validation serveur absente : format des emails (clients, contacts, organisation) et de
    l'adresse web, bornes de `discount_percent` et `discount_value`, taux de TVA de
    l'organisation (`update_vat_rates`), ordre des dates. Le front contrôle désormais Z1 à Z10.
12. Relevés du `CHECKPOINT.md` du 2026-12-09, à revérifier avant d'agir : pas de Celery Beat ;
    stockage S3 de plateforme unique, identifiants en clair ; RLS contournée (connexion
    superutilisateur) ; tables `mail_*` sans migration.

## Questions

### Bloquantes
Aucune ouverte.
- **Q1 (clôture, 2026-12-11), levée le 2026-12-11** : autorisation du déploiement du seul
  service frontend sur le serveur de test. Emmanuel a écrit lui-même le marqueur
  `AUTORISATION-HORS-PERIMETRE: /opt/kerpta sur kerpta.fr (git pull origin beta, docker compose
  build et up du service frontend)`.

À la rédaction : aucune. Rien d'irréversible : suppressions de fichiers et de dépendances, libellés, contrôles de
saisie se défont par un retour au commit précédent ; aucune donnée ni aucun contrat d'API ne
change.

### Non bloquantes (hypothèses retenues par l'analyste, réversibles)
- **N1.** Composants @fluid inutilisés (`data-table`, `card`, `banner`, `input-group` et leurs
  dépendances exclusives) supprimés plutôt que gardés « pour plus tard » : ils se réinstallent
  par leur URL de registre.
- **N2.** Valeur absente en fiche : « Non renseigné », avec majuscule, forme unique.
- **N3.** Régimes de TVA : « Franchise en base de TVA », « Trimestriel », « Mensuel », « Annuel ».
- **N4.** Règle de validation adaptée au code (section D) plutôt que déplacement de tous les
  contrôles dans `src/lib/`.
- **N5.** Z1 à Z10 corrigées (elles touchent un montant ou une mention imprimée), Z11 à Z13
  renvoyées.
- **N6.** Lien « Documentation » retiré.
- **N7.** « Attachement » gardé dans Réglages > Documents.
- **N8.** `useLegacyPanels` renommé.
- **N9.** Fiche de l'usine : en plus de la section 6, les mentions devenues fausses des sections
  2 et 7 sont corrigées (rien dans la section 5).
- **N10.** Le prompt `PROMPT-CLAUDE-CODE-EXECUTIONS.md` reçoit une ligne d'avertissement plutôt
  qu'une réécriture.

## Constats hors spec (pour l'orchestrateur)
- La mémoire de l'orchestrateur (`MEMORY.md`, section « Patterns techniques ») dit encore
  « Frontend styles : TOUJOURS importer depuis formStyles.ts » et cite `AppShell.tsx` /
  `AppSidebar.tsx` comme structure : contraire à `CLAUDE.md` et faux après cette étape. L'analyste
  ne la modifie pas.
- Le texte de `ShareholdersSection` annonce des associés « utilisés pour générer les PV
  d'assemblée générale » alors qu'aucun PV ne se génère depuis l'interface (texte non modifié
  ici ; à relire avec la spec 16).

## Écarts entre prévu et livré (clôture du 2026-12-11)

Constatés par l'analyste dans le code de `f7c47aa` et dans les revues de T1 à T10, puis complétés
à la clôture de la reprise d'après la vérification à l'écran de l'orchestrateur sur `2f549d9`
(`.captures/step7/apres/`) et les corrections `c8cc99d` à `2f549d9`.

**Fait autrement**
- Déploiement fait par l'orchestrateur et non par l'exploitant : l'exploitant refuse un marqueur
  `AUTORISATION-HORS-PERIMETRE` qui lui arrive par un agent, même écrit par Emmanuel. Barrière
  respectée (`usine.py verif` et revue acceptée sur chaque contenu déployé). Défaut de l'usine
  porté au tableau : en l'état, l'exploitant ne peut jamais déployer.
- Retour de connexion titré « Connexion » (la spec ne fixait pas de titre) ; titres d'entrée en
  28 px dans une colonne `max-w-sm` ; à 390 px, titres équilibrés par `text-wrap: balance`
  (`e906115`).
- Focus des blocs (corrections de la reprise, trouvées par F1) : les champs texte n'avaient
  qu'un bord gris au focus ; un seul anneau de focus pour tous les blocs, `FOCUS_RING` de
  `blocks/tokens.ts` (1 px, token `ring`, au clavier ; aussi au clic sur les champs texte, nombre,
  montant et zone de texte, où les navigateurs traitent tout focus comme `:focus-visible`),
  `FIELD_FOCUS_RING` pour les champs à bordure (bord neutre pendant le focus) (`c8cc99d`,
  `0bd1e55`) ; la carte sélectionnée de `ChoiceList` est marquée par son bord seul pour que
  l'anneau reste visible (`7224c9c`).
- Retours à la ligne (corrections de la reprise, trouvées par `impeccable` sur le rendu) :
  `text-wrap: pretty` sur les paragraphes et `balance` sur les titres, en couche de base
  d'`index.css` (`e906115`) ; description de `Section` bornée à `max-w-md`, environ 75 caractères
  (`2f549d9`).
- Faux positifs du détecteur `impeccable`, nommés : « side-tab » d'`index.css` (poignée de
  défilement), ignoré dans `.impeccable/config.json` pour tout `index.css` et non pour la seule
  ligne (`e7178d6`) ; « PTA » orange du logo ; contraste de l'interrupteur désactivé de
  `reglages-ia` ; « nested-cards » de l'aperçu du pied de page PDF (`FooterPreview.tsx`) à 390 px.
- Mesures adaptées aux données de l'aperçu : D5 prouve l'acceptation d'un décimal sur 8,5 (2,1
  existe déjà et reçoit « Ce taux existe déjà ») ; « abc » ne peut pas être tapé dans le taux
  (refus à la frappe, sans message).
- B2 : la cause était que les entrées des groupes repliés restaient atteignables par Tab
  (`aria-hidden` sans `inert` dans `ui/sidebar-core.tsx`) ; corrigé par `inert` sur le
  `SidebarMenu` replié, sans anneau ajouté (le contour reste dessiné par le calque @fluid).
- Contrat `onCreated` typé `(orgId) => unknown` au lieu de `Promise<void> | void` (plan).
- Lecture stricte des nombres : « 12. » et « .5 » refusés (message bref pendant la frappe) ; une
  saisie non numérique reçoit « ne peut pas être négatif » (Z2 montant, Z9, Z10), message
  inexact ; même chose pour « 1e5 » en capital.
- `ContractOverlay` reçoit une garde pour une date absente ; titre du navigateur « Kerpta -
  Comptabilité française ».

**Non fait**
- Situations (`progress`) : aucun contrôle de ligne (leur éditeur n'a pas de remise).
- Noms anglais de `components/ui/` sans propriété pour les changer : rail « Resize or collapse
  sidebar », titre masqué « Sidebar » du tiroir mobile, infobulles « Expand » / « Collapse »,
  « Toggle Sidebar » (masqué aux lecteurs d'écran) ; « Peek sidebar » non utilisé. À signaler au
  registre @fluid. Le relevé de B3 ne trouve plus que « Resize or collapse sidebar » et « Sidebar »
  dans l'arbre d'accessibilité.
- Vérifications non faites ou faites en partie (critères `[ ]`) : position et taille du calque de
  focus de la barre latérale, captures nommées des entrées Clients à Ma structure (B2) ;
  Trustpilot (B13, 403 aux robots) ; « Non renseigné » d'un champ vide en lecture de Ma structure
  (C3, aucun champ vide dans l'aperçu) ; messages des dates Z4 et Z5 à l'écran (D4, sélecteurs
  @fluid) ; capital -1 (D6, champ en lecture dans l'aperçu) ; email « abc » dans la fiche d'un
  client (D7) ; options du filtre Type de la liste des devis (E1) ; Entrée, Espace et Échap sur
  chaque aperçu qui en a, contour des éléments à calque mesuré (F1) ; commits sur 30 jours de la
  fiche (G3).
- À vérifier connecté : création d'organisation réelle (un seul envoi), parcours d'invitation
  réel et reprise après session expirée, enregistrement réel des saisies contrôlées (en plus des
  essais de l'étape 6, listés au tableau).

**Ajouté**
- Devis fictif `q8` de `pages/kit/previewApi.ts` passé en `attachement` (prévu par E2, dans un
  autre fichier que celui du plan).

**Limites connues, non demandées, portées au tableau**
- Import : fermer la fenêtre avec une échéance en erreur perd les modifications faites depuis
  l'erreur.
- Colonne Remise (`w-20`) étroite pour le message ; si la colonne Remise est masquée par le type
  de devis après une saisie fautive, le devis reste bloqué sans message visible.
- Profil de facturation en « mentions manuelles » : taux masqués mais envoyés, un taux négatif
  ancien bloque l'enregistrement sans message visible.
- Jeton d'invitation laissé dans `sessionStorage` si l'acceptation échoue sans clic sur
  « Retour » (risque accepté du plan).
- Trou de spec : « Dupliquer » un devis `attachement` (backend `POST /quotes/{id}/duplicate`)
  recrée un devis `attachement` ; `ContractOverlay` / `contractQuoteColumns` afficheraient la clé
  brute `attachement` avec la liste de repli.
- `LineMapper` (recherche d'un devis dans l'import) : `· <DateText>` ajouté après la liste
  filtrée, donc « · » final quand `issue_date` manque (contraire à la section C, hors liste de
  ses critères ; relevé à la clôture).
- Hors périmètre : `npm run lint` inutilisable ; variables `--fs-*-compact` / `--lh-*-compact`
  inutiles dans `index.css` ; `buildQuotePayload` lit la remise globale par `parseFloat` ;
  `CHECKPOINT.md` et la mémoire de l'orchestrateur citent encore `formStyles.ts`.
- Constats de la vérification à l'écran (2026-12-11), non corrigés : à 150 % de remise, le total
  de la ligne affiche provisoirement « -330,00 € » (jamais enregistré) ; message de remise sur
  5 lignes dans la colonne étroite ; en sombre, le survol d'une carte `ChoiceList` non
  sélectionnée prend la couleur de la sélection (seule la coche les distingue) ; `Section.tsx`
  duplique son en-tête entre le rendu en carte et le rendu à plat ; `SettingRow.tsx` garde une
  classe `text-pretty` devenue redondante avec la couche de base ; ignorance « side-tab » sur
  tout `index.css` plutôt que sur la seule ligne ; bouton « Créer ma structure » en chargement
  sans texte (nom accessible à vérifier).

**Comportement non demandé trouvé dans le code** : un seul, à confirmer par Emmanuel ou par le
relecteur, et non décrit comme voulu dans les specs de référence : `FIELD_FOCUS_RING`
(`blocks/tokens.ts`) contient `aria-invalid:focus-visible:border-border`, si bien qu'un champ en
erreur perd son bord d'erreur pendant qu'il a le focus (le message sous le champ et l'anneau
restent). La garde de `ContractOverlay` est une conséquence de la valeur absente, pas une
fonction nouvelle.

**Hors étape, effet du déploiement** : les déploiements frontend de `bb622bc` à `2f549d9` ont mis
en ligne le frontend du sujet « recherche d'organisations » (écran « Rejoindre une structure »,
saisie SIREN ou SIRET), mais pas son backend (`api` non reconstruite) : en session réelle, la
recherche de « Rejoindre » peut échouer ou suivre l'ancienne route jusqu'au déploiement de
`api` et `worker`. Les aperçus ne sont pas touchés. Porté au tableau.

## Journal
- 2026-12-11 : création (analyste), avancée sans validation préalable à la demande d'Emmanuel
  (« Fini tout on fera les tests après !! »). Décisions déléguées par l'orchestrateur : valeur
  absente, règle de validation, retrait du type attachement de l'écran Devis, `/kit` conservé,
  livraison sur le test seulement. Relevés de l'analyste sur `beta` après `e707b11` : imports
  réels des dépendances, fichiers orphelins, CSS morte, inventaire des saisies
  (`inventaire-saisies.md`), défauts backend absents du tableau.
- 2026-12-11 : renvois de l'architecte (plan, « Renvois à l'analyste ») et mesures avant de
  l'orchestrateur (`.captures/step7/avant/rapport.json`), reportés par l'analyste. A6 exclut les
  fichiers des registres ; A4 distingue dépendances d'exécution et outils de développement (cités
  par une config ou un script), constat ESLint 9 à porter au tableau ; Z1 ne vise plus l'import
  (aucune saisie de remise de ligne), annexe corrigée ; B2 accepte un calque de focus ; B1 et B12
  reçoivent les faits mesurés (pas de `h1` sur le retour de connexion ; largeur stable, défaut non
  reproduit).
- 2026-12-11 : clôture des specs (analyste, mode 3) sur `f7c47aa`. Statut passé à « en attente
  du propriétaire » (et non « livrée ») : T1 à T10 acceptées, mais ni build ni déploiement
  (refusés par l'exploitant faute du marqueur d'Emmanuel) ; question bloquante Q1 ajoutée.
  Cochés avec preuve de recherche : A1 à A6, B4, C1, D1, D9, D10, E4, F6, G1, G2, G4. Restent
  ouverts : tous les critères mesurés à l'écran ou par un test exécuté (« test écrit, non
  exécuté » pour B9, B11, D2, E3), A7, B1, B5, B6 (partie code faite), F5 (sources faites),
  G3 (commits non remesurés), H1 à H3. Section « Écarts entre prévu et livré » ajoutée ;
  `inventaire-saisies.md`, specs de référence, fiche et tableau mis à jour.
- 2026-12-11 : report des preuves de l'intégration continue (analyste, mode 2, à la clôture de
  `docs/usine/integration-continue/`). Exécution GitHub 48749575077 sur `c7d2e6a` (contient
  `1375374` à `f7c47aa`) : `npm ci`, `tsc --noEmit`, vitest 24 fichiers / 300 tests, `npm run build`
  verts ; aucune erreur révélée. Preuves admises élargies au journal d'une exécution GitHub.
  Critères passés à `[x]` : B9, B11, D2, E3 (tests exécutés). Notes mises à jour sans changement
  de case : A3 (verrou éprouvé par `npm ci`), B5, C5, H1. Statut inchangé (« en attente du
  propriétaire ») : déploiement et vérification à l'écran attendent toujours le marqueur
  d'Emmanuel ; Q1 ne porte plus que sur le déploiement.
- 2026-12-11 : clôture de la reprise (analyste, mode 3) sur `2f549d9`. Q1 levée par Emmanuel
  (marqueur écrit de sa main) ; déploiement du seul frontend par l'orchestrateur, quatre fois,
  barrière respectée ; corrections `c8cc99d`, `0bd1e55`, `7224c9c`, `e906115`, `e7178d6`,
  `2f549d9` relues et acceptées. Statut passé à « livrée ». Critères passés à `[x]` sur les
  preuves de `.captures/step7/apres/` : A7, B1, B3, B5, B6, B7, B8, B10, B12, C2, C4, C5, D3,
  D5, D8, E2, F2, F3, F4, F5, F7, F8, H1, H2, H3 (B8 et B10 : partie connectée non vérifiée,
  comme B9). Restent `[ ]`, faits en partie ou non observables : B2, B13, C3, D4, D6, D7, E1, F1,
  G3. Écarts complétés (déploiement par l'orchestrateur, focus, retours à la ligne, faux
  positifs, constats de l'écran, comportement non demandé de `FIELD_FOCUS_RING`, effet sur la
  recherche d'organisations). Specs de référence, fiche (sections 2 et 7) et tableau mis à jour.
