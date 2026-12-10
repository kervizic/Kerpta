# 19e - Inventaire fonctionnel : entrée et vitrine

Étape 6 de la refonte UI (`19 - Refonte UI.md`). Spec de la fonctionnalité :
`docs/usine/refonte-ui-etape6/spec.md`. Relevé fait le 2026-12-10 par l'analyste sur les fichiers
d'origine, avant réécriture :
- Connexion : `pages/LoginPage.tsx` (172 lignes).
- Retour de connexion : `pages/CallbackPage.tsx` (97).
- Invitation : `pages/InvitePage.tsx` (205).
- Onboarding : `pages/app/OnboardingPage.tsx` (618), branché par `components/app/shell/routes.tsx`.
- Tableau de bord : `DashboardPlaceholder` dans `components/app/shell/routes.tsx`.
- Vitrine : `pages/LandingPage.tsx` (49) + `components/landing/` (LandingNav 62, LandingHero 118,
  LandingFeatures 75, LandingPricing 136, LandingOpenSource 204, LandingFooter 81) +
  `components/TrustpilotWidget.tsx` (22), `components/ThemeToggle.tsx` (32).
- Commun : écran d'attente de `router.tsx` (`LoadingScreen`).

Même format que `19a` à `19d` : c'est la checklist de non-régression. Chaque point porte sa
**cible** (conservé, changé, abandonné) telle que proposée dans la spec ; le développeur coche
avec le fichier qui le porte dans la nouvelle version. Chemins relatifs à `frontend/src/`.

Légende : `[x]` couvert, `[~]` couvert avec un écart assumé (décrit), `[ ]` en suspens,
`[!]` fonction cassée à l'origine (backend), reproduite telle quelle et signalée.
Les renvois `Pn` et `Qn` pointent vers la spec (changements proposés et questions).

**Bilan au relevé (2026-12-10)** : 63 points, 0 coché.

---

## A. Commun aux écrans d'entrée

1. [x] Écran d'attente du chargement d'une page publique (`Suspense` racine) : rond tournant orange sur fond blanc ou `slate-950`. **Cible : conservé**, en tokens, suit le thème. - `router.tsx` (`LoadingScreen` : `bg-background`, rond `border-primary` ; thème enregistré appliqué dès le premier rendu par l'import de `stores/themeStore` dans `router.tsx`)
2. [ ] Logo : trois variantes (connexion et vitrine : Sarpanch, « KER » en `#888888` ; invitation et onboarding autonome : texte gras, « KER » en `gray-900`). **Cible : changé (P1)**, un seul logo, celui de la coque (`components/app/shell/Logo.tsx`). En cours : connexion et retour de connexion sur le `Logo` de la coque via `components/app/entry/EntryFrame.tsx` (T2) ; invitation sur le même `EntryFrame` (`components/app/entry/InviteView.tsx`, T3) ; vitrine en T12.
3. [ ] Thème : connexion et vitrine suivent clair / sombre ; retour de connexion, invitation et onboarding autonome restent clairs en mode sombre. **Cible : changé (P1)**, tous les écrans suivent le thème enregistré. En cours : connexion, retour de connexion et écran d'attente en tokens, thème appliqué hors coque par `router.tsx` (T2) ; invitation en tokens (`InviteView.tsx`, T3) ; vitrine en T12.

## B. Connexion (`/login`)

4. [x] Session présente (`supabase_access_token` en localStorage) : redirection immédiate vers `/app`. **Cible : conservé.** - `pages/LoginPage.tsx` (ne rend rien, requête désactivée)
5. [x] Chargement de `GET /api/v1/config/providers` (public, sans jeton), indicateur pendant le chargement. **Cible : conservé.** - `hooks/useAuth.ts` (`useAuthProviders`), `components/app/entry/LoginView.tsx` (`Skeleton`)
6. [x] `setup_completed` faux : redirection pleine page vers `/setup/` (assistant du backend). **Cible : conservé.** - `pages/LoginPage.tsx` (indicateur affiché jusqu'au départ)
7. [x] Échec du chargement : « Impossible de charger la configuration ». **Cible : changé (P2)**, même message avec « Réessayer ». - `LoginView.tsx` (`ErrorState` « Impossible de charger la configuration » et « Réessayer » = `refetch` dans `LoginPage.tsx`)
8. [x] Aucun fournisseur actif : « Aucun provider OAuth configuré. » et « Configurez les providers dans le panneau d'administration. ». **Cible : conservé**, texte en français (« fournisseur de connexion »). - `LoginView.tsx` (`EmptyState` « Aucun fournisseur de connexion configuré. », « Configurez les fournisseurs dans le panneau d'administration. »)
9. [x] En-tête : logo et « Connectez-vous à votre espace ». **Cible : conservé.** - `LoginView.tsx` + `EntryFrame.tsx` (logo, titre h1)
10. [x] Consigne « Choisissez votre méthode de connexion » en capitales forcées et interlettrage. **Cible : changé (P1)**, sans capitales forcées (spec 19, section 2). - `LoginView.tsx`
11. [x] Un bouton par fournisseur actif, dans l'ordre renvoyé : « Continuer avec {libellé} » ; libellés Google, Microsoft, Apple, GitHub, LinkedIn, Facebook, X (Twitter), Discord, Salesforce ; clé brute pour un fournisseur inconnu. **Cible : conservé.** - `LoginView.tsx` (`providerLabel` de `lib/session.ts`)
12. [x] Icônes : logos de marque Google (4 couleurs), GitHub et Microsoft dessinés en SVG dans la page ; icône générique `LogIn` pour les autres. **Cible : changé (P3)**, une icône lucide-react, la même pour tous ; plus de logo de marque. - `LoginView.tsx` (lucide `LogIn` pour tous)
13. [x] Clic : redirection pleine page vers `{auth_url}/auth/v1/authorize?provider={p}&redirect_to={origine}/callback` ; rien si `auth_url` est vide. **Cible : conservé.** - `LoginPage.tsx` (`authorizeUrl` de `lib/session.ts`, rien si null)
14. [x] Lien « Retour au site » vers `/`. **Cible : conservé.** - `LoginView.tsx` (bouton `ghost` sous la carte, `navigate('/')` dans `LoginPage.tsx`)
15. [x] Halo orange flou en fond. **Cible : abandonné (P1)**, décor en valeurs en dur. - `LoginPage.tsx` (plus de halo)

## C. Retour de connexion (`/callback`)

16. [x] Lecture du fragment de l'adresse : si `error`, message = `error_description` décodé, sinon le code d'erreur. **Cible : conservé.** - `pages/CallbackPage.tsx` (`parseCallbackHash`), `components/app/entry/CallbackView.tsx`
17. [x] Sans `access_token` : « Token manquant dans le callback ». **Cible : conservé**, texte en français (« Jeton de connexion absent. »). - `lib/session.ts` (« Jeton de connexion absent. »), affiché par `CallbackView.tsx`
18. [x] Lecture du jeton (sans vérification, affichage seulement) : identifiant (`sub`), email (`email`, sinon `user_metadata.email`), nom (`full_name`, `name`, sinon l'email), avatar (`avatar_url` ou `picture`) ; ouverture de la session (`login` : jeton et utilisateur en localStorage, organisations et droits remis à zéro). **Cible : conservé.** - `lib/session.ts` (`parseCallbackHash`), branché dans `pages/CallbackPage.tsx` ; doublon `decodeJwtPayload` retiré de la page
19. [x] Fragment effacé de l'adresse (`/callback`), puis navigation vers `/app`. **Cible : changé (P4)** : si une invitation attend (`sessionStorage.pending_invite_token`), navigation vers `/invite/{jeton}` et la clé est effacée ; sinon `/app`. - `pages/CallbackPage.tsx` : clé lue une fois, effacée dans les deux cas (jeton conforme ou non) après ouverture de la session, destination par `postLoginDestination` (`/invite/{jeton conforme}` ou `/app`) ; conservée si le retour est en erreur, pour la reprise après « Réessayer »
20. [x] Pendant le traitement : indicateur et « Connexion en cours… ». **Cible : conservé.** - `CallbackView.tsx` (`Loader2`, `role="status"`)
21. [x] Erreur : pastille rouge avec le caractère « ✕ », « Erreur de connexion », le message, bouton « Réessayer » vers `/login`. **Cible : conservé**, icône lucide-react au lieu du caractère. - `CallbackView.tsx` (`ErrorState` : icône lucide `CircleAlert`, « Erreur de connexion », message, « Réessayer » vers `/login`)

## D. Invitation (`/invite/$token`)

22. [~] Sans session : jeton mis de côté (`sessionStorage.pending_invite_token`) puis redirection vers `/login`. **Cible : conservé** ; le jeton est désormais repris après connexion (point 19). - `pages/InvitePage.tsx` (rien n'est rendu, requête désactivée sans session). Écart : un jeton d'adresse non conforme (`isInviteToken` faux) n'est pas mis de côté ; sans session, départ vers `/login` sans rien enregistrer ; avec session, « Invitation invalide » sans appel au serveur (« Invitation introuvable ou lien invalide »).
23. [x] Avec session : `GET /invitations/{token}` ; indicateur et « Chargement de l'invitation… ». **Cible : conservé.** - `hooks/useAuth.ts` (`useInvitation`, sans nouvel essai), `InviteView.tsx` (`Loader2`, `role="status"`)
24. [x] Erreur : `detail` du serveur (« Invitation introuvable ou lien invalide », « Cette invitation a déjà été utilisée », « … a été révoquée », « … a expiré »), sinon « Invitation introuvable ou expirée » ; hors erreur d'API « Erreur de connexion » ; titre « Invitation invalide » ; lien « Retour à l'application » vers `/app`. **Cible : conservé.** - `lib/session.ts` (`inviteErrorMessage`, tests `lib/session.test.ts`), `InviteView.tsx` (titre h1, `Notice` danger, bouton)
25. [x] Aperçu : « Invitation à rejoindre » et le nom de l'organisation ; lignes Organisation, Rôle attribué, Expire le (jour, mois en toutes lettres, année). **Cible : conservé** (`DescriptionList`, `DateText`). - `InviteView.tsx` (titre h1 « Invitation à rejoindre », nom dans la ligne Organisation juste dessous, `DateText` format long)
26. [x] Libellés de rôle propres à la page : owner « Administrateur », accountant « Comptable », commercial « Commercial », employee « Employé », custom « Personnalisé », clé brute sinon. Le sélecteur d'organisation dit « Propriétaire » pour owner. **Cible : changé (P5)**, un seul registre de libellés de rôle pour toute l'application, owner = « Propriétaire ». En cours : registre `lib/roles.ts` (tests `lib/roles.test.ts`), utilisé par le sélecteur `components/app/shell/OrgSwitcher.tsx` (T1) et par l'invitation `InviteView.tsx` (`roleLabel`, T3).
27. [x] Invitation nominative : « Cette invitation est réservée à {email}. Assurez-vous d'être connecté avec la bonne adresse email. ». **Cible : conservé** (`Notice` avertissement). - `InviteView.tsx`
28. [x] « Accepter l'invitation → » : `POST /invitations/{token}/accept`, bouton désactivé « Acceptation… » pendant l'envoi ; échec : `detail` du serveur (autre adresse 403, déjà membre 409, utilisée, révoquée, expirée 410) ou « Erreur lors de l'acceptation », l'écran passe à « Invitation invalide ». **Cible : conservé.** - `hooks/useAuth.ts` (`useAcceptInvitation`), `InvitePage.tsx` ; libellé sans flèche « → »
29. [x] Succès : « Vous avez rejoint {organisation} », « Redirection en cours… », organisations rechargées, `/app` après 2 s. L'organisation active ne change pas. **Cible : changé (P6)**, l'organisation rejointe devient l'organisation active. - `InvitePage.tsx` (`fetchOrgs(org_id)` puis `/app` après 2 s), `InviteView.tsx` (titre h1 « Vous avez rejoint {organisation} »)
30. [x] « Refuser » : retour à `/app` sans rien enregistrer (aucune route de refus n'existe ; l'invitation reste valable). **Cible : changé (P7)**, libellé « Plus tard ». - `InviteView.tsx`, `navigate('/app')` sans appel dans `InvitePage.tsx`

## E. Onboarding (`/app/onboarding`, et `/app` sans organisation)

31. [~] Affiché dans la coque quand l'utilisateur n'a aucune organisation, ou sur `/app/onboarding` ; étape initiale lue dans `?action=create|join`, sinon le choix. Sans organisation, un chemin de page exacte (par exemple `/app/devis` tapé dans la barre d'adresse) affiche quand même la page, dont les appels échouent. **Cible : changé (P8)**, sans organisation seul l'onboarding s'affiche, quel que soit le chemin. - `components/app/shell/nav.ts` (`needsOnboarding`), `routes.tsx` (garde évaluée avant toute correspondance de chemin). Écart assumé : un super-admin sans organisation garde `/app/config/api-keys` et `/app/config/ai` (spec, Onboarding 1).
32. [x] Accès depuis le sélecteur d'organisation : « Créer une structure » (`?action=create`), « Rejoindre une structure » (`?action=join`). **Cible : conservé** (coque inchangée). - `components/app/shell/routes.tsx` (`initialOnboardingStep` de `lib/onboarding.ts`, `key` sur l'action pour repartir de l'étape demandée)
33. [x] Deux modes : intégré à la coque (logo masqué) et autonome (logo, fond gris), le second jamais utilisé. **Cible : abandonné (P1)** pour le mode autonome (code mort). - `pages/app/OnboardingPage.tsx` (mode autonome supprimé : une seule forme, dans la coque, `Page` « Bienvenue sur Kerpta »)
34. [x] Choix : « Bienvenue sur Kerpta », « Avant de commencer, configurez votre espace de travail. », deux choix « Créer mon entreprise » (« Je crée un nouvel espace et j'en deviens l'administrateur. ») et « Rejoindre une structure » (« Mon entreprise est déjà sur Kerpta - je demande à la rejoindre. »). **Cible : conservé**, « administrateur » devient « propriétaire » (P5). - `components/app/onboarding/ChoiceStep.tsx` (`ChoiceList` : flèches, Entrée, Espace ; « propriétaire ») ; branché par `pages/app/OnboardingPage.tsx`
35. [x] Créer : « Retour » vers le choix, titre « Créer mon entreprise », « Saisissez votre SIREN ou SIRET pour récupérer automatiquement les informations. ». **Cible : conservé.** - `components/app/onboarding/CreateStep.tsx` (`Section` titre, description, action « Retour ») ; branché par `pages/app/OnboardingPage.tsx`
36. [x] Champ « SIREN ou SIRET » (exemple « 362 521 879 00034 »), Entrée ou « Rechercher » ; moins de 9 chiffres une fois les espaces retirés : « Saisissez au moins 9 chiffres (SIREN ou SIRET) ». **Cible : conservé.** - `CreateStep.tsx` (Entrée ou « Rechercher », message par `sirenInputError` de `lib/onboarding.ts`, aucun appel) ; branché par `pages/app/OnboardingPage.tsx`
37. [x] `GET /companies/search?q=` ; seul le premier résultat est retenu ; aucun : « Aucune entreprise trouvée pour ce SIREN/SIRET » ; erreur : `detail` ou « Erreur lors de la recherche » ; indicateur dans le bouton. **Cible : conservé.** - `CreateStep.tsx` (`useCompanySearch`, premier résultat, messages conservés, `loading` du bouton) ; branché par `pages/app/OnboardingPage.tsx`
38. [x] Aide « Vous ne connaissez pas votre SIREN ? » avec liens Pappers et Societe.com (nouvel onglet). **Cible : conservé.** - `CreateStep.tsx` (`TextLink` Pappers et Societe.com, toujours visible) ; branché par `pages/app/OnboardingPage.tsx`
39. [x] Entreprise trouvée : encadré vert avec dénomination (sinon sigle, sinon SIREN), forme juridique reconnue, code postal et commune du siège. **Cible : conservé** (`Notice` succès). - `CreateStep.tsx` (`Notice` succès : dénomination, sigle ou SIREN ; forme juridique ; code postal et commune) ; branché par `pages/app/OnboardingPage.tsx`
40. [x] Préremplissage : nom = dénomination ou sigle ; forme juridique par table de correspondance (14 libellés vers EI, EURL, SARL, SAS, SA, SNC, SCI, Association, vide sinon) ; régime de TVA = franchise si le chiffre d'affaires connu est supérieur à 0 et au plus 36 800. **Cible : conservé tel quel** (seuil non modifié, spec : question non bloquante N7). - `lib/onboarding.ts` (`prefillFromCompany`) appliqué dans `CreateStep.tsx` ; un régime déjà choisi n'est pas écrasé par un préremplissage vide ; branché par `pages/app/OnboardingPage.tsx`
41. [x] Nom : aucun champ à l'écran. Si dénomination et sigle sont vides, « Créer ma structure » ne fait rien et n'affiche rien (l'erreur « Le nom est obligatoire » n'a pas d'endroit où s'afficher). **Cible : changé (P9)**, champ « Nom » prérempli, modifiable, obligatoire, erreur affichée. - `CreateStep.tsx` (champ « Nom » obligatoire, prérempli, erreur sous le champ par `createOrgErrors`) ; branché par `pages/app/OnboardingPage.tsx`
42. [x] Avant une recherche réussie : « Recherchez votre SIREN pour continuer. » ; le formulaire n'apparaît qu'après. **Cible : conservé.** - `CreateStep.tsx` ; branché par `pages/app/OnboardingPage.tsx`
43. [x] Formulaire : Régime TVA (« - Sélectionner - », Franchise de base (sans TVA), Trimestrielle, Mensuelle, Annuelle), Email professionnel (facultatif, format vérifié : « Email invalide »), Téléphone (facultatif). **Cible : conservé.** - `CreateStep.tsx` (`SelectInput` « Sélectionner », email vérifié par `createOrgErrors`, téléphone) ; branché par `pages/app/OnboardingPage.tsx`
44. [x] Envoi : `POST /organizations {name, siret (si 14 chiffres), siren (9 premiers chiffres), legal_form, vat_regime, accounting_regime: null, email, phone, ape_code, address {voie, code_postal, commune, pays: "France"}}` ; bouton « Création en cours… » ; erreur : `detail` ou « Erreur lors de la création ». **Cible : conservé** (même charge utile). - `CreateStep.tsx` (`buildCreateOrgPayload` avec la saisie de la recherche affichée, « Création en cours… », `httpError`) ; branché par `pages/app/OnboardingPage.tsx`
45. [x] Succès : organisations rechargées, navigation vers `/app` ; l'organisation active ne change pas si l'utilisateur en avait déjà une. **Cible : changé (P6)**, l'organisation créée devient active. - `components/app/AppShell.tsx` (`onOrganizationCreated` : `fetchOrgs(orgId)` puis `/app`), reçu par `pages/app/OnboardingPage.tsx` via `routes.tsx`
46. [x] Rejoindre : « Retour », « Rejoindre une structure », « Recherchez par nom ou SIREN. L'administrateur de la structure sera notifié. ». **Cible : changé (P10)**, texte vrai : aucune notification n'est envoyée (constat H4). - `components/app/onboarding/JoinStep.tsx` (« Recherchez par nom ou SIREN, puis envoyez votre demande à la structure. ») ; branché par `pages/app/OnboardingPage.tsx`
47. [x] Recherche : 2 caractères minimum (bouton désactivé sinon), Entrée ou « Rechercher » ; `GET /organizations/search?q=` ; « Aucune structure trouvée pour cette recherche » ; erreur : `detail` ou « Erreur lors de la recherche ». **Cible : conservé.** - `JoinStep.tsx` (`ORG_SEARCH_MIN`, `useOrganizationSearch`, messages conservés) ; branché par `pages/app/OnboardingPage.tsx`
48. [x] Résultats : nom, « SIREN … », « Sélectionner → ». **Cible : conservé.** - `JoinStep.tsx` (`PickList` : nom, « SIREN … », « Sélectionner ») ; branché par `pages/app/OnboardingPage.tsx`
49. [x] Structure choisie : nom, SIREN, « Changer ». **Cible : conservé.** - `JoinStep.tsx` (`Section` imbriquée : nom, SIREN, « Changer ») ; branché par `pages/app/OnboardingPage.tsx`
50. [x] Message facultatif (« Présentez-vous en quelques mots… »), sans limite affichée ; le serveur refuse au-delà de 500 caractères. **Cible : changé (P11)**, limite de 500 caractères affichée et appliquée à la saisie. - `JoinStep.tsx` (`maxLength` = `JOIN_MESSAGE_MAX`, aide « 500 caractères maximum ») ; branché par `pages/app/OnboardingPage.tsx`
51. [x] « Envoyer ma demande → » : `POST /organizations/{id}/join-requests {message ou null}`, « Envoi en cours… » ; erreurs du serveur (déjà membre 409, délai 429 « Vous devez attendre jusqu'au … ») ou « Erreur lors de l'envoi de la demande ». **Cible : conservé.** - `JoinStep.tsx` (`useJoinRequest`, « Envoi en cours… », message du serveur dont 429 par `httpError`) ; branché par `pages/app/OnboardingPage.tsx`
52. [x] Demande envoyée : « Demande envoyée », « Votre demande pour rejoindre {organisation} est en attente. », « L'administrateur de la structure vous répondra par email. », lien « Créer ma propre structure à la place ». État perdu au rechargement. **Cible : changé (P10)**, texte vrai (pas d'email) ; perte au rechargement conservée (aucune route ne relit les demandes de l'utilisateur). - `components/app/onboarding/JoinSentStep.tsx` (« … est enregistrée. Vous aurez accès à la structure dès qu'elle aura été acceptée. ») ; branché par `pages/app/OnboardingPage.tsx`

## F. Tableau de bord (`/app`)

53. [x] `/app` avec une organisation : page « Tableau de bord », état vide « Les modules comptables arrivent bientôt. ». **Cible : changé (P12)**, remplacé par le tableau de bord de la spec (question Q1). - `pages/app/DashboardPage.tsx` (sections factures à encaisser, devis en attente, à finaliser ; fenêtres de création et de document), `components/app/dashboard/columns.tsx` (marques « Échéance dépassée » / « Validité dépassée »), `components/app/shell/routes.tsx` (état vide retiré)
54. [x] Entrée « Tableau de bord » en tête de la barre latérale, active sur `/app` exactement, visible dès qu'une organisation existe. **Cible : conservé.** - `components/app/shell/Sidebar.tsx` (`hasActiveOrg`, inchangé), `nav.ts` (`isActivePath`)

## G. Vitrine (`/`)

Constat : le contenu vient de `GET /api/v1/platform/content` (public). Sur le serveur de test, il
est réécrit à chaque démarrage depuis `backend/app/platform/seed.py`
(`KERPTA_DEV_RESET_CONTENT=true`) ; aucune interface ne permet de le modifier. Les textes par
défaut du front (ceux de la mise en « beta privée » d'avril) ne s'affichent que si l'API ne répond
pas. Ce qui est réellement servi contredit la beta privée (voir points 57 à 59).

55. [ ] Contenu lu sur `GET /api/v1/platform/content`, sections visibles dans l'ordre ; textes par défaut du front si l'API échoue. **Cible : selon Q2** (défaut : contenu écrit dans le front, plus de lecture de l'API).
56. [ ] Barre fixe en haut : logo (lien `/`), badge « AGPL-3.0 », liens « Fonctionnalites » (sans accent, `#features`), « Installation » (`#open-source`), « GitHub » (nouvel onglet), badge « Beta », bouton « Se connecter » (`/app` si jeton, sinon `/login`). Sous 640 px : logo et « Se connecter » seulement. **Cible : conservé**, accents rétablis.
57. [ ] Héros : bandeau « Application en cours de developpement - beta privee » (sans accents), badge, titre sur deux lignes (la seconde en dégradé orange), sous-titre, « Kerpta est en cours de developpement. L'inscription sera bientot disponible. En attendant, le code source est accessible sur GitHub. », deux boutons, statistiques. Servi par l'API : badge « AGPL-3.0 · 100 % gratuit · Auto-hébergeable », boutons « Commencer gratuitement » (`#open-source`) et « Voir sur GitHub », statistiques « 40+ tables métier », « 100% conforme PCG », « 0€ pour toujours ». **Cible : conservé** pour le bandeau, le titre, le sous-titre, le texte beta et les deux boutons (accents rétablis, titre sans dégradé) ; **statistiques abandonnées (P13)** : « 100 % conforme PCG » est faux (pas de module comptable) et « 0 € pour toujours » est un tarif.
58. [ ] Fonctionnalités : titre, sous-titre, grille de cartes, une couleur par carte (8 couleurs). Servi par l'API : 8 cartes, dont 6 décrivent des modules absents (achats, rapprochement bancaire, paie, signature, comptabilité, mini-site) et une promesse fausse (« Credentials chiffrés AES-256 » : identifiants en clair, spec 00). **Cible : selon Q2** (défaut : cartes de ce qui existe, une ligne « à venir ») ; couleurs par carte abandonnées (P1, un seul accent).
59. [ ] Tarifs : section affichée (plans « Gratuit 0 € » et « Premium Bientôt », bouton « Être notifié » vers `#`), alors que le lien « Tarifs » a été retiré de la barre en avril. **Cible : abandonné (P13)**, critère d'Emmanuel : pas de tarifs.
60. [ ] Installation : badge licence, titre, sous-titre, prérequis, carte GitHub « kervizic/kerpta / Voir le code source », carte licence, 4 étapes numérotées avec commandes copiables (bouton visible au survol seulement, « $ » devant les commandes, commentaires atténués, retour « copié » 2 s). **Cible : conservé** ; bouton « Copier » toujours visible et atteignable au clavier (`CodeBlock` du kit). Contenu des étapes non vérifié par l'analyste.
61. [ ] Pied : logo, slogan, lien « Évaluez-nous sur Trustpilot », liens GitHub, Documentation, Signaler un bug (icône seule sous 640 px), mention de licence. **Cible : conservé** (lien Trustpilot non vérifié).
62. [ ] Bouton flottant clair / sombre en bas à droite. **Cible : changé (P14)**, bouton dans la barre du haut, avec un nom accessible.
63. [ ] Décor : halos flous, grille de fond (`rgba` en dur), dégradés de texte et de séparateurs, fausse barre de terminal à trois points. **Cible : abandonné (P1).**

---

## H. Constats backend (lecture seule, rien corrigé dans cette étape)

1. `POST /invoices/{id}/mark-paid` échoue (lit `invoices.situation_id`, colonne supprimée en 0030) : aucune facture ne peut passer à « payée ». Déjà connu (spec 00).
2. Aucun code ne pose les statuts `expired` (devis), `overdue` ou `partial` (factures) : pas de Celery Beat, pas de route de paiement partiel.
3. Aucune route ne crée d'invitation et aucun écran ne gère les membres : `/invite/{jeton}` ne sert qu'avec un jeton créé à la main en base.
4. Demandes de rattachement : aucune notification ni email n'est envoyé ; les routes de lecture et de décision existent (`GET /organizations/{id}/join-requests`, `POST …/review`) mais aucun écran ne les appelle.
5. `GET /organizations/search` : tout compte connecté, même sans organisation, peut lister les organisations clientes de l'instance par nom ou SIREN.
6. `GOTRUE_DISABLE_SIGNUP=false` : tout compte Google, Microsoft ou Apple peut se connecter puis créer une organisation, alors que la vitrine annonce une beta privée.
7. Les listes paginées (`/quotes`, `/invoices`) ne renvoient pas `total_pages` (convention du projet) ; sans effet sur cette étape.
8. Remise globale non déduite des totaux enregistrés (déjà connu, CHECKPOINT étape 4a) : tout montant repris tel quel des listes l'ignore.
