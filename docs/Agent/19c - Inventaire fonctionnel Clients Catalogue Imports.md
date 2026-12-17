# 19c - Inventaire fonctionnel : Clients, Catalogue, Import IA

Étape 4b de la refonte UI (`19 - Refonte UI.md`). Relevé fait le 2026-12-10 sur les fichiers
d'origine, avant réécriture :
- Clients : `pages/app/ClientsPage.tsx` (734 lignes, liste + `CreateClientForm`),
  `components/app/ClientPanel.tsx` (610, fiche client), `components/app/CompanyInfoCard.tsx`
  (489, données INSEE), `components/app/ClientCombobox.tsx` (172), `components/app/ModalOverlay.tsx`.
- Catalogue : `pages/app/CatalogPage.tsx` (1151 lignes : liste, `NewProductModal`,
  `ProductDetailModal` exportée pour les documents, onglets variantes / achats / paliers),
  `components/app/UnitCombobox.tsx` (82), `components/app/ProductAutocomplete.tsx` (155, utilisé
  par l'ancienne `ImportsPage` seulement).
- Import IA : `pages/app/ImportsPage.tsx` (1197 lignes : liste, `ImportDetailOverlay`, import
  catalogue), `components/app/LineMapper.tsx` (1187), `components/app/ImportDocumentModal.tsx` (202),
  `ColumnFilter.tsx` (267), `MobileFilterPanel.tsx` (202), `ClientCombobox.tsx`, `ProductAutocomplete.tsx`.

Même format que `19a` et `19b` : c'est la checklist de non-régression. Chaque point est coché avec
le fichier qui le porte dans la nouvelle version. Chemins relatifs à `frontend/src/`.

Légende : `[x]` couvert, `[~]` couvert avec un écart assumé (décrit), `[ ]` en suspens,
`[!]` fonction morte à l'origine (route absente du backend), signalée.

Constats faits pendant le relevé (backend en lecture seule) :
- Routes clients (`api/routes/clients.py`) : `GET /clients` (`search` sur le nom ou le SIRET,
  `status`, `page`, `page_size` <= 100), `POST /clients`, `GET/PATCH/DELETE /clients/{id}`
  (DELETE = archivage), `GET /clients/{id}/quotes|invoices|contracts`, contacts
  `GET/POST /clients/{id}/contacts`, `PATCH/DELETE /clients/{id}/contacts/{cid}`. Entreprises
  (`companies/router.py`) : `GET /companies/search?q=`, `GET /companies/{siren}`.
- L'ancien écran n'utilisait ni l'archivage (`DELETE /clients/{id}`, filtre `status=archived`), ni
  les listes de documents par client : non ajoutés (aucune fonction nouvelle sans demande).
- Le libellé du profil de facturation était faux dans le formulaire de création pour le type
  `end_of_month_the` (« le {délai} » au lieu du jour) et la fiche affichait « fin de mois » pour
  tout ce qui n'était pas `net`. Corrigé : un seul libellé (`lib/clients.ts`, `profileLabel`).
- `ClientCombobox` n'est plus importé que par l'ancienne `ImportsPage` (partie C) ; les documents
  utilisent `components/app/documents/ClientField.tsx` depuis l'étape 3.

---

## A. Clients

### A1. Liste (`/app/clients`)

1. [~] En-tête « Clients » et bouton « Nouveau client » (ouvre la création). - `pages/app/ClientsPage.tsx`. Écart (navigation, lot 1) : écran de création `/app/clients/nouveau` ; recherche `nom` et `page` de la liste dans l'adresse
2. [~] Recherche « Rechercher un client... » : `GET /clients {search, page}` à chaque frappe, retour en page 1. - `pages/app/ClientsPage.tsx`, `components/app/clients/clientColumns.tsx` (filtre texte de la colonne Nom, délai 300 ms du bloc), `lib/clients.ts` (`buildClientListParams`), `hooks/useClients.ts` (`useClientList`). Écart : le champ est le filtre de la colonne « Nom » (popover en desktop, panneau « Filtres » en mobile) comme sur les autres listes ; recherche espacée de 300 ms au lieu de chaque frappe
3. [x] Colonnes : Nom, Type (Entreprise / Particulier), SIRET, Email, Tél ; tiret si vide. - `components/app/clients/clientColumns.tsx` (SIRET groupé par blocs de chiffres)
4. [~] Clic sur une ligne -> fiche client. - `pages/app/ClientsPage.tsx` (clavier : ligne focusable + Entrée, fourni par DataList). Écart (navigation, lot 1) : écran du client à la place de la liste (`/app/clients/<id>`), focus sur la ligne au retour
5. [x] États chargement (spinner) et vide (« Aucun client trouvé »). - `pages/app/ClientsPage.tsx` (Skeleton et EmptyState de DataList ; état d'erreur avec « Réessayer » en plus)
6. [x] Pagination par 25, « Précédent / Suivant », « Page X / Y », affichée au-delà de 25. - `pages/app/ClientsPage.tsx` (`pagination` de DataList, `CLIENT_PAGE_SIZE`)
7. [~] Retour depuis la fiche ou la création -> liste rechargée. - `hooks/useClients.ts` (chaque mutation invalide `['clients', org]`). Écart (navigation, lot 1) : Retour (écran ou navigateur) remplace la fermeture ; « Créer » revient à l'écran d'origine
8. [~] Mobile : aucune variante (tableau tronqué). - DataList : cartes (nom en titre, type en sous-titre, SIRET, email, téléphone), filtres en panneau. Écart voulu (spec)

### A2. Création de client (`CreateClientForm`, aussi ouverte depuis les documents)

9. [x] Type Entreprise / Particulier (défaut Entreprise). - `components/app/clients/ClientCreateOverlay.tsx`
10. [x] Pays (entreprise) : liste recherchable des pays ISO (France en tête), changement de pays -> SIREN, SIRET, TVA et résultats effacés. - `ClientCreateOverlay.tsx` (ComboboxInput), `lib/clients.ts` (`changeCountry`)
11. [x] Identification France : SIREN (9 chiffres), SIRET (14), TVA intracom, chacun avec un bouton de recherche actif à partir de 9 / 14 / 4 caractères. - `components/app/clients/ClientIdentificationFields.tsx`, `lib/clients.ts` (`canSearch`). Nouveau : Entrée dans le champ lance la recherche
12. [x] Identification UE : TVA intracom + recherche (VIES). Reste du monde : TVA libre, sans recherche. Particulier : pas d'identification. - `ClientIdentificationFields.tsx`, `lib/clients.ts` (`identificationMode`)
13. [x] Recherche : `GET /companies/search?q=` (espaces retirés) ; le 1er résultat remplit raison sociale, TVA, SIREN, SIRET du siège ; pour un SIREN de 9 chiffres, `GET /companies/{siren}` puis sélection automatique du siège (SIRET + adresse). Erreur -> message. - `ClientIdentificationFields.tsx`, `hooks/useClients.ts` (`useCompanyLookup`), `lib/clients.ts` (`applySearchResult`, `applyEtablissement`)
14. [x] Raison sociale (entreprise) ou Nom (particulier), obligatoire : « Créer » désactivé sans nom. - `ClientCreateOverlay.tsx`
15. [x] Adresse de facturation : adresse, complément, code postal, ville, pays (défaut France). Avec un SIREN français trouvé : message « Sélectionnez un établissement ci-dessous pour définir l'adresse » à la place des champs. - `components/app/clients/CreateAddressFields.tsx`, `ClientCreateOverlay.tsx`, `lib/clients.ts` (`hasFrenchSiren`). Le message dit « ci-dessus » : les établissements sont désormais affichés avant l'adresse
16. [~] Suggestions d'adresse (Base adresse nationale, `https://api-adresse.data.gouv.fr/search/?q=...&limit=5`) dès 3 caractères, 300 ms après la frappe, France sans SIREN ; choix -> voie, code postal, ville, pays France, complément vidé. - `CreateAddressFields.tsx`, bloc `SuggestInput`, `hooks/useClients.ts` (`useAddressSuggestions`), `lib/clients.ts` (`parseAddressFeatures`), `lib/apiContext.tsx` (`external`). Écart : navigation au clavier (flèches, Entrée, Échap) ajoutée ; l'appel passe par l'adaptateur d'API (simulé dans l'aperçu)
17. [x] « Entreprise trouvée » : dénomination, forme juridique, SIREN, TVA, code APE, date de création, effectifs et catégorie si connus. - `ClientCreateOverlay.tsx` (Notice succès + DescriptionList)
18. [x] Établissements actifs (nombre, « / N au total » si la liste est tronquée) : SIRET, badge Siège, adresse, APE ; clic -> SIRET et adresse du formulaire. - `components/app/clients/EtablissementChoice.tsx` (bloc `ChoiceList`, « (2 sur 3) »)
19. [x] Résultat VIES (UE sans SIREN) : dénomination, TVA, adresse du siège. - `ClientCreateOverlay.tsx`
20. [x] Contact optionnel : nom, prénom, poste, email, téléphone. - `ClientCreateOverlay.tsx`
21. [x] Profil de facturation : liste (« Aucun profil » + profils), profil par défaut présélectionné ; sans profil : « Aucun profil de facturation. Créez-en un dans Paramètres > Facturation ». - `ClientCreateOverlay.tsx`, `hooks/useBilling.ts` (`useBillingProfiles`), `lib/clients.ts` (`profileLabel`, libellé corrigé, voir constats)
22. [x] Notes internes. - `ClientCreateOverlay.tsx`
23. [x] Enregistrement : `POST /clients {type, name, country_code (FR pour un particulier), siret sans espaces, company_siren si 9 chiffres, vat_number, email et phone du contact, billing_address si une voie est saisie, billing_profile_id, notes}` (champs vides omis), puis `POST /clients/{id}/contacts {..., is_primary: true}` si un champ de contact est rempli. - `hooks/useClients.ts` (`useCreateClient`), `lib/clients.ts` (`buildCreateClientPayload`, `buildPrimaryContactPayload`)
24. [~] Erreur d'enregistrement -> message en tête du formulaire. - `ClientCreateOverlay.tsx` (Notice danger) ; nouveau : toast « Client créé ». Écart (navigation, lot 1) : « Annuler » retiré, Retour le remplace (question de N6 si le formulaire est rempli)
25. [~] Depuis un document : le client créé est sélectionné dans le document et la liste des clients rechargée. Écart assumé (navigation, lot 1, N9) : depuis l'écran d'un devis ou d'une facture, écran normal `/app/clients/nouveau` ; « Créer » revient au document, saisie intacte (mise de côté dans la mémoire de session de l'onglet, `lib/navigationContext.tsx`), client créé choisi ; Retour revient au document intact ; quitter par un autre chemin alors que le document est modifié pose la question de N6. Depuis une fenêtre du lot 2 (Suivi, devis ouvert depuis un contrat) : `newClient(onCreated)` de `components/app/documents/DocumentPanels.tsx`, inchangé
26. [~] Présentation : ancien panneau plein écran dans `LegacyLayer` depuis les documents. - Écran normal au gabarit unique depuis les écrans du lot 1 (navigation, N9) ; overlay du kit empilé seulement depuis les fenêtres du lot 2 ; disponible dans l'aperçu `/kit`

### A3. Fiche client (`ClientPanel`, liste et documents)

27. [x] Chargement : `GET /clients/{id}`, `GET /clients/{id}/contacts`, `GET /billing/profiles` ; « Client introuvable » en cas d'échec. - `components/app/clients/ClientOverlay.tsx`, `hooks/useClients.ts` (`useClient`, `useClientContacts`), `hooks/useBilling.ts` ; ErrorState avec « Réessayer »
28. [~] En-tête : nom, type, SIRET formaté. - `ClientOverlay.tsx`. Écart (navigation, lot 1) : en-tête de l'écran (titre = nom, description = type et SIRET), « Retour » au-dessus, plus de « Fermer »
29. [x] Sauvegarde automatique : chaque champ est enregistré à la sortie (ou Entrée) s'il a changé, `PATCH /clients/{id}` puis relecture de la fiche ; indicateur « Sauvegarde... » / « Sauvegardé » (1,5 s) / « Erreur » (3 s). - blocs `CommitInput`, `CommitTextarea`, `useSaveStatus`, `SaveIndicator` (`components/blocks/AutoSave.tsx`), `hooks/useClients.ts` (`useUpdateClient`)
30. [x] Contacts : liste ; « Ajouter » crée aussitôt un contact vide (`POST /clients/{id}/contacts {first_name: "", last_name: "", is_primary: <premier contact>}`) puis le recharge. - `components/app/clients/ClientContactsSection.tsx` (SettingsList), `hooks/useClients.ts` (`useContactMutations`)
31. [~] Contact : nom, prénom, email, téléphone, poste modifiables en place, chacun enregistré à la sortie (`PATCH /clients/{id}/contacts/{cid}`, valeur vide -> null). - `ClientContactsSection.tsx`. Écart : la liste montre nom, poste, email, téléphone ; « Modifier » (et l'ajout) ouvre un overlay où chaque champ garde la sauvegarde automatique ; inchangé par la navigation lot 1 (une seule couche, N5)
32. [x] Badge « Contact principal ». - `ClientContactsSection.tsx` (SettingsList `isDefault` + nouveau `defaultLabel`)
33. [~] Suppression d'un contact (`DELETE /clients/{id}/contacts/{cid}`), sans confirmation. - `ClientContactsSection.tsx`. Écart : confirmation demandée (ConfirmDialog de SettingsList), comme toute suppression du kit
34. [~] Sans contact : email et téléphone du client affichés dans la section Contacts ; avec contacts : dans « Informations ». - `ClientOverlay.tsx`. Écart : email et téléphone toujours dans « Informations »
35. [x] Profil de facturation : liste « Aucun profil » + profils (délai, type d'échéance, défaut), enregistré au choix (`billing_profile_id`, null pour aucun). - `ClientOverlay.tsx`, `lib/clients.ts` (`profileLabel`)
36. [x] Informations : raison sociale / nom (obligatoire), email, téléphone, TVA intracom (entreprise) ; TVA en lecture seule quand elle vient de l'INSEE (SIREN + TVA connus). - `ClientOverlay.tsx`. Nouveau : un nom vidé n'est pas envoyé (le backend le refuse en 422)
37. [x] Établissement à facturer (entreprise) : SIRET et adresse actuels, « Modifier » ouvre le choix ; « Aucun établissement sélectionné » sans SIRET. - `components/app/clients/ClientAddressSection.tsx`
38. [x] Établissements chargés en arrière-plan (`GET /companies/{siren}`), chargement affiché. - `ClientAddressSection.tsx`, `hooks/useClients.ts` (`useCompany`, cache partagé avec les données INSEE)
39. [x] Choix d'un établissement : SIRET, badges Siège / Fermé (état différent de « A »), adresse, APE ; choix -> `PATCH {siret, billing_address {voie, code_postal, commune, complement: null, pays: "France"}}`. - `ClientAddressSection.tsx` (ChoiceList), `lib/clients.ts` (`etablissementToBillingAddress`, `isEtablissementClosed`)
40. [x] « Saisie libre » : `PATCH {siret: null}` puis adresse, complément, code postal, ville, pays modifiables (sauvegarde automatique dans `billing_address`). - `ClientAddressSection.tsx`
41. [x] Particulier : adresse, complément, code postal, ville modifiables (sauvegarde automatique). - `ClientAddressSection.tsx`
42. [x] Notes internes (sauvegarde automatique). - `ClientOverlay.tsx`
43. [~] Statistiques : devis, facturé, solde (rouge si positif, vert sinon), factures, contrats, payé. - `ClientOverlay.tsx` (DescriptionList + Money). Écart : solde sans couleur. Écart assumé (navigation, lot 1) : section « Documents » en tête de la fiche ; « N devis », « N factures », « N contrats » sont des liens vers les listes filtrées sur le client (`/app/devis?client=<id>`...), plus une ligne « Suivi : Voir les documents » ; un lien n'apparaît que si la page est visible dans la barre latérale (sinon le nombre seul, « Suivi » absent)
44. [~] Mode `compact` (depuis les documents) : notes et statistiques masquées. - Supprimé : la fiche est la même partout. Navigation lot 1 : écran du client depuis le lot 1 ; fenêtre de même contenu seulement depuis les fenêtres du lot 2 (Suivi, Import IA)
45. [x] Données entreprise INSEE si le client a un SIREN. - `components/app/clients/CompanyInfoSections.tsx`

### A4. Données entreprise (`CompanyInfoCard`, dans la fiche)

46. [x] `GET /companies/{siren}` ; chargement ; « Impossible de charger les données entreprise ». - `CompanyInfoSections.tsx` (Skeleton, ErrorState avec « Réessayer »)
47. [x] Identité : dénomination, nom complet (s'il diffère), sigle, SIREN, forme juridique, code juridique, TVA, date de création, catégorie, état. - `CompanyInfoSections.tsx`
48. [x] Badges ESS, Association, Qualiopi, Employeur. - `CompanyInfoSections.tsx` (ToneBadge succès)
49. [x] « Source : registre INSEE - MAJ {date} ». - `CompanyInfoSections.tsx` (description de la section)
50. [x] Siège social : adresse, SIRET, code APE, début d'activité. - `CompanyInfoSections.tsx`
51. [x] Activité : code NAF/APE, section et libellé de section (21 sections). - `CompanyInfoSections.tsx`, `lib/clients.ts` (`nafSectionLabel`)
52. [x] Effectifs et établissements : tranche d'effectif (année), nombre d'établissements ouverts, liste des établissements actifs (SIRET, Siège, Fermé, adresse, APE). - `CompanyInfoSections.tsx` (DataList ; badge « Actif » ajouté)
53. [x] Dirigeants : prénoms et nom, qualité, année de naissance, nationalité. - `CompanyInfoSections.tsx` (DataList)
54. [~] Finances : année, chiffre d'affaires, résultat net (rouge si négatif), arrondis à l'euro. - `CompanyInfoSections.tsx` (DataList + Money). Écart : montants au centime, signe moins sans couleur
55. [x] Conventions collectives : IDCC et lien Légifrance (nouvel onglet). - `CompanyInfoSections.tsx`, bloc `TextLink`, `lib/clients.ts` (`legifranceUrl`)
56. [x] Lien « Plus de détails sur Pappers ». - `CompanyInfoSections.tsx` (action de la section Identité)
57. [~] Mode `hideIdentity` (Ma structure). - Non repris dans la fiche client (inutile) ; `CompanyInfoCard.tsx` est conservé tel quel pour `OrgSettingsPage` (étape 5)

### A5. Combobox client

58. [~] `ClientCombobox` (recherche multi-mots, flèches, Entrée, « Nouveau client »). - Les documents utilisent `components/app/documents/ClientField.tsx` (étape 3). Encore importé par l'ancienne `ImportsPage` : traité avec l'Import IA (partie C)

### A6. Aperçu

59. [x] Nouveau : aperçu public `/kit?ecran=clients` sur données fictives (12 clients, contacts, registre INSEE et adresses simulés : SIREN 812345678, TVA `DE...` pour VIES). - `pages/kit/previewClients.ts`, `pages/kit/previewApi.ts`, `pages/kit/KitScreenPreview.tsx`, `pages/KitPage.tsx`

---

## B. Catalogue

Constats (backend en lecture seule) : routes `api/routes/catalog.py`. L'ancien écran n'utilisait ni
la modification des variantes, liens d'achat et paliers (`PATCH` existants), ni les articles
composés (`/components`), ni la gestion des coefficients (`POST/PATCH/DELETE /catalog/coefficients`,
lecture seule ici) : non ajoutés. Les montants `Decimal` arrivent en chaînes JSON.

### B1. Liste (`/app/catalogue`)

60. [x] En-tête « Catalogue », bouton « Nouvel article ». - `pages/app/CatalogPage.tsx`
61. [~] Recherche « Rechercher un article... » : `GET /catalog/products {search, page}`, retour en page 1. - `pages/app/CatalogPage.tsx`, `components/app/catalog/productColumns.tsx` (filtre texte de la colonne Désignation, délai 300 ms du kit au lieu de chaque frappe), `hooks/useProducts.ts` (`useProductList`), `lib/catalog.ts` (`buildProductListParams`)
62. [~] Bouton « Archives » (bascule) : ajoute `include_archived=true` (articles actifs et archivés listés ensemble), retour en page 1. - `pages/app/CatalogPage.tsx`. Écart : interrupteur « Inclure les archives » dans la barre de la liste
63. [x] Colonnes : Réf., Désignation (badge « Archivé » et nom atténué si archivé), Unité, Prix HT, Prix TTC, TVA, Mode (« {coefficient} ×{valeur} » ou « Fixe »). - `components/app/catalog/productColumns.tsx`. Écart mineur : badge dans une colonne « État », nom non atténué
64. [~] Prix TTC = arrondi(HT x (1 + TVA)) en flottants. - `lib/catalog.ts` (`productTTC`) : règle du backend (TVA arrondie ROUND_HALF_UP au centime puis ajoutée), calcul en centimes ; identique sauf demi-centimes
65. [x] Chargement, liste vide « Aucun article trouvé ». - DataList
66. [x] Pagination par 25 (Précédent / Suivant, « Page x / y ») si plus de 25. - DataList (`pagination`)
67. [~] Mobile : cartes (nom, réf., prix HT, prix TTC). - DataList : titre = désignation, sous-titre = réf., montant = prix HT, badge Archivé, unité et TVA en méta. Écart : prix TTC dans la fiche seulement (sans libellé, un second montant était ambigu sur la carte)
68. [x] Clic sur une ligne -> fiche article. - `pages/app/CatalogPage.tsx`
69. [x] Lien direct `/app/catalogue/{id}` : la fiche s'ouvre d'emblée. - `pages/app/CatalogPage.tsx` (`initialTarget`), `lib/catalog.ts` (`productIdFromPath`)
70. [x] Fermeture de la fiche : liste rechargée. - `hooks/useProducts.ts` : chaque écriture invalide `catalog` (liste, fiche, recherches d'articles des documents)

### B2. Création (`NewProductModal`)

71. [x] Champs : Désignation (obligatoire), Référence, Unité (unités de l'organisation ou saisie libre), Prix unitaire HT, TVA (20, 10, 5,5, 2,1, 0 ; 20 par défaut). - `components/app/catalog/ProductCreateOverlay.tsx`, `components/app/UnitCombobox.tsx` (réécrit sur le combobox du kit). Taux : ceux de l'organisation (`GET /billing/vat-rates`), mêmes valeurs par défaut
72. [x] `POST /catalog/products {name, reference?, unit?, unit_price?, vat_rate, sale_price_mode: "fixed", is_in_catalog: true}`. - `lib/catalog.ts` (`buildNewProductPayload`), `hooks/useProducts.ts` (`useCreateProduct`). Virgule décimale acceptée
73. [x] Erreur de l'API affichée en tête du formulaire ; « Annuler », « Créer » (chargement). - `ProductCreateOverlay.tsx` (Notice)
74. [x] Après création : la fiche du nouvel article s'ouvre, liste rechargée. - `pages/app/CatalogPage.tsx`

### B3. Fiche article (`ProductDetailModal`, liste et documents)

75. [x] Chargement `GET /catalog/products/{id}` ; « Article introuvable ». - `components/app/catalog/ProductOverlay.tsx`. Écart mineur : l'ancien panneau se fermait sur erreur, le nouveau affiche l'erreur avec « Réessayer »
76. [~] En-tête : désignation modifiable en place (vide refusée), référence modifiable (« + Réf. », vide -> null), badges « Archivé » et coefficient. - `ProductOverlay.tsx` : champs « Désignation » et « Référence » de la section Informations ; titre, référence et mode de prix en en-tête, badge Archivé en statut
77. [~] Six cartes « éditables au clic » : Prix HT, Prix TTC, Prix achat, TVA (liste), Unité, Compte (propriétaire et comptable seulement), chacune enregistrée à la sortie (`PATCH /catalog/products/{id} {champ}` ; vide -> null), Entrée valide, Échap annule. - `ProductOverlay.tsx` (champs toujours éditables, `CommitInput` / `CommitMoneyInput` ajouté au bloc `AutoSave`, `SelectInput`, `UnitCombobox`), `lib/catalog.ts` (`canSeeAccountCode`, `parseAmountInput`). Écart : Échap ferme l'overlay au lieu d'annuler la saisie ; indicateur « Sauvegardé » ; saisie illisible ignorée
78. [x] Prix TTC saisi -> prix HT = arrondi(TTC / (1 + TVA)) enregistré. - `lib/catalog.ts` (`htFromTTC`, formule `unitPriceFromTTC` des documents)
79. [x] Description modifiable (zone de texte, vide -> null, « Aucune description »). - `ProductOverlay.tsx` (section Description, `CommitTextarea`)
80. [x] Indicateur de sauvegarde pendant l'enregistrement. - `SaveIndicator`
81. [~] Erreur d'enregistrement ignorée. - Écart : « Erreur de sauvegarde » affichée (bloc `AutoSave`)
82. [x] « Archiver » (confirmation « L'article ne sera plus visible dans le catalogue mais restera dans l'historique. ») : `DELETE /catalog/products/{id}` puis fermeture. - `ProductOverlay.tsx` (ConfirmDialog destructif, pied de l'overlay)
83. [x] « Désarchiver » si archivé : `PATCH /catalog/products/{id}/unarchive`. - `ProductOverlay.tsx`
84. [x] Onglets Variantes / Achats / Paliers. - `components/app/catalog/ProductSubLists.tsx` (bloc `Tabs`)
85. [~] Ouverte depuis les documents (« Modifier l'article ») dans `LegacyLayer`, indisponible dans l'aperçu. - `components/app/documents/DocumentPanels.tsx` : une seule couche par-dessus l'écran d'un devis ou d'une facture (navigation lot 1, transitoire jusqu'au lot 2), overlay empilé depuis les fenêtres du lot 2, disponible dans l'aperçu

### B4. Variantes client

86. [x] `GET /catalog/products/{id}/variants` ; compteur « n variante(s) client » ; « Aucune variante client ». - `ProductSubLists.tsx` (SettingsList, titre « Variantes client (n) »), `hooks/useProducts.ts` (`useVariants`)
87. [~] Tableau : client, réf. client, désignation client, mode de prix (Hérité, Fixe, coefficient), prix si fixe. - `ProductSubLists.tsx` : client en libellé, le reste en ligne de détail
88. [~] Suppression sans confirmation (`DELETE .../variants/{vid}`), erreur ignorée. - Écart : confirmation (SettingsList) et message d'échec
89. [x] Ajout : client (obligatoire, 100 premiers clients), réf. client, désignation client, mode Hériter / Fixe / Coefficient, prix HT si Fixe ; `POST .../variants {client_id, override_reference?, override_name?, price_mode, unit_price?}` ; erreur affichée. - `ProductSubLists.tsx` (`AddDialog`, `Tabs` pour le mode), `lib/catalog.ts` (`buildVariantPayload`), `useClientOptions`
90. [!] Mode « Coefficient » d'une variante sans choix du coefficient (aucun `price_coefficient_id` envoyé, à l'identique). - Reproduit tel quel ; à compléter (le schéma accepte `price_coefficient_id`)

### B5. Achats liés

91. [x] `GET .../purchase-links` ; « n lien(s) achat » ; « Aucun lien achat fournisseur ». - `ProductSubLists.tsx` (`usePurchaseLinks`)
92. [~] Tableau : fournisseur (badge « Défaut »), réf., achat HT, mode de vente, vente HT (fixe, ou achat x coefficient). - `ProductSubLists.tsx` : badge « Par défaut » de SettingsList, détail en ligne ; `lib/catalog.ts` (`purchaseSalePrice`, arrondi au centime)
93. [~] Suppression sans confirmation (`DELETE .../purchase-links/{lid}`). - Écart : confirmation et message d'échec
94. [x] « Lier un achat » : réf. fournisseur, prix d'achat HT, mode Coefficient (liste `GET /catalog/coefficients`) ou Prix fixe, « Achat par défaut » ; `POST .../purchase-links`. - `ProductSubLists.tsx`, `lib/catalog.ts` (`buildPurchaseLinkPayload`), `useCoefficients` (chargé à l'ouverture du formulaire)
95. [!] Aucun choix de fournisseur (`supplier_id`) dans le formulaire, à l'identique. - Reproduit tel quel

### B6. Paliers de remise par quantité

96. [x] `GET .../quantity-discounts` ; « n palier(s) » ; « Aucun palier de remise quantité ». - `ProductSubLists.tsx` (`useQuantityDiscounts`)
97. [~] Tableau : quantité min., remise (« -x % »), client (« Tous »). - `ProductSubLists.tsx` (« À partir de 10 : -5 % », client en détail), `lib/catalog.ts` (`discountLabel`)
98. [~] Suppression sans confirmation. - Écart : confirmation et message d'échec
99. [x] Ajout : quantité minimum (> 0, obligatoire), remise en % (0,01 à 100, obligatoire), client ou « Tous les clients » ; `POST .../quantity-discounts {min_quantity, discount_percent, client_id?}`. - `ProductSubLists.tsx`, `lib/catalog.ts` (`isDiscountValid`, `buildDiscountPayload`)

### B7. Composants et aperçu

100. [x] `UnitCombobox` (unités `GET /billing/units`, saisie libre). - `components/app/UnitCombobox.tsx` réécrit sur `ComboboxInput` (même nom de fichier)
101. [~] `ProductAutocomplete`. - Utilisé seulement par l'ancienne `ImportsPage` : traité avec l'Import IA (partie C). Les documents utilisent la recherche de `LineEditor` (`useProductSearch`)
102. [x] Nouveau : aperçu public `/kit?ecran=catalogue` (14 articles dont un archivé et un sans prix, variantes, achats, paliers et coefficients simulés). - `pages/kit/previewCatalog.ts`, `pages/kit/previewApi.ts`, `pages/kit/KitScreenPreview.tsx`, `pages/KitPage.tsx`

---

## C. Import IA

Constats (backend en lecture seule : `api/routes/document_imports.py`, `services/document_import.py`,
`services/import_to_catalog.py`) :
- **« Importer dans le catalogue » ne pouvait pas fonctionner** : l'écran envoyait
  `line_id` = position de la ligne (nombre) alors que le schéma `LineAction.line_id` est une
  chaîne (Pydantic v2 refuse un entier : 422) et que le service cherche la ligne par son
  identifiant (UUID) ; et il lisait `{suggestions: [...]}` alors que `GET /catalog-suggestions`
  renvoie une liste par ligne (`[{line_id, import_action, suggestions: [{product_id,
  product_name, score}]}]`) : aucune suggestion ne s'affichait. Le nouvel écran envoie
  l'identifiant de ligne et lit la vraie réponse (point 140). Non testé connecté.
- **Valider un import en « commande »** (bon de commande, bon de livraison, type par défaut)
  appelle `import_as_order`, qui écrit dans la table `orders` supprimée en 0030 : échec côté
  backend (déjà signalé en 4a). Le front envoie la même requête qu'avant.
- La validation crée le document depuis `corrected_json` seul (`corrected_json or extracted`) :
  sans ligne mappée, l'ancien écran envoyait `lignes: []` et le document était créé sans lignes.
  Comportement conservé, désormais signalé par un avertissement (point 131).
- Les lignes mappées ne sont pas relues à la réouverture (le `corrected_json` sauvegardé n'est
  pas rechargé dans le mapping) : comportement d'origine conservé.

### C1. Liste (`/app/imports`)

103. [x] En-tête « Import IA », bouton « Importer » (envoi d'un document). - `pages/app/ImportsPage.tsx`
104. [x] `GET /imports {page, page_size: 25, search?, status?}`. - `hooks/useImports.ts` (`useImportList`), `lib/imports.ts` (`buildImportListParams`)
105. [x] Filtre texte « Fichier, client... » (recherche serveur, délai 300 ms, retour en page 1). - `components/app/imports/importColumns.tsx` (filtre de la colonne Fichier), DataList
106. [x] Filtre de statut multiple (En attente, Validé, Rejeté) : un seul statut envoyé au serveur, plusieurs filtrés sur la page. - `importColumns.tsx`, `lib/imports.ts` (`filterImportsByStatus`), libellés du registre `lib/status.ts`
107. [~] Compteur « n filtre(s) » dans l'en-tête et bouton de filtres mobile avec pastille. - DataList : bouton « Filtres (n) » en mobile, indicateurs des colonnes filtrées en desktop
108. [x] Colonnes : fichier (icône), type, client (destinataire extrait), TTC, confiance (vert >= 80 %, orange >= 50 %, rouge sinon), statut, date et heure. - `importColumns.tsx`, `lib/imports.ts` (`confidenceInfo`). Écart mineur : sans icône devant le fichier
109. [x] Extraction en cours : « Extraction en cours... », autres colonnes à « - », ligne non cliquable. - `importColumns.tsx` (`whenDone`), `lib/imports.ts` (`importState`, `isExtracting`), `ImportsPage.tsx`. Écart : un clic affiche « Extraction en cours » au lieu de ne rien faire
110. [x] Erreur d'extraction : badge « Erreur » et message tronqué (texte complet au survol). - `importColumns.tsx`
111. [x] Rafraîchissement toutes les 5 s tant qu'un import est en extraction. - `hooks/useImports.ts` (`refetchInterval`, `EXTRACTING_REFRESH_MS`)
112. [x] Chargement, « Aucun import trouvé », pagination (« Page x / y »). - DataList
113. [x] Mobile : cartes (fichier, statut, message d'erreur, type, confiance, client, TTC). - DataList : titre = fichier, badge = statut (et erreur), sous-titre = type, montant = TTC, confiance, client et date en méta
114. [~] Envoi d'un document (`ImportDocumentModal`, type « commande ») : glisser-déposer ou choix d'un PDF / image, aperçu de l'image, `POST /ai/extract-document` (multipart), erreur affichée, liste rechargée. - `components/app/ImportOverlay.tsx` (étape 3, `documentType="order"`), `useExtractDocument`. Écart : nom du fichier au lieu de la vignette de l'image

### C2. Détail (overlay)

115. [x] `GET /imports/{id}` ; chargement ; en-tête : nom du fichier, badges confiance et statut. - `components/app/imports/ImportDetailOverlay.tsx`. Nouveau : type du document en sous-titre
116. [x] « Voir le fichier » / « Masquer » : `GET /imports/{id}/file` chargé à la demande (blob authentifié), affiché à côté des données en desktop (dessus en mobile), « Impossible de charger le fichier ». - `ImportDetailOverlay.tsx`, `hooks/useImports.ts` (`useImportFile`, URL libérée au démontage), `lib/orgApi.ts` (`orgBlob`), `lib/apiContext.tsx` (`blob`), bloc `FilePreview` (nouveau)
117. [x] Télécharger le fichier source (`orgDownload /imports/{id}/file`). - `ImportDetailOverlay.tsx` (IconButton)
118. [x] Administrateur Kerpta : modèle, tokens en entrée et en sortie, durée. - `ImportDetailOverlay.tsx` (section « Extraction », `useAuthStore.isAdmin`)
119. [~] « Détecté par l'IA » (fond ambre) : type, émetteur et destinataire (nom, SIRET ou SIREN, TVA, adresse), numéro, date, échéance, référence. - `ImportDetailOverlay.tsx` (DescriptionList). Écart : section neutre avec une description au lieu du fond coloré ; dates formatées
120. [x] « Vos informations », initialisées depuis l'extraction : type (liste des 8 types), client, numéro, date d'émission, date d'échéance, référence, N° de commande (masqué pour un bon de commande). - `ImportDetailOverlay.tsx`, `lib/imports.ts` (`importToForm`, `showOrderNumber`, `DOC_TYPE_OPTIONS`)
121. [~] Client : `ClientCombobox` et coche verte quand un client est choisi. - `components/app/documents/ClientField.tsx` (enrichi : libellé et caractère obligatoire paramétrables), bouton « Voir le client » (fiche empilée) à la place de la coche
122. [x] Import rejeté : champs et mapping désactivés, plus de sauvegarde automatique. - `ImportDetailOverlay.tsx` (`readOnly`), `LineMapper.tsx` (`readOnly`)
123. [~] Sauvegarde automatique 800 ms après la dernière modification : `PATCH /imports/{id} {doc_type, client_id, doc_number, doc_date, doc_due_date, reference, order_number}` (vides omis) + `corrected_json {document, meta, lignes (avec quote_id)}` si au moins une ligne mappée ; erreurs silencieuses. - `ImportDetailOverlay.tsx` (`AUTOSAVE_MS`), `lib/imports.ts` (`buildImportPatch`), `useImportMutations.save`. Écarts : indicateur « Sauvegardé / Erreur de sauvegarde » ; plus de PATCH à l'ouverture sans modification (l'ancien écran renvoyait les valeurs chargées)
124. [x] « Valider et créer » (en attente, type choisi) : `POST /imports/{id}/validate {action: "create", target_type (facture, avoir, relevé, acompte -> invoice ; devis, proforma -> quote ; sinon order), client_id, corrected_json {document, meta, lignes (sans quote_id)}, quote_ids}` puis fermeture. - `lib/imports.ts` (`docTypeToTarget`, `buildValidatePayload`, `quoteIdsFromMapped`), `ImportDetailOverlay.tsx`. Écart : succès et échec annoncés (l'échec était silencieux)
125. [x] `quote_ids` : devis d'origine uniques des lignes mappées depuis un devis, `null` s'il n'y en a pas. - `lib/imports.ts` (`quoteIdsFromMapped`), testé
126. [x] « Rejeter » (en attente) : `POST /imports/{id}/reject`, détail relu. - `ImportDetailOverlay.tsx`
127. [~] « Supprimer » : `confirm()` natif « Supprimer définitivement cet import et son fichier source ? », `DELETE /imports/{id}`, `alert()` en cas d'erreur. - `ImportDetailOverlay.tsx` (ConfirmDialog destructif, toast d'erreur)
128. [x] Totaux extraits : HT, TVA, TTC, IBAN, mode de paiement. - `ImportDetailOverlay.tsx` (section « Totaux »)
129. [~] Administrateur : « Prompt / Réponse IA » repliable (prompt envoyé, JSON extrait). - `ImportDetailOverlay.tsx` (section avec « Afficher / Masquer »), bloc `CodeBlock` (nouveau)
130. [x] « Fermer ». - Pied de l'overlay (`DocumentFooter`)

### C3. Mapping des lignes (`LineMapper`)

131. [~] Section « Lignes (n) » (si l'import a des lignes), badge « Mappées ». - `ImportDetailOverlay.tsx`. Écart : le badge (toujours affiché dès l'ouverture) est remplacé par le compteur « x/n lignes mappées » et, sans ligne mappée sur un import en attente, un avertissement : le document serait créé sans lignes
132. [x] Chaque ligne IA : désignation, référence, confiance, « qté x PU = total HT » (total extrait, sinon calculé), unité, TVA. - `components/app/imports/LineMapper.tsx`, `lib/imports.ts` (`importLineTotal`)
133. [x] Ligne non mappée : recherche « Rechercher un article, un devis... » (délai 300 ms) : lignes de devis du client non archivés (statut affiché brouillon, envoyé, expiré, accepté : `IMPORT_QUOTE_STATUSES`, `lib/imports.ts` ; 20 ; chargées même sans saisie), groupées par devis (« n lignes - Tout importer », lignes dépliables), articles du client et catalogue général (dès 1 caractère, 10 chacun), « Saisie libre : Utiliser les valeurs IA » ; « Utiliser les valeurs IA directement ». - `LineMapper.tsx` (`LineSearch`, bloc `PickList` nouveau), `hooks/useImports.ts` (`useLineSearch` : `GET /catalog/products {search, page_size: 10[, client_id]}`, `GET /quotes/lines {client_id, status, page_size: 20, search?}`), `lib/imports.ts` (`groupQuoteLines`). Écart : liste posée sous le champ (et non menu flottant), fermée par Échap ou le bouton de fermeture
134. [x] Sous-lignes créées : article (quantité de la ligne IA, unité, prix, TVA de l'article, libellé = référence ou nom), article client, ligne de devis (valeurs du devis, « DV-... Ln »), saisie libre (désignation, quantité ou 1, unité ou « u », prix ou 0, TVA ou 20 %). - `lib/imports.ts` (`makeCatalogSub`, `makeQuoteLineSub`, `quoteResultToSub`, `makeFreeSub`), testé
135. [x] Plusieurs lignes par ligne IA : « Ajouter » (même recherche), retrait d'une sous-ligne quand il y en a plusieurs, « Réinitialiser » (retour à la recherche), compteur « n lignes ». - `LineMapper.tsx`, `lib/imports.ts` (`addSub`, `removeSub`, `resetLine`), testé
136. [x] Sous-ligne modifiable : badge de source (Catalogue, Article client, Devis DV-... Ln, Saisie libre) et libellé, description, quantité, unité, PU HT, TVA (taux usuels + taux courant s'il est autre). - `LineMapper.tsx` (`SubEditor`, `DecimalInput` : virgule acceptée). Taux : ceux de l'organisation
137. [x] « Tout en saisie libre ». - `LineMapper.tsx`, `lib/imports.ts` (`freeMappings`)
138. [x] « Importer un devis » (client requis ; sinon indication « Choisissez un client ») : jusqu'à 10 devis du client, de la société, non archivés, plus récents d'abord, au statut affiché brouillon, envoyé, expiré ou accepté (`IMPORT_QUOTE_STATUSES` envoyé tel quel à `GET /quotes`, qui accepte la liste) ; la saisie filtre par numéro de devis (délai 300 ms ; le libellé du champ, « Rechercher un devis (numéro, client) », annonce aussi le client, déjà fixé par l'import) ; avec leurs lignes (`GET /quotes`, puis `GET /quotes/{id}` pour chacun) ; choisir un devis associe à chaque ligne IA la meilleure ligne libre du devis (référence +100, mots communs jusqu'à +50, prix à 5 % +30 ou 15 % +15, quantité +10, seuil 20) sinon la saisie libre ; une ligne de devis isolée va à la première ligne IA non mappée. - `LineMapper.tsx` (`QuoteImportPanel`), `hooks/useImports.ts` (`useQuotesWithLines`), `lib/imports.ts` (`autoMatchQuoteLines`, `matchScore`, `targetForQuoteLine`), testé. Historique : marqué fait alors que le panneau ne trouvait jamais rien (`GET /quotes` ne lisait qu'un seul statut) ; réparé côté serveur par le sujet `recherche-client-listes` (`a33d554`, non déployé), écran inchangé, non essayé en session réelle
139. [x] Compteur « x/n lignes mappées ». - `LineMapper.tsx` (`mappedCount`)

### C4. Import dans le catalogue

140. [~] Bouton « Importer dans le catalogue » (dépliant) : client associé (initialisé avec le client de l'import), une ligne par ligne extraite (désignation, référence, PU HT), action (Article client par défaut, Catalogue général, Lier à un existant, Ignorer), article existant (recherche dans le catalogue et les articles du client), suggestion (« Match : nom » + accepter -> lien), « Tout en article client », « Tout au catalogue », « Valider l'import » (`POST /imports/{id}/catalog {client_id, line_actions: [{line_id, action, existing_product_id?}]}`), légende des badges. - `components/app/imports/CatalogImportSection.tsx`, `lib/imports.ts` (`initLineActions`, `setAllActions`, `buildCatalogImportPayload`, `bestSuggestions`, `canImportToCatalog`), `hooks/useImports.ts` (`useCatalogSuggestions`, `toCatalog`). **Écarts (réparation)** : `line_id` = identifiant de la ligne (le backend le cherche par id ; la position, un nombre, était refusée), suggestions lues dans le vrai format de la réponse (meilleur score par ligne) ; « Valider l'import » bloqué tant qu'un « Lier à un existant » n'a pas d'article ; succès et échec annoncés (`alert()` avant) ; légende supprimée (les actions sont écrites en toutes lettres) ; recherche d'article dès 2 caractères (recherche des documents)

### C5. Composants et aperçu

141. [x] Nouveau : aperçu public `/kit?ecran=imports` (5 imports : en attente avec 4 lignes, extraction en cours, validé, rejeté, erreur d'extraction ; fichier source simulé ; suggestions ; devis du client c2 pour « Importer un devis »). - `pages/kit/previewImports.ts`, `pages/kit/previewApi.ts` (`/quotes/lines`, statuts multiples et `client_id` sur `/quotes`), `KitScreenPreview.tsx`, `KitPage.tsx`. Sections administrateur non visibles dans l'aperçu (`isAdmin` nul)
142. [x] Supprimés (plus importés nulle part, vérifié par grep) : `components/app/LineMapper.tsx`, `ImportDocumentModal.tsx`, `ProductAutocomplete.tsx`, `ClientCombobox.tsx`, `ColumnFilter.tsx`, `MobileFilterPanel.tsx`

---

## D. Bilan et points en suspens

Partie A (Clients) : 59 points, 47 à l'identique `[x]`, 12 avec un écart assumé `[~]`, 0 en suspens.

Partie B (Catalogue) : 43 points (60 à 102), 26 `[x]`, 15 `[~]`, 2 `[!]` reproduits tels quels
(variante en mode coefficient sans coefficient, lien d'achat sans fournisseur), 0 en suspens.
Supprimé : ancienne `CatalogPage` (`NewProductModal`, `ProductDetailModal`), ancien
`UnitCombobox` (remplacé en place).

Supprimé : `components/app/ClientPanel.tsx`, export `CreateClientForm` (ancienne `ClientsPage`).
Conservés : `CompanyInfoCard.tsx` (OrgSettingsPage, étape 5), `ModalOverlay.tsx` (réglages,
BillingProfileModal, ancien Catalogue), `ClientCombobox.tsx` (ancienne ImportsPage).

Partie C (Import IA) : 40 points (103 à 142), 31 `[x]`, 9 `[~]`, 0 en suspens. Fonction réparée
côté front avec les routes existantes : import dans le catalogue (point 140). Fonction encore cassée
côté backend : validation en commande (`orders` supprimée).

Total : 142 points, 104 `[x]`, 36 `[~]`, 2 `[!]` reproduits tels quels, **0 en suspens**.

Composants supprimés à l'étape 4b : `ClientPanel`, export `CreateClientForm`, ancienne
`CatalogPage` (`NewProductModal`, `ProductDetailModal`), ancien `UnitCombobox` (réécrit en place),
`LineMapper`, `ImportDocumentModal`, `ProductAutocomplete`, `ClientCombobox`, `ColumnFilter`,
`MobileFilterPanel`. Conservés (encore importés par les pages de réglages, étape 5) :
`CompanyInfoCard`, `ModalOverlay`, `PageLayout`, `BillingProfileModal` (et `LegacyLayer`, qui
n'héberge plus que ce dernier).
