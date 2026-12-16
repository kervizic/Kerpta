# 19d - Inventaire fonctionnel : Réglages

Étape 5 de la refonte UI (`19 - Refonte UI.md`). Relevé fait le 2026-12-10 sur les fichiers
d'origine, avant réécriture, page par page (des plus simples aux plus lourdes) :
- Modules : `pages/app/ModulesPage.tsx` (91 lignes), `stores/moduleStore.ts`.
- Stockage : `pages/app/StorageSettingsPage.tsx` (394).
- Clés API : `pages/app/ConfigApiKeysPage.tsx` (715, super-admin).
- Intelligence artificielle : `pages/app/ConfigAiPage.tsx` (842, super-admin).
- Vente : `pages/app/InvoiceSettingsPage.tsx` (672) + `components/app/BillingProfileModal.tsx` (400).
- Documents : `pages/app/DocumentSettingsPage.tsx` (1280).
- Ma structure : `pages/app/OrgSettingsPage.tsx` (1779) + `components/app/CompanyInfoCard.tsx` (489).

Même format que `19a`, `19b` et `19c` : c'est la checklist de non-régression. Chaque point est
coché avec le fichier qui le porte dans la nouvelle version. Chemins relatifs à `frontend/src/`.

Légende : `[x]` couvert, `[~]` couvert avec un écart assumé (décrit), `[ ]` en suspens,
`[!]` fonction cassée à l'origine (backend), reproduite telle quelle et signalée.

**Bilan (2026-12-10)** : 130 points, 84 `[x]`, 43 `[~]`, 3 `[!]` (stockage OAuth sans `auth_url`,
choix SFTP ignoré, secret S3 effacé s'il n'est pas ressaisi : backend), **0 en suspens**.
Ajout du 2026-12-16 : point 113a (date de dernière synchronisation de Ma structure), livré le
même jour.

## Disposition commune (toutes les pages)

- `components/app/settings/SettingsPage.tsx` : `Page` (titre, sous-titre, indicateur de
  sauvegarde automatique à droite du titre) puis une suite de `Section` ; « Accès réservé »,
  chargement et erreur de la page rendus par la disposition, jamais par la page.
- Listes CRUD : bloc `SettingsList` (libellé, détail, badges, actions propres, « Ajouter »,
  « Modifier », « Supprimer » confirmé).
- Interrupteurs : bloc `SwitchList` (nouveau, sur le Switch @fluid).
- Édition : `components/app/settings/SettingsFormOverlay.tsx` (Overlay, pied « Annuler » puis
  « Enregistrer », ou « Ajouter » à la création ; erreur en `Notice` en tête du formulaire).
- Droits : `components/app/shell/access.tsx` (`useAccess`), fourni par la coque (rôle,
  super-admin, organisation) ; l'aperçu `/kit` fournit des droits fictifs.
- Données : un fichier de hooks par domaine (`hooks/useModules.ts`, `useStorage.ts`, ...),
  accès API par `lib/apiContext.tsx`, enrichi de `put` et de `admin` (client `/api/admin`).

---

## A. Modules (`/app/org/modules`)

1. [x] Accès : propriétaire de l'organisation uniquement ; sinon « Seul le propriétaire peut gérer les modules. » - `pages/app/ModulesPage.tsx` (`SettingsPage allowed`, état « Accès réservé »). Sans organisation active : l'ancien écran n'affichait rien, le nouveau affiche l'accès réservé
2. [x] Chargement (spinner tant que le store charge). - `ModulesPage.tsx` (`loading` de `SettingsPage`, squelette)
3. [x] En-tête « Modules », sous-titre « Activez ou désactivez les modules visibles dans la navigation. » (accents rétablis). - `ModulesPage.tsx`
4. [x] Quatre sections (Ventes, Achats, RH, Comptabilité) depuis `MODULE_DEFINITIONS`, chacune avec un interrupteur de section et ses sous-modules. - `ModulesPage.tsx`, `lib/modules.ts` (`moduleSwitches`), bloc `SwitchList`
5. [x] Sous-modules inactifs (grisés, non cliquables) quand la section est coupée. - `lib/modules.ts` (`disabled: !sectionOn`), `SwitchList`
6. [x] Règle « clé absente = module actif ». - `lib/modules.ts` (`isModuleEnabled`), `stores/moduleStore.ts`
7. [~] Bascule : mise à jour optimiste du store (la navigation suit aussitôt), `PATCH /organizations/{org}/modules` avec la configuration complète, retour à l'état précédent en cas d'échec. - `hooks/useModules.ts` (`useModuleToggle`), `lib/modules.ts` (`toggleModule`). Écart : l'échec affiche un toast « Module non modifié » (l'ancien revenait en arrière sans rien dire) ; `setModule` retiré du store (seul usage)
8. [x] Clavier : chaque interrupteur est focusable, Espace bascule (l'ancien écran utilisait des boutons). - `SwitchList`
9. [~] Mobile : une colonne, lignes de 48 px minimum. - `SwitchList`

## B. Stockage (`/app/config/stockage`)

Constats (backend en lecture seule) : `POST /storage/connect` ne renvoie jamais `auth_url` pour
Google Drive, OneDrive et Dropbox (il enregistre une connexion vide et répond `{id, status}`) :
l'ancien écran partait vers `/undefined`. Le choix SFTP n'est pas transmis comme fournisseur
(`provider` reste `ftp`, `use_sftp` ignoré par `_build_credentials`), ni le répertoire
(`base_path` lu depuis `path` : oui, conservé).

10. [x] En-tête « Stockage externe » et sous-titre. - `pages/app/StorageSettingsPage.tsx`
11. [x] Encadré « Comment ça marche ? » (dossier dédié `Kerpta/`). - `StorageSettingsPage.tsx` (`Notice` info)
12. [x] Chargement : `GET /storage/connections` ; liste vide si la route échoue (pas d'erreur affichée), spinner pendant le chargement. - `hooks/useStorage.ts` (`useStorageConnections`), squelette de `SettingsList`
13. [x] Quatre services : Google Drive, Microsoft OneDrive, Dropbox, FTP / SFTP, avec leur description. - `lib/storage.ts` (`STORAGE_PROVIDERS`), `SettingsList`
14. [x] Service connecté : badge « Connecté », compte (`account_email`) s'il existe, « Connecté le {date} ». - `StorageSettingsPage.tsx` (`itemBadges`, `itemMeta` en lignes), `DateText`
15. [!] « Connecter » (OAuth) : `POST /storage/connect {provider}` puis redirection vers `auth_url` ; échec -> « Impossible de se connecter à {service}. L'intégration sera disponible prochainement. ». - `hooks/useStorage.ts` (`connectOAuth`, `api.openPage`), `StorageSettingsPage.tsx`. Sans `auth_url` (cas réel, voir constats) : message d'erreur au lieu de partir vers `/undefined` ; libellé du service affiché au lieu de sa clé
16. [x] « Connecter » FTP : overlay « Connexion FTP / SFTP » : hôte (requis), port (requis, 21), identifiant (requis), mot de passe (requis, masqué), répertoire distant (défaut `/`), « Utiliser SFTP (recommandé) » qui passe le port à 22 / 21. - `components/app/settings/storage/FtpOverlay.tsx`, `lib/storage.ts` (`setSftp`, `ftpErrors`)
17. [!] Envoi FTP : `POST /storage/connect {provider: "ftp", host, port, username, password, path, use_sftp}`, fermeture et liste rechargée ; échec -> « Impossible de se connecter au serveur FTP. Vérifiez les paramètres. ». - `hooks/useStorage.ts` (`connectFtp`), `lib/storage.ts` (`ftpPayload`). `use_sftp` ignoré par le backend (voir constats). Écart : l'erreur s'affiche dans l'overlay (elle était derrière, sur la page)
18. [~] « Déconnecter » : `DELETE /storage/connections/{id}`, liste rechargée ; échec -> « Erreur lors de la déconnexion. ». - `StorageSettingsPage.tsx`, `hooks/useStorage.ts` (`disconnect`). Écart : confirmation demandée (`ConfirmDialog`), comme toute suppression du kit
19. [x] Bouton en chargement pendant l'action. - `StorageSettingsPage.tsx` (`loading` des boutons, `pending` de la confirmation et de l'overlay)
20. [x] Note « Sécurité » (identifiants chiffrés, PDF sauvegardés à chaque impression). - `StorageSettingsPage.tsx` (`Notice` neutre)
21. [x] Secret : le mot de passe n'est jamais relu du serveur ni affiché ; le formulaire est vidé à la fermeture. - `FtpOverlay.tsx`
22. [~] Mobile : cartes empilées. - `SettingsList` (ligne avec actions à droite, détail sur plusieurs lignes)

## C. Clés API (`/app/config/api-keys`, super-admin)

Constats (backend en lecture seule, `config/router.py`) : `GET /config/api-keys` renvoie les
secrets masqués (`••••` + 4 derniers caractères). L'ancien écran recopiait le secret OAuth masqué
dans le champ « Client Secret » puis le renvoyait tel quel avec `PUT /config/oauth` : le serveur
(qui ne conserve le secret existant que si le champ est vide) enregistrait alors la valeur masquée
à la place du vrai secret. Pour S3, `PUT /config/external-keys` remplace toute la configuration :
une « Secret Key » laissée vide efface le secret enregistré (le serveur ne le conserve pas).

23. [x] Accès : super-admin de la plateforme ; attente tant que le profil n'est pas chargé ; sinon « Cette page est réservée aux administrateurs de la plateforme. ». - `pages/app/ConfigApiKeysPage.tsx` (`useAccess().isPlatformAdmin`, `SettingsPage`)
24. [~] Chargement : `GET /config/api-keys` (seulement pour un super-admin). - `hooks/usePlatformConfig.ts` (`useApiKeys`). Écart : l'échec affiche une erreur avec « Réessayer » (l'ancien laissait les formulaires vides sans rien dire)
25. [x] En-tête « Clés API » (accent rétabli), sous-titre. - `ConfigApiKeysPage.tsx`
26. [x] INPI : titre, badge « Configuré » si un identifiant existe, texte d'explication. - `components/app/settings/apiKeys/InpiSection.tsx`
27. [x] Aide dépliable « Comment obtenir un compte API INPI ? » : 5 étapes, liens data.inpi.fr et data.inpi.fr/register (nouvel onglet), quota, données fournies. - `InpiSection.tsx`, blocs `Disclosure` (nouveau), `Notice`, `TextLink`
28. [x] Champs « Email du compte INPI » (prérempli) et « Mot de passe INPI » (jamais prérempli, masqué), tous deux obligatoires. - `InpiSection.tsx`, `lib/apiKeys.ts` (`inpiErrors`)
29. [~] « Enregistrer » : `PUT /config/external-keys {inpi: {username, password}}` ; succès « Identifiants INPI enregistrés », échec « Erreur lors de l'enregistrement ». - `hooks/usePlatformConfig.ts` (`saveInpi`). Écart : messages en toast (badge à côté du bouton avant) ; le mot de passe est vidé après succès ; aide « À ressaisir à chaque enregistrement »
30. [x] S3 : titre, badge « Configuré » si un endpoint existe, texte (compatibilités). - `components/app/settings/apiKeys/S3Section.tsx`
31. [~] Champs Endpoint (requis, aide), Access Key (requis), Secret Key (masqué, jamais prérempli), Bucket (requis), Région, Chemin de base (aide). - `S3Section.tsx`, `lib/apiKeys.ts` (`s3Form`, `s3Errors`). Écart : exemples de clés AWS retirés des textes d'exemple ; aide « Non affichée. À ressaisir à chaque enregistrement. »
32. [!] « Enregistrer » S3 : `PUT /config/external-keys {s3: {...}}` ; succès « Configuration S3 enregistrée ». - `hooks/usePlatformConfig.ts` (`saveS3`). Secret vide = secret effacé côté serveur (voir constats), reproduit et signalé
33. [x] Avertissement « Indisponibilité courte » (redémarrage de GoTrue, 5 à 10 s). - `components/app/settings/apiKeys/OAuthSection.tsx` (`Notice` avertissement)
34. [x] Bandeau « GoTrue redémarre » pendant 10 s après un enregistrement réussi. - `OAuthSection.tsx`
35. [x] Adresse de l'instance GoTrue affichée. - `OAuthSection.tsx` (description de la liste)
36. [x] Neuf fournisseurs (Google, Microsoft, GitHub, Apple, LinkedIn, Facebook, X, Discord, Salesforce), absents = désactivés. - `lib/apiKeys.ts` (`OAUTH_PROVIDERS`, `oauthProviders`), `SettingsList` (badge « Actif »)
37. [~] Par fournisseur : activation, Client ID, Client Secret (masqué), aide dépliable (procédure avec l'URL de retour `{auth_url}/auth/v1/callback`, lien vers la console). - `OAuthSection.tsx` (overlay « Fournisseur {nom} »), `lib/apiKeys.ts` (`OAUTH_CONSOLES`, `oauthHint`). Écart : édition en overlay depuis la liste au lieu de panneaux dépliés dans la page
38. [~] Enregistrement : `PUT /config/oauth {providers: {...les 9...}}` ; succès « Providers enregistrés », échec « Erreur lors de l'enregistrement ». - `OAuthSection.tsx`, `lib/apiKeys.ts` (`buildOAuthPayload`). Écarts : « Enregistrer » dans l'overlay d'un fournisseur (l'ancien bouton « Enregistrer les providers » envoyait tout d'un coup ; la charge utile reste complète) ; **le secret masqué n'est plus renvoyé** : les secrets non ressaisis partent vides et le serveur conserve l'existant (corrige l'écrasement décrit dans les constats)
39. [x] Secrets : aucune valeur de secret, même masquée, n'est placée dans un champ ni affichée ; seule sa présence est indiquée (« Un secret est enregistré (non affiché) »). - `lib/apiKeys.ts` (`oauthForm`, `s3Form`), testé (`lib/apiKeys.test.ts`)
40. [~] Mobile : formulaires en une colonne. - `FieldGrid`, `SettingsList`

## D. Intelligence artificielle (`/app/config/ai`, super-admin)

Constats (backend en lecture seule, `api/routes/admin_ai.py`) : `PUT /ai/providers/{id}` écrit
`api_key` dès qu'elle est présente dans la requête, même vide. L'ancien écran envoyait toujours
`api_key: ""` à la modification d'un fournisseur (le champ n'est jamais prérempli) : chaque
modification effaçait la clé API du fournisseur.

41. [x] Accès : super-admin ; attente tant que le profil n'est pas chargé ; sinon « Accès réservé aux administrateurs plateforme. » (accents rétablis). - `pages/app/ConfigAiPage.tsx`
42. [~] Chargement groupé : `GET /api/admin/ai/config`, `/ai/providers`, `/ai/models`, `/ai/usage` (clé de cache `ai-config`). - `hooks/useAiConfig.ts` (`useAiConfig`, via `api.admin`). Écart : erreur avec « Réessayer » (l'ancien restait vide)
43. [x] En-tête « Intelligence artificielle », sous-titre. - `ConfigAiPage.tsx`
44. [~] Sections : Général, Fournisseurs, Modèles, Rôles, Fonctionnalités, OCR - PaddleX Serving, Extraction de documents, Usage (30 jours). - `components/app/settings/ai/*`. Écart : sections toujours ouvertes (spec 17 : page unique à sections empilées) ; le guide OCR reste replié derrière « Guide d'installation » ; le prompt d'extraction, replié avant, est visible
45. [x] Général : état « Actif (auto) » / « Inactif - ajoutez un fournisseur avec des modèles ». - `AiGeneralSection.tsx` (badge et description)
46. [x] Adresse LiteLLM (défaut `http://litellm:4000`), clé maîtresse (masquée, jamais relue, « Non configurée » ou indication qu'une clé existe), adresse PaddleX (« OCR distant »). - `AiGeneralSection.tsx`, `lib/ai.ts` (`generalForm`)
47. [x] « Tester LiteLLM » (`POST /ai/config/test`) et « Tester PaddleX » (`POST /ai/config/test-paddlex`), désactivés sans adresse ; message du serveur en succès ou en erreur ; « Erreur de communication avec le serveur ». - `AiGeneralSection.tsx`, `hooks/useAiConfig.ts` (`test`)
48. [x] « Enregistrer » (« Sauvegarder » avant) : `PUT /ai/config {ai_enabled, ai_litellm_base_url, ai_litellm_master_key (omise si vide), ai_paddlex_url}` ; « Configuration enregistrée » / « Erreur lors de la sauvegarde ». - `lib/ai.ts` (`generalPayload`), testé
49. [x] Fournisseurs : nom, type, nombre de modèles, adresse ou « API cloud », état du dernier test (connecté, échec, inconnu). - `AiProvidersSection.tsx` (badges « Connecté » / « Connexion échouée »)
50. [x] Synchroniser les modèles : `POST /ai/providers/{id}/sync`, message du serveur ; « Erreur lors de la synchronisation ». - `AiProvidersSection.tsx`
51. [~] Supprimer un fournisseur : confirmation « Supprimer ce fournisseur et tous ses modèles ? », `DELETE /ai/providers/{id}`, « Fournisseur supprimé ». - `AiProvidersSection.tsx` (`ConfirmDialog` de `SettingsList`, `deleteDescription` nouveau). Écart : confirmation du kit au lieu de `confirm()`
52. [x] Ajouter / modifier un fournisseur : nom (requis), type (7 types), adresse sauf OpenAI, Anthropic, Mistral, Google ; clé API sauf Ollama et vLLM (« optionnelle pour serveurs locaux » pour Compatible OpenAI) ; « La connexion sera testée et les modèles synchronisés automatiquement. ». - `components/app/settings/ai/AiProviderOverlay.tsx`, `lib/ai.ts` (`providerFields`, `providerForm`)
53. [~] Enregistrement fournisseur : `POST /ai/providers` ou `PUT /ai/providers/{id}` ; « Fournisseur ajouté / modifié - N modèles synchronisés » ou « ... mais connexion échouée : {message} » ; « Erreur lors de la sauvegarde du fournisseur ». - `AiProviderOverlay.tsx`, `hooks/useAiConfig.ts` (`saveProvider`), `lib/ai.ts` (`providerPayload`). Écart : en modification, une clé API laissée vide n'est plus envoyée (elle effaçait la clé, voir constats)
54. [~] Modèles par fournisseur : nom, capacités, « Actif / Inactif » (bascule `PUT /ai/models/{id} {is_active}`), suppression (`DELETE /ai/models/{id}`, confirmée). - `AiProvidersSection.tsx` (une liste par fournisseur, `lib/ai.ts` `modelsByProvider`). Écart : bouton « Activer / Désactiver » à côté du badge d'état (le badge était le bouton)
55. [x] Rôles VL (Vision), Instruct, Thinking avec leur description ; liste des modèles actifs « nom (fournisseur) » ou « Non configuré » ; enregistrement au choix : `PUT /ai/roles {vl, instruct, thinking}` ; « Rôle X mis à jour » / « Erreur lors de la sauvegarde du rôle ». - `AiRolesSection.tsx`, `lib/ai.ts` (`rolesPayload`), testé
56. [x] Fonctionnalités (OCR factures, Catégorisation PCG, Assistant chat, Aide à la rédaction, Analyse financière) avec « requiert : rôle » ; inactives et non modifiables sans modèle pour le rôle ; absente = active ; bascule `PUT /ai/config {ai_features}` avec message. - `AiRolesSection.tsx` (`SwitchList`), `lib/ai.ts` (`featureState`, `featuresPayload`), testé
57. [x] Guide OCR PaddleX : présentation, architecture, installation Windows (3 commandes), démarrage du serveur, option GPU et port 12321, configuration dans Kerpta (3 étapes), alternative sans PaddleX. - `AiGuideSections.tsx` (`AiOcrGuideSection`)
58. [x] Commandes copiables (bouton « Copier », retour « Copié » 2 s). - bloc `CodeBlock` (option `copyable`, nouveau)
59. [x] Prompt d'extraction : texte d'aide, zone de saisie (grande), « Restaurer le prompt par défaut » (`PUT /ai/config {ai_extraction_prompt: null}`), « Enregistrer » (`ai_extraction_prompt` ou null si vide) avec messages. - `AiGuideSections.tsx` (`AiExtractionSection`)
60. [x] Usage : appels, jetons en entrée / sortie (en milliers, une décimale), appels par rôle, histogramme quotidien (info-bulle « date : N appels »), organisations les plus consommatrices. - `AiUsageSection.tsx`, blocs `DescriptionList`, `Bars` (nouveau), `lib/ai.ts` (`formatThousands`)
61. [~] Notifications : bandeau maison en haut à droite (4 s) remplacé par les toasts du kit. - `toast`
62. [~] Mobile : sections et formulaires en une colonne. - `FieldGrid`, `SettingsList`

## E. Vente (`/app/config/facturation`) et profil de facturation

Constats : le lien « Ma structure » du profil de facturation pointait vers `/app/config/structure`,
route inexistante (la page est `/app/org/settings`). Les comptes bancaires, profils, unités et modes
de règlement n'avaient aucun message d'erreur (échecs silencieux).

### E1. Page

63. [x] En-tête « Paramètres de vente » ; six sections dans l'ordre : comptes bancaires, profils de facturation, modes de règlement, taux de TVA, unités, arrondis. - `pages/app/InvoiceSettingsPage.tsx` (sous-titre ajouté)
64. [x] Comptes bancaires : `GET /billing/bank-accounts` ; libellé, banque, IBAN, BIC, compte par défaut (étoile), « Aucun compte bancaire ». - `components/app/settings/billing/BankAccountsSection.tsx` (`SettingsList`, IBAN groupé par 4 : `lib/billing.ts` `formatIban`)
65. [x] Ajouter / modifier un compte : libellé (requis), nom de la banque, IBAN (requis), BIC, « Compte par défaut » ; `POST /billing/bank-accounts` ou `PATCH /billing/bank-accounts/{id}` `{label, bank_name, iban, bic, is_default}`. - `BankAccountsSection.tsx` (`SettingsFormOverlay`), `hooks/useBilling.ts` (`useBankAccountMutations`), `lib/billing.ts` (`bankAccountPayload`, `bankAccountErrors`). Nouveau : la liste des profils est rafraîchie (elle affiche le libellé du compte)
66. [x] Supprimer un compte (confirmation) : `DELETE /billing/bank-accounts/{id}`. - `BankAccountsSection.tsx`
67. [x] RIB : joindre un fichier PDF ou image (`POST /billing/bank-accounts/{id}/rib`, FormData `file`), voir (nouvel onglet), retirer avec confirmation (`DELETE /billing/bank-accounts/{id}/rib`). - `BankAccountsSection.tsx` (`FileButton`, `TextLink`, `ConfirmDialog`), badge « RIB joint »
68. [x] Profils : `GET /billing/profiles` ; nom, compte, délai (« 30 j fin de mois le 15 »), mode de règlement, profil par défaut ; « Aucun profil de facturation ». - `components/app/settings/billing/BillingProfilesSection.tsx`, `lib/billing.ts` (`paymentTermsLabel`, partagé avec `lib/clients.ts` `profileLabel`)
69. [x] Supprimer un profil (confirmation) : `DELETE /billing/profiles/{id}`. - `BillingProfilesSection.tsx`
70. [~] Modes de règlement : `GET /billing/payment-methods` ; ajout `POST {label}`, renommage `PATCH /billing/payment-methods/{id} {label}`, suppression `DELETE`. - `components/app/settings/billing/LabelListsSections.tsx` (`SettingsList` en ligne), `hooks/useBilling.ts` (`useLabelListMutations`). Écart : chaque ajout ou renommage est enregistré aussitôt (Entrée ou coche) au lieu d'un bouton « Enregistrer » pour toute la liste ; suppression confirmée (elle ne l'était pas)
71. [~] Unités : idem, `POST /billing/units {label, position: nombre d'éléments}`. - `LabelListsSections.tsx`. Même écart
72. [~] Taux de TVA : `GET /billing/vat-rates` ; taux (%) et libellé ; enregistrement de la liste entière `PATCH /billing/vat-rates` (taux vides retirés) ; le dernier taux ne peut pas être retiré. - `components/app/settings/billing/VatRoundingSections.tsx`, `hooks/useBilling.ts` (`useSaveVatRates`), `lib/billing.ts` (`upsertVatRate`, `removeVatRate`, `cleanVatRates`). Écart : ajout et modification en overlay, chaque changement enregistré aussitôt (liste complète) ; suppression confirmée
73. [x] Arrondis : `GET /billing/rounding` ; quantité et prix unitaire, affichage et calcul, de 0 à 6 décimales ; enregistrement au choix `PATCH /billing/rounding` (configuration complète), indicateur pendant l'enregistrement. - `VatRoundingSections.tsx` (`RoundingSection`, `SaveIndicator`), `hooks/useBilling.ts` (`useSaveRounding`, optimiste), `lib/billing.ts` (`ROUNDING_FIELDS`, `DECIMAL_OPTIONS`)
74. [~] Erreurs : toasts « ... n'a pas pu être enregistré / supprimé » et états d'erreur de liste avec « Réessayer ». - Nouveau (l'ancien écran ignorait les erreurs)
75. [~] Mobile : listes empilées (l'ancien écran avait des tableaux de 7 colonnes qui débordaient). - `SettingsList`

### E2. Profil de facturation (`BillingProfileModal` -> `BillingProfileOverlay`)

76. [x] Ouvert depuis Réglages > Vente et depuis les factures (« Nouveau profil », « Modifier le profil »), empilé au-dessus du document. - `components/app/settings/billing/BillingProfileOverlay.tsx`, `components/app/documents/DocumentPanels.tsx` (`LegacyLayer` retiré)
77. [~] Chargement : comptes bancaires, modes de règlement, régime de TVA de l'organisation (`GET /organizations/{org}`). - `hooks/useBilling.ts` (`useBankAccounts`, `usePaymentMethods`, `useOrgVatRegime`). Écart : disponible dans l'aperçu `/kit` (il ne l'était pas)
78. [x] Nom (requis : « Enregistrer » désactivé sinon), compte bancaire (« libellé (4 derniers chiffres de l'IBAN) » ou aucun), « Profil par défaut ». - `BillingProfileOverlay.tsx`
79. [x] Conditions : délai en jours (défaut 30), type (net, fin de mois, fin de mois le...), jour du mois si « fin de mois le », mode de règlement (libellé). - `BillingProfileOverlay.tsx`, `lib/billing.ts` (`PAYMENT_TERM_TYPES`)
80. [x] Mentions légales, mode automatique : indemnité de recouvrement (défaut 40 €), pénalités (% annuel, vide = 3 fois le taux légal), escompte (taux actif seulement si coché) ; « Aperçu / Masquer » du texte généré. - `BillingProfileOverlay.tsx`, `lib/billing.ts` (`buildLegalMentions`, testé)
81. [~] Régime de TVA affiché (franchise en base, TVA sur les débits ou sur les encaissements) avec un lien « Ma structure ». - `lib/billing.ts` (`vatRegimeLabel`, `effectiveVatRegime`). Écart : le lien mène à `/app/org/settings` (l'ancien menait à une page inexistante)
82. [x] Mode manuel : le texte généré est recopié pour être retouché ; retour en automatique = texte régénéré. - `lib/billing.ts` (`toggleLegalAuto`), testé
83. [x] Note de règlement (affacturage...). - `BillingProfileOverlay.tsx`
84. [x] Enregistrement : `POST /billing/profiles` ou `PATCH /billing/profiles/{id}` avec la même charge utile (mentions générées en automatique, texte libre sinon, `payment_term_day` seulement pour « fin de mois le », valeurs par défaut 30 et 40). - `lib/billing.ts` (`billingProfilePayload`, testé), `hooks/useBilling.ts` (`useBillingProfileMutations`, liste et documents rafraîchis)
85. [~] Erreur d'enregistrement : message en tête du formulaire (l'ancien ne disait rien). - `SettingsFormOverlay`

## F. Documents (`/app/config/documents`)

Constats : l'ancien écran enregistrait les libellés, couleurs et espacements à chaque frappe
(une requête `PATCH` par caractère) ; toutes les erreurs étaient ignorées.

86. [x] Chargement du style d'impression (`GET /billing/print-style`, défaut « classique ») avant d'afficher la page. - `pages/app/DocumentSettingsPage.tsx`, `hooks/useDocumentSettings.ts` (`usePrintStyle`)
87. [~] En-tête « Documents » ; indicateur d'enregistrement (spinner par section avant). - `DocumentSettingsPage.tsx` (`SettingsPage saveStatus` : « Sauvegarde... / Sauvegardé / Erreur »), sous-titre ajouté
88. [x] Style d'impression : Classique, Moderne, Minimaliste avec description et icône ; choix enregistré aussitôt (`PATCH /billing/print-style {style}`) ; le style détaillé suit le thème choisi. - `components/app/settings/documents/PrintHeaderFooterSections.tsx` (`ChoiceList`), `lib/documentSettings.ts` (`PRINT_STYLES`)
89. [x] En-tête du document : « Afficher le logo », « Afficher le nom de la société » (absent = affiché), `PATCH /billing/document-header {clé: valeur}`. - `PrintHeaderFooterSections.tsx` (`SwitchList`), `lib/documentSettings.ts` (`headerOptions`)
90. [x] Pied de page : téléphone, email, site web, logo première page, logo pages suivantes, numéro de page (valeurs par défaut d'origine), `PATCH /billing/page-footer-options {clé: valeur}`. - `PrintHeaderFooterSections.tsx`, `lib/documentSettings.ts` (`FOOTER_OPTIONS`, `footerOptions`)
91. [x] Aperçu du pied de page : logo (`GET /organizations/{org}/logo`, `logo_b64`) si un des deux logos est actif, mentions centrées (téléphone, email, site selon les options, TVA, forme et capital, SIREN, RCS) sur une ou deux lignes équilibrées, « Page 1 / 1 ». - `components/app/settings/documents/FooterPreview.tsx`, `lib/documentSettings.ts` (`footerCenterLines`, `balanceLines`, testés), `hooks/useDocumentSettings.ts` (`useOrgFooterInfo`)
92. [x] Colonnes des devis (types de documents) : `GET /billing/quote-document-types` ; titre, clé, colonnes visibles. - `components/app/settings/documents/ColumnsSections.tsx` (`QuoteTypesSection`, `SettingsList`)
93. [~] Ajouter / modifier un type : clé, titre (tous deux requis), colonnes visibles (9 colonnes ; 8 cochées par défaut à la création) ; clé en minuscules avec `_` ; `PATCH /billing/quote-document-types` avec la liste entière, réponse du serveur reprise. - `ColumnsSections.tsx`, `lib/documentSettings.ts` (`docTypeEntry`, `NEW_DOC_TYPE_COLUMNS`). Écart : édition en overlay au lieu de la ligne dépliée
94. [~] Supprimer un type (impossible s'il n'en reste qu'un) : liste entière renvoyée. - `ColumnsSections.tsx`. Écart : confirmation demandée
95. [x] Colonnes des factures : 9 colonnes (absent = visible), `PATCH /billing/invoice-columns` avec l'objet complet, réponse reprise ; avertissement art. 242 nonies A du CGI si Désignation, Prix unitaire ou Total HT est masquée. - `ColumnsSections.tsx` (`InvoiceColumnsSection`), `lib/documentSettings.ts` (`invoiceColumns`, `missingMandatoryInvoiceColumns`)
96. [x] Style du document (thème actif) : `GET /billing/document-styling`, enregistrement par `PATCH` partiel, réponse reprise. - `components/app/settings/documents/StylingSection.tsx`, `hooks/useDocumentSettings.ts` (`useSaveDocumentStyling`, optimiste), `lib/documentSettings.ts` (`themePatch`, `applyStylingPatch`, testés)
97. [~] Six sous-parties repliables : tailles et graisses, couleurs, bordures et traits, libellés, sections visibles (devis), espacement et marges. - `StylingSection.tsx` (bloc `Disclosure`). Écart : plusieurs sous-parties peuvent être ouvertes en même temps (accordéon avant)
98. [x] Tailles (6 à 20 pt, défaut 9) et graisses (Fin à Gras, défaut Normal) des 15 éléments ; « Réinitialiser » (9 pt, Normal) actif si modifié. - `StylingSection.tsx`, bloc `SettingRow` (nouveau)
99. [~] Couleurs (titre, libellés, valeurs, pied de page) : sélecteur et code hexadécimal, vide = défaut du thème, « Réinitialiser ». - bloc `ColorInput` (nouveau). Écart : enregistrement à la sortie du champ ou sur Entrée (à chaque frappe avant)
100. [x] Bordures et traits (18 réglages) : couleur, épaisseur (Aucun à 5 px) ou oui / non, valeur par défaut propre à chaque thème, « Réinitialiser » vers cette valeur. - `StylingSection.tsx`, `lib/documentSettings.ts` (`borderState`, `BORDER_WIDTH_OPTIONS`)
101. [~] Libellés (20, en trois groupes, 30 caractères max) avec « Réinitialiser ». - `StylingSection.tsx` (`CommitInput`). Écart : enregistrés à la sortie du champ ou sur Entrée (à chaque frappe avant). Les libellés par défaut restent sans accents : ce sont les valeurs imprimées sur les PDF (données)
102. [x] Sections visibles des devis (conditions, mode, coordonnées bancaires, mentions, notes) ; « Les factures affichent toujours toutes les sections (obligation légale). » - `StylingSection.tsx` (`SwitchList`)
103. [~] Espacements (6 groupes, 28 réglages, unité mm ou px, aide par groupe et par champ, 0 à 300), « Réinitialiser » vers la valeur par défaut ; note AFNOR NF Z 10-011. - `StylingSection.tsx`. Écarts : aide affichée sous le libellé (info-bulle au survol avant, inaccessible au clavier et au toucher) ; enregistrement à la sortie du champ (à chaque frappe avant)
104. [x] Valeurs hexadécimales des thèmes conservées telles quelles (données de personnalisation des PDF). - `lib/documentSettings.ts`
105. [~] Erreurs : retour à la valeur précédente et indicateur « Erreur de sauvegarde » (ignorées avant). - `hooks/useDocumentSettings.ts`, `SaveIndicator`
106. [~] Mobile : lignes de réglage sur une colonne (libellé au-dessus des contrôles). - bloc `SettingRow`

## G. Ma structure (`/app/org/settings`) et données INSEE (`CompanyInfoCard`)

Constats : l'envoi du logo se faisait par `fetch` direct sans l'en-tête d'organisation ; toutes
les sauvegardes échouaient en silence (« l'utilisateur verra au prochain rechargement »).

107. [x] Chargement : `GET /organizations/{org}` ; échec -> message d'erreur. - `pages/app/OrgSettingsPage.tsx`, `hooks/useOrganization.ts` (`useOrganization`) ; état d'erreur avec « Réessayer » en plus
108. [x] Actualisation automatique à l'ouverture si un SIREN est connu et que les données n'ont jamais été enrichies ou ont plus de 24 h : `POST /organizations/{org}/enrich` puis relecture de la fiche et du registre ; échec silencieux. - `OrgSettingsPage.tsx` (une fois par organisation), `lib/organization.ts` (`isEnrichmentStale`, testé)
109. [~] En-tête « Ma structure », sous-titre ; indicateur « Enregistrement... / Sauvegardé » (bas de page avant). - `OrgSettingsPage.tsx` (`SaveIndicator` dans l'en-tête, « Erreur » en plus)
110. [x] Logo : aperçu (ou emplacement vide), nom du fichier, taille et dimensions (`GET /organizations/{org}/logo` si `has_logo`). - `components/app/settings/org/LogoSection.tsx`, `lib/organization.ts` (`logoDetails`)
111. [x] Choisir / changer le logo : PNG, JPG ou WebP, 5 Mo max (messages d'erreur d'origine), aperçu local, « Enregistrer ce logo » (`POST /organizations/{org}/logo`, FormData `file`) ou « Annuler » ; « Logo enregistré ». - `LogoSection.tsx` (`FileButton`), `lib/organization.ts` (`logoFileError`), `hooks/useOrganization.ts` (`uploadLogo`). L'envoi passe par le client d'API (en-tête d'organisation ajouté)
112. [~] Supprimer le logo : `DELETE /organizations/{org}/logo`. - `LogoSection.tsx`. Écart : confirmation demandée ; aperçu du pied de page des Documents rafraîchi
113. [x] « Actualiser » (data.gouv + INPI) avec état en cours, « Données à jour » ou message d'erreur. Chaque clic interroge les sources à l'instant, sans lire le cache de 24 h des registres, et n'écrase aucun champ en mode manuel (`manual_fields`) : spec 00, « Actualisation des informations légales ». - `components/app/settings/org/LegalSection.tsx` (toasts), `hooks/useOrganization.ts` (`enrich`)
113a. [x] Ajout du 2026-12-16 (Emmanuel), livré le 2026-12-16 (`7a2c987` ; vérification à l'écran à faire après mise en ligne, S2-CA5) : description de la section « Informations légales » = « Dernière synchronisation : le JJ/MM/AAAA à HH:MM » (heure locale) ou « Jamais synchronisé » (`last_enriched_at` vide) ; la date suit la fiche relue après une actualisation réussie (bouton ou point 108), ne change pas après un échec. Critères S2-CA1 à S2-CA6 de la spec 19, section 15. - `LegalSection.tsx`, libellé en fonction pure de `lib/organization.ts` (testée)
114. [~] Aide « Mode auto / manuel par champ ». - `LegalSection.tsx` (`Disclosure` à la place de l'info-bulle `InfoHint`)
115. [x] Champs synchronisés avec bascule auto / manuel (`PATCH {manual_fields}`) : dénomination, forme juridique (liste de 9 formes), SIREN (9 chiffres), SIRET du siège (14 chiffres), TVA intracommunautaire, code APE, adresse (voie, complément, code postal 5 chiffres, commune, enregistrée d'un bloc), capital (INPI, masqué pour EI / AE, « (variable) »). - `LegalSection.tsx`, `components/app/settings/org/SyncRow.tsx`, `lib/organization.ts` (`toggleManual`, `hasCapital`, `addressPayload`, `digitsOnly`)
116. [~] Retour en auto : l'ancien écran recopiait la valeur du registre dans le champ local ; le nouveau enregistre `manual_fields` et affiche la valeur de la fiche (celle du serveur). - `LegalSection.tsx`
117. [x] Ville du RCS toujours modifiable ; immatriculation RCS et clôture d'exercice (« MM/JJ ») et objet social en lecture (INPI). - `LegalSection.tsx`, `lib/organization.ts` (`clotureLabel`)
118. [x] Sauvegarde à la sortie du champ seulement si la valeur a changé : `PATCH /organizations/{org} {champ: valeur ou null}`, fiche locale mise à jour (nom -> `org_name`, siren / siret -> `org_*`, capital en texte). - blocs `CommitInput`, `hooks/useOrganization.ts` (`update`), `lib/organization.ts` (`applyOrgPatch`, testé)
119. [x] Coordonnées : email, téléphone, site web. - `components/app/settings/org/ContactTaxSections.tsx` (`ContactSection`)
120. [x] Régimes fiscaux : déclaration de TVA (franchise, trimestriel, mensuel, annuel), régime comptable (micro, simplifié, réel), exigibilité (encaissements / débits) si assujetti ; enregistrés au choix ; mention art. 293 B en franchise. - `ContactTaxSections.tsx` (`TaxSection`), `lib/organization.ts`
121. [~] Explications des régimes (trois info-bulles). - `ContactTaxSections.tsx` (`Disclosure` « Comprendre les régimes »)
122. [x] Établissements (`GET /companies/{siren}` : actifs, à défaut le siège) : SIRET formaté, badges Siège social / Fermé / Facturation, adresse, code APE ; compteurs actifs / fermés ; établissement de facturation = choisi ou, à défaut, siège ; un fermé ne se choisit pas ; choix enregistré (`PATCH {billing_siret}`). - `components/app/settings/org/EtablissementsSection.tsx` (`ChoiceList`, option `disabled` nouvelle), `lib/organization.ts` (`companyEtablissements`, `isBillingEtablissement`, testés)
123. [x] Messages « Aucun SIREN renseigné » et « Aucun établissement actif trouvé dans le registre INSEE » ; « N établissement(s) supplémentaire(s) non affiché(s) » avec lien Pappers. - `EtablissementsSection.tsx`
124. [x] Associés : `GET /organizations/{org}/shareholders` (liste vide si échec) ; « Aucun associé enregistré » ; ajout `POST {type: "physical"}`. - `components/app/settings/org/ShareholdersSection.tsx`, `hooks/useOrganization.ts` (`useShareholders`, `useShareholderMutations`)
125. [~] Fiche d'un associé : type (physique / morale), prénom et nom ou dénomination et SIREN, qualité, nombre de parts, % de détention, dates d'entrée et de sortie, adresse en une ligne (analyse « voie, CP commune ») ; chaque champ enregistré à la sortie (`PATCH /shareholders/{id} {champ: valeur ou null}`). - `ShareholdersSection.tsx` (`ShareholderOverlay`), `lib/organization.ts` (`parseShareholderAddress`, testé). Écart : fiche en overlay (cartes dépliées dans la page avant) ; l'associé ajouté s'ouvre aussitôt ; sélecteur de date du kit
126. [~] Supprimer un associé (`DELETE /shareholders/{id}`). - `ShareholdersSection.tsx`. Écart : confirmation demandée
127. [x] Représentants d'une personne morale : liste, ajout (`POST .../representatives {first_name: "", last_name: ""}`), prénom, nom, qualité enregistrés à la sortie (`PATCH`), suppression (`DELETE`), « Aucun représentant ». - `ShareholdersSection.tsx`
128. [x] Données INSEE complémentaires (mode `hideIdentity`) : nom complet, catégorie, employeur, dernière mise à jour INSEE, badges ESS / Association / Qualiopi, puis activité, effectifs, dirigeants, finances, conventions collectives, lien Pappers ; sans identité, siège ni liste d'établissements (déjà dans la page). - `components/app/clients/CompanyInfoSections.tsx` (option `hideIdentity` ajoutée ; `CompanyInfoCard.tsx` supprimé)
129. [~] Erreurs de sauvegarde : indicateur « Erreur de sauvegarde » et toasts (silencieuses avant). - `SaveIndicator`, `toast`
130. [~] Mobile : lignes de réglage sur une colonne, établissements en cartes. - `SettingRow`, `ChoiceList`
