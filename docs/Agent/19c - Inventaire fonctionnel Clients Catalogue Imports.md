# 19c - Inventaire fonctionnel : Clients, Catalogue, Import IA

Étape 4b de la refonte UI (`19 - Refonte UI.md`). Relevé fait le 2026-12-10 sur les fichiers
d'origine, avant réécriture :
- Clients : `pages/app/ClientsPage.tsx` (734 lignes, liste + `CreateClientForm`),
  `components/app/ClientPanel.tsx` (610, fiche client), `components/app/CompanyInfoCard.tsx`
  (489, données INSEE), `components/app/ClientCombobox.tsx` (172), `components/app/ModalOverlay.tsx`.
- Catalogue : partie B (à relever).
- Import IA : partie C (à relever).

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

1. [x] En-tête « Clients » et bouton « Nouveau client » (ouvre la création). - `pages/app/ClientsPage.tsx`
2. [~] Recherche « Rechercher un client... » : `GET /clients {search, page}` à chaque frappe, retour en page 1. - `pages/app/ClientsPage.tsx`, `components/app/clients/clientColumns.tsx` (filtre texte de la colonne Nom, délai 300 ms du bloc), `lib/clients.ts` (`buildClientListParams`), `hooks/useClients.ts` (`useClientList`). Écart : le champ est le filtre de la colonne « Nom » (popover en desktop, panneau « Filtres » en mobile) comme sur les autres listes ; recherche espacée de 300 ms au lieu de chaque frappe
3. [x] Colonnes : Nom, Type (Entreprise / Particulier), SIRET, Email, Tél ; tiret si vide. - `components/app/clients/clientColumns.tsx` (SIRET groupé par blocs de chiffres)
4. [x] Clic sur une ligne -> fiche client. - `pages/app/ClientsPage.tsx` (clavier : ligne focusable + Entrée, fourni par DataList)
5. [x] États chargement (spinner) et vide (« Aucun client trouvé »). - `pages/app/ClientsPage.tsx` (Skeleton et EmptyState de DataList ; état d'erreur avec « Réessayer » en plus)
6. [x] Pagination par 25, « Précédent / Suivant », « Page X / Y », affichée au-delà de 25. - `pages/app/ClientsPage.tsx` (`pagination` de DataList, `CLIENT_PAGE_SIZE`)
7. [x] Fermeture de la fiche ou de la création -> liste rechargée. - `hooks/useClients.ts` (chaque mutation invalide `['clients', org]`)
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
24. [x] Erreur d'enregistrement -> message en tête du formulaire ; « Annuler » ferme. - `ClientCreateOverlay.tsx` (Notice danger) ; nouveau : toast « Client créé »
25. [x] Depuis un document : le client créé est sélectionné dans le document et la liste des clients rechargée. - `components/app/documents/LegacyPanels.tsx` (`newClient(onCreated)`)
26. [~] Présentation : ancien panneau plein écran dans `LegacyLayer` depuis les documents. - Overlay du kit empilé au-dessus du document (Échap ferme le plus haut), disponible dans l'aperçu `/kit`

### A3. Fiche client (`ClientPanel`, liste et documents)

27. [x] Chargement : `GET /clients/{id}`, `GET /clients/{id}/contacts`, `GET /billing/profiles` ; « Client introuvable » en cas d'échec. - `components/app/clients/ClientOverlay.tsx`, `hooks/useClients.ts` (`useClient`, `useClientContacts`), `hooks/useBilling.ts` ; ErrorState avec « Réessayer »
28. [x] En-tête : nom, type, SIRET formaté. - `ClientOverlay.tsx` (titre + description de l'Overlay)
29. [x] Sauvegarde automatique : chaque champ est enregistré à la sortie (ou Entrée) s'il a changé, `PATCH /clients/{id}` puis relecture de la fiche ; indicateur « Sauvegarde... » / « Sauvegardé » (1,5 s) / « Erreur » (3 s). - blocs `CommitInput`, `CommitTextarea`, `useSaveStatus`, `SaveIndicator` (`components/blocks/AutoSave.tsx`), `hooks/useClients.ts` (`useUpdateClient`)
30. [x] Contacts : liste ; « Ajouter » crée aussitôt un contact vide (`POST /clients/{id}/contacts {first_name: "", last_name: "", is_primary: <premier contact>}`) puis le recharge. - `components/app/clients/ClientContactsSection.tsx` (SettingsList), `hooks/useClients.ts` (`useContactMutations`)
31. [~] Contact : nom, prénom, email, téléphone, poste modifiables en place, chacun enregistré à la sortie (`PATCH /clients/{id}/contacts/{cid}`, valeur vide -> null). - `ClientContactsSection.tsx`. Écart : la liste montre nom, poste, email, téléphone ; « Modifier » (et l'ajout) ouvre un overlay où chaque champ garde la sauvegarde automatique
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
43. [~] Statistiques : devis, facturé, solde (rouge si positif, vert sinon), factures, contrats, payé. - `ClientOverlay.tsx` (DescriptionList + Money). Écart : solde sans couleur
44. [~] Mode `compact` (depuis les documents) : notes et statistiques masquées. - Supprimé : la fiche empilée est la même partout (overlay défilant)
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

(à relever)

---

## C. Import IA

(à relever)

---

## D. Bilan et points en suspens

Partie A (Clients) : 59 points, 47 à l'identique `[x]`, 12 avec un écart assumé `[~]`, 0 en suspens.

Supprimé : `components/app/ClientPanel.tsx`, export `CreateClientForm` (ancienne `ClientsPage`).
Conservés : `CompanyInfoCard.tsx` (OrgSettingsPage, étape 5), `ModalOverlay.tsx` (réglages,
BillingProfileModal, ancien Catalogue), `ClientCombobox.tsx` (ancienne ImportsPage).

(Parties B et C à compléter.)
