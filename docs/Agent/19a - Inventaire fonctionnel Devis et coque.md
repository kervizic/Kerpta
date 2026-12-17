# 19a - Inventaire fonctionnel : écran Devis et coque

Étape 3 de la refonte UI (`19 - Refonte UI.md`). Relevé fait le 2026-12-09 sur les fichiers
d'origine : `components/app/AppShell.tsx` (196 lignes), `components/app/AppSidebar.tsx` (562),
`components/app/PageLayout.tsx` (58), `pages/app/QuotesPage.tsx` (1421) et les composants
qu'ils utilisent (ClientCombobox, ClientPanel, ProductAutocomplete, UnitCombobox, DatePicker,
ColumnFilter, MobileFilterPanel, AttachmentsList, AttachDocumentButton, ImportDocumentModal,
CreateClientForm, ProductDetailModal). `BillingProfileModal` n'est pas utilisé par Devis ni par
la coque (Factures et Réglages de vente seulement).

C'est la checklist de non-régression. Chaque point est coché avec le fichier qui le porte dans
la nouvelle version. Chemins relatifs à `frontend/src/`.

Légende : `[x]` couvert, `[~]` couvert avec un écart assumé (décrit), `[ ]` en suspens.

---

## A. Coque : authentification, chargement, routage

1. [x] Sans jeton (`supabase_access_token`) : redirection vers `/login`, rien n'est rendu. - `components/app/AppShell.tsx`
2. [x] Au montage : `GET /config/me` (fetchMe, statut super-admin) et `GET /organizations/me` (fetchOrgs). - `components/app/AppShell.tsx` (store inchangé)
3. [~] Tant que la liste des organisations n'est pas chargée (`orgs === null`) : écran d'attente plein écran. Écart (fluidité, B1.11) : plus d'écran d'attente plein écran ; cadre aussitôt, sélecteur et entrées de la barre latérale en squelette (ou liste gardée sur l'appareil, B2), page montée dès que la société active est connue de l'appareil. - `components/app/AppShell.tsx` (`shellContent`), `components/app/shell/Sidebar.tsx`, `components/app/shell/ShellSkeleton.tsx`
4. [x] Routage par correspondance de chemin dans `/app/$`, mêmes règles exactes ou par préfixe : `/app/config/api-keys`, `/app/config/stockage`, `/app/config/documents`, `/app/config/facturation`, `/app/config/ai`, `/app/org/settings`, `/app/org/modules`, `/app/clients`, `/app/catalogue*`, `/app/devis`, `/app/suivi`, `/app/contrats*`, `/app/imports`, `/app/factures`. - `components/app/shell/routes.tsx`
5. [x] Pages « en cours de développement » pour les 11 préfixes : fournisseurs, devis-fournisseur, bons-commande, achats, frais, salaries, paie, journal, grand-livre, balance, tva. - `components/app/shell/routes.tsx`
6. [x] Onboarding intégré si aucune organisation ou si chemin `/app/onboarding`, étape initiale lue dans `?action=create|join` (défaut `choice`). - `components/app/shell/routes.tsx`
7. [x] Sinon : tableau de bord provisoire. - `components/app/shell/routes.tsx`
8. [~] Chaque page est remontée au changement d'organisation (`key={activeOrgId}`). Écart (navigation, lot 1) : l'adresse revient aussi à la liste de la section, sans filtre (`orgSwitchHref`), après la question de N6 si l'écran est modifié. - `components/app/shell/routes.tsx`, `components/app/AppShell.tsx`
9. [~] Pages chargées à la demande (lazy) avec indicateur d'attente (Suspense). Écart (fluidité, B1.1) : pendant l'attente, gabarit de page avec le titre de la section ; code des pages visibles dans la barre latérale préchargé en arrière-plan après le premier affichage. - `components/app/shell/routes.tsx` (`PAGE_IMPORTS`, `preloadPages`, `PageFallback`), `components/app/shell/nav.ts` (`pageTitleFor`, `sidebarHrefs`)
10. [x] Les pages non réécrites s'affichent dans la nouvelle coque via `PageLayout` (conservé). - `components/app/PageLayout.tsx` (inchangé), `components/app/shell/AppFrame.tsx`

## B. Coque : barre latérale

11. [x] Logo KERPTA (Sarpanch) en tête, lien vers `/`. - `components/app/shell/Sidebar.tsx`
12. [~] Sélecteur d'organisation : logo miniature ou initiales, nom ; liste des organisations avec coche sur l'active ; choix -> `setActiveOrg` (localStorage `kerpta_active_org`). Écart : le rôle, affiché sous le nom à l'origine, est affiché dans le menu du sélecteur (le bloc @fluid n'a qu'une ligne). - `components/app/shell/OrgSwitcher.tsx`
13. [x] Entrées « Créer une structure » (`/app/onboarding?action=create`) et « Rejoindre une structure » (`?action=join`). - `components/app/shell/OrgSwitcher.tsx`
14. [x] « Aucune organisation » si la liste est vide. - `components/app/shell/OrgSwitcher.tsx`
15. [x] Chargement des modules actifs (`GET /organizations/{id}/modules`) à chaque changement d'organisation (et à l'ouverture, même si une copie gardée sur l'appareil les a posés : fluidité, B2.5 ter). - `components/app/AppShell.tsx`
16. [x] « Chargement… » tant que le statut super-admin est inconnu. - `components/app/shell/Sidebar.tsx`
17. [x] Entrée « Tableau de bord » (`/app`, active seulement en correspondance exacte). - `components/app/shell/nav.ts`, `Sidebar.tsx`
18. [x] Sections Ventes, Achats, RH, Comptabilité : masquées si le module de section est désactivé ; entrées filtrées par module (`moduleKey`) et par permission (`permissionKey`) ; section masquée si vide. - `components/app/shell/nav.ts` (`visibleSections`)
19. [x] Entrées exactes : Ventes (Clients, Catalogue, Devis, Suivi, Contrats, Factures, Import IA), Achats (Fournisseurs, Devis fournisseur, Bons de commande, Factures fournisseur), RH (Salariés, Bulletins de paie, Notes de frais), Comptabilité (Journal, Grand livre, Balance, TVA), mêmes icônes lucide, mêmes clés de module et de permission. - `components/app/shell/nav.ts`
20. [x] Sections repliables, état mémorisé dans localStorage (`sidebar-ventes`, `sidebar-achats`, `sidebar-rh`, `sidebar-compta`, `sidebar-config-org`, `sidebar-config-kerpta`), repliées par défaut. - `components/app/shell/Sidebar.tsx`
21. [~] Section repliée contenant la page active : mise en évidence. Écart : la section s'ouvre d'elle-même à l'arrivée si aucun choix n'est mémorisé ; si l'utilisateur l'a repliée, une pastille signale la page active. - `components/app/shell/Sidebar.tsx`
22. [x] Entrée active : chemin exact ou préfixe `href + '/'`. - `components/app/shell/nav.ts` (`isActivePath`)
23. [x] « Configuration » (propriétaire ou admin de l'organisation) : Ma structure, Documents, Vente, Stockage, Modules ; « Modules » réservé au propriétaire. - `components/app/shell/nav.ts`
24. [x] « Config Kerpta » (super-admin plateforme) : Clés API, Intelligence Artificielle. - `components/app/shell/nav.ts`
25. [~] Profil : avatar ou initiale, nom, e-mail. Écart : l'e-mail est dans le menu du profil. - `components/app/shell/Sidebar.tsx`
26. [~] Déconnexion (vide le stockage local, retour `/login`). Écart (fluidité, B2.2 et B2.5) : le menu du profil a aussi « Données sur cet appareil » (« Désactivé », « 1 jour », « 7 jours (conseillé) », « 30 jours », l'actif coché, puis « Effacer les données de cet appareil » avec confirmation) ; la déconnexion efface aussi toutes les données gardées sur l'appareil et la mémoire de l'onglet, le réglage reste. - `components/app/shell/Sidebar.tsx`, `components/app/AppShell.tsx`, `stores/authStore.ts`, `lib/deviceCache.ts`
27. [x] Bascule clair / sombre (info-bulle « Mode clair » / « Mode sombre »). - `components/app/shell/Sidebar.tsx`
28. [x] Mobile (moins de 1024 px) : barre haute avec bouton menu et logo, barre latérale en tiroir avec voile, fermeture au clic sur le voile, à Échap et à chaque navigation. - `components/app/shell/AppFrame.tsx`, `Sidebar.tsx`
29. [x] Nouveau (bloc @fluid) : barre latérale repliable en desktop (bouton et raccourci `[`), navigation clavier dans les menus. - `components/app/shell/AppFrame.tsx`

## C. Liste des devis

30. [x] `GET /quotes` avec : `page`, `search` (filtre N°), `document_type` (filtre Type), `client_search` (filtre Client), `date_from` / `date_to` (filtre Date), `status` (seulement si un seul statut coché), `archived=true` (bascule Archivés), `assigned_to=me` (bascule Mes docs, ignoré par le serveur). - `hooks/useQuotes.ts` (`buildQuoteListParams`). Le filtre Client répondait 500 jusqu'au sujet `recherche-client-listes` (`a33d554`, non déployé) : il fonctionne, avec `total` et `total_pages` justes (spec 01, « Liste des devis ») ; les devis sans client ne sont ni listés ni comptés
31. [x] Plusieurs statuts cochés : filtrage côté navigateur sur la page reçue (comportement d'origine). - `hooks/useQuotes.ts` (`filterByStatuses`)
32. [x] Filtres texte appliqués après 300 ms de pause. - bloc `DataList` (filtres texte), `hooks/useQuotes.ts`
33. [~] Retour en page 1 à chaque changement de filtre ou de bascule. Écart (navigation, lot 1) : filtres et page sont dans l'adresse (`client`, `nom`, `numero`, `type`, `du`, `au`, `statut`, `page`) ; un changement remplace l'adresse sans nouvelle étape d'historique. - `pages/app/QuotesPage.tsx`, `lib/navigation.ts`
34. [x] Pagination par 25 (taille serveur par défaut), boutons Précédent / Suivant, « page x sur y ». - `pages/app/QuotesPage.tsx` + bloc `DataList`
35. [x] Types de document depuis `GET /billing/quote-document-types` (libellés), repli Devis / BPU / Attachement. - `hooks/useBilling.ts` (`useQuoteDocumentTypes`)
36. [x] Libellé de type « Avenant n°X » pour un avenant. - `hooks/useQuotes.ts` (`quoteTypeLabel`)
37. [x] Colonnes : N°, Type, Client (tiret si absent), Date, Total HT, Statut, action PDF. - `components/app/quotes/quoteColumns.tsx`
38. [x] Filtres de colonne : N° (texte), Type (liste : Devis, BPU, Attachement), Client (texte), Date (période), Statut (choix multiple). - `components/app/quotes/quoteColumns.tsx`
39. [x] Nombre de filtres actifs visible. - bloc `DataList` (icône de filtre active en desktop, « Filtres (n) » en mobile)
40. [~] Bascule « Mes docs / Tous », par défaut « Mes docs » pour le rôle `commercial`. Écart (navigation, lot 1) : dans l'adresse (`vue=tous|moi`, lu quel que soit le rôle, écrit seulement s'il diffère du défaut du rôle). - `pages/app/QuotesPage.tsx`, `lib/navigation.ts`
41. [~] Bascule « Archivés » (interrupteur, distinct de « Tous / Mes devis »). Écart (navigation, lot 1) : dans l'adresse (`archives=1`). - `pages/app/QuotesPage.tsx`
42. [x] Sélection multiple et « tout sélectionner » (page courante). - bloc `DataList`
43. [x] Action groupée PDF : `POST /quotes/batch/pdf {ids}` -> fichier `devis.zip` ou `devis.pdf` selon le type renvoyé. - `hooks/useQuotes.ts` (`useQuoteBatch`), `lib/orgApi.ts` (`orgPostDownload`)
44. [x] Action groupée Archiver / Désarchiver (selon la bascule) : `POST /quotes/batch/archive {ids, archive}`. - `hooks/useQuotes.ts`, `pages/app/QuotesPage.tsx`
45. [x] Après action groupée : sélection vidée, liste rechargée. - `pages/app/QuotesPage.tsx`
46. [~] Clic sur une ligne (ou Entrée) : ouverture du devis. Écart (navigation, lot 1) : écran du devis à la place de la liste (`/app/devis/<id>`, nouvelle étape d'historique), plus d'overlay ; au retour, focus sur la ligne d'origine. - `pages/app/QuotesPage.tsx` + bloc `DataList`
47. [x] PDF d'une ligne : `GET /quotes/{id}/pdf?download=1`, nom `{numero}.pdf`. - `quoteColumns.tsx`
48. [x] États chargement et vide (« Aucun devis trouvé »). Nouveau : état d'erreur avec « Réessayer ». - `pages/app/QuotesPage.tsx` + bloc `DataList`
49. [x] Mobile : cartes (case à cocher, numéro, statut, client, type et date, total HT, PDF). - `quoteColumns.tsx` (emplacements mobiles) + bloc `DataList`
50. [x] Mobile : panneau de filtres. - bloc `DataList`
51. [~] « Import IA » : envoi d'un fichier (image ou PDF, clic ou glisser-déposer, aperçu des images) à `POST /ai/extract-document`, puis fermeture et rechargement de la liste. Écart : un toast confirme l'envoi (l'ancienne modale se fermait sans message) ; une erreur reste affichée dans l'overlay. - `components/app/ImportOverlay.tsx`, `hooks/useImports.ts`
52. [~] « Nouveau devis » : création. Écart (navigation, lot 1) : écran de création `/app/devis/nouveau`, plus d'overlay. - `pages/app/QuotesPage.tsx`
53. [~] Retour à la liste : liste rechargée. Écart (navigation, lot 1) : Retour (écran ou navigateur) remplace la fermeture de l'overlay. - `hooks/useQuotes.ts` (invalidation après chaque mutation)
54. [~] Erreurs des actions groupées : ignorées en silence à l'origine ; désormais un toast d'erreur. - `pages/app/QuotesPage.tsx`

## D. Formulaire de devis (création, modification, consultation)

55. [x] Chargement `GET /quotes/{id}` : client, type, dates, profil, remise, notes, pied, lignes (aucune ligne -> une ligne vide). - `hooks/useQuotes.ts` (`useQuote`, `quoteToForm`)
56. [x] Attente pendant le chargement. - `components/app/quotes/QuoteOverlay.tsx`
57. [~] Titre et badge de statut. Écart assumé (navigation, lot 1) : titre « Nouveau devis » ou « Devis DV-... » (plus « Modifier le devis ») ; le statut est dit par le badge. - `QuoteOverlay.tsx`, `lib/quotes.ts` (`quoteTitle`)
58. [~] Client : liste `GET /clients?page_size=100`, recherche, « Nouveau client » -> formulaire de création -> client choisi. Écarts : « Nouveau client » est un bouton à côté du champ (et non la dernière ligne de la liste) ; la recherche est celle du combobox @fluid (sous-chaîne) et non « chaque mot » ; la liste est rechargée après création (l'ancienne ne l'était pas : le client créé n'apparaissait pas). Écart assumé (navigation, lot 1, N9) : sur l'écran du devis, « Nouveau client » ouvre l'écran normal `/app/clients/nouveau` (plus de fenêtre empilée), la saisie du devis est mise de côté dans l'onglet ; « Créer » revient au devis, saisie intacte et client créé choisi ; Retour revient au devis intact. Depuis un devis ouvert en fenêtre par un contrat (lot 2) : fenêtre de création inchangée. - `components/app/quotes/QuoteHeaderFields.tsx`, `hooks/useClients.ts`, `lib/navigationContext.tsx`
59. [x] Choix d'un client : application de son profil de facturation (et du pied de page du profil). - `components/app/quotes/useQuoteForm.ts`
60. [~] « Voir le client ». Écart (navigation, lot 1) : lien (`AppLink`) vers l'écran du client, question de N6 si le devis est modifié ; plus de fiche empilée. - `QuoteHeaderFields.tsx`, `documents/ClientField.tsx`
61. [x] Type de document : liste des types (repli Devis / BPU / Attachement). Le type `attachement` reste proposé. - `QuoteHeaderFields.tsx`
62. [x] Date d'émission (aujourd'hui par défaut), date d'expiration effaçable. - `QuoteHeaderFields.tsx`
63. [x] Profils `GET /billing/profiles`, « Aucun », suffixe « (défaut) » ; en création, profil par défaut présélectionné avec son pied de page ; changement manuel -> pied du profil s'il en a un. - `QuoteHeaderFields.tsx`, `useQuoteForm.ts`, `hooks/useBilling.ts`
64. [x] Colonnes des lignes : `GET /billing/document-columns` fusionné aux valeurs par défaut, puis intersection avec les colonnes du type de document. - `hooks/useBilling.ts` (`resolveLineColumns`)
65. [x] Taux de TVA : `GET /billing/vat-rates`, repli 20 / 10 / 5,5 / 2,1 / 0. - `hooks/useBilling.ts`
66. [x] Lignes : référence, désignation avec recherche d'article (`GET /catalog/products?search&page_size=8&client_id`, à partir de 2 caractères, 300 ms), détail, quantité, unité (`GET /billing/units`, saisie libre), PU HT, TVA, remise %, total HT, saisie TTC (prix recalculé). - bloc `LineEditor`, `hooks/useProducts.ts`, `hooks/useBilling.ts`
67. [~] Saisie libre d'une désignation : la ligne n'est plus liée à un article. Écart (bloc validé à l'étape 2) : la saisie libre se valide par la ligne « Saisie libre « ... » » du combobox ; un texte tapé puis abandonné sans la choisir n'est pas conservé. À tester par Emmanuel. - bloc `LineEditor`
68. [x] Choix d'un article : référence, nom + description, unité, prix (absent -> 0), TVA. - bloc `LineEditor`, `hooks/useProducts.ts`
69. [~] « Modifier l'article » : fiche article. Écart (navigation, lot 1) : une seule couche par-dessus l'écran du devis (transitoire jusqu'au lot 2). - `QuoteOverlay.tsx`, `documents/DocumentPanels.tsx`
70. [x] « Actualiser depuis le catalogue » : `GET /catalog/products/{id}`, mêmes champs recopiés (sans toucher quantité ni remise). - `useQuoteForm.ts`
71. [x] Supprimer une ligne (jamais la dernière), ajouter une ligne. - bloc `LineEditor`
72. [x] Badge « n nouvel(s) article(s) sera(ont) créé(s) ». - `components/app/quotes/QuoteOverlay.tsx`
73. [x] Alerte TVA à 0 % (mention légale à configurer). - bloc `LineEditor`
74. [x] Remise globale : aucune / pourcentage / montant fixe + valeur. Règle de saisie `globalDiscountError` (spec 03 ; borne du montant = total HT des lignes avant remise), message sous le champ, enregistrement désactivé ; le serveur refuse les mêmes cas (422, mêmes messages, spec 01). - `components/app/quotes/QuoteOptionsFields.tsx`, `QuoteOverlay.tsx`, `lib/validation.ts`
75. [x] Notes internes, pied de page. - `QuoteOptionsFields.tsx`
76. [~] Récapitulatif : total HT, remise (montant), TVA, TTC, calculés par `lib/money.ts` (`calcTotals`). Écart d'affichage : avec une remise, une ligne « Total HT avant remise » précède la remise puis le total HT net (l'ancien écran affichait le HT net au-dessus de la remise). Écart de calcul voulu (sujet remise-globale, 2026-12-14) : la remise est répartie par taux et la TVA recalculée sur la base nette (spec 01) ; une remise en montant réduit désormais la TVA (1 000,00 à 20 %, remise 100,00 : TTC 1 080,00, 1 100,00 avant), et un document à plusieurs taux peut bouger d'un centime. Ces montants sont ceux enregistrés, imprimés et déclarés. - bloc `Totals` (enrichi), `QuoteOverlay.tsx`
77. [x] Enregistrement : création préalable d'un article hors catalogue (`POST /catalog/products {name, description, unit, unit_price, vat_rate (20 si vide), reference, is_in_catalog: false}`) pour chaque ligne décrite sans article ; un échec n'empêche pas l'enregistrement. - `hooks/useQuotes.ts` (`createMissingProducts`)
78. [x] Charge utile identique (client_id, document_type, issue_date, expiry_date ou null, billing_profile_id ou null, discount_type, discount_value, notes ou null, footer ou null, lignes avec product_id, client_product_variant_id null, position, reference, description, quantity (1 si vide), unit, unit_price, vat_rate, discount_percent). - `hooks/useQuotes.ts` (`buildQuotePayload`, testé)
79. [x] `POST /quotes` en création, `PATCH /quotes/{id}` en modification. - `hooks/useQuotes.ts` (`useSaveQuote`)
80. [x] « Envoyer » : enregistrement puis `POST /quotes/{id}/send`. - `useSaveQuote`
81. [~] « Télécharger PDF » : enregistrement puis téléchargement `devis.pdf`. Écart (navigation, lot 1) : bouton icône dans l'en-tête de l'écran. - `useSaveQuote`, `QuoteOverlay.tsx`
82. [~] Après enregistrement : retour à l'écran d'origine (comme Retour, sans question), liste rechargée ; arrivé par une adresse directe : liste des devis. Écart (navigation, lot 1) : remplace la fermeture de l'overlay. - `QuoteOverlay.tsx`
83. [x] Boutons désactivés pendant l'enregistrement ou sans client. - `components/app/quotes/QuoteFooter.tsx`
84. [~] Consultation seule si le devis n'est ni brouillon, ni envoyé, ni expiré (`isQuoteEditable` de `lib/quotes.ts` ; un devis expiré garde les actions d'un devis envoyé depuis le sujet `statuts-derives`, `7ec7c28`) : plus d'Enregistrer / Envoyer / Accepter / Facturer ; PDF (bouton icône d'en-tête) et « Dupliquer » (`POST /quotes/{id}/duplicate {}` puis retour à l'écran d'origine, navigation lot 1) ; pièces jointes et « Joindre ». Écart : les champs sont désormais désactivés (ils restaient modifiables sans pouvoir être enregistrés). - `QuoteFooter.tsx`, `QuoteOverlay.tsx`
85. [x] « Accepter » : confirmation avec n° de commande client facultatif ; enregistrement puis `POST /quotes/{id}/accept {client_reference}`. - `components/app/quotes/QuoteDecisionDialog.tsx`, `hooks/useQuotes.ts`
86. [~] « Facturer » : même confirmation ; enregistrement puis `POST /quotes/{id}/invoice {client_reference}`. Écart assumé (navigation, lot 1) : la facture créée s'ouvre sans rechargement (`/app/factures/<id>`, nouvelle étape), Retour ramène au devis ; l'adresse `?open=` est supprimée. - `QuoteDecisionDialog.tsx`, `hooks/useQuotes.ts`
87. [~] Accepter / Facturer sur un devis non encore créé : ne faisait rien à l'origine (bouton sans effet) ; désormais le devis est créé puis accepté ou facturé. - `hooks/useQuotes.ts`
88. [~] Pièces jointes : `GET /attachments?parent_type=quote&parent_id`, taille, date, badge « Import IA », téléchargement `GET /attachments/{id}/file`, suppression `DELETE /attachments/{id}` ; ajout `POST /attachments` (formulaire : file, parent_type, parent_id ; images et PDF). Écart : la suppression demande confirmation (aucune à l'origine). - `components/app/AttachmentsSection.tsx`, `hooks/useAttachments.ts`
89. [~] Quitter le devis. Écart assumé (navigation, lot 1) : Retour (écran ou navigateur) et Échap hors champ ; plus de croix ni de voile ; « Annuler » retiré de la barre d'actions ; un devis modifié non enregistré demande « Quitter sans enregistrer ? » (plus de perte silencieuse). - bloc `Page`, `lib/navigationContext.tsx`
90. [~] Erreurs d'enregistrement : ignorées en silence à l'origine ; désormais un toast d'erreur et l'écran reste ouvert. - `QuoteOverlay.tsx`

## E. Bilan et points en suspens

90 points relevés : 90 couverts (78 à l’identique, 12 avec un écart assumé `[~]` décrit ci-dessus). Aucun
point en suspens bloquant.

Aucun point de l'inventaire n'est perdu. Restent volontairement en ancienne version, ouverts
par-dessus le nouvel overlay via un hôte temporaire (`LegacyLayer` du bloc `Overlay`) :
la fiche client (ClientPanel), la création de client (CreateClientForm), la fiche article
(ProductDetailModal). Ils seront réécrits avec les écrans Clients et Catalogue (étape 4).
