# Fluidité de l'affichage et données gardées sur l'appareil
Statut : livrée sur `beta` (T1, T2, T3 livrés, relus et acceptés le 2026-12-17, non déployés ; vérification à l'écran après mise en ligne : CA3, script de captures T4 prêt, non lancé). Aucune question bloquante : les réponses par défaut sont appliquées, les quatre questions restent ouvertes pour Emmanuel (section « Questions »).

Demande d'Emmanuel (propriétaire), du 2026-12-16, transmise par l'orchestrateur, mot pour mot :

- « vu qu'on va garder la meme mise en forme on ne peut pas trouver une solution pour ne pas recharger les bloc a chque nouvelle page ou actualisation et que ca paraisse vraiment fluide ? »
- « Par exemple si je passe sur un nouveau devis, ca recharge deja le tableau et autre d'un ancien devis ce qui donne un affichage qui ne semble pas repartir de zero ? Actuellement j'ai une page grise puis les tableaux qui apparaissent »
- « du coup plus de logo chargement quand j'actualise ? »
- « oui met en place l'option pour garder les data sur l'ordi / tablette ... ca peut etre utile quand il n'y a pas beaucoup de reseau .. A savoir on garde combien de temps peut etre on pourrait rendre cette option configurable ? »

## Résumé en dix lignes

1. Le menu et la barre du haut ne disparaissent jamais : à l'actualisation, ils s'affichent d'abord, sans rond de chargement plein écran.
2. Un devis, une facture ou un client ouvert depuis une liste s'affiche aussitôt avec ce que la liste savait (numéro, statut, client) ; le reste se remplit à sa place.
3. Pendant le chargement, on voit la forme de l'écran (sections, tableau des lignes, totaux), jamais les lignes ni les montants d'un autre document.
4. Un nouveau devis ou une nouvelle facture s'ouvre à l'instant, tableau vide prêt à saisir.
5. Ce qui a déjà été vu dans l'onglet s'affiche à l'instant, puis se met à jour sans bruit.
6. Survoler ou toucher une ligne prépare l'écran suivant.
7. Archiver depuis une liste et modifier un champ de la fiche client se voient tout de suite ; un refus du serveur les annule. Tout ce qui touche un numéro, un montant ou un statut légal attend la réponse du serveur.
8. Nouvelle option par appareil (menu du profil, en bas à gauche) : « Garder les données sur cet appareil » : désactivé, 1 jour, 7 jours ou 30 jours.
9. Activée : après actualisation ou réouverture, devis, factures, clients et tableau de bord déjà vus s'affichent tout de suite, même sans réseau, avec la date des données ; hors connexion, rien ne s'écrit.
10. Effacées à l'échéance, à la déconnexion, au passage sur « désactivé » ou par un bouton ; jamais de secret, d'IBAN ni de PDF gardé ; aucun changement du serveur, aucune nouvelle bibliothèque.

## Besoin

Qui : la personne qui fait les devis et les factures de sa société, sur ordinateur, tablette ou téléphone, parfois avec peu de réseau (chantier, déplacement).
Situation : elle passe d'une liste à un document, d'un document à un autre, ou rouvre Kerpta.
Ce qui lui manque : l'écran se vide (page grise, rond de chargement) avant chaque affichage, alors que la mise en page ne change pas et que les données ont souvent déjà été vues ; sans réseau, elle ne voit plus rien.

## Constat dans le code (`beta`, `d4d3233`)

### La page grise (cause, preuve)

**En une phrase : en ouvrant un devis, l'écran remplace tout son contenu par huit barres grises tant que `GET /quotes/{id}` n'a pas répondu, sans rien reprendre de ce que la liste savait (`QuoteOverlay.tsx` lignes 193 à 198, barre d'actions retirée ligne 174), et, au premier passage sur Devis depuis une autre page, le code de la page est encore téléchargé derrière un autre squelette, sans titre (`shell/routes.tsx` lignes 74 à 80 et 123).**

Preuves :

- `frontend/src/components/app/quotes/QuoteOverlay.tsx` lignes 193 à 198 : `{!form ? (detail.isError ? <ErrorState .../> : <Skeleton rows={8} />) : (...sections...)}`. `form` reste `null` jusqu'à la réponse du serveur (`useQuoteForm.ts` lignes 26 et 30 à 34). Le bloc `Skeleton` (`blocks/States.tsx` lignes 74 à 81) dessine des barres `bg-accent animate-pulse` (`ui/skeleton.tsx` ligne 7) : la « page grise ». Les sections « En-tête », « Lignes », « Récapitulatif » apparaissent ensuite d'un coup : « les tableaux qui apparaissent ». Lignes 160 et 174 : le bouton PDF et la barre d'actions n'existent pas avant ce moment.
- `frontend/src/hooks/useQuotes.ts` lignes 42 à 51 : `useQuote` n'a ni donnée de départ ni reprise de la liste ; la liste (`useQuoteList`, lignes 27 à 40) connaît pourtant numéro, client, montant et statut du devis cliqué. Le titre reste « Devis » sans numéro (`QuoteOverlay.tsx` ligne 139).
- Un devis rouvert moins de 5 minutes après s'affiche aussitôt depuis la mémoire (`lib/query.ts` ligne 11, `gcTime` 5 minutes) : la page grise se voit surtout sur un devis pas encore ouvert, ou ouvert il y a plus de 5 minutes.
- `frontend/src/components/app/shell/routes.tsx` lignes 16 à 31 : chaque page est chargée à la demande (`lazy`) ; lignes 74 à 80 et 123 : pendant ce téléchargement, `PageFallback` affiche quatre barres grises sans titre ni largeur de page. Cela arrive au premier passage sur une section (par exemple du tableau de bord à un devis).
- Même schéma pour la facture (`invoices/InvoiceOverlay.tsx` lignes 216 à 221, barre ligne 197) et la fiche client (`clients/ClientOverlay.tsx` lignes 92 à 97).
- Aucun écran ne montre le contenu d'un autre objet aujourd'hui : chaque objet est remonté à neuf (`QuotesPage.tsx` ligne 41, `key={route.id}`) et les requêtes de détail n'ont pas `keepPreviousData` (seules les listes l'ont). Ce point du besoin (B1.5) est donc à garder, pas à corriger.

### Le « logo de chargement » à l'actualisation

À l'actualisation de `/app/...`, trois attentes se suivent, chacune plein écran ou sans cadre :

1. `frontend/src/router.tsx` lignes 17, 19 à 25 et 31 : la coque (`AppShell`) est elle aussi chargée à la demande ; le `Suspense` racine affiche `LoadingScreen`, un rond orange tournant plein écran (inventaire 19e point 1, gardé pour les pages publiques).
2. `frontend/src/components/app/AppShell.tsx` lignes 81 à 87 : tant que `GET /organizations/me` n'a pas répondu (`orgs === null`), un second rond (`Loader2`) plein écran, sans menu (inventaire 19a point 3). La spec 03 (« Feedback ») dit pourtant « pas de spinner bloquant » : écart existant entre la spec et le code.
3. Puis `PageFallback` (ci-dessus), puis le squelette de l'écran.

Le menu, une fois affiché, ne disparaît plus en navigation : la coque est une seule route (`router.tsx` lignes 75 à 79) et `AppFrame` reste monté. B1.1 est déjà vrai pour le menu et la barre du haut ; ce qui manque, c'est l'en-tête de la page pendant le chargement du code et le cadre à l'actualisation.

### Ce qui existe pour les données

- `@tanstack/react-query` 5.62 (`package.json` ligne 20), un seul `QueryClient` (`lib/query.ts`) : `staleTime` 30 s, `gcTime` 5 min, `refetchOnWindowFocus`, `retry` 1. Détails en `staleTime: 0` (relus à chaque ouverture). Listes en `keepPreviousData`. Aucune persistance. `dehydrate` et `hydrate` (export du paquet déjà installé) suffisent à écrire et relire le cache : **aucune bibliothèque nouvelle n'est nécessaire** (les modules officiels `@tanstack/react-query-persist-client` et un « persister » ajouteraient deux paquets pour une quarantaine de lignes).
- Clés de cache : racine par domaine (`quotes`, `invoices`, `clients`...) puis organisation active (`useOrgScope`), jamais l'utilisateur.
- Jeton de connexion, utilisateur, organisation active déjà dans `localStorage` (`stores/authStore.ts` lignes 55 à 69). Liste des organisations et modules : stores Zustand, rechargés à chaque ouverture (`AppShell.tsx` lignes 65 à 77).
- Jeton GoTrue valable 7 jours, sans renouvellement (`docker-compose.yml` ligne 74, `GOTRUE_JWT_EXP` 604800) ; un 401 retire le jeton et renvoie à `/login` sans passer par `logout()` (`lib/api.ts` lignes 23 à 29).
- Données sensibles reçues par l'écran : `bank_details` (IBAN, BIC) des factures (`lib/invoices.ts` ligne 68), `bank_account_iban` / `_bic` des profils de facturation (`hooks/useBilling.ts` ligne 35, `lib/invoices.ts` lignes 270 à 272), comptes bancaires (`useBankAccounts`), IBAN extrait d'un import, clés API de la plateforme (`usePlatformConfig`), configuration IA, connexions de stockage. PDF : jamais en cache de requête (téléchargements directs, `orgApi.ts`), sauf le fichier source d'un import (`useImports.ts` ligne 134).
- TanStack Query met en pause par défaut requêtes et écritures quand le navigateur se dit hors ligne (mode réseau `online`) : une écriture lancée hors ligne partirait au retour du réseau, et un écran sans donnée resterait en squelette sans fin. À encadrer (B2.7).
- Fichiers : `nginx.conf` lignes 79 à 82, fichiers `js` / `css` gardés un an (noms à empreinte) ; `index.html` sans règle de cache.
- `router.tsx` ligne 96 : `defaultPreload: 'intent'` n'agit que sur les routes TanStack, pas sur le routage interne de la coque : aucune préparation au survol aujourd'hui.

## Comportement attendu

### B1. Fluidité

**B1.1 Le cadre reste.** Barre latérale et barre du haut ne disparaissent jamais en navigation (déjà vrai). Pendant le téléchargement du code d'une page, la zone principale montre le gabarit de page (largeur de page, titre de la section : « Devis », « Factures », « Clients », « Tableau de bord »...), jamais des barres sans titre. Après le premier affichage, le code des pages visibles dans la barre latérale se télécharge en arrière-plan : le premier passage sur une section n'attend plus son code.

**B1.2 Plus de page vide à l'ouverture d'un objet.** Devis, facture, avoir, client : dès le clic, l'écran a son gabarit complet (Retour, titre, sections avec leur titre, barre d'actions à sa place), les parties pas encore reçues en squelette à leur taille.

**B1.3 Déjà vu = instantané.** Tout ce qui a été chargé pendant la vie de l'onglet s'affiche à l'instant quand on y revient (liste, objet, tableau de bord), puis se met à jour derrière, sans squelette ni clignotement. La mémoire de l'onglet garde ces données au moins 24 heures (au lieu de 5 minutes).

**B1.4 Un objet s'ouvre avec ce que la liste savait.** Ouvert depuis une liste (ou le tableau de bord) qui le contenait : titre complet (« Devis DV-2026-0012 », « Facture FA-2026-0003 », « Facture PF-2026-0004 », « Avoir AV-2026-0001 », nom du client), badge de statut, et, dans l'en-tête, client et montant TTC connus de la liste. Lignes, options, totaux détaillés arrivent avec le détail. Un objet inconnu des listes (adresse collée) garde le titre provisoire (« Devis »).

**B1.5 La structure, jamais le contenu d'un autre.** En attendant un objet, on voit la structure de son écran (sections, en-tête de tableau des lignes avec ses colonnes, récapitulatif), jamais une valeur d'un autre objet : ni ligne, ni montant, ni client, ni statut. Les données de départ d'un objet ne viennent que du même objet (même identifiant, même société). Les listes gardent leur comportement actuel : en changeant de filtre ou de page, l'ancienne page de la même liste reste affichée jusqu'à la nouvelle.

**B1.6 Nouveau document immédiat.** « Nouveau devis », « Nouvelle facture », « Nouveau client » : formulaire complet au premier affichage, une ligne vide prête à saisir, sans attendre aucune réponse (profils, taux de TVA, colonnes, unités) ; ce qui arrive ensuite complète les listes de choix ; à l'arrivée des profils, le profil par défaut est appliqué en entier comme aujourd'hui (`docs/Agent/19b`, points 32 et 33 : profil, pied de page, mode de règlement, délai, échéance, RIB pour la facture ; champs de profil du devis) sur chaque champ que la personne n'a pas encore saisi, un champ déjà saisi est gardé, et si le délai vient du profil l'échéance est recalculée depuis la date d'émission du formulaire.

**B1.7 Saisie seulement sur la version du serveur.** Un devis ou une facture modifiable, affiché depuis la mémoire (B1.3) ou l'appareil (B2), est en lecture tant que sa version n'a pas été relue auprès du serveur dans cet onglet ; il devient modifiable dès qu'elle arrive (en général moins d'une seconde), formulaire repris de cette version. On ne modifie jamais une copie qui pourrait être ancienne ou incomplète (B2.6 retire l'IBAN des copies gardées).

**B1.8 Préparer l'écran suivant.** Survoler une ligne (souris), y placer le focus (clavier) ou la toucher (doigt) dans une liste ou le tableau de bord, ou survoler un lien vers un objet du lot 1 (client d'un document, devis ou facture d'origine), lance la lecture de cet objet si elle n'est pas déjà fraîche (moins de 30 secondes). Rien n'est préparé hors connexion.

**B1.9 Actions visibles tout de suite, jamais fausses.**

| Action | Comportement |
|---|---|
| Archiver / désarchiver une sélection (Devis, Factures) | Les lignes quittent la liste aussitôt ; si le serveur refuse, elles reviennent et un message le dit |
| Modifier un champ de la fiche client (sauvegarde à la sortie du champ) | La nouvelle valeur reste affichée, indicateur « Sauvegarde... » ; si le serveur refuse, le champ reprend la valeur enregistrée et l'indicateur dit « Erreur » |
| Modifier un contact | Même règle que les champs de la fiche |
| Enregistrer, Envoyer, Valider, Accepter, Facturer, Dupliquer un devis ou une facture ; Créer un avoir ; Marquer payée ; Créer un client ; supprimer | Attend la réponse du serveur (bouton en cours, comme aujourd'hui) : numéros, montants, statuts et documents créés viennent du serveur. Aucun numéro, total ou statut n'est affiché comme acquis avant sa réponse |

**B1.10 Pas de saut de mise en page.** Pendant un premier chargement, chaque bloc a sa taille finale ou très proche : squelettes de l'en-tête, du tableau des lignes et du récapitulatif à la forme de ces sections ; barre d'actions présente (vide) dès l'ouverture ; « À finaliser » du tableau de bord en squelette sur trois colonnes, comme le contenu. Le texte « Hors connexion » (B2.7) est dans la barre du haut, qui ne pousse pas la page.

**B1.11 Plus aucun rond de chargement plein écran sous `/app`.** En navigation : jamais. À l'actualisation complète : d'abord le cadre (barre latérale, barre du haut, gabarit de la page, squelettes), puis le contenu. Tant que la liste des sociétés n'est pas arrivée, le sélecteur de société et les entrées de la barre latérale sont en squelette à leur taille (sauf B2 actif : liste gardée, affichée aussitôt). La page demandée commence à charger ses données dès que la société active est connue de l'appareil, sans attendre la liste des sociétés ; si cette société n'est plus accessible, la coque bascule comme aujourd'hui (`pickActiveOrg`). Les pages publiques (vitrine, connexion) gardent leur écran d'attente (19e point 1).

### B2. Option « Garder les données sur cet appareil »

**B2.1 Réglage.** Par appareil (navigateur) et par utilisateur : « Désactivé », « 1 jour », « 7 jours (conseillé) », « 30 jours ». Désactivé pour un utilisateur qui ne l'a jamais choisi sur cet appareil. Le choix reste après une déconnexion (c'est une préférence de l'appareil, pas une donnée).

**B2.2 Où.** Dans le menu du profil (en bas de la barre latérale, là où sont l'e-mail et « Déconnexion ») : une entrée « Données sur cet appareil » qui montre les quatre choix (l'actif coché) et « Effacer les données de cet appareil ». Une seule couche (menu), la confirmation d'effacement la remplace (N5 de la navigation). Pas de nouvel écran, pas dans les Réglages de la société (qui valent pour toute la société).

**B2.3 Activé.** Après actualisation ou réouverture (même onglet ou non), ce qui a été vu et est gardé (B2.6) s'affiche aussitôt, puis se met à jour auprès du serveur (B1.3). Une donnée gardée n'est affichée que pour le même utilisateur, avec une session ouverte (jeton présent), dans la société active.

**B2.4 Durée.** Elle compte depuis la dernière réponse réussie du serveur pour cet utilisateur sur cet appareil. Une fois écoulée, toutes ses données gardées sont effacées ; c'est vérifié à l'ouverture de l'application, au retour sur l'onglet et à chaque enregistrement des données. Exemple (7 jours) : dernière réponse le 9 décembre à 10 h 00 ; ouverture le 16 décembre à 9 h 59 : gardées ; à 10 h 00 : effacées. Passer à une durée plus courte applique aussitôt la nouvelle durée.

**B2.5 Effacement** de toutes les données gardées de l'appareil (tous utilisateurs, toutes sociétés) : à la déconnexion (« Déconnexion » du menu, après la question de N6, mémoire de l'onglet vidée aussi), au passage sur « Désactivé », par « Effacer les données de cet appareil » (confirmation « Effacer les données de cet appareil ? Elles seront rechargées depuis le serveur. », boutons « Annuler » et « Effacer » ; le réglage ne change pas). À l'échéance (B2.4), seules les données de l'utilisateur concerné (toutes ses sociétés) sont effacées. Après « Effacer », une échéance ou un passage sur « Désactivé », l'onglet ne garde de nouveau que ce qu'il relit ensuite du serveur, pas ce qu'il avait déjà en mémoire : si une durée est réactivée dans le même onglet après « Désactivé », rien de ce que l'onglet avait en mémoire avant n'est gardé. Une session expirée (401, jeton de plus de 7 jours) n'efface rien : les données restent dans la limite de la durée et ne s'affichent qu'après reconnexion du même utilisateur.

**B2.5 bis Onglets multiples.** Un onglet n'écrit sur l'appareil que tant que son jeton de connexion est encore celui du stockage du navigateur : après une déconnexion ou une session expirée dans un autre onglet, ou une nouvelle connexion (même ou autre compte) ailleurs, il cesse d'écrire, sans message. Une écriture en attente est abandonnée au changement d'utilisateur ou de société active.

**B2.5 ter Restauration.** La copie de l'appareil ne remplace jamais une donnée déjà en mémoire de l'onglet. Si la liste des sociétés n'est pas encore reçue, celle de la copie est affichée avec les permissions de la société active qu'elle contient (au pire plus restrictives que celles du serveur, qui reste la référence). Les modules actifs de la copie sont posés, puis la coque les relit aussitôt auprès du serveur (pendant cette relecture, les entrées qui en dépendent attendent comme sans copie).

**B2.6 Séparation et contenu.** Données rangées par utilisateur et par société : un autre compte sur le même appareil n'en voit aucune, une autre société du même compte non plus. Sont gardés seulement : listes, détails et compteurs des Devis, Factures et avoirs, Clients (avec contacts) et du tableau de bord ; données de référence nécessaires à leur affichage (taux de TVA, unités, colonnes des documents, types de devis, régime de TVA de la société, profils de facturation, modes de règlement de la société `/billing/payment-methods`, simple liste de libellés sans donnée bancaire, pour l'en-tête d'une facture consultée hors connexion) ; liste des sociétés de l'utilisateur et modules actifs (pour le cadre, B1.11). Jamais gardés :
- jeton de connexion et utilisateur au-delà de ce que `authStore` garde déjà ;
- clés API, configuration IA, connexions de stockage, et tout ce qui vient des Réglages hors la liste ci-dessus ;
- IBAN, BIC et coordonnées bancaires : tout champ `bank_details` et tout champ dont le nom commence par `bank_account` (profils, factures, à toute profondeur) sont retirés de la copie gardée (B1.7 empêche toute saisie sur cette copie) ; comptes bancaires jamais gardés ;
- PDF et fichiers (imports, pièces jointes) ;
- Suivi, Contrats, Catalogue, Import IA (lot 2 de la navigation, Question 4), y compris les lectures de l'Import IA rangées sous la racine des devis (lignes et correspondances d'un import) ;
- au-delà des 200 détails d'objets les plus récents par société ;
- une requête en erreur ou pas encore arrivée.
Garde-fou en plus de cette liste : tout champ dont le nom contient `iban`, `bic`, `token`, `secret`, `password` ou `api_key` est retiré de toute donnée gardée.

**B2.7 Sans réseau ou réseau lent.**
- Hors connexion = le navigateur se dit hors ligne, ou la dernière requête n'a pas atteint le serveur (erreur réseau), jusqu'à la prochaine réponse du serveur.
- Les écrans gardés se consultent. La barre du haut affiche « Hors connexion - données du 16/12/2026 à 14:32 » (date et heure de la dernière réception de la donnée principale de l'écran : la liste, ou l'objet ouvert ; heure de l'appareil). Sur réseau lent, la même mention « Données du ... » apparaît si l'écran montre une donnée gardée sur l'appareil que le serveur n'a pas confirmée après 2 secondes ; elle disparaît à la confirmation.
- Un écran sans donnée gardée, hors connexion : « Pas de connexion. Cet écran n'a pas été gardé sur cet appareil. » avec « Réessayer », à la place du squelette sans fin.
- Toute action qui écrit est désactivée hors connexion : créer, enregistrer, envoyer, valider, accepter, facturer, dupliquer, archiver, marquer payée, créer un avoir, supprimer, Import IA, champs et contacts de la fiche client (en lecture), PDF (le serveur le produit). Un seul message, en tête de l'écran (bloc `Notice`) : « Hors connexion : consultation seule. Les modifications redeviennent possibles au retour du réseau. »
- Aucune écriture n'est mise en attente pour partir plus tard : une écriture qui échoue faute de réseau échoue tout de suite, avec le message d'erreur habituel. La saisie hors connexion avec envoi différé n'est pas dans ce sujet (Question 2).
- Au retour du réseau, les écrans se mettent à jour d'eux-mêmes et les actions redeviennent possibles.

**B2.8 Risque restant (pour Emmanuel).**
- Appareil perdu ou partagé : tant que la durée choisie n'est pas écoulée, quelqu'un qui ouvre le navigateur de l'appareil déverrouillé peut lire les devis, factures et clients gardés, même sans réseau ; la seule protection est le verrouillage de l'appareil, la déconnexion ou « Effacer ».
- Les données gardées ne sont pas chiffrées (une clé gardée sur le même appareil ne protégerait rien) ; les IBAN, clés et PDF n'y sont jamais.

## Critères d'acceptation

### CA1. La spec

- [x] CA1.1. Ce fichier nomme la cause de la page grise en une phrase, avec fichier et lignes (section « Constat »), et contient le résumé en dix lignes.

### CA2. Logique pure, testée par vitest (tests rouges d'abord)

Pas de socle de test de composant : ces critères portent sur des fonctions pures de `src/lib/` (noms et découpage au choix de l'architecte). Les tests sont commités d'abord, rouges (fonctions absentes), SHA rouge dans la note de livraison, puis verts. Identifiants des exemples : UUID quelconques notés `U1`, `U2` (utilisateurs), `O1`, `O2` (sociétés), `Q1`, `Q2` (devis), `F1` (facture), `C1` (client). Dates en heure locale de l'appareil.

Ouverture d'un objet (B1.2 à B1.7)

- [x] CA2.1. Données de départ d'un devis : avec en mémoire la liste de O1 contenant Q1 (`DV-2026-0012`, client « Dupont SA », statut `sent`, TTC `1200.00`), le départ de Q1 donne titre « Devis DV-2026-0012 », statut `sent`, client « Dupont SA », TTC `1200.00`, et aucune ligne ni option ni total détaillé. Même chose depuis une liste du tableau de bord. Une facture brouillon donne « Facture PF-... », validée « Facture FA-... », un avoir « Avoir AV-... » (mêmes règles que le titre du détail) ; un client donne son nom.
- [x] CA2.2. Jamais le contenu d'un autre objet : avec en mémoire le détail complet de Q1 et des listes qui ne contiennent pas Q2, le départ de Q2 est vide (titre « Devis », ni statut, ni client, ni montant, ni ligne) ; le départ de Q2 ne contient aucune valeur prise de Q1, même si Q1 est le dernier objet ouvert. Q1 présent dans une liste de O2 mais pas de O1, société active O1 : départ vide.
- [x] CA2.3. Le formulaire de saisie n'est jamais construit depuis des données de départ ni depuis une copie gardée : décision « modifiable » = faux tant que la version du serveur n'a pas été reçue dans cet onglet, vrai dès qu'elle l'est (devis ou facture modifiable, en ligne) ; toujours faux en lecture seule ou hors connexion.
- [x] CA2.4. Nouveau devis immédiat : l'état initial de l'écran de création est prêt sans aucune réponse (formulaire présent, une ligne vide, pas en chargement) ; même chose pour une nouvelle facture et un nouveau client. L'arrivée des profils applique le profil par défaut en entier (B1.6) sur chaque champ non encore saisi, garde tout champ déjà saisi, et ne change jamais les lignes ni le client. Cas : nouvelle facture, profil par défaut à 45 jours, virement, IBAN renseigné ; sans saisie préalable, à l'arrivée des profils : délai 45, échéance = date d'émission du formulaire + 45 jours, mode virement et RIB posés, pied de page du profil ; si le délai (ou le pied de page) a été saisi avant l'arrivée, cette valeur saisie est gardée et les autres champs du profil sont posés.
- [x] CA2.5. Préparation : la clé de cache préparée pour la ligne Q1 (ou F1, C1) est identique à celle que lit l'écran de Q1 ; aucune préparation hors connexion ; aucune si la donnée a moins de 30 secondes.
- [x] CA2.6. Actions : archiver Q1 et Q2 d'une liste de trois devis donne une liste d'un devis tout de suite ; refus du serveur : la liste d'origine revient, à l'identique. Champ de fiche client refusé : la valeur affichée redevient la valeur enregistrée. La liste des actions qui attendent le serveur (B1.9) est une table testée : aucune d'elles ne modifie le cache avant la réponse.

Données gardées (B2)

- [x] CA2.7. Réglage : valeurs lues `off`, `1`, `7`, `30` ; toute autre valeur ou absence -> `off` ; le réglage de U1 ne s'applique pas à U2 sur le même appareil.
- [x] CA2.8. Échéance : dernière réponse du serveur le 2026-12-09 à 10:00, durée 7 jours : à 2026-12-16 09:59 gardé, à 10:00 effacé ; 1 jour et 30 jours de même ; aucune réponse enregistrée -> rien n'est gardé ni rendu ; passage de 30 à 1 jour avec une dernière réponse il y a 2 jours -> effacé aussitôt.
- [x] CA2.9. Effacement : déconnexion, passage sur `off`, « Effacer » -> plus aucune donnée gardée sur l'appareil (tous utilisateurs et sociétés) ; le réglage reste après « Effacer » et après la déconnexion, et devient `off` seulement au passage sur `off`. Une réponse 401 n'efface rien. Après « Effacer », une échéance ou un passage sur `off` suivi de la réactivation d'une durée dans le même onglet, seule une donnée relue ensuite du serveur est gardée ; une donnée reçue avant n'est pas gardée.
- [x] CA2.10. Séparation : la clé de stockage de (U1, O1) diffère de celle de (U2, O1) et de (U1, O2) ; données écrites pour (U1, O1), relues pour (U2, O1) ou (U1, O2) -> rien ; relues pour (U1, O1) sans session (jeton absent) -> rien.
- [x] CA2.11. Rien de secret : à partir d'un cache qui contient des devis, factures (avec `bank_details` IBAN et BIC), profils (avec `bank_account_iban`, `bank_account_bic`), modes de règlement (`payment-methods` : `id`, `label`, `position`), comptes bancaires, clés API, configuration IA, connexions de stockage, fichier d'import, catalogue, contrats, suivi, une requête en erreur et une en cours, la donnée gardée contient les devis, les factures sans `bank_details`, les profils sans champs bancaires, la requête `payment-methods` (sans aucun champ bancaire), et rien d'autre de cette liste ; le texte gardé ne contient aucune des chaînes `iban`, `bic`, `token`, `secret`, `password`, `api_key` (casse ignorée), ni l'IBAN d'exemple. Garde-fou : un champ inconnu nommé `refresh_token` dans un devis est retiré.
- [x] CA2.12. Restauration : réglage `off`, ou durée écoulée, ou autre utilisateur, ou autre société -> rien n'est rendu ; sinon les données de (U1, O1) sont rendues avec leur date de réception.

Hors connexion (B2.7)

- [x] CA2.13. État de connexion : navigateur hors ligne -> hors connexion ; erreur réseau sur la dernière requête -> hors connexion jusqu'à la prochaine réponse du serveur, quelle qu'elle soit (une réponse 4xx ou 5xx prouve que le serveur répond).
- [x] CA2.14. Écritures désactivées : pour chaque action de B2.7, autorisée en ligne et refusée hors connexion, avec le message exact ; lecture toujours autorisée. Une écriture tentée hors connexion n'est jamais mise en attente : la décision d'envoi rend « refus immédiat ».
- [x] CA2.15. Mentions : réception le 2026-12-16 à 14:32 -> « Hors connexion - données du 16/12/2026 à 14:32 » hors connexion ; en ligne, donnée gardée non confirmée après 2 s -> « Données du 16/12/2026 à 14:32 », confirmée ou de cet onglet -> rien. Hors connexion sans donnée -> « Pas de connexion. Cet écran n'a pas été gardé sur cet appareil. »

### CA3. À l'écran (après mise en ligne, différé)

L'application ne tourne pas en local : vérifié sur le serveur de test, connecté, à 390 px, 768 px et 1440 px, en clair et en sombre, réseau du navigateur ralenti (« 3G lente ») et coupé, captures dans `.captures/fluidite/` (hors git). Tant que ce n'est pas fait, la note de livraison et le compte rendu les disent « non vérifiés ».

- [ ] CA3.1. Ouvrir un devis jamais ouvert depuis la liste, en 3G lente : à aucun instant la zone principale n'est vide ni faite de seules barres grises sans titre ; titre avec numéro, badge, Retour, titres des sections et barre d'actions visibles dès le clic. Même chose pour une facture, un avoir, un client, et en arrivant du tableau de bord sur une section jamais visitée.
- [ ] CA3.2. Passer d'un devis à un autre (Retour puis un autre devis ; lien d'origine d'une facture) : aucune ligne, aucun montant, aucun client du précédent n'apparaît, même un instant (vidéo image par image en 3G lente).
- [ ] CA3.3. « Nouveau devis » : formulaire complet et ligne vide dès le clic ; saisie possible avant l'arrivée des listes de choix, rien n'est effacé à leur arrivée.
- [ ] CA3.4. Actualisation complète sur `/app/devis/<id>` en 3G lente : jamais de rond plein écran ; barre latérale et barre du haut d'abord, puis le contenu. Décalage de mise en page cumulé (outil Performance du navigateur, « Layout shift ») inférieur à 0,1 à l'ouverture d'un devis et du tableau de bord.
- [ ] CA3.5. Option à 7 jours : actualisation et réouverture du navigateur affichent aussitôt les écrans déjà vus ; réseau coupé : consultation, mention « Hors connexion - données du ... » dans la barre du haut, actions d'écriture désactivées avec le message, écran jamais vu -> « Pas de connexion... » ; retour du réseau : mise à jour et actions de nouveau possibles, aucune écriture partie seule.
- [ ] CA3.6. Déconnexion puis reconnexion avec un autre compte sur le même navigateur : rien du premier compte ne s'affiche, même un instant ; outils du navigateur (stockage) : aucune donnée gardée après déconnexion, ni IBAN, ni clé, ni PDF pendant l'utilisation.

### CA4. Non-régression

- [ ] CA4.1. Chaque point des inventaires 19a (A, B, C), 19b (A, B), 19c (A) et 19e est encore couvert ; les points du tableau « Non-régression » ci-dessous sont réécrits à la clôture, marqués `[~]` avec la raison ; aucun autre ne change.
- [ ] CA4.2. Tests vitest existants inchangés dans leurs attentes ; navigation (N1 à N9) inchangée, garde de modification (N6) comprise.
- [ ] CA4.3. Contrôle « valeurs en dur » de la spec 19 vrai sur les fichiers touchés ; aucun composant de `components/ui/` modifié ; blocs du kit seulement (ce qui manque s'ajoute au kit) ; aucune dépendance ajoutée à `package.json`.

### CA5. Serveur

- [ ] CA5.1. Aucun fichier de `backend/` ni migration modifié. S'il en fallait un, test rouge puis vert, sans migration, et cette spec corrigée d'abord.

### CA6. Fin

- [ ] CA6.1. Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta`, `usine.py verif` enregistré.
- [ ] CA6.2. À la clôture : cette spec (écarts), specs de référence et fichiers listés en « Specs de référence concernées », tableau de l'usine.

## Non-régression (inventaires touchés)

| Inventaire, point | Aujourd'hui | Après |
|---|---|---|
| 19a-3 | Écran d'attente plein écran tant que les sociétés ne sont pas chargées | Cadre aussitôt, sélecteur et entrées de la barre latérale en squelette (ou gardés, B2) |
| 19a-9 | Pages chargées à la demande, barres d'attente sans titre | Toujours à la demande, gabarit de page avec titre pendant l'attente, préchargées en arrière-plan |
| 19a-12, 15 | Sociétés et modules chargés à chaque ouverture | Inchangé ; affichés d'abord depuis l'appareil si B2 est actif |
| 19a-56, 19b-26, 19c-27 | Attente : squelette de 8 barres, sans barre d'actions | Titre, statut et en-tête depuis la liste, sections en squelette à leur taille, barre d'actions présente |
| 19a-48, 19b-18, 19c-5 | Chargement des listes | Inchangé ; instantané si déjà vu |
| 19a-55, 19b-25 | Chargement du détail, formulaire construit une fois | Construit depuis la version du serveur de l'onglet seulement (B1.7) |
| Liste, archivage groupé (19a, 19b) | Lignes retirées après la réponse | Retirées aussitôt, remises si refus |
| 19c, fiche client (champs, contacts) | Sauvegarde à la sortie du champ | Inchangé ; sur refus, valeur enregistrée remise |
| 19e-1 | Rond orange plein écran (`Suspense` racine) | Gardé pour les pages publiques ; plus jamais sous `/app` |
| Barre latérale, menu du profil (19a-25, 26) | E-mail, Déconnexion | Plus « Données sur cet appareil » ; Déconnexion efface les données gardées |

## Hors périmètre

- Saisie hors connexion avec envoi différé (Question 2).
- Suivi, Contrats, Catalogue, Import IA, Réglages gardés sur l'appareil (avec le lot 2, Question 4).
- Mode hors ligne de l'application elle-même (« service worker ») : sans réseau, Kerpta ne s'ouvre que si le navigateur a encore ses fichiers en cache ; non garanti par ce sujet. Au tableau.
- Chiffrement des données gardées (B2.8).
- Renouvellement du jeton (7 jours) : inchangé.
- Erreur de chargement du code d'une page après une mise en ligne (ancien `index.html`, fichiers renommés) : existe aujourd'hui, au tableau.
- Animations entre écrans (D14 de la navigation : aucune).

## Contrats touchés

- Stockage du navigateur (nouveau) : réglage par utilisateur, date de dernière réponse du serveur, données gardées par utilisateur et société ; noms au choix de l'architecte, préfixe commun `kerpta` pour l'effacement global. Clés existantes de `authStore` inchangées.
- `QueryClient` (`lib/query.ts`) : durée de mémoire de l'onglet allongée (au moins 24 h) ; écritures jamais mises en attente hors connexion.
- Kit de blocs : gabarit de page pendant le chargement du code, squelettes à la forme des sections, préparation au survol des lignes de `DataList`, mention de connexion dans la barre du haut ; construits avec les blocs et jetons existants.
- `authStore.logout` : efface aussi les données gardées.
- API : aucun changement ; mêmes routes, mêmes réponses. Lectures en plus par la préparation au survol (`GET /quotes/{id}`, `/invoices/{id}`, `/clients/{id}`).

## Zones critiques concernées

Aucune de la fiche : ni montants (`money.ts`, `documentLines.ts` inchangés), ni numérotation, ni Factur-X, ni fichiers du backend. À relire de près : la séparation des données gardées par utilisateur et par société (même risque que l'isolation : un compte voit les données d'un autre) et le filtre de ce qui est gardé (CA2.10, CA2.11).

## Specs de référence concernées

À mettre à jour à la clôture (pas pendant ce passage : un développeur modifie la navigation en même temps) :

- Spec 03 « Interface Utilisateur » : « Feedback » (plus de rond plein écran sous `/app`, objets ouverts avec les données de la liste, actions immédiates et celles qui attendent le serveur), nouvelle partie « Hors connexion et données sur l'appareil » (réglage, durée, effacement, contenu gardé, mentions, écritures désactivées), menu du profil.
- Spec 19 « Refonte UI » : table du kit (`Page` pendant le chargement, squelettes de section, `DataList` et la préparation au survol, mention de connexion), section données (mémoire de l'onglet, persistance, préchargement du code des pages).
- `docs/usine/navigation/spec.md` : gabarit, paragraphe « Pendant le chargement d'un objet » (titre complet depuis la liste, barre d'actions présente).
- Inventaires 19a, 19b, 19c, 19e : points du tableau « Non-régression ».
- Spec 00 « Contexte implémenté » : à relire (chargement, stockage local).
- `CLAUDE.md` : « Architecture frontend », point Données (mémoire, données gardées par utilisateur et société, données de départ d'un objet seulement du même objet, aucune écriture différée) ; « Sécurité » (jamais gardé sur l'appareil : jetons au-delà de l'existant, clés, IBAN, PDF).
- `.claude/rules/architecture.md` (patterns frontend, mêmes points) et `.claude/rules/testing.md` (nouveaux tests).
- `docs/usine/TABLEAU.md` : carte du sujet ; cartes « mode hors ligne de l'application », « erreur de chargement du code après mise en ligne », « données gardées du lot 2 ».

## Décisions prises pour vous

- D1. Aucune nouvelle bibliothèque : `dehydrate` / `hydrate` de TanStack Query, déjà installé, suffisent ; les modules officiels de persistance ne sont pas nécessaires.
- D2. Pendant un chargement, on montre la forme de l'écran et ce que la liste savait du même objet, jamais rien d'un autre objet (ni « l'ancien devis » en attendant le nouveau) : un document affiché avec les lignes d'un autre, même un instant, serait une fausse information.
- D3. Un document modifiable n'est saisissable qu'une fois sa version relue auprès du serveur dans l'onglet (B1.7) : jamais de saisie sur une copie ancienne ou sans IBAN.
- D4. Mémoire de l'onglet d'au moins 24 h au lieu de 5 min.
- D5. Préparation au survol, au focus et au toucher des lignes et des liens d'objets du lot 1 ; code des pages préchargé après le premier affichage.
- D6. Affichage immédiat seulement pour archiver et pour la fiche client (champs, contacts) ; tout ce qui touche numéro, montant, statut ou crée un document attend le serveur.
- D7. Cadre affiché sans attendre la liste des sociétés ; la page charge avec la société active connue de l'appareil.
- D8. Réglage dans le menu du profil, par appareil et par utilisateur ; quatre valeurs ; désactivé par défaut ; « 7 jours (conseillé) ».
- D9. Durée comptée depuis la dernière réponse du serveur ; vérifiée à l'ouverture, au retour sur l'onglet et à chaque enregistrement.
- D10. Déconnexion, « Désactivé » et « Effacer » effacent toutes les données gardées de l'appareil ; l'échéance efface celles de l'utilisateur concerné ; le réglage, lui, reste ; une session expirée n'efface rien.
- D11. Gardé : lot 1 (Devis, Factures, avoirs, Clients, tableau de bord), données de référence, sociétés et modules ; liste fermée, plus un garde-fou sur les noms de champs.
- D12. IBAN et coordonnées bancaires retirés de la copie gardée, y compris l'IBAN de la société imprimé sur ses factures.
- D13. Hors connexion : consultation seule, un seul message en tête d'écran, aucune écriture mise en attente.
- D14. Mention de date dans la barre du haut (pas de saut de page), affichée hors connexion, ou après 2 s sans confirmation du serveur.
- D15. Pas de chiffrement des données gardées (B2.8).

## Questions

Aucune n'est bloquante ; la réponse par défaut est appliquée.

1. **Réglage par défaut.** Exemple : vous vous connectez sur une nouvelle tablette. Par défaut : l'option est désactivée, et « 7 jours » est le choix conseillé quand vous l'activez. Autre choix : activée à 7 jours d'office (plus fluide, mais des données restent sur tout appareil utilisé, même une fois).
2. **Saisir sans réseau.** Exemple : sur un chantier sans réseau, vous voulez préparer un devis. Par défaut : non, consultation seule ; la saisie attend le réseau. Autre choix : un sujet à part pour saisir hors connexion et envoyer au retour du réseau (gros travail : conflits, numéros attribués plus tard).
3. **Déconnexion.** Exemple : vous vous déconnectez de l'ordinateur du bureau. Par défaut : tout ce qui était gardé sur cet appareil est effacé. Autre choix : garder les données jusqu'à l'échéance et les montrer à votre prochaine connexion.
4. **Ce qui est gardé.** Exemple : vous consultez un contrat, puis coupez le réseau. Par défaut : seuls Devis, Factures, Clients et le tableau de bord sont gardés ; Suivi, Contrats et Catalogue le seront avec le lot 2 de la navigation. Autre choix : tout garder dès maintenant (plus de travail, sauf Réglages qui ne sont jamais gardés).

## Cinq gestes à l'écran après la mise en ligne

1. Liste des devis, cliquer sur un devis jamais ouvert : le numéro et le statut s'affichent tout de suite, les sections se remplissent, jamais de page grise.
2. Retour, puis ouvrir un autre devis : jamais les lignes ni les montants du précédent ; « Nouveau devis » : tableau vide prêt à saisir à l'instant.
3. Actualiser la page (F5, ou tirer vers le bas sur tablette) : le menu tout de suite, plus de rond orange plein écran.
4. Menu du profil (en bas à gauche) > « Données sur cet appareil » > « 7 jours » ; fermer et rouvrir Kerpta : les écrans déjà vus apparaissent aussitôt.
5. Couper le réseau (mode avion) et rouvrir Kerpta : devis et factures déjà vus consultables avec « Hors connexion - données du ... », boutons d'écriture désactivés ; puis réseau rétabli, Déconnexion et reconnexion : plus rien de gardé avant le chargement.

## Écarts entre prévu et livré

- Échéance (B2.4, B2.5) : seule la copie de l'utilisateur concerné est effacée, pas celles des autres comptes de l'appareil (qui ont leur propre échéance) ; déconnexion, « Désactivé » et « Effacer » effacent toutes les copies. Accepté en revue.
- Après « Effacer », une échéance ou « Désactivé », l'onglet ne garde que les données relues ensuite (B2.5) ; ajout non prévu, accepté. Corrigé pour « Désactivé » par T3 bis (`d47b141`).
- Modes de règlement (B2.6, CA2.11) : ajoutés à ce qui est gardé le 2026-12-17, corrigé par T3 bis (`d47b141`).
- Restauration (B2.5 ter) : jamais par-dessus une donnée en mémoire ; permissions de la société active posées depuis la copie ; modules de la copie aussitôt relus auprès du serveur (`moduleStore.loadModules`), donc les entrées de la barre latérale qui en dépendent attendent cette relecture à l'actualisation, comme sans copie (B1.11 ne l'exige pas pour les modules ; relevé au tableau).
- Onglets multiples (B2.5 bis) : un onglet cesse d'écrire, sans message, si son jeton n'est plus celui du stockage (autre onglet déconnecté, session expirée, reconnexion ailleurs) ; ajout non prévu, accepté.
- Champs bancaires (B2.6) : tout champ `bank_account*` est retiré, quel que soit l'objet, en plus de `bank_details`.
- Import IA (B2.6) : ses lectures rangées sous la racine des devis (`lines`, `mapper`) sont exclues ; trouvé et corrigé en revue (`4344bfe`).
- Copie limitée par la mémoire de l'onglet (24 h, D4) : un onglet resté ouvert plus de 24 h ne garde plus ce qui n'a pas été revu depuis 24 h, même avec 7 ou 30 jours.
- Quota du navigateur (environ 5 Mo pour tout le site) : au-delà, rien n'est gardé pour la paire (utilisateur, société) concernée, sans message.
- Une réponse 401 n'efface rien (CA2.9) : vérifié par lecture du code (`handle401` de `lib/api.ts`), pas par un test.
- Captures (CA3) : navigation dans `.captures/navigation/`, fluidité dans `.captures/fluidite/` ; script T4 prêt, non lancé.

## Journal

- 2026-12-16 : création (analyste), sur la demande d'Emmanuel transmise par l'orchestrateur ; cause de la page grise relevée dans le code de `beta` (`d4d3233`). Specs de référence, `CLAUDE.md`, règles et tableau à mettre à jour à la clôture (un développeur modifie la navigation pendant ce passage).
- 2026-12-17 : B1.6 et CA2.4 précisés (relecteur de T1, transmis par l'orchestrateur) : à l'arrivée des profils, le profil par défaut est appliqué en entier (`docs/Agent/19b`, points 32 et 33) sur les seuls champs non saisis, échéance recalculée depuis la date d'émission si le délai vient du profil ; cas de test à 45 jours ajouté. L'ancienne lecture « profil et pied de page seulement » perdait une fonction existante. T1 à revoir sur ce point.
- 2026-12-17 : point de clôture partielle (analyste, à la demande du chef d'orchestre). T1 (`194a9af` à `6f62c32`) et T2 (`bb709ad` à `833d46a`) livrés, relus et acceptés, non déployés. Cochés : CA1.1, CA2.1 à CA2.6, CA2.13 à CA2.15 (tests `objectStart.test.ts`, `shellLoading.test.ts`, `profileSeed.test.ts`, `connection.test.ts`, `connectionProbe.test.ts`). Restent CA2.7 à CA2.12 (T3), CA3 (à l'écran après mise en ligne, T4), CA4 à CA6 à la clôture finale. Reporté dans les specs de référence ce qui est livré seulement (03 « Feedback » et « Hors connexion », 19 sections 3 et 17, `CLAUDE.md`, `.claude/rules/architecture.md` et `testing.md`) ; la partie B2 n'y figure pas. Écarts relevés en revue, non corrigés (au tableau) : une échéance saisie dans la fraction de seconde qui précède l'arrivée des profils peut être recalculée (contraire à B1.6 sur ce cas) ; écrans du lot 2 hors connexion : seuls le pied et les actions de `Page` sont désactivés (B2.7 demande toute action qui écrit ; l'écriture reste refusée par `lib/api.ts`). Ajout non prévu par la spec, conforme à B2.7 « au retour du réseau » : relecture des écrans actifs toutes les 10 s tant que le navigateur se dit en ligne et que le serveur est injoignable. Pièces jointes désactivées hors connexion (B2.7).
- 2026-12-17 : clôture de T3 (analyste, à la demande du chef d'orchestre). T3 livré, relu et accepté, non déployé : `97fe2ee` (tests rouges `deviceData.test.ts`), `d6e917e` (code), `cb5a452` (tests rouges `deviceOwner.test.ts`), `4344bfe` (correction : écriture par le seul onglet du jeton courant, Import IA exclu). Cochés CA2.7 à CA2.12. Statut passé à « livrée sur `beta` » ; CA3 reste à vérifier après mise en ligne (script T4 prêt, non lancé), CA4 à CA6 non cochés. B2.5 (échéance : utilisateur concerné seulement ; après effacement, seules les données relues sont gardées), B2.5 bis (onglets multiples), B2.5 ter (restauration), B2.6 (`bank_account*`, Import IA, 200 détails) et D10 réécrits pour décrire le livré ; section « Écarts » ajoutée. Décisions d'Emmanuel appliquées par défaut, questions 1 à 4 toujours ouvertes. Reporté dans `CLAUDE.md`, `.claude/rules/architecture.md` et `testing.md`, specs 03 et 19, inventaire 19a, `TABLEAU.md`.
- 2026-12-17 : décision du chef d'orchestre sur deux écarts de la clôture de T3. B2.5 : « Désactivé » se comporte comme « Effacer » (après réactivation dans le même onglet, seules les données relues ensuite sont gardées). B2.6 : modes de règlement de la société (`/billing/payment-methods`, `id`, `label`, `position`, vérifié dans `services/billing.py`, aucun champ bancaire) ajoutés à ce qui est gardé. CA2.9 et CA2.11 changés et décochés, à livrer par T3 bis.
- 2026-12-17 : clôture de T3 bis (analyste, à la demande du chef d'orchestre). Livré, relu et accepté, non déployé : `93fe455` (tests rouges `deviceRetention.test.ts`), `d47b141` (code). CA2.9 et CA2.11 cochés ; écarts B2.5 et B2.6 marqués corrigés.
