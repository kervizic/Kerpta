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
