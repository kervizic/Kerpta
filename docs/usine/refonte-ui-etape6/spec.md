# Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine
Statut : livrée (environnement de test `beta`, commits `ba07063` à `e555cc9`, 2026-12-10 ; rien sur
`main`). Écarts entre prévu et livré : section « Écarts » en fin de spec. Restent à vérifier
les critères laissés `[ ]`, connecté ou non (voir leur mention).

Validée le 2026-12-10 (décision déléguée par Emmanuel à l'orchestrateur, qui a retenu les
réponses par défaut) : Q1 = A, Q2 = défaut, hypothèses N1 à N9 retenues. Livraison autorisée sur
l'environnement de test (`beta`) uniquement, aucune production.

Prérequis : la correction de « Marquer payée » (défaut backend, hors de cette spec, voir Hors
périmètre) est livrée sur le serveur de test avant l'étape 6.

## Besoin
Un indépendant ou une TPE qui découvre Kerpta, s'y connecte, rejoint ou crée son entreprise, puis
arrive sur son écran d'accueil. Aujourd'hui ces écrans ont trois logos, des couleurs en dur, restent
clairs en mode sombre, et l'accueil connecté est vide. Il lui faut une entrée sans rupture avec le
reste de l'application refaite, et un accueil qui lui dit quoi faire ensuite.

## Comportement attendu

Référence de non-régression : `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md`
(63 comportements relevés, chacun avec sa cible : conservé, changé ou abandonné). Ci-dessous, ce
que l'utilisateur voit ; les changements proposés sont numérotés `Pn` (tableau plus bas).

### Règles communes
- Mêmes blocs que le reste de l'application (`components/blocks`), un seul logo (celui de la
  coque), mêmes titres de page et de section, tokens du thème uniquement (P1).
- Connexion, retour de connexion et invitation : une colonne centrée, le logo, puis une seule
  carte. Onboarding : reste dans la coque, comme aujourd'hui, construit avec `Page` et `Section`.
- Tous ces écrans suivent le thème clair / sombre enregistré.
- Icônes : lucide-react uniquement. Favicon inchangé.

### Connexion (`/login`)
1. Déjà connecté : l'utilisateur part directement sur `/app`.
2. Sinon il voit le logo, « Connectez-vous à votre espace », puis un bouton « Continuer avec
   {fournisseur} » par fournisseur actif, tous avec la même icône lucide (P3).
3. Il clique : il part chez le fournisseur, qui le renvoie sur `/callback`.
4. Cas particuliers : installation non terminée (renvoi vers `/setup/`), aucun fournisseur
   configuré (message), configuration illisible (message et « Réessayer », P2).
5. « Retour au site » ramène à `/`.

### Retour de connexion (`/callback`)
1. « Connexion en cours… » le temps d'ouvrir la session.
2. Puis `/invite/{jeton}` si l'utilisateur était parti se connecter depuis un lien d'invitation
   (P4), sinon `/app`. Le jeton mis de côté n'est repris que s'il a le format d'un jeton
   d'invitation (16 à 128 caractères parmi lettres, chiffres, `_` et `-`, comme les jetons
   émis par le serveur, 43 caractères) ; sinon il est ignoré et l'utilisateur arrive sur `/app`.
   Dans les deux cas, le jeton mis de côté est effacé une fois la session ouverte.
3. En cas d'erreur du fournisseur ou de jeton absent : « Erreur de connexion », le message,
   « Réessayer » (retour à `/login`). Le jeton d'invitation mis de côté est alors conservé, pour
   que l'invitation soit reprise après la nouvelle tentative.
4. `/login` et `/callback` suivent le thème enregistré dès leur premier affichage, hors de la coque.

### Invitation (`/invite/{jeton}`)
1. Sans session : le jeton est mis de côté et l'utilisateur part se connecter ; il revient ici
   après la connexion (P4). Un jeton d'adresse qui n'a pas le format d'un jeton d'invitation
   (même règle qu'au retour de connexion) n'est jamais mis de côté ni envoyé au serveur : sans
   session, l'utilisateur part sur `/login` sans rien enregistrer ; avec session, il voit
   « Invitation invalide » et « Invitation introuvable ou lien invalide » (le message du serveur
   pour un jeton inconnu), sans aucun appel.
2. Titre « Invitation à rejoindre », puis l'organisation, le rôle attribué (libellé du registre
   unique, P5), la date d'expiration et, si l'invitation est nominative, l'adresse attendue. Le
   nom de l'organisation n'est pas répété sous le titre.
3. « Accepter l'invitation » (sans flèche) : succès, « Vous avez rejoint {organisation} », l'organisation
   rejointe devient l'organisation active (P6), arrivée sur le tableau de bord après 2 s.
4. « Plus tard » (P7) : retour à l'application, l'invitation reste valable.
5. Invitation inconnue, utilisée, révoquée, expirée, destinée à une autre adresse, ou déjà
   membre : « Invitation invalide » avec le message du serveur et « Retour à l'application ».

### Onboarding (`/app` sans organisation, `/app/onboarding`)
1. Sans organisation, l'utilisateur ne voit que l'onboarding, quel que soit le chemin (P8).
   Exception : un super-admin sans organisation garde l'accès aux deux pages Config Kerpta
   (`/app/config/api-keys`, `/app/config/ai`), qui ne dépendent d'aucune organisation ; la garde
   vise les pages dont les appels échouent sans organisation.
2. Choix : « Créer mon entreprise » ou « Rejoindre une structure » (au clavier comme à la souris).
3. Créer : SIREN ou SIRET, « Rechercher », encadré de l'entreprise trouvée, puis Nom (prérempli,
   modifiable, P9), Régime TVA (avec l'option « Sélectionner » pour revenir à aucun régime),
   Email, Téléphone, « Créer ma structure ». L'organisation créée devient active (P6) et il
   arrive sur le tableau de bord.
4. Rejoindre : recherche par nom ou SIREN, choix d'une structure, message facultatif limité à 500
   caractères (P11), « Envoyer ma demande », puis « Demande envoyée » avec des textes qui ne
   promettent ni notification ni email (P10). « Créer ma propre structure à la place » ramène au
   choix initial.
5. Depuis le sélecteur d'organisation, « Créer une structure » et « Rejoindre une structure »
   ouvrent directement l'étape correspondante (inchangé).

### Tableau de bord (`/app` avec organisation) : option A (Q1)
Principe : n'afficher que ce que le backend fournit déjà de façon fiable, c'est-à-dire des
documents et leur nombre, sans aucun montant agrégé (P12).

1. En-tête : « Tableau de bord » ; actions « Nouveau devis » et « Nouvelle facture », qui
   ouvrent la même fenêtre de création que les pages Devis et Factures, par-dessus le tableau de
   bord.
2. Section « Factures à encaisser » : nombre de factures (hors avoirs) au statut envoyée,
   partielle ou en retard, puis les 5 plus récentes : numéro, client, échéance, total TTC
   enregistré, statut. Une échéance passée est signalée « Échéance dépassée » (comparaison de la
   date enregistrée avec la date du jour). Lien « Voir les factures ».
3. Section « Devis en attente de réponse » : nombre de devis au statut envoyé, puis les 5 plus
   récents : numéro, client, date de validité, total TTC enregistré. Une validité passée est
   signalée « Validité dépassée ». Lien « Voir les devis ».
4. Section « À finaliser » : trois nombres, chacun menant à sa page : devis en brouillon,
   factures en brouillon, factures validées non envoyées. Les deux nombres de factures comptent
   aussi les avoirs, que la page Factures, cible du nombre, liste également.
5. Une ligne de liste s'ouvre dans la fenêtre du document (même fenêtre que dans Devis ou
   Factures), par-dessus le tableau de bord ; à sa fermeture, les sections sont à jour.
6. Chaque section, et l'action de création qui va avec, n'apparaît que si l'entrée Devis ou
   Factures correspondante est visible dans la barre latérale (module actif et permission de
   lecture). Si aucune section n'est visible, un état vide l'explique.
7. Chaque section a ses états de chargement, de liste vide et d'erreur (avec « Réessayer ») ; une
   section en erreur n'empêche pas les autres de s'afficher.

### Vitrine (`/`) : texte écrit dans le front (Q2)
1. Barre du haut : logo, badge « AGPL-3.0 », liens Fonctionnalités, Installation, GitHub, badge
   « Beta », bascule clair / sombre (P14), « Se connecter ».
2. Héros : titre, sous-titre et boutons vers l'installation et GitHub en en-tête de page, puis
   l'encadré « Application en cours de développement - bêta privée » avec le texte
   « L'inscription sera bientôt disponible… ». Pas de badge dans le héros (le badge AGPL-3.0 est
   dans la barre), pas de statistiques (P13).
3. Fonctionnalités : uniquement ce qui existe (devis, factures Factur-X, suivi d'exécution,
   contrats et situations, clients et catalogue avec recherche d'entreprise, import IA), puis une
   ligne « À venir : achats, paie, comptabilité ». Emmanuel relit le texte sur la page après la
   livraison sur le serveur de test ; ses corrections éventuelles sont une retouche ultérieure.
4. Pas de section Tarifs (P13).
5. Installation (prérequis, lien GitHub, licence, étapes avec commandes copiables au clavier) et
   pied de page (slogan, Trustpilot, GitHub, documentation, signaler un bug, licence) conservés.
6. Le contenu est écrit dans le front ; la vitrine ne lit plus `GET /api/v1/platform/content`
   (Q2). Le backend n'est pas modifié.

### Aperçus publics (`/kit?ecran=…`)
Comme pour les étapes 3 à 5 : vraie page, adaptateur factice, aucune donnée réelle, aucun appel
réseau, aucun secret. Écrans : `connexion`, `retour-connexion`, `invitation`, `onboarding`,
`tableau-de-bord`. La vitrine n'a pas d'aperçu : `/` est déjà publique et n'appelle plus l'API.
L'état affiché se choisit par le paramètre `&etat=` de l'adresse (pas de sélecteur à l'écran).
Tableau de bord `&etat=erreur` : `/invoices` est refusé, donc la section « Factures à encaisser »
et la section « À finaliser » (dont deux nombres viennent de `/invoices`) sont en erreur ; la
section devis s'affiche normalement.
Dans les aperçus, les liens internes, logo compris, sont neutralisés : un clic donne un message
au lieu de naviguer ; les liens externes s'ouvrent dans un nouvel onglet.

### Changements proposés par rapport à l'existant

| Id | Changement | Raison | Inventaire |
|---|---|---|---|
| P1 | Un seul logo, thème suivi partout, plus de décor en dur (halos, grille, dégradés, couleurs par carte), plus de capitales forcées, mode « onboarding autonome » supprimé | Règle d'or de la spec 19 ; le mode autonome n'est appelé nulle part | 1-3, 10, 15, 33, 58, 63 |
| P2 | « Réessayer » sur l'échec de chargement de la connexion | Même état d'erreur que les autres écrans refaits | 7 |
| P3 | Plus de logos de marque (Google, GitHub, Microsoft) sur les boutons de connexion ; une icône lucide commune | Décision d'Emmanuel : lucide-react uniquement, pas de SVG dessiné à la main | 12 |
| P4 | Après connexion, retour sur l'invitation mise de côté | Le jeton est enregistré mais jamais relu : un invité sans session perd son invitation. Le flux de la spec 05 prévoit ce retour | 19, 22 |
| P5 | Un registre unique des libellés de rôle, owner = « Propriétaire » | Le même rôle s'appelle « Administrateur » sur l'invitation et « Propriétaire » dans le sélecteur | 26, 34 |
| P6 | L'organisation créée ou rejointe devient active | Aujourd'hui l'utilisateur qui a déjà une organisation reste sur l'ancienne sans le voir | 29, 45 |
| P7 | « Refuser » devient « Plus tard » | Aucune route de refus : l'invitation reste valable, « Refuser » trompe | 30 |
| P8 | Sans organisation, seul l'onboarding s'affiche | Une page tapée à la main s'affiche sans organisation et ses appels échouent | 31 |
| P9 | Champ « Nom » visible, prérempli, modifiable | Sans dénomination ni sigle, la création échoue sans aucun message | 41 |
| P10 | Textes de « Rejoindre » sans promesse de notification ni d'email | Aucune notification n'est envoyée (constat H4) | 46, 52 |
| P11 | Limite de 500 caractères affichée sur le message | Limite du serveur, refus mal expliqué aujourd'hui | 50 |
| P12 | Tableau de bord réel au lieu de l'état vide | Demande d'Emmanuel | 53 |
| P13 | Vitrine sans section Tarifs ni statistiques | Critère d'Emmanuel (pas de tarifs) ; « 100 % conforme PCG » est faux | 57, 59 |
| P14 | Bascule clair / sombre dans la barre de la vitrine, plus de bouton flottant | Un seul exemplaire de chaque chose, atteignable au clavier | 62 |

## Critères d'acceptation

Clôture du 2026-12-10, corrigée le même jour : `[x]` = vérifié par la preuve citée entre
parenthèses, et seulement par elle : tests vitest du build Docker, mesures et captures Playwright
de l'orchestrateur en T14 sur https://kerpta.fr sans session (`.captures/step6/rapport.json`,
hors git), recherche par motif dans le code pour les critères qui portent sur le code lui-même,
déploiement par l'exploitant. La lecture du code n'est jamais une preuve d'un comportement.
`[ ]` = **non vérifié** : la mention dit ce qui a été vu et ce qui manque (vraie session, vraies
données, compte de test particulier, ou essai non fait). À faire par Emmanuel ou au prochain
contrôle.

### Commun
- [x] Les 63 points de `19e` sont cochés `[x]`, `[~]` ou `[!]` avec le fichier qui les porte ; aucun `[ ]`. (Document `19e` relu à la clôture.)
- [x] Dans les fichiers créés ou modifiés par l'étape (hors `components/ui/` et données fictives des aperçus) : 0 couleur hexadécimale ou `rgba`, 0 classe `gray-`, `slate-`, `amber-`, `green-`, `red-`, `emerald-` ou `kerpta-`, 0 `text-[`, 0 `dark:`, 0 import de `formStyles`. (Recherche par motif du 2026-12-10 sur `components/app/entry`, `components/app/onboarding`, `components/app/dashboard`, `components/landing`, les pages de l'étape et `lib/session.ts`, `onboarding.ts`, `dashboard.ts`, `roles.ts` : 0 résultat.)
- [x] Après l'étape, plus aucun fichier de `frontend/src` n'importe `formStyles`. (Recherche du 2026-12-10 : `grep -rl formStyles frontend/src` ne renvoie rien ; `lib/formStyles.ts` existe toujours mais ne contient pas son propre nom.)
- [x] Le logo est le même composant sur la connexion, le retour de connexion, l'invitation, la coque et la vitrine. (Recherche : `EntryFrame`, `AppFrame`, `Sidebar`, `SiteHeader` et `SiteFooter` importent tous `components/app/shell/Logo`.)
- [x] En mode sombre, aucun des écrans de l'étape n'a de fond clair ; en mode clair, aucun n'a de fond sombre. (Mesure T14 : classe `.dark` présente sur les 12 captures sombres, absente sur les 12 claires ; captures des 5 aperçus et de la vitrine.)
- [ ] Au clavier seul, sur chaque écran et chaque aperçu : toutes les actions sont atteignables par Tab dans l'ordre de lecture, le focus est visible, Entrée ou Espace les déclenche, Échap ferme la fenêtre ouverte la plus haute. (Mesure T14, 12 pas de Tab en desktop clair : ordre logique et focus visible sur la vitrine, la connexion, l'invitation et le retour de connexion. Non satisfait ou non vérifié : dans la coque (onboarding, tableau de bord), « Switch workspace » et les entrées de la barre latérale n'ont pas de contour de focus détecté, cause non analysée ; contenu de l'onboarding et du tableau de bord non atteint en 12 pas ; Entrée et Espace non testés. Échap vérifié une fois : il ferme la fenêtre ouverte depuis le tableau de bord, puis la barre latérale apparaît rétrécie, voir Écarts.)
- [x] À 390 px de large, aucun écran de l'étape ne défile horizontalement (sauf l'intérieur d'un bloc de commandes) et toutes les actions restent accessibles. (Mesure T14 : 0 px de défilement horizontal sur les 12 captures à 390 px des 5 aperçus et de la vitrine, clair et sombre.)
- [ ] Le détecteur `impeccable` ne signale rien d'autre que le « PTA » orange du logo (faux positif connu). (Détecteur jamais lancé.)
- [x] Aucune icône hors lucide-react ; favicon et `index.html` inchangés. (Recherche du 2026-12-10 : aucun `<svg>` ni autre bibliothèque d'icônes dans les fichiers de l'étape et la coque ; `index.html` et favicon absents du diff de clôture `309c43c..e555cc9`.)
- [x] Les règles pures (lecture du retour de connexion, destination après connexion, libellé de rôle, échéance ou validité dépassée, charge utile de création d'organisation) sont couvertes par des tests vitest qui passent dans le build Docker. (`lib/session.test.ts`, `roles.test.ts`, `dashboard.test.ts`, `onboarding.test.ts`.)

### Connexion et retour de connexion
- [ ] Avec un jeton en localStorage, ouvrir `/login` mène à `/app` sans afficher la page. (Non vérifié connecté.)
- [ ] Avec `setup_completed` faux, `/login` mène à `/setup/`. (Non vérifié : demande une instance non configurée.)
- [x] Avec 0 fournisseur actif, `/login` affiche le message « aucun fournisseur de connexion configuré » et aucun bouton. (Capture T14 de l'aperçu `aucun`.)
- [ ] Si `GET /config/providers` échoue, un message d'erreur et « Réessayer » s'affichent ; « Réessayer » relance l'appel. (Message et bouton vus sur la capture T14 de l'aperçu `erreur` ; relance de l'appel non vérifiée.)
- [x] Avec Google et Microsoft actifs, deux boutons « Continuer avec Google » et « Continuer avec Microsoft », même icône ; le clic part vers `{auth_url}/auth/v1/authorize?provider=google&redirect_to=<origine>/callback`. (Captures T14 de l'aperçu `fournisseurs`, boutons Google, Microsoft et Apple atteints au clavier ; adresse par le test vitest de `authorizeUrl`.)
- [ ] `/callback#error=access_denied&error_description=...` affiche « Erreur de connexion », la description décodée et « Réessayer » qui mène à `/login` ; aucune session n'est ouverte. Le `pending_invite_token` éventuel est conservé. (Écran d'erreur vu sur la capture T14 de l'aperçu `erreur` ; décodage testé par `parseCallbackHash` ; `/callback` réel non ouvert, clic sur « Réessayer », absence de session et conservation de la clé non vérifiés.)
- [ ] `/callback` sans `access_token` affiche l'erreur de jeton absent. (Règle testée par `parseCallbackHash`, cas jeton absent ; `/callback` réel non ouvert.)
- [ ] `/callback#access_token=<jeton>` ouvre la session (jeton et utilisateur en localStorage), efface le fragment de l'adresse et mène à `/app`. (Non vérifié connecté.)
- [ ] Même cas avec `pending_invite_token=jeton-fictif_0123456789AB` en sessionStorage : mène à `/invite/jeton-fictif_0123456789AB` et la clé est effacée. (Règle testée ; parcours non vérifié connecté.)
- [ ] Même cas avec un `pending_invite_token` non conforme (`abc`, trop court ; `../app`, `https://exemple.fr`, caractères interdits ; plus de 128 caractères) : mène à `/app`, jamais ailleurs, et la clé est effacée. (Règle testée ; parcours non vérifié connecté.)

### Invitation
- [ ] Sans session, `/invite/jeton-fictif_0123456789AB` enregistre `jeton-fictif_0123456789AB` en sessionStorage et mène à `/login` ; après connexion, l'utilisateur revient sur `/invite/jeton-fictif_0123456789AB`. (Non vérifié connecté.)
- [ ] Sans session, `/invite/abc` (non conforme) mène à `/login` sans rien enregistrer ; avec session, il affiche « Invitation invalide » et « Invitation introuvable ou lien invalide » sans aucun appel. (Non vérifié, ni sans session ni connecté.)
- [x] Une invitation valide affiche l'organisation, le rôle (owner = « Propriétaire », accountant = « Comptable », commercial = « Commercial », employee = « Employé », custom = « Personnalisé »), la date d'expiration et, si nominative, l'adresse attendue. (Captures T14 des aperçus `apercu` et `nominative` ; libellés testés par `roles.test.ts`.)
- [x] Le rôle owner porte le même libellé sur l'invitation et dans le sélecteur d'organisation. (Libellés testés par `roles.test.ts` ; recherche : `InviteView` et `OrgSwitcher` appellent tous deux `roleLabel` de `lib/roles.ts`. Affichage dans le sélecteur non vu sur capture.)
- [ ] « Accepter l'invitation » désactive le bouton pendant l'envoi ; en cas de succès, « Vous avez rejoint {organisation} » puis, sous 3 s, le tableau de bord de cette organisation, qui est l'organisation active du sélecteur. (Non vérifié connecté : aucune route ne crée d'invitation, constat H3 de `19e`. Le délai de 2 s ne part qu'après le rechargement des organisations : voir Écarts.)
- [ ] Réponses 404, 410, 403 et 409 du serveur : « Invitation invalide » avec le message du serveur et « Retour à l'application ». (Aperçu `invalide` et test de `inviteErrorMessage` ; réponses réelles non vérifiées.)
- [ ] « Plus tard » mène à `/app` sans aucun appel à l'API. (Bouton vu et atteint au clavier dans l'aperçu, mesure T14 ; clic non testé.)

### Onboarding
- [ ] Un utilisateur sans organisation qui ouvre `/app`, `/app/devis` ou `/app/factures` voit l'onboarding et aucun appel aux routes de devis ou de factures n'est fait. (Règle `needsOnboarding` testée ; non vérifié avec un compte neuf.)
- [ ] Un super-admin sans organisation qui ouvre `/app/config/api-keys` ou `/app/config/ai` voit la page demandée ; sur `/app/devis`, il voit l'onboarding. (Règle testée ; non vérifié connecté.)
- [ ] `/app/onboarding?action=create` et `?action=join` ouvrent directement l'étape correspondante. (Règle testée par `initialOnboardingStep` ; adresses réelles non ouvertes, elles demandent une session.)
- [ ] Recherche « 12345678 » (8 chiffres) : message « au moins 9 chiffres », aucun appel. (Message testé par `sirenInputError` ; affichage et absence d'appel non vérifiés.)
- [ ] Recherche d'un SIREN connu : encadré de l'entreprise, champ Nom prérempli avec la dénomination ; vider le Nom puis « Créer ma structure » affiche « Le nom est obligatoire » sous le champ, sans appel. (Interaction T14 dans l'aperçu `creation`, sur l'adaptateur factice : SIREN puis « Rechercher » affiche l'entreprise fictive et le Nom prérempli. Message testé par `createOrgErrors` ; Nom vidé puis « Créer ma structure » non essayé ; recherche réelle non vérifiée.)
- [ ] Création réussie avec un SIRET de 14 chiffres : la requête `POST /organizations` contient `siret` (14 chiffres), `siren` (9 premiers), `address.pays = "France"`, puis l'utilisateur arrive sur le tableau de bord de la nouvelle organisation, active dans le sélecteur, même s'il avait déjà une autre organisation. (Charge utile testée ; parcours non vérifié connecté.)
- [ ] Email « abc » : « Email invalide », aucun appel. (Message testé par `createOrgErrors` ; affichage et absence d'appel non vérifiés.)
- [ ] Rejoindre : recherche d'un caractère, bouton désactivé ; le message refuse un 501e caractère ; « Envoyer ma demande » puis « Demande envoyée » ; aucun texte de l'écran ne parle de notification ou d'email. (Interaction T14 dans l'aperçu `rejoindre`, sur l'adaptateur factice : rejoindre puis envoyer affiche « Demande envoyée ». Bouton désactivé à un caractère, refus du 501e caractère et absence de mention de notification non vérifiés.)
- [ ] Erreur 429 du serveur à l'envoi : son message (« Vous devez attendre jusqu'au … ») s'affiche. (Non vérifié connecté.)

### Tableau de bord (option A)
- [ ] Avec 3 factures envoyées dont une échue hier, 1 avoir envoyé et 1 facture brouillon : « Factures à encaisser » indique 3, liste ces 3 factures, et seule l'échue porte « Échéance dépassée ». (Règles testées ; non vérifié sur données réelles.)
- [ ] Avec 7 factures à encaisser, la section indique 7 et en liste 5. (Règle testée ; non vérifié sur données réelles.)
- [x] Avec 2 devis envoyés dont un à validité dépassée : la section les liste, un seul porte « Validité dépassée ». (Captures T14 de l'aperçu `documents`.)
- [ ] « À finaliser » affiche les nombres de devis en brouillon, factures en brouillon et factures validées ; chaque nombre mène à la page correspondante. (Nombres vus sur les captures T14 de l'aperçu `documents` ; liens non cliqués, et neutralisés dans l'aperçu : navigation à vérifier connecté.)
- [ ] Avec 1 facture et 1 avoir en brouillon, « À finaliser » indique 2 factures en brouillon (avoirs compris, comme la page Factures). (Non vérifié sur données réelles.)
- [x] Aucun montant total, somme ou chiffre d'affaires n'est affiché ; chaque montant affiché est le total TTC enregistré d'un document. (Captures T14 des aperçus `documents`, `vide` et `erreur`.)
- [ ] Une ligne cliquée (ou Entrée sur une ligne focalisée) ouvre la fenêtre du document par-dessus le tableau de bord ; après une modification et la fermeture, la section est à jour sans recharger la page. (Ouverture au clic vérifiée dans l'aperçu, interaction T14 ; Entrée sur une ligne non testée ; mise à jour après modification non vérifiée connecté.)
- [ ] Une facture de « Factures à encaisser » ouverte depuis le tableau de bord puis « Marquer payée » : à la fermeture de la fenêtre, elle n'est plus dans la section et le nombre a baissé de 1. (Non vérifié connecté.)
- [ ] « Nouveau devis » ouvre la fenêtre de création de devis sans quitter le tableau de bord ; un devis enregistré puis envoyé apparaît dans « Devis en attente de réponse ». (Ouverture vérifiée dans l'aperçu ; enregistrement et envoi non vérifiés connecté.)
- [x] Organisation sans aucun document : chaque section affiche son état vide. (Capture T14 de l'aperçu `vide`.)
- [ ] Module Factures désactivé (ou rôle sans `invoices:read`) : ni la section factures, ni les nombres de factures, ni « Nouvelle facture » ; aucun appel à `/invoices`. (Règle `isNavItemVisible` testée ; non vérifié connecté.)
- [ ] Rôle employee (aucune permission de vente) : un état vide explicatif, aucun appel aux routes de devis ou de factures. (Règle testée ; aucun compte de test employee.)
- [x] Erreur de `/invoices` : la section factures affiche l'erreur et « Réessayer », la section devis s'affiche normalement ; « À finaliser » est aussi en erreur, avec « Réessayer » (ses nombres de factures viennent de `/invoices`). (Capture T14 de l'aperçu `erreur` ; clic sur « Réessayer » non testé.)
- [ ] Changer d'organisation dans le sélecteur affiche les documents de la nouvelle organisation. (Non vérifié connecté.)

### Vitrine
- [x] Le chargement de `/` ne fait aucun appel à `/api/v1/platform/content`. (Mesure T14 : 0 requête vers `/api/` sur les 4 chargements de `/`.)
- [x] La page ne contient ni « Tarifs », ni prix, ni « € », ni « Premium », ni « Commencer gratuitement », ni statistique. (Recherche du 2026-12-10 dans `components/landing/` et `pages/LandingPage.tsx`, d'où vient tout le texte : aucun de ces termes ; captures T14.)
- [x] Le bandeau de bêta privée et le texte « L'inscription sera bientôt disponible » sont visibles, avec leurs accents. (Captures T14 de la vitrine ; texte dans `components/landing/content.ts`.)
- [x] Chaque fonctionnalité citée correspond à un écran existant de l'application. (Liste de la vitrine comparée aux entrées de la barre latérale à la clôture. Le titre de la page parle de comptabilité : voir Écarts.)
- [ ] « Se connecter » mène à `/login` sans session, à `/app` avec un jeton. (Bouton atteint au clavier, mesure T14 ; clic non testé, ni sans session ni avec jeton.)
- [ ] Le bouton « Copier » de chaque commande est visible sans survol et atteignable au clavier ; il copie la commande. (Premier bouton « Copier » atteint au clavier avec focus visible, mesure T14 ; bouton non cliqué, copie non vérifiée ; boutons suivants non atteints en 12 pas.)
- [x] La bascule clair / sombre est dans la barre du haut, avec un nom accessible ; il n'y a plus de bouton flottant. (Mesure T14 : bouton « Passer en mode sombre » atteint au clavier dans la barre, entre GitHub et « Se connecter » ; aucun bouton flottant sur les captures.)

### Aperçus
- [x] `/kit?ecran=connexion`, `retour-connexion`, `invitation`, `onboarding`, `tableau-de-bord` s'affichent sans session, en clair et en sombre, en desktop et à 390 px. (20 captures T14 sans session, 0 erreur JavaScript.)
- [x] Chaque état listé est consultable dans l'aperçu par `&etat=` : connexion `chargement`, `fournisseurs` (défaut), `aucun`, `erreur` ; retour de connexion `en-cours`, `erreur` ; invitation `chargement`, `apercu` (défaut), `nominative`, `invalide`, `acceptee` ; onboarding `choix`, `creation`, `rejoindre` (l'entreprise trouvée s'atteint en saisissant un SIREN de 9 chiffres puis « Rechercher », « Demande envoyée » en envoyant une demande) ; tableau de bord `documents`, `vide`, `erreur` (sections factures et « À finaliser » en erreur, devis normale). (T14 : états par défaut dans les 24 captures, 10 captures d'états, et `creation`, `rejoindre`, entreprise trouvée et « Demande envoyée » par les interactions.)
- [ ] Dans les 5 aperçus, un clic sur un lien interne (dont le logo) affiche un message et l'adresse reste sur `/kit`. (Interaction T14 : clic sur le logo de l'aperçu `connexion`, message affiché, adresse restée sur `/kit`. Les 4 autres aperçus et les autres liens internes non testés.)
- [ ] Dans un aperçu, aucune action ne fait d'appel réseau, n'écrit `supabase_access_token`, `kerpta_user`, `kerpta_active_org` ni `pending_invite_token`, et ne quitte `/kit` (vérifiable dans l'onglet Réseau et le stockage des outils de développement). (Mesure T14 : 0 requête vers `/api/` sur tous les aperçus, états et interactions, adresse restée sur `/kit` après les 5 interactions. Stockage local et de session non inspecté ; seules 5 actions essayées.)
- [x] Les données fictives ne contiennent aucun nom, email, SIREN ou jeton réel. (Données fictives des aperçus relues à la clôture : ce sont des contenus, pas un comportement.)

### Livraison
- [x] Build Docker du frontend vert sur le serveur de test, déploiement sur `beta` uniquement ; rien sur `main`. (Compte rendu de l'exploitant.)
- [ ] `curl` 200 sur `/`, `/login`, `/callback`, `/kit` et les 5 aperçus ; aucun conteneur en redémarrage. (L'exploitant a fait `curl` sur `/`, `/login`, `/kit` et les aperçus ; `/callback` non fait.)
- [x] Captures desktop et 390 px, clair et sombre, de chaque aperçu et de la vitrine. (24 captures T14 dans `.captures/step6/`, hors git.)

## Hors périmètre
- Tout changement backend, conformément à la spec 19 (section 3). La réparation de « Marquer
  payée » est traitée à part, avant l'étape 6, comme correction d'un écart entre le code et la
  spec 01 (section Factures), en voie courte. Renvoyés à plus tard : point d'API d'indicateurs, création d'invitations, écran de gestion des membres et des
  demandes de rattachement, notifications par email, restriction de `GET /organizations/search`.
- Le tableau de bord cible de la spec 01 (CA du mois, encaissements, impayés, dépenses, courbe de
  trésorerie 12 mois, fil d'activité, alertes TVA) : la plupart de ces données n'existent pas
  (pas d'achats, pas de banque, aucun paiement partiel enregistrable). Les specs 01, 03 et 08
  distinguent désormais le tableau de bord livré de cette cible.
- Tri des factures par échéance et nombre de factures en retard : demandent un tri ou un comptage
  côté serveur.
- Fermeture de l'inscription (`GOTRUE_DISABLE_SIGNUP`) : configuration d'infrastructure ; voir N8.
- Page `/signup` (décrite dans les specs 01 et 05, inexistante), menu « Mes organisations ».
- Assistant `/setup/` (servi par le backend), module mini-site, favicon.
- Suppression de `formStyles.ts`, retrait de `/kit` : étape 7.

Retiré de la demande initiale, sans perte pour le besoin : indicateurs chiffrés et graphique du
tableau de bord (option B, écartée), aperçu dédié de la vitrine (`/` est publique),
logos de marque sur la connexion.

## Contrats touchés
- Aucune route d'API ni aucun schéma ne change. Routes utilisées, toutes existantes :
  `GET /config/providers`, `GET /invitations/{t}`, `POST /invitations/{t}/accept`,
  `GET /companies/search`, `POST /organizations`, `GET /organizations/search`,
  `POST /organizations/{id}/join-requests`, `GET /organizations/me`, `GET /quotes`,
  `GET /invoices` (filtres `status`, `is_credit_note`, `page_size`).
- La vitrine cesse d'appeler `GET /api/v1/platform/content` ; la route et la
  table `platform_content` restent en place, inutilisées par le front.
- Chemins publics inchangés : `/`, `/login`, `/callback`, `/invite/$token`, `/app`,
  `/app/onboarding?action=create|join`.
- Stockage du navigateur : `sessionStorage.pending_invite_token` est désormais lu puis effacé
  après la connexion ; `kerpta_active_org` prend la valeur de l'organisation créée ou rejointe.
  Clés et formats inchangés.
- Nouvelles valeurs de `/kit?ecran=` : `connexion`, `retour-connexion`, `invitation`,
  `onboarding`, `tableau-de-bord`.

## Zones critiques concernées
- Aucune de la fiche (pas de calcul de montant, pas de numérotation, pas de backend). Le tableau
  de bord affiche des totaux enregistrés, il n'en calcule aucun.
- À relire de près, hors barrière : l'ouverture de session (`CallbackPage`, `authStore`) et la
  redirection après connexion (P4) : aucune destination ne doit venir d'ailleurs que du jeton
  d'invitation mis de côté, et uniquement vers `/invite/{jeton}`. Un jeton mis de côté qui
  n'a pas le format d'un jeton d'invitation (16 à 128 caractères parmi lettres, chiffres, `_`
  et `-`) est ignoré et mène à `/app`.
- Hors de cette spec, la correction préalable de « Marquer payée » touche `services/invoices.py`,
  en zone critique « Montants et TVA » : test obligatoire dans le même commit.

## Specs de référence concernées
- `docs/Agent/19 - Refonte UI.md` : étape 6 cochée, section « Écarts décidés pendant l'étape 6 ».
- `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md` : coché pendant l'étape.
- `docs/Agent/03 - Interface Utilisateur.md` : section « Tableau de bord (prévu, étape 6) »,
  écrans d'entrée.
- `docs/Agent/01 - Vision & Modules.md` : section « Tableau de bord » (4 KPIs) et
  « Inscription & Onboarding » (`/signup`, notifications) aujourd'hui fausses.
- `docs/Agent/05 - Utilisateurs & Droits.md` : flux d'inscription et d'invitation (« email de
  notification à l'owner », « page d'attente »).
- `docs/Agent/00 - Contexte Implémenté.md` : tableau de bord, vitrine.
- `docs/Agent/08 - Roadmap.md` : étape 6 et ligne « Tableau de bord : 4 KPIs ».
- `docs/Agent/07 - Infrastructure & DevOps.md` : `KERPTA_DEV_RESET_CONTENT` (désormais sans effet
  visible sur la vitrine).
- `CLAUDE.md` (étape en cours) et les équivalents de `docs/Humain/` (00, 01, 03, 05, 08).

## Questions

### Bloquantes

Aucune ouverte. Les deux questions ci-dessous sont tranchées le 2026-12-10 par décision déléguée
par Emmanuel à l'orchestrateur (« Vas y fais ce que tu penses etre le mieux ! »), qui a retenu
les réponses par défaut.

**Q1. Contenu du tableau de bord : tranchée, option A.** Le backend ne fournit aucun indicateur
agrégé, seulement des listes paginées et leur nombre. Retenu : factures à encaisser, devis en
attente, à finaliser, deux actions, sans montant agrégé. « Marquer payée », cassé (constat H1),
est réparé à part et avant l'étape 6, en voie courte (écart entre le code et la spec 01) : sans
cela, la section « Factures à encaisser » garderait des factures réellement payées. Écartées :
B (montants agrégés par un nouveau point d'API) et C (pas de section factures).

**Q2. Vitrine : tranchée, réponse par défaut.** Ce que le serveur de test affiche venait de
`seed.py` (section Tarifs, « Commencer gratuitement », « 100 % conforme PCG », « 0 € pour
toujours », 6 fonctionnalités sur 8 inexistantes). Retenu : contenu écrit dans le front, la
vitrine ne lit plus l'API, rien à toucher côté backend ; fonctionnalités limitées à ce qui existe
plus une ligne « À venir : achats, paie, comptabilité » ; ni tarifs ni statistiques. Emmanuel
relit le texte sur la page après la livraison sur le serveur de test. Écartée : garder la
lecture de l'API et corriger `seed.py`.

### Non bloquantes (hypothèses retenues, confirmées par la validation du 2026-12-10)
- **N1.** Reprendre l'invitation après la connexion (P4) en montrant la page d'invitation, sans
  l'accepter automatiquement : retenu.
- **N2.** Organisation créée ou rejointe active d'office (P6) : retenu.
- **N3.** « Refuser » devient « Plus tard » (P7) : retenu.
- **N4.** owner = « Propriétaire » partout (P5) : retenu.
- **N5.** « Rejoindre une structure » est gardé, avec des textes vrais (P10), bien qu'aucun écran
  ne permette encore d'accepter une demande : la demande est enregistrée et visible en base.
  L'autre choix serait de masquer ce parcours jusqu'à l'écran des membres.
- **N6.** La page de connexion ne dit pas « connectez-vous pour accepter l'invitation » quand on
  arrive d'un lien : non ajouté.
- **N7.** Seuil de franchise de TVA à 36 800 € pour le préremplissage : conservé tel quel ; sa
  mise à jour est une règle métier à traiter dans un autre sujet.
- **N8.** Inscription ouverte de fait (constat H6) alors que la vitrine annonce une bêta privée :
  signalé, non traité ici.
- **N9.** Sans organisation, seul l'onboarding s'affiche (P8) : retenu.

## Écarts entre prévu et livré

Relevés à la clôture sur le code de `e555cc9` (base `309c43c`). Les décisions réversibles prises
pendant le développement sont déjà reportées dans le comportement attendu ci-dessus.

**Faits autrement (décidés pendant le développement, réversibles)**
1. Retour de connexion (T2) : le jeton d'invitation mis de côté n'est effacé qu'après ouverture de
   la session ; il est conservé si le retour est en erreur, pour reprendre l'invitation après
   « Réessayer ». `router.tsx` importe le store du thème pour que `/login` et `/callback` suivent
   le mode sombre hors de la coque.
2. Invitation (T3) : un jeton d'adresse non conforme n'est jamais mis de côté ni envoyé au serveur
   (« Invitation invalide », même message que le 404 du serveur) ; nom de l'organisation non
   répété sous le titre (il est dans la ligne Organisation) ; flèche « → » retirée du bouton.
   Point 22 de `19e` coché `[~]`.
3. Onboarding (T7, T8) : option « Sélectionner » rétablie dans le régime de TVA pour revenir à
   aucun régime ; « Créer ma propre structure à la place » ramène au choix initial. Un régime déjà
   choisi n'est pas écrasé par un préremplissage vide (hors seuil de franchise).
4. Aperçu du tableau de bord (T11) : avec `&etat=erreur`, « À finaliser » est aussi en erreur,
   car ses nombres de factures appellent `/invoices`.
5. Vitrine (T12) : l'encadré bêta vient après le titre (l'en-tête est celui du bloc `Page`), le
   badge du héros est retiré (point 57 de `19e` coché `[~]`) ; sous-titre repris du texte du
   front, pas de celui de l'API.

**Écarts visibles laissés en l'état (signalés, non corrigés, au tableau de l'usine)**
6. Titres : le h1 des écrans d'entrée (`EntryFrame`, jeton `text-title`) n'a pas le style du h1
   du bloc `Page` (tableau de bord, onboarding, vitrine). Contraire à la règle d'or de la spec 19
   (le moins de styles de titre différents).
7. Valeur vide affichée « — » (tiret cadratin) par les blocs `Money`, `DescriptionList` et les
   colonnes de liste : convention du kit antérieure à l'étape, contraire à la règle du projet
   (jamais de tiret cadratin).
8. Vitrine : seule largeur écrite à la main, dans `SiteHeader` (`max-w-6xl`, recopie de celle du
   bloc `Page`) ; lien « Documentation » du pied vers le wiki GitHub, probablement vide ; titre
   « La comptabilité française, enfin open source » alors que le module comptable est « à venir »
   (texte à relire par Emmanuel).
9. Constats des captures, cause non analysée : après Échap sur une fenêtre ouverte depuis le
   tableau de bord dans l'aperçu, la barre latérale apparaît rétrécie ; libellé anglais
   « Switch workspace » (nom accessible) dans `components/sidebar-app/workspace-header.tsx` ;
   dans la coque (onboarding, tableau de bord), « Switch workspace » et les entrées de la barre
   latérale n'ont pas de contour de focus détecté par la mesure clavier T14 (bloc de l'étape 3).
10. Acceptation d'invitation : la redirection de 2 s part après le rechargement des organisations,
   le délai total peut dépasser les 3 s du critère. Une session expirée (jeton présent mais
   refusé) sur `/invite/{jeton}` ne met pas le jeton de côté : l'invitation est perdue après
   reconnexion.

**Non fait** : rien du périmètre. Hors périmètre maintenu : backend `platform/content` et
`seed.py` restent en place, inutilisés par le front.

**Comportements non demandés trouvés dans le code** : aucun, au-delà des points 1 à 5 décidés et
relus pendant le développement.

## Journal
- 2026-12-10 : création (analyste), inventaire `19e` relevé sur le code de `beta`.
- 2026-12-10 : spec validée telle qu'écrite, statut « prête ». Décision déléguée par Emmanuel à
  l'orchestrateur, qui retient les réponses par défaut : Q1 = A (sans montant agrégé, réparation
  de « Marquer payée » à part et avant l'étape 6), Q2 = défaut (texte dans le front, relu par
  Emmanuel après livraison sur le serveur de test), N1 à N9 retenues. Livraison autorisée sur
  `beta` uniquement. Critère ajouté (tableau de bord) : une facture marquée payée sort de
  « Factures à encaisser ». Critère vitrine rendu inconditionnel (plus d'appel à
  `/api/v1/platform/content`). Report par l'analyste.
- 2026-12-10 : report de trois décisions réversibles de l'architecte (plan.md). Exception P8 :
  un super-admin sans organisation garde les deux pages Config Kerpta. Aperçus : état choisi par
  `&etat=`, liens internes (logo compris) neutralisés. « À finaliser » : les nombres de factures
  comptent les avoirs. Critères ajoutés : super-admin sans organisation (Onboarding), avoirs dans
  « À finaliser » (Tableau de bord), liens neutralisés (Aperçus) ; critère « Chaque état listé »
  précisé. Report par l'analyste.
- 2026-12-10 : format du jeton d'invitation mis de côté écrit dans la spec, aligné sur le plan
  (`lib/session.ts`) : 16 à 128 caractères parmi lettres, chiffres, `_` et `-` ; un jeton non
  conforme est ignoré et mène à `/app`. Exemple `abc` des critères « Retour de connexion » et
  « Invitation » remplacé par un jeton fictif conforme ; critère ajouté pour le jeton non
  conforme. Soulevé par le relecteur (refus de T1), report par l'analyste.
- 2026-12-10 : clôture (analyste), statut « livrée » sur `beta` (commits `ba07063` à `e555cc9`,
  relus, acceptés, déployés sur le serveur de test). Comportement attendu mis à jour des écarts
  décidés en développement (jeton conservé en cas d'erreur de connexion, jeton d'adresse non
  conforme, option « Sélectionner », « Créer ma propre structure à la place », aperçu `erreur`,
  ordre du héros). Critères modifiés : `/callback#error` (clé conservée), Invitation (critère
  ajouté pour le jeton non conforme), Tableau de bord « Erreur de `/invoices` » et Aperçus
  (« À finaliser » aussi en erreur). Critères cochés ; ceux qui demandent une vraie session
  restent `[ ]`, non vérifiés connectés. Specs de référence 00, 01, 03, 05, 07, 08, 19, 19e,
  `docs/Humain/` et `CLAUDE.md` mises à jour.
- 2026-12-10 : correction de la clôture après refus du relecteur (critère du tableau de bord
  « ligne cliquée » coché sans preuve). Légende réécrite : la lecture du code n'est plus une
  preuve d'un comportement. Chaque `[x]` cite sa preuve réelle (mesures et captures Playwright
  T14, tests vitest, recherche dans le code pour les critères qui portent sur le code,
  exploitant). Passés de `[x]` à `[ ]` : clavier, détecteur `impeccable`, « Réessayer » de la
  connexion, `/callback#error`, `/callback` sans jeton, « Plus tard », `?action=`, SIREN à
  8 chiffres, Nom vidé, Email invalide, Rejoindre, liens de « À finaliser », ligne cliquée,
  « Se connecter », « Copier », liens neutralisés des aperçus, stockage des aperçus, `curl`.
  Critère `formStyles` reformulé (la recherche ne renvoie aucun fichier). Constat ajouté aux
  écarts : pas de contour de focus détecté dans la barre latérale. Décidé par le relecteur et
  l'orchestrateur, report par l'analyste.
