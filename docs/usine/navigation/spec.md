# Navigation simple et uniforme
Statut : livrée (lot 1 sur `beta`, code `93e9904` à `88cad39`, non déployé ; lot 2 au tableau). CA3 (vérification à l'écran, T8) **à vérifier après mise en ligne** : rien n'a été vu à l'écran. Aucune question bloquante : les réponses par défaut sont appliquées (section « Questions »).

Demande d'Emmanuel (propriétaire), transmise par l'orchestrateur le 2026-12-16, mot pour mot :

- « depuis client o a pas acces au doc du client (devis facture et autres ...) »
- « pourquoiu ne pas ouvrir directment la page devis / Facture / contats ou autre dans l'onglet avec la possibilité de revenir en arriere et l'affichage deja filtré sur le client ? D'ailleur on peut trouver une solution pour passer d'un endroit a l'autre du site de maniere fluide et naturelle (la o ouvre un onglet ac fait un peut brouillon je trouve) ? »
- « non je trouve l'empilement brouillon et sutout mal adapté aux mobile et tablettes ... Je veux un truc ultra simple et surtout uniforme. Je veux que le clic sur un client ouvre le meme affichage que le clic sur un devis et autre. Je veux que ce soit le plus simple, fluide et epuré possible !! »

Cadre : Emmanuel a demandé d'avancer sans validation préalable de la spec ; il juge à l'écran sur le premier lot.

## Résumé en dix lignes

1. Tout ce qu'on ouvre (client, devis, facture, avoir, et plus tard contrat, document de suivi, article, import) s'affiche à la place de la liste, dans la zone principale, avec un seul gabarit.
2. Ce gabarit est la page habituelle (même titre, même largeur) avec un bouton « Retour » en haut et une barre d'actions en bas.
3. Plus de fenêtre qui s'ouvre par-dessus pour montrer un objet, et jamais deux couches l'une sur l'autre.
4. L'adresse du navigateur dit la page, les filtres, la page de la liste et ce qui est ouvert.
5. Retour (bouton de l'écran ou du navigateur) ramène exactement d'où l'on vient ; recharger ou coller une adresse rouvre le même écran.
6. Depuis un client, « Devis », « Factures », « Contrats » et « Suivi » mènent à la liste déjà filtrée sur ce client, avec une étiquette « Client : nom » qu'on retire d'un clic.
7. Un nom qui désigne autre chose (client d'un document, devis d'origine d'une facture, facture d'origine d'un avoir) est un lien.
8. Quitter un écran modifié et non enregistré demande toujours confirmation ; aller créer un client depuis un devis ou une facture ouvre l'écran « Nouveau client » et ramène au document, saisie intacte.
9. Lot 1 : Clients, Devis, Factures, et les liens qui y mènent (tableau de bord, filtre client du Suivi et des Contrats). Lot 2 : Suivi, Contrats, Catalogue, Import IA, Réglages.
10. Aucun nouveau style, aucune dépendance, aucune migration ; le serveur sait déjà filtrer par client.

## Besoin

Qui : la personne qui fait les devis et les factures de sa société, sur ordinateur, tablette ou téléphone.
Situation : elle est sur un client et veut voir ses devis, ses factures, ses contrats ; ou elle est sur un document et veut aller au client ou au document d'origine, puis revenir.
Ce qui lui manque : aujourd'hui la fiche client ne mène à aucun document ; les fenêtres s'empilent ; Retour quitte la page au lieu de revenir ; un rechargement perd filtres et document ouvert ; l'adresse ne se partage pas.

## Constat dans le code (`beta`, `7a2c987`)

- L'adresse ne contient que la page (`/app/devis`). Filtres, page de la liste, onglets « Tous / Mes devis », « Archivés » et objet ouvert vivent dans l'état des pages (`useState` de `QuotesPage`, `InvoicesPage`, `ClientsPage`). Seule exception : `/app/factures?open=<id>`, lu une fois par `InvoicesPage` (`initialTarget`), écrit par « Facturer » d'un devis par un rechargement complet de la page (`api.openPage`, `hooks/useQuotes.ts` ligne 136). Aucune autre adresse de l'application n'utilise `?open=` (ni le backend, ni les courriels).
- Fiche client, création de client, devis, facture s'ouvrent dans le bloc `Overlay` (fenêtre Radix). Depuis un devis ou une facture, `useDocumentPanels` (`components/app/documents/DocumentPanels.tsx`) ouvre par-dessus la fiche client, la création de client, la fiche article ou le profil de facturation : deux couches. `ContractOverlay` ouvre un devis par-dessus le contrat ; la fiche client ouvre une fenêtre de contact par-dessus elle-même.
- Le bouton Retour du navigateur quitte la page, il ne ferme pas la fenêtre. Échap ferme la fenêtre du dessus, et perd sans prévenir un devis ou une facture en cours de saisie.
- La fiche client montre des nombres de devis, factures, contrats (section « Statistiques », en bas) sans lien vers ces documents.
- Le tableau de bord ouvre devis et factures dans ces mêmes fenêtres ; « À finaliser » mène aux listes sans filtre.
- Côté serveur, `GET /quotes`, `GET /invoices`, `GET /contracts` et `GET /executions` acceptent déjà `client_id`, ajouté aux conditions avec `organization_id` (`services/quotes.py` 146, `invoices.py` 352, `contracts.py` 40, `executions.py` 612). L'écran ne l'envoie pas : il ne filtre que par nom (`client_search`). **Aucun changement du backend n'est nécessaire.** Un `client_id` qui n'est pas un UUID n'est pas validé par les routes (type `str`) : erreur probable du serveur (déduit, non essayé ; au tableau).
- L'aperçu `/kit?ecran=...` monte une seule page à un chemin fixe ; toute navigation y affiche « indisponible dans l'aperçu ». L'adaptateur factice filtre les devis par `client_id`, pas les factures ; ses identifiants ne sont pas des UUID (`c1`, `q1`).
- La barre latérale marque déjà une entrée active pour ses sous-chemins (`isActivePath` de `shell/nav.ts`) ; le routeur interne (`shell/routes.tsx`) ne connaît `/app/clients`, `/app/devis`, `/app/factures` qu'en chemin exact.
- Une application installée sur l'écran d'accueil (`manifest.json`, `"display": "standalone"`) n'a pas de bouton Retour du navigateur sur iPhone et iPad : le bouton Retour de l'écran y est le seul moyen de revenir.

## La règle de navigation (texte de référence)

Cette règle remplace « toute navigation intra-page ouvre un overlay, jamais une nouvelle page » (`CLAUDE.md`, `.claude/rules/architecture.md`, spec 03, spec 19). Elle s'applique aux écrans du lot 1 dès leur livraison ; les écrans du lot 2 gardent leur comportement actuel jusqu'au lot 2 (section « Passage entre écrans faits et pas encore faits »).

- **N1. Un écran à la fois.** Ouvrir quelque chose (un client, un devis, une facture, un avoir ; au lot 2 un contrat, un document de suivi, un article, un import, un élément de réglage qui a sa propre fiche) remplace la liste dans la zone principale. La barre latérale reste. Le même gabarit sert partout (N7).
- **N2. L'adresse dit tout.** La page, les filtres de la liste, la page de la liste, les onglets et interrupteurs de la liste, et l'objet ouvert sont dans l'adresse. Recharger, ou ouvrir une adresse copiée, rouvre le même écran avec les mêmes filtres (pour la même société active).
- **N3. Retour ramène d'où l'on vient.** Le bouton Retour du navigateur et le bouton « Retour » de l'écran font la même chose : revenir à l'écran précédent, avec ses filtres et sa position dans la liste. Suivant refait le chemin.
- **N4. Un nom qui désigne autre chose est un lien.** Il ouvre l'autre écran (nouvelle étape de l'historique) ; Retour en revient. Un lien est un vrai lien : on peut aussi l'ouvrir dans un nouvel onglet par le geste habituel du navigateur.
- **N5. Au plus une couche.** Par-dessus un écran, une seule couche à la fois, jamais une seconde : confirmation (supprimer, quitter sans enregistrer, accepter ou facturer un devis, créer un avoir), choix dans une liste (filtres en mobile, menus, listes déroulantes, calendrier), petite saisie qui fait partie de l'écran en cours et n'a pas d'écran à elle (ajouter ou modifier un contact du client, envoyer un fichier à l'Import IA). Un objet, existant ou à créer, ne s'ouvre jamais dans une couche : il a son écran.
- **N9. Aller créer ce qui manque sans perdre sa saisie.** Depuis un écran en cours de saisie, créer un objet qui a son propre écran (au lot 1 : un client depuis un devis ou une facture) ouvre cet écran de création comme n'importe quel écran, sans question. « Créer » revient à l'écran de départ, saisie intacte et objet créé choisi ; Retour y revient, saisie intacte et rien de choisi. Détail en section D.
- **N6. Rien de modifié n'est perdu sans prévenir.** Toute action qui quitte un écran modifié et non enregistré (Retour de l'écran ou du navigateur, lien, entrée de la barre latérale, Échap, changement d'organisation, déconnexion) demande : « Quitter sans enregistrer ? Les modifications de cet écran seront perdues. », boutons « Rester » et « Quitter sans enregistrer ». Fermer l'onglet ou recharger fait afficher l'avertissement standard du navigateur. Une session expirée (perte du jeton) ne demande rien.
- **N7. Un seul gabarit, le moins de choses possible.** Pas de nouveau style : les blocs existants du kit. Un bloc ou un composant qui ne sert plus est supprimé.
- **N8. La barre latérale repart à neuf.** Une entrée de la barre latérale ouvre sa page sans filtre, en page 1, et commence un nouveau chemin (pas de bouton « Retour » sur cette page).

## Le gabarit unique d'un écran d'objet

De haut en bas, à la largeur unique des pages (`PAGE_FRAME`), identique sur ordinateur, tablette et téléphone :

1. **Retour** : bouton « Retour » avec une flèche vers la gauche, seul sur sa ligne, en haut à gauche. Toujours présent sur un écran d'objet.
2. **En-tête** : le titre de l'écran (même style que le titre de toute page, `PageTitle`) suivi du badge de statut s'il y en a un ; dessous, une ligne de description en texte secondaire ; à droite (sous le titre en mobile, comme l'en-tête de `Page` aujourd'hui), les actions d'en-tête en boutons icône (PDF, indicateur de sauvegarde).
   - Titres : « Devis DV-2026-0012 », « Facture FA-2026-0003 », « Facture PF-2026-0004 » (brouillon : numéro de proforma), « Avoir AV-2026-0001 », « Avoir PF-2026-0005 » (avoir brouillon) ; « Nouveau devis », « Nouvelle facture », « Nouveau client » ; pour un client, son nom. Les mots « Modifier », « Consulter » disparaissent des titres : le statut le dit.
   - Description : type et SIRET pour un client (comme aujourd'hui) ; rien d'autre pour les documents (le numéro est dans le titre).
3. **Corps** : les sections du contenu actuel, dans le même ordre, rendues comme dans toute page (cartes `Section`).
4. **Barre d'actions** : en bas, collée au bas de la zone visible tant que l'écran défile, avec les actions actuelles dans le même ordre, l'action principale en dernier ; sur plusieurs rangées si la largeur manque. Les boutons « Annuler » et « Fermer » des fenêtres disparaissent : « Retour » les remplace (avec l'avertissement de N6). Un écran sans action (fiche client, à sauvegarde automatique) n'a pas de barre.

Les écrans de liste gardent leur gabarit actuel (bloc `Page`). Ils montrent « Retour » seulement quand on y est arrivé par un lien (par exemple la liste des devis ouverte depuis un client), jamais quand on y est arrivé par la barre latérale.

Pendant le chargement d'un objet, Retour, le titre et la barre d'actions (vide) s'affichent tout de suite. Ouvert depuis une liste ou le tableau de bord qui le contenait, le titre est complet (« Devis DV-2026-0012 », nom du client) avec le badge de statut, et le client et le TTC connus de la liste ; sinon titre provisoire (« Devis », « Facture », « Client »). Le corps est en squelettes à la forme des sections (en-tête, tableau des lignes, récapitulatif), jamais une valeur d'un autre objet (`docs/usine/fluidite/spec.md`, B1.2 à B1.5). Un objet introuvable (supprimé, d'une autre société, identifiant faux) affiche, sous Retour, l'état d'erreur « Devis introuvable » (« Facture introuvable », « Client introuvable ») avec « Réessayer ».

Pas d'animation entre deux écrans : l'écran change aussitôt.

## Adresses (lot 1)

| Écran | Adresse |
|---|---|
| Liste des clients | `/app/clients` |
| Fiche d'un client | `/app/clients/<id>` |
| Nouveau client | `/app/clients/nouveau` |
| Liste des devis | `/app/devis` |
| Un devis | `/app/devis/<id>` |
| Nouveau devis | `/app/devis/nouveau` |
| Liste des factures et avoirs | `/app/factures` |
| Une facture ou un avoir | `/app/factures/<id>` |
| Nouvelle facture | `/app/factures/nouveau` |
| Suivi et Contrats filtrés par client (lot 1, filtre seul) | `/app/suivi?client=<id>`, `/app/contrats?client=<id>` |

Paramètres des listes (absents = valeur par défaut, jamais écrits) :

| Paramètre | Listes | Sens | Défaut |
|---|---|---|---|
| `client` | Devis, Factures, Suivi, Contrats | identifiant du client : filtre et étiquette « Client : nom » | aucun |
| `nom` | Clients (nom ou SIRET), Devis et Factures (nom du client) | recherche texte de la colonne | aucun |
| `numero` | Devis, Factures | recherche dans le numéro | aucun |
| `type` | Devis (`devis`, `bpu`), Factures (`facture`, `avoir`) | filtre Type | aucun |
| `du`, `au` | Devis, Factures | période (AAAA-MM-JJ) | aucune |
| `statut` | Devis, Factures | statuts cochés, codes du registre `lib/status.ts`, séparés par des virgules | aucun |
| `paye` | Factures | `non`, `partiel`, `oui` | aucun |
| `vue` | Devis, Factures | `tous` ou `moi` (« Mes devis », « Mes factures ») ; lu quel que soit le rôle, écrit seulement s'il diffère du défaut du rôle | celui du rôle, comme aujourd'hui (`moi` pour `commercial`, sinon `tous`) |
| `archives` | Devis, Factures | `1` : interrupteur « Archivés » | absent |
| `page` | Clients, Devis, Factures | page de la liste | 1 |

Suivi et Contrats ne lisent que `client` (lot 1) : tout autre paramètre de leur adresse, `page` compris, est ignoré et retiré à la réécriture ; un chemin plus long (`/app/suivi/<x>`) mène à leur liste.

Règles d'écriture et de lecture :

- Ordre fixe des paramètres (celui du tableau), valeurs par défaut omises : deux écrans identiques ont la même adresse.
- Lecture tolérante : un paramètre inconnu, une valeur inconnue (statut, type, `paye`, `vue`), une date mal formée sont ignorés ; `page` qui n'est pas un entier positif vaut 1 ; un `client` qui n'a pas le format d'un identifiant du serveur (UUID) est ignoré et n'est jamais envoyé au serveur. Après une lecture qui a ignoré quelque chose, l'adresse est réécrite propre (sans nouvelle étape d'historique).
- Un chemin inconnu sous une section (`/app/devis/abc/def`) affiche la liste de la section.
- Changer un filtre, la page, un onglet ou l'interrupteur « Archivés » **remplace** l'adresse (pas de nouvelle étape d'historique : Retour quitte la liste au lieu de défaire les filtres un par un) et ramène en page 1, sauf le changement de page lui-même. Ouvrir un objet ou suivre un lien **ajoute** une étape.
- Les filtres texte sont écrits dans l'adresse après la même pause qu'aujourd'hui (300 ms).

## Comportement attendu

### A. Du client à ses documents, et retour

1. Liste des clients, filtre « dup », page 2 : adresse `/app/clients?nom=dup&page=2`.
2. Clic (ou Entrée) sur « Dupont SA » : écran du client `/app/clients/<id>`, focus sur son titre.
3. La première section de la fiche s'appelle « Documents » (l'ancienne « Statistiques », remontée en tête) : « Devis : 3 devis », « Factures : 5 factures », « Contrats : 1 contrat » sont des liens, plus une ligne « Suivi : Voir les documents » ; suivent « Facturé », « Payé », « Solde » comme aujourd'hui. Un lien n'apparaît que si la page visée est visible pour cette personne dans la barre latérale (module actif, droits) ; sinon la ligne garde le nombre sans lien (« Suivi » disparaît).
4. Clic sur « 3 devis » : liste des devis `/app/devis?client=<id>`, avec « Retour » en haut et, au-dessus de la liste, l'étiquette « Client : Dupont SA » munie d'une croix « Retirer le filtre Client : Dupont SA ». Les autres filtres restent utilisables en plus.
5. Clic sur un devis : écran du devis. Retour : liste des devis de Dupont SA, à la même position. Retour : fiche de Dupont SA. Retour : liste des clients, filtre « dup », page 2, à la même position, focus sur la ligne « Dupont SA ».
6. Retirer l'étiquette : la liste montre tous les devis (adresse sans `client`, remplacée), page 1.
7. Client inexistant ou d'une autre société dans l'adresse : étiquette « Client introuvable », retirable ; la liste est vide.

### B. D'un document à ce qu'il désigne

- Devis et facture : le bouton « Voir le client » à côté du champ Client devient un lien vers la fiche du client (N4).
- Facture créée depuis un devis (`quote_id` renseigné) : ligne « Devis d'origine : DV-2026-0012 » dans l'en-tête, lien vers le devis. Le numéro est lu par `GET /quotes/{id}` ; si ce devis est illisible (supprimé, autre société), la ligne n'apparaît pas.
- Avoir (`credit_note_for` renseigné) : ligne « Facture d'origine : FA-2026-0003 », lien vers la facture, même règle de lecture (`GET /invoices/{id}`).
- « Document d'exécution source » d'une facture : reste un texte au lot 1 (le Suivi ne sait pas encore ouvrir un document par l'adresse) ; lien au lot 2.

### C. Créer, enregistrer, et après

- « Nouveau client », « Nouveau devis », « Nouvelle facture » (listes, tableau de bord) ouvrent l'écran de création (`.../nouveau`).
- Après une action qui fermait la fenêtre aujourd'hui (Créer un client, Enregistrer, Envoyer, Valider, Accepter un devis, Dupliquer), l'écran revient d'où l'on venait, comme Retour, liste rechargée. Arrivé par une adresse directe, il revient à la liste de sa section.
- « Facturer » un devis : la facture créée s'ouvre (`/app/factures/<id>`, nouvelle étape, sans rechargement complet de la page) ; Retour ramène au devis. L'adresse `?open=` disparaît.
- « Créer un avoir » (après confirmation) : l'avoir créé s'ouvre (la route rend son `id`) ; Retour ramène à la facture.
- « Envoyer » et « Marquer payée » d'une facture émise : on reste sur la facture, comme aujourd'hui.
- Une erreur d'enregistrement laisse l'écran ouvert avec le message actuel.

### D. Créer un client depuis un document (N9)

1. Devis ou facture modifiable à l'écran (`/app/devis/<id>`, `/app/devis/nouveau`, `/app/factures/<id>`, `/app/factures/nouveau`), saisie en cours, modifiée ou non. Clic sur « Nouveau client » à côté du champ Client : l'écran normal « Nouveau client » s'ouvre (`/app/clients/nouveau`, nouvelle étape), sans la question de N6. La saisie du document est mise de côté, attachée à son étape d'historique.
2. « Créer » : le client est créé, l'écran revient au document (comme Retour) ; la saisie est celle d'avant, à l'identique, et le champ Client contient le client créé (seul ce champ change, comme aujourd'hui). Le document reste « modifié » au sens de N6 tant qu'il n'est pas enregistré.
3. Retour (écran ou navigateur) sans créer : le document revient, saisie identique, champ Client inchangé. Si le formulaire du client a été rempli, la question de N6 est posée d'abord (c'est lui qui serait perdu).
4. Quitter « Nouveau client » par un autre chemin (barre latérale, lien, changement d'organisation, déconnexion) alors que le document mis de côté est modifié : la question de N6 est posée, même si le formulaire du client est vide ; « Quitter sans enregistrer » abandonne les deux saisies.
5. Recharger la page sur « Nouveau client » garde la saisie mise de côté (même onglet). Après le retour au document, elle est consommée (6) : recharger le document donne l'avertissement du navigateur de N6, comme tout écran modifié. Elle n'est jamais envoyée au serveur, n'est pas visible d'un autre onglet ouvert à part, et disparaît avec l'onglet. Limite connue : dupliquer l'onglet par le navigateur recopie sa mémoire de session, donc aussi la saisie mise de côté.
6. Une saisie mise de côté sert une seule fois : une fois revenue dans le document, elle n'est plus qu'un écran modifié ordinaire (N6). Elle est ignorée, et le document s'affiche tel que chargé, si l'organisation active ou l'utilisateur a changé, ou si le document n'est plus modifiable (validé ou envoyé entre-temps).
7. `/app/clients/nouveau` ouvert sans document en attente (liste des clients, adresse collée) : comportement de C, inchangé.
8. Depuis une fenêtre du lot 2 (document de suivi, contrat, import), « Nouveau client » reste la fenêtre actuelle jusqu'au lot 2.

Autres saisies ouvertes depuis un écran du lot 1 :

- « Modifier l'article » d'une ligne et « Nouveau profil » / « Modifier le profil » d'une facture : la fiche article et le profil de facturation n'ont pas encore d'écran (Catalogue et Réglages sont au lot 2). Ils s'ouvrent dans une seule couche par-dessus le document, exception transitoire ; leur contenu ne change pas (y compris la confirmation « Archiver » de la fiche article, seule seconde couche tolérée, transitoire). Au lot 2, ils suivent N9 comme le client.
- Fiche client : « Ajouter » et « Modifier » un contact gardent leur couche (N5) : un contact n'a pas d'écran à lui, il fait partie de la fiche client.

### E. Modification non enregistrée

- Écrans concernés : devis et facture modifiables (brouillon, nouveau), création de client. La fiche client enregistre chaque champ à la sortie : rien n'y est jamais en attente une fois le champ quitté.
- « Modifié » veut dire : les valeurs du formulaire diffèrent de celles chargées (ou du formulaire vide d'une création). Revenir à la valeur d'origine rend l'écran non modifié. Un document en lecture seule n'est jamais modifié.
- La confirmation de N6 s'affiche à la place de toute autre couche (jamais deux couches) ; « Rester » laisse l'écran et l'adresse inchangés ; « Quitter sans enregistrer » poursuit l'action demandée. Fermer la confirmation autrement (Échap, voile) vaut « Rester ». La décision (demander, rester, partir) est une fonction pure, `leaveDecision` de `lib/navigation.ts`.
- Conséquence assumée : « Voir le client » depuis un devis modifié demande la confirmation ; pour garder le brouillon, l'enregistrer d'abord (Question 2).

### F. Clavier et focus

- À l'ouverture d'un écran de l'application (objet ou liste, sous la coque), le focus va sur son titre (lu par les lecteurs d'écran). La vitrine et la page `/kit` elle-même ne déplacent pas le focus.
- L'ordre au clavier suit l'ordre de l'écran : « Retour » est au-dessus du titre, donc depuis le titre Maj+Tab mène à « Retour », Tab mène aux actions d'en-tête puis au contenu.
- Au retour sur une liste, le focus va sur la ligne de l'objet d'où l'on revient si elle est affichée, sinon sur le titre ; la liste reprend sa position de défilement.
- Échap sur un écran d'objet fait « Retour » (avec N6), sauf si le focus est dans un champ de saisie ou si une couche ou une liste déroulante est ouverte (Échap la ferme seulement).
- Entrée sur une ligne de liste ouvre l'objet (comme aujourd'hui) ; Entrée sur un lien le suit.
- Anneau de focus visible partout (`FOCUS_RING`, inchangé).

### G. Changement d'organisation et adresses d'une autre organisation

- Changer d'organisation (avec N6) ouvre la liste de la section en cours, sans filtre, page 1 : les identifiants de l'adresse appartiennent à l'organisation quittée.
- L'adresse ne contient pas l'organisation : une adresse copiée ouverte avec une autre organisation active affiche « introuvable » (objet) ou une liste vide (filtre client). Hors périmètre de la changer.

### H. Mobile et tablette

- Sous 1024 px, la barre latérale reste un tiroir (inchangé) ; l'écran d'objet occupe toute la largeur, « Retour » en haut, barre d'actions en bas.
- Le geste ou le bouton Retour du téléphone fait N3. Dans l'application installée sur iPhone ou iPad, « Retour » de l'écran est toujours là (écrans d'objet et listes arrivées par un lien).

## Passage entre écrans faits et pas encore faits

Décision : le lot 1 ne touche les pages du lot 2 que pour le filtre par client ; tout le reste de ces pages est inchangé.

- **Suivi et Contrats** lisent seulement `client` dans l'adresse : liste filtrée par `client_id` (le serveur le fait déjà), étiquette « Client : nom » retirable, « Retour » quand on y arrive par un lien. Leurs autres filtres restent hors de l'adresse et leurs objets s'ouvrent dans leurs fenêtres actuelles jusqu'au lot 2.
- **Depuis un écran du lot 2** (fenêtres de Suivi, Contrats, Import IA), les objets du lot 1 s'ouvrent comme aujourd'hui : « Voir le client » d'un document de suivi ou d'un import, devis lié d'un contrat, en fenêtre par-dessus (empilement transitoire, supprimé au lot 2). Le contenu est le même que celui de l'écran du lot 1.
- **Depuis un écran du lot 1**, les objets du lot 2 s'ouvrent en une seule couche (section D) : fiche article, profil de facturation.
- Le tableau de bord passe au lot 1 (il n'ouvre que des devis et des factures).

## Recensement : ce qui change pour chaque écran

| Écran | Lot | Ce qui change |
|---|---|---|
| Tableau de bord | 1 | Lignes « Factures à encaisser » et « Devis en attente » : ouvrent l'écran du document. « Nouveau devis », « Nouvelle facture » : écrans de création. « À finaliser » : « Devis en brouillon » -> `/app/devis?statut=draft`, « Factures en brouillon » -> `/app/factures?statut=draft`, « Factures validées non envoyées » -> `/app/factures?statut=validated`. Plus aucune fenêtre de document |
| Clients (liste) | 1 | Filtre `nom` et `page` dans l'adresse ; ligne -> `/app/clients/<id>` ; « Nouveau client » -> `/app/clients/nouveau` |
| Fiche client | 1 | Écran au gabarit unique ; section « Documents » en tête avec liens (A.3) ; fenêtre de contact gardée |
| Nouveau client | 1 | Écran `/app/clients/nouveau`, aussi depuis un devis ou une facture, avec retour au document et client choisi (D, N9) |
| Devis (liste) | 1 | Tous les filtres, onglets, « Archivés » et page dans l'adresse ; filtre `client` et étiquette ; ligne -> écran du devis |
| Devis (écran) | 1 | Gabarit unique ; « Voir le client » en lien ; plus de fenêtre empilée pour le client ; Facturer ouvre la facture (C) ; N6 |
| Factures et avoirs (liste) | 1 | Comme Devis ; `?open=` supprimé |
| Facture ou avoir (écran) | 1 | Gabarit unique ; liens client, devis d'origine, facture d'origine (B) ; « Créer un avoir » ouvre l'avoir ; N6 |
| Suivi | 1 puis 2 | Lot 1 : filtre `client` seul. Lot 2 : le reste (onglets, filtres, document en écran, liens contrat et source) |
| Contrats | 1 puis 2 | Lot 1 : filtre `client` seul. Lot 2 : contrat en écran, devis liés et documents de suivi en liens |
| Catalogue, fiche et création d'article | 2 | Lot 1 : fiche article en une couche depuis devis et factures |
| Import IA (liste, détail) | 2 | Rien au lot 1 |
| Réglages (Ma structure, Documents, Vente, Stockage, Modules) et Config Kerpta (Clés API, IA) | 2 | Lot 1 : profil de facturation en une couche depuis une facture. Lot 2 : décider, page par page, ce qui est un objet (écran) et ce qui est une petite saisie (couche) |
| Onboarding, écrans d'entrée, vitrine, modules « en cours de développement », `/kit` | aucun | Rien n'y ouvre d'objet. `/kit` : voir aperçus |
| Aperçus `/kit?ecran=...` | 1 | Reproduisent la navigation du lot 1 (CA3.1) |

## Critères d'acceptation

### CA1. La spec

- [x] CA1.1. Ce fichier dit la règle (N1 à N9), le gabarit unique, les adresses, recense chaque écran et contient le résumé en dix lignes.
- [x] CA1.2. `CLAUDE.md`, `.claude/rules/architecture.md`, spec 03 (« Navigation et écrans d'objet ») et spec 19 (section 16) ne contiennent plus la règle « toute navigation intra-page ouvre un overlay » et renvoient à cette règle, appliquée au lot 1 puis aux autres écrans (fait par l'analyste le 2026-12-16 avec la spec).

### CA2. Logique pure, testée par vitest (tests rouges d'abord)

Le dépôt n'a pas de socle de test de composant (vitest seul sur `src/lib/`, `pages/kit/`, `shell/`). Ces critères se testent sur des fonctions pures de `src/lib/` (noms et découpage au choix de l'architecte) ; **aucun socle de test de composant n'est ajouté** (pas de dépendance nouvelle). Les tests sont commités d'abord, rouges (fonctions absentes), SHA rouge noté dans la note de livraison, puis verts. Identifiants des exemples : UUID quelconques notés `C1`, `Q1`, `F1`.

- [x] CA2.1. Lecture d'une adresse : `/app/devis` -> liste des devis, aucun filtre, page 1 ; `/app/devis/Q1` -> devis Q1 ouvert ; `/app/devis/nouveau` -> création de devis ; `/app/factures/F1` -> facture F1 ; `/app/clients/C1` -> client C1 ; `/app/clients/nouveau` -> création de client ; `/app/devis/abc/def` -> liste des devis.
- [x] CA2.2. Filtres lus : `/app/devis?client=C1&nom=dup&numero=DV-2026&type=bpu&du=2026-01-01&au=2026-03-31&statut=draft,sent&vue=moi&archives=1&page=3` rend chacune de ces valeurs ; `/app/factures?type=avoir&paye=partiel` rend le type avoir et « Partiellement » ; `/app/clients?nom=dup&page=2` rend la recherche et la page.
- [x] CA2.3. Écriture : l'état de CA2.2 s'écrit exactement en cette adresse (ordre du tableau, défauts omis) ; pour toute adresse propre `a`, écrire(lire(a)) = `a` ; pour tout état `s`, lire(écrire(s)) = `s` ; liste sans filtre en page 1 -> `/app/devis` sans `?`.
- [x] CA2.4. Tolérance : paramètre inconnu ignoré ; `page=0`, `page=-2`, `page=abc` -> 1 ; `client=abc` (pas un UUID) ignoré ; `statut=draft,inconnu` -> `draft` seul ; `du=2026-13-45` ignoré ; `vue=autre` -> défaut du rôle ; dans chaque cas l'adresse réécrite est propre.
- [x] CA2.5. Le filtre client se lit et s'écrit : depuis le client C1, les liens « Devis », « Factures », « Contrats », « Suivi » valent `/app/devis?client=C1`, `/app/factures?client=C1`, `/app/contrats?client=C1`, `/app/suivi?client=C1` ; retirer l'étiquette sur `/app/devis?client=C1&statut=draft&page=2` donne `/app/devis?statut=draft` ; un changement de filtre ou d'onglet remet `page` à 1 et est un remplacement, l'ouverture d'un objet un ajout.
- [x] CA2.6. Retour : après le chemin `/app/clients?nom=dup&page=2` -> `/app/clients/C1` -> `/app/devis?client=C1` -> `/app/devis/Q1`, Retour depuis Q1 mène à `/app/devis?client=C1`, puis à `/app/clients/C1`, puis à `/app/clients?nom=dup&page=2`. Ouvert directement sur `/app/devis/Q1` (rien avant dans l'application), Retour mène à `/app/devis` (remplacement). Sur `/app/factures/F1` arrivé par « Facturer » depuis Q1, Retour mène à `/app/devis/Q1`.
- [x] CA2.7. Bouton « Retour » affiché : toujours sur un écran d'objet ; sur `/app/devis?client=C1` arrivé par le lien d'un client, oui ; sur `/app/factures` ouvert par la barre latérale, non (nouveau chemin, N8).
- [x] CA2.8. Garde de modification : devis chargé non touché -> non modifié ; une ligne changée -> modifié ; changée puis remise à sa valeur -> non modifié ; nouveau devis vide -> non modifié, un client choisi -> modifié ; même chose pour une facture et pour la création de client ; devis en lecture seule -> jamais modifié ; après un enregistrement réussi -> non modifié. Décision : écran modifié + quitter -> demander ; « Rester » -> l'adresse ne change pas ; « Quitter sans enregistrer » -> l'action demandée a lieu ; écran non modifié -> pas de question.
- [x] CA2.9. Échap : focus dans un champ de saisie -> pas de Retour ; couche ou liste déroulante ouverte -> pas de Retour ; sinon, sur un écran d'objet -> Retour.
- [x] CA2.10. Changement d'organisation : depuis `/app/devis/Q1`, `/app/devis?client=C1&page=2` ou `/app/clients?nom=x`, la nouvelle adresse est `/app/devis`, `/app/devis`, `/app/clients`.
- [x] CA2.11. Tableau de bord : les trois liens « À finaliser » valent `/app/devis?statut=draft`, `/app/factures?statut=draft`, `/app/factures?statut=validated`.
- [x] CA2.12. Les paramètres envoyés au serveur pour une liste filtrée par client contiennent `client_id` (devis, factures, contrats, suivi) ; sans filtre client, pas de `client_id` ; le filtre texte `nom` reste envoyé en `client_search` (devis, factures).
- [x] CA2.13. « Nouveau client » depuis un document (D.1) : depuis `/app/devis/Q1` modifié, `/app/devis/nouveau`, `/app/factures/F1` et `/app/factures/nouveau`, l'intention est l'ajout de `/app/clients/nouveau`, sans question ; la saisie mise de côté contient le formulaire et sa référence de garde ; mise en texte puis relue, elle est identique.
- [x] CA2.14. Après « Créer » (client C2) : l'adresse revient à celle du document ; le formulaire retrouvé est identique à celui mis de côté sauf `clientId` = C2 ; il est « modifié » pour la garde ; une seconde lecture de la saisie mise de côté ne rend rien.
- [x] CA2.15. Après Retour sans créer : formulaire identique, `clientId` inchangé (vide s'il l'était) ; formulaire client modifié -> question de N6 avant le retour, « Rester » laisse l'adresse `/app/clients/nouveau`.
- [x] CA2.16. Sur « Nouveau client » avec un document mis de côté modifié : barre latérale, lien, changement d'organisation -> question de N6 même si le formulaire client est vide ; document mis de côté non modifié et formulaire client vide -> pas de question.
- [x] CA2.17. Saisie mise de côté ignorée (document affiché tel que chargé) : autre organisation active, autre utilisateur, document devenu non modifiable. `/app/clients/nouveau` sans document en attente : « Créer » fait Retour comme en C, rien d'autre.

### CA3. Écrans du lot 1 (vérification à l'écran, différée)

L'application ne tourne pas en local et ce passage n'a pas d'autorisation de déploiement : ces critères sont **vérifiés après mise en ligne** sur le serveur de test, dans les aperçus `/kit`, à 390 px, 768 px et 1440 px, en clair et en sombre, captures dans `.captures/navigation/` (hors git). Tant qu'ils ne le sont pas, la note de livraison et le compte rendu les disent « non vérifiés ».

État au 2026-12-17 : **tous à vérifier après mise en ligne** (T8 différée, aucun déploiement autorisé). Le code qui doit les tenir est livré et relu ; rien n'a été vu à l'écran.

- [ ] CA3.1. Aperçus : chaque écran du lot 1 a une adresse d'aperçu qui l'ouvre directement (liste, objet, création), les liens entre Clients, Devis, Factures, Suivi, Contrats et Tableau de bord y fonctionnent, Retour et Suivant du navigateur y marchent ; un lien vers un écran sans aperçu garde le message « indisponible dans l'aperçu ». Les anciennes adresses `/kit?ecran=<écran>` ouvrent toujours la liste de l'écran. Les données fictives relient clients et documents (un client fictif a des devis, des factures, un contrat, un document de suivi), l'adaptateur factice filtre par `client_id` les quatre listes et rend l'`id` d'un avoir créé. Format des adresses d'aperçu : `/kit?ecran=<écran>&adresse=<adresse applicative encodée>` (par exemple `/kit?ecran=devis&adresse=%2Fapp%2Fdevis%2F<id>`) ; `adresse` est omise quand elle vaut le chemin de la liste de l'écran.
- [ ] CA3.2. Plus aucune fenêtre ni couche ne s'ouvre pour montrer ou créer un client, un devis, une facture ou un avoir depuis un écran du lot 1 ou le tableau de bord ; aucun écran du lot 1 ne montre jamais deux couches (hors exception « Archiver » de la fiche article, section D).
- [ ] CA3.3. Même gabarit mesuré sur client, devis, facture, avoir, nouveau client, nouveau devis, nouvelle facture : « Retour » au même endroit, titre de même style et même taille que le titre des listes, badge à côté du titre, barre d'actions en bas ; aucun défilement horizontal à 390 px.
- [ ] CA3.4. Parcours A (A.1 à A.7) et B à l'écran, filtres et position de liste retrouvés après Retour ; rechargement sur chaque écran du parcours : même écran, mêmes filtres ; adresse collée dans un nouvel onglet : même écran.
- [ ] CA3.5. N6 : modifier un devis puis, tour à tour, Retour de l'écran, Retour du navigateur, une entrée de la barre latérale, Échap hors champ, « Voir le client », changement d'organisation, déconnexion : la confirmation apparaît chaque fois, « Rester » garde la saisie ; rechargement : avertissement du navigateur ; session expirée : aucune confirmation.
- [ ] CA3.6. Clavier : parcours A au seul clavier (Tab, Entrée, Échap), focus visible à chaque étape, focus sur le titre à l'ouverture, Maj+Tab depuis le titre atteint « Retour », retour du focus sur la ligne d'origine ; la vitrine et `/kit` ne déplacent pas le focus à l'ouverture.
- [ ] CA3.7. Contrôle « valeurs en dur » de la spec 19 toujours vrai sur les fichiers touchés ; aucun composant de `components/ui/` modifié ; aucune dépendance ajoutée à `package.json`.
- [ ] CA3.8. Parcours D à l'écran (390 px et 1440 px), sur un nouveau devis et sur une facture brouillon modifiée : lignes saisies, « Nouveau client », recharger la page, « Créer » : lignes intactes, client choisi ; même parcours avec Retour : lignes intactes, aucun client nouveau ; même parcours puis barre latérale : question de N6.

### CA4. Non-régression

- [x] CA4.1. Chaque point des inventaires 19a, 19b (parties A et B) et 19c (partie A) est encore couvert ; les points du tableau « Non-régression » ci-dessous sont réécrits dans les inventaires à la clôture avec leur nouvelle forme et marqués `[~]` quand ils changent, avec la raison ; aucun autre point ne change.
- [ ] CA4.2. Les tests vitest existants passent sans modification de leurs attentes, sauf ceux qui portent sur `?open=` ou sur le libellé d'un titre de fenêtre (à lister dans la note de livraison, avec la raison).

### CA5. Serveur (aucun changement attendu)

- [ ] CA5.1. Aucun fichier de `backend/app/` ni de migration n'est modifié.
- [x] CA5.2. Nouveau fichier de test (nom au choix de l'architecte), fixtures `db`, `main_client`, `two_orgs` de `isolation_support.py` (et `invoice_orgs` si utile), sans modifier aucun fichier de test existant : pour `GET /quotes`, `GET /invoices`, `GET /contracts`, `GET /executions`, `client_id` = client de A rend les seuls documents de A de ce client, `total` égal au nombre rendu ; `client_id` = client de B rend une liste vide, `total` 0, rien de B dans la réponse ; `client_id` = UUID jamais inséré, liste vide. Test de caractérisation : **vert dès son premier commit** (le comportement existe), ce que la note de livraison dit.

### CA6. Fin

- [ ] CA6.1. Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta`, `usine.py verif` enregistré.
- [ ] CA6.2. À la clôture : cette spec (écarts), spec 03, spec 19, spec 00 si elle décrit l'ouverture des écrans, inventaires 19a à 19c, `CLAUDE.md`, `.claude/rules/architecture.md` et `.claude/rules/testing.md` (nouveaux tests), tableau de l'usine à jour.

CA4.2, CA5.1 et CA6.1 sont tenus d'après les revues acceptées (contrôles verts, relecture du diff) ; l'analyste ne les a pas revérifiés à la clôture (diff complet non relu dans ce passage), d'où la case vide. CA6.2 : fait le 2026-12-17, sauf l'inventaire 19e (tableau de bord, décrit dans la spec 03) et la relecture de la spec 00.

## Écarts entre prévu et livré

- Paramètre `page` : Clients, Devis, Factures seulement ; Suivi et Contrats ne lisent que `client` (prévu : « toutes »). Corrigé dans « Adresses ».
- `vue` : lu quel que soit le rôle, écrit seulement s'il diffère du défaut du rôle. Conséquence : `vue=tous` saisi à la main pour un rôle dont c'est la vue par défaut reste dans l'adresse (l'adresse n'est pas propre au sens des « Règles d'écriture » ; relevé au tableau).
- Format d'adresse d'aperçu choisi : `/kit?ecran=<écran>&adresse=<adresse encodée>` (CA3.1).
- `credit_note_for` : champ facultatif du type de facture de l'écran (prévu : `string | null` obligatoire).
- Décision de la garde de N6 extraite en fonction pure `leaveDecision` (non prévue au plan ; testée par `leaveDecision.test.ts`). Session expirée sans question testée à part (`sessionExpiry.test.ts`).
- Fichiers de test ajoutés en plus du plan : `navigationContext.test.ts`, `leaveDecision.test.ts`, `sessionExpiry.test.ts`, `previewLinks.test.ts`.
- Comportement non demandé relevé : aucun.

## Non-régression (inventaires touchés par le lot 1)

Réécrits dans 19a, 19b, 19c le 2026-12-17 (points marqués `[~]`, raison « navigation, lot 1 »).

| Inventaire, point | Aujourd'hui | Après le lot 1 |
|---|---|---|
| 19a-8 | Page remontée au changement d'organisation | Inchangé, et l'adresse revient à la liste de la section (G) |
| 19a-33, 19b-5 | Page 1 à chaque changement de filtre | Inchangé, filtres et page dans l'adresse |
| 19a-40, 41 ; 19b-10, 11 | Onglets et « Archivés » en état local | Dans l'adresse (`vue`, `archives`), même défaut par rôle |
| 19a-46, 19b-16, 19c-4 | Ligne -> fenêtre | Ligne -> écran de l'objet |
| 19a-52, 19b-22, 19c-1 | « Nouveau » -> fenêtre de création | Écran de création |
| 19a-53, 19b-24, 19c-7 | Fermeture de la fenêtre -> liste rechargée | Retour -> liste rechargée |
| 19a-57, 19b-27 | Titres « Modifier / Consulter le devis (la facture) » | Titre « Devis DV-... », « Facture FA-... », « Avoir ... » ; statut en badge (écart assumé) |
| 19a-60, 19b-31 | « Voir le client » -> fiche empilée | Lien vers l'écran du client (N6 si modifié) |
| 19a-58, 19b-29, 19c-25, 26 | « Nouveau client » -> fenêtre empilée | Écran « Nouveau client » ; « Créer » revient au document, saisie intacte, client choisi ; Retour revient au document intact (écart assumé, D) |
| 19a-69, 19b-43, 19c-85 | « Modifier l'article » -> fenêtre empilée | Une couche (transitoire, lot 2) |
| 19b-34 | Profil de facturation -> fenêtre empilée | Une couche (transitoire, lot 2) |
| 19a-81, 19b-55, 59 | PDF en bouton icône d'en-tête de fenêtre | Bouton icône d'en-tête de l'écran |
| 19a-82, 84 ; 19b-56 | Après enregistrement ou duplication : fermeture | Retour à l'écran d'origine |
| 19a-86, 19b-23 | Facturer -> rechargement sur `/app/factures?open=<id>` | La facture s'ouvre sans rechargement (`/app/factures/<id>`), Retour au devis ; `?open=` supprimé (écart assumé) |
| 19b-62 | « Créer un avoir » : toast, on reste sur la facture | Toast, l'avoir s'ouvre, Retour à la facture (écart assumé) |
| 19a-89, 19b-65 | Fermeture : Annuler, croix, Échap, voile | Retour (écran ou navigateur), Échap hors champ ; plus de croix ni de voile ; « Annuler » / « Fermer » retirés de la barre d'actions (écart assumé) ; plus de perte silencieuse (N6) |
| 19a-90, 19b-58 | Erreur : toast, fenêtre ouverte | Toast, écran ouvert |
| 19c-24 | Erreur en tête, « Annuler » ferme | Erreur en tête, Retour |
| 19c-28 | En-tête de fenêtre : nom, type, SIRET | En-tête d'écran : mêmes informations |
| 19c-31 | Fenêtre de contact | Inchangée (une couche) |
| 19c-43 | Statistiques en bas de la fiche | Section « Documents » en tête, nombres de devis, factures, contrats en liens, ligne Suivi ajoutée (écart assumé) |
| 19c-44 | Fiche empilée identique partout | Écran du client ; depuis le lot 2, fenêtre transitoire de même contenu |
| Tableau de bord (spec 03, 19e) | Lignes et « Nouveau » en fenêtres ; « À finaliser » vers les listes sans filtre | Écrans ; « À finaliser » vers les listes filtrées par statut (écart assumé) |
| 19b-108, 109 ; 19c-121 | Devis lié d'un contrat, document de suivi, client d'un import : fenêtres empilées | Inchangé au lot 1 (lot 2) |

## Hors périmètre

- Lot 2 : Suivi, Contrats, Catalogue, Import IA, Réglages, Config Kerpta (carte au tableau). Lien du document d'exécution source d'une facture, du contrat d'une situation.
- Garder un brouillon non enregistré quand on part voir le client puis qu'on revient (Question 2) : on avertit, on ne conserve pas.
- Organisation dans l'adresse (partager un lien avec quelqu'un dont l'organisation active est différente).
- Titre de l'onglet du navigateur propre à chaque écran (reste « Kerpta - Comptabilité française »).
- Créer un devis ou une facture pré-rempli avec le client depuis sa fiche ou depuis une liste filtrée par client.
- Montrer depuis un devis les factures qui en sont issues.
- Tri des listes dans l'adresse (les listes du lot 1 n'ont pas de tri).
- Sélection multiple de la liste dans l'adresse (perdue en quittant, comme aujourd'hui).
- Validation par le serveur d'un `client_id` mal formé (au tableau ; l'écran ne l'envoie jamais).

## Contrats touchés

- **Adresses de l'application** (nouveau contrat public : liens copiés, favoris) : chemins et paramètres de la section « Adresses ». `/app/factures?open=<id>` est supprimé (seul l'écran l'écrivait).
- Appels au serveur : `client_id` désormais envoyé par l'écran à `GET /quotes`, `/invoices`, `/contracts`, `/executions` ; routes et réponses inchangées. Lectures nouvelles par l'écran : `GET /quotes/{id}` et `GET /invoices/{id}` pour le libellé des liens d'origine (routes existantes). Type de l'écran : `credit_note_for` est un champ facultatif d'une facture (`lib/invoices.ts`) ; absent ou nul, pas de ligne « Facture d'origine ». `POST /quotes/{id}/invoice` (son `invoice_id`) et `POST /invoices/{id}/credit-note` (son `id`) sont lus par l'écran pour ouvrir le document créé.
- Mémoire de session de l'onglet : clé `kerpta.navigation.draft` (saisie mise de côté, N9), jeton `kpDraft` dans l'état de l'entrée d'historique ; état d'historique de l'application : `kpFrom` (adresse d'où l'on vient), `kpFocus` (ligne à refocaliser).
- Kit de blocs : gabarit d'écran d'objet (« Retour », barre d'actions) et étiquette de filtre, construits avec les blocs et jetons existants ; l'usage du bloc `Overlay` se réduit aux couches de N5 et aux écrans du lot 2.
- Adaptateur factice des aperçus : navigation entre écrans, filtre `client_id` des quatre listes, `id` de l'avoir créé.

## Zones critiques concernées

Aucune zone critique de la fiche n'est modifiée : ni montants (`money.ts`, `documentLines.ts` inchangés : le calcul des totaux ne bouge pas), ni numérotation, ni Factur-X, ni sécurité. L'isolation reste celle du serveur : le filtre `client_id` est déjà conditionné par `organization_id` (CA5.2 le fixe par un test).

## Specs de référence concernées

- Spec 03 « Interface Utilisateur » : section « Overlays » remplacée (fait), puis à la clôture : tableau de bord, raccourcis (Échap), mobile, `DocumentPanels`.
- Spec 19 « Refonte UI » : section 16 (fait), table du kit (`Overlay`, `Page`) à la clôture.
- Inventaires 19a, 19b, 19c (et 19e pour le tableau de bord) : à la clôture.
- Spec 00 « Contexte implémenté » : à relire à la clôture.
- `CLAUDE.md`, `.claude/rules/architecture.md` (fait) ; `.claude/rules/testing.md` à la clôture.

## Décisions prises pour vous

- D1. Un seul gabarit : la page habituelle, plus « Retour » en haut et la barre d'actions en bas ; pas de nouveau bloc de style (N7).
- D2. Adresses en français et courtes (`/nouveau`, `client`, `nom`, `numero`, `statut`...) ; statuts écrits avec les codes du serveur (`draft`, `sent`...) pour ne pas tenir une seconde table de traduction ; `type` et `paye` en mots français.
- D3. Changer un filtre remplace l'adresse, ouvrir un objet ajoute une étape : Retour quitte une liste au lieu de défaire les filtres un par un.
- D4. La barre latérale ouvre toujours la liste sans filtre et sans bouton « Retour ».
- D5. Après Créer, Enregistrer, Envoyer, Valider, Accepter, Dupliquer : retour à l'écran d'origine, comme la fenêtre se fermait (Question 3). Facturer et Créer un avoir ouvrent le document créé.
- D6. « Annuler » et « Fermer » disparaissent des écrans : « Retour » les remplace, avec l'avertissement.
- D7. Titres : nom ou type et numéro de l'objet ; plus de « Modifier » ni « Consulter ».
- D8. Fiche client : section « Documents » en tête (ex-« Statistiques ») avec les liens ; ligne « Suivi » ajoutée, sans nombre (le serveur ne le rend pas).
- D9. Liens « Devis d'origine » (facture) et « Facture d'origine » (avoir) ajoutés, absents si l'origine est illisible.
- D10. Suivi et Contrats lisent le filtre `client` dès le lot 1 ; le reste de ces pages attend le lot 2.
- D11. Depuis les fenêtres du lot 2, les objets du lot 1 s'ouvrent encore en fenêtre (comme aujourd'hui) ; depuis le lot 1, les objets du lot 2 s'ouvrent en une seule couche.
- D12. Tableau de bord rattaché au lot 1 ; « À finaliser » mène aux listes filtrées par statut.
- D13. Échap = Retour sur un écran d'objet, sauf dans un champ ou avec une couche ouverte.
- D14. Pas d'animation entre écrans.
- D15. Changer d'organisation ramène à la liste de la section, sans filtre.
- D16. `?open=` supprimé sans redirection (aucune adresse extérieure ne l'utilise).
- D17. Aucun socle de test de composant : la logique (adresses, retour, garde, Échap) est en fonctions pures testées ; le rendu est vérifié à l'écran après mise en ligne.
- D18. Tablette vérifiée à 768 px (en plus de 390 et 1440).
- D19. Focus sur le titre à l'ouverture, pour les seuls écrans de l'application (pas la vitrine ni `/kit`) ; l'ordre au clavier suit l'ordre visuel : « Retour », au-dessus du titre, s'atteint par Maj+Tab.
- D20. La déconnexion demande la confirmation de N6 ; une session expirée ne demande rien (rien ne peut plus être enregistré).
- D21. Plus d'exception pour créer un client depuis un devis ou une facture (décision d'Emmanuel du 2026-12-16 : « je veux un truc ultra simple et surtout uniforme ») : l'écran normal « Nouveau client » s'ouvre, la saisie du document est mise de côté dans l'onglet et retrouvée au retour (N9, section D). Où la garder (état d'historique, mémoire de session de l'onglet) est au choix de l'architecte, dans les limites de D.5 et D.6. Le client créé remplit seul le champ Client, comme aujourd'hui (son profil de facturation ne s'applique pas).
- D22. Fiche article et profil de facturation restent en une couche transitoire au lot 1 (pas encore d'écran) et suivront N9 au lot 2 ; les contacts restent en couche (ils n'ont pas d'écran, N5).

## Questions

Aucune n'est bloquante ; la réponse par défaut est appliquée.

1. **Créer un client pendant qu'on écrit un devis.** Tranchée par Emmanuel le 2026-12-16 : écran « Nouveau client » puis retour au devis, saisie gardée (D21, section D).
2. **Voir le client depuis un devis modifié.** Exemple : vous changez une ligne, puis cliquez sur le client. Par défaut : « Quitter sans enregistrer ? » ; il faut enregistrer d'abord pour garder la modification. Autre choix : garder la saisie et la retrouver au Retour, avec le mécanisme de N9 (peu de travail en plus une fois N9 construit, mais un comportement de plus à vérifier).
3. **Après « Enregistrer ».** Exemple : vous enregistrez un devis. Par défaut : retour à l'écran d'où vous veniez, comme aujourd'hui quand la fenêtre se fermait. Autre choix : rester sur le devis enregistré.

## Journal

- 2026-12-16 : création (analyste), sur la demande d'Emmanuel transmise par l'orchestrateur ; règle remplacée dans `CLAUDE.md`, `.claude/rules/architecture.md`, spec 03 et spec 19 ; cartes « Navigation simple et uniforme » (en cours) et « Navigation, lot 2 » (à faire) ajoutées au tableau.
- 2026-12-16 : section F (ordre au clavier, focus sur le titre limité aux écrans de l'application), N6 (déconnexion confirmée, session expirée sans confirmation), CA3.5, CA3.6, D19, D20 ; points du relecteur de T3, décision du chef d'orchestre.
- 2026-12-16 : point d'étape (chef d'orchestre), fonctionnalité non close. T1 à T6 livrés, relus et acceptés sur `beta`, contrôles verts (dernier `83b31c5`), non déployés. Restent T7 (tableau de bord sans fenêtre et « À finaliser » ; filtre `client` lu par Suivi et Contrats avec `ClientFilterTag` et Retour ; aperçus `/kit` navigables, identifiants UUID, adaptateur factice qui filtre `client_id`), T8 (vérification ; bilan des inventaires 19a à 19c, dont 19b points 16, 22, 23, 24, 27, 31 et 65 ; format d'adresse d'aperçu `/kit?ecran=...&adresse=...` ; captures `.captures/navigation/` différées), puis la clôture des specs de référence. En l'état, constaté au code : depuis une fiche client, les liens « Contrats » et « Suivi » ouvrent la page sans filtre (le filtre n'est lu qu'en T7) ; depuis le tableau de bord, devis et factures s'ouvrent encore en fenêtre, et un lien dans cette fenêtre quitte le tableau de bord ; depuis Suivi, Contrats et Import IA, client et devis s'ouvrent encore en fenêtre. Aucun critère d'acceptation modifié.
- 2026-12-16 : exception « créer un client en couche par-dessus le document » retirée, décision d'Emmanuel (« je veux un truc ultra simple et surtout uniforme »). Ajout de N9 et de D21, D22 ; N5 et section D réécrites ; Question 1 close ; recensement et non-régression (19a-58, 19b-29, 19c-25, 26) mis à jour. Critères ajoutés : CA2.13 à CA2.17, CA3.8 ; critère modifié : CA3.2 (ni fenêtre ni couche pour créer un client). À revoir : T5 et T6 (devis, factures : « Nouveau client » ouvre encore une couche via `useDocumentPanels`), T4 (écran « Nouveau client » : retour avec le client créé, garde du document mis de côté), T3 (socle : saisie mise de côté), T7 (aperçus `/kit` : parcours D). Travail nouveau pour l'architecte.
- 2026-12-16 : D.5 aligné sur D.6 et CA2.14 (la saisie mise de côté ne survit au rechargement que sur « Nouveau client » ; le document revenu est un écran modifié ordinaire, avertissement du navigateur de N6) ; duplication d'onglet notée comme limite connue. Écarts relevés par l'architecte (plan, T9), correction demandée par le chef d'orchestre. Aucun critère d'acceptation modifié.
- 2026-12-17 : clôture du lot 1 (analyste, à la demande du chef d'orchestre). T1 à T7 et T9 livrés, relus et acceptés (code `93e9904` à `88cad39`), non déployés ; T8 différée. Statut « livrée » ; CA1, CA2, CA4.1, CA5.2 cochés ; CA3 « à vérifier après mise en ligne ». Reportés : paramètres par liste (`page` pour Clients, Devis, Factures ; Suivi et Contrats : `client` seul), `vue`, format d'adresse d'aperçu, `credit_note_for` facultatif, `leaveDecision`, chargement d'un objet aligné sur la fluidité (T1 livrée). Section « Écarts » ajoutée. Specs de référence mises à jour : 03, 19, 19a, 19b, 19c, `CLAUDE.md`, `.claude/rules/architecture.md`, `.claude/rules/testing.md`, tableau.
