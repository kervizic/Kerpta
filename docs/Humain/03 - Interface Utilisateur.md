# Interface Utilisateur

## Où en est-on ?

Depuis décembre 2026, l'interface de Kerpta est **réécrite à neuf**. L'application n'étant pas encore en service, on a choisi de repartir d'une base saine plutôt que de retoucher les écrans un par un. Ce qui change, c'est la façon dont l'interface est construite et présentée ; ce que l'application sait faire reste identique. La feuille de route détaillée est dans la spec 19 (« Refonte UI »).

Tous les écrans sont réécrits : la coque (barre latérale, sélecteur d'organisation, thème), Devis, Factures, Suivi, Contrats, Clients, Catalogue, Import IA, les réglages, puis la connexion, l'invitation, l'onboarding, le tableau de bord et le site vitrine. Le grand ménage final (étape 7 : ancien code retiré, derniers écarts de cohérence corrigés, contrôle des saisies) est écrit, relu et mis en ligne sur le serveur de test le 11 décembre 2026. Il a été vérifié à l'écran sans compte connecté sur les 21 pages de démonstration, sur grand écran et sur téléphone, en clair et en sombre, contrastes compris. Au clavier, la touche Tab a été parcourue sur les 21 pages ; Entrée, Espace et Échap n'ont été essayés que sur un échantillon. Cette vérification a fait corriger quelques détails : un seul contour de focus, et des retours à la ligne sans mot seul en fin de paragraphe. Dans la barre latérale, ce contour a été vu sur captures pour le sélecteur d'organisation, « Tableau de bord », « Ventes » et le menu du compte, sans mesure et pas pour chaque entrée. Les parcours avec un vrai compte restent à essayer.

---

## Technologies

L'interface est construite avec **React 19** et **TypeScript**. La mise en forme utilise **Tailwind CSS** (version 4) et la base de composants **shadcn/ui**, complétée par les composants animés de la collection **@fluid** (survols fluides, transitions douces). Les animations passent par la bibliothèque **motion** et respectent le réglage « réduire les animations » du système. Les données sont chargées par **TanStack Query**, qui gère le cache, les chargements et les erreurs. Les icônes viennent exclusivement de **Lucide**.

---

## Philosophie de design

L'application doit être aussi simple à utiliser qu'une recherche Google ou qu'un iPhone. Une action = un écran. Rien de superflu. On ne doit jamais avoir plus de deux niveaux de menus imbriqués, ni plus de 10 champs visibles en même temps dans un formulaire.

La règle d'or de la refonte est la **simplicité** : un seul exemplaire de chaque chose. Un seul bouton, un seul champ, un seul tableau, un seul panneau, un seul style de titre. Chaque écran est un assemblage de ces « blocs » communs : si un écran a besoin de quelque chose de nouveau, on l'ajoute à la boîte à outils commune, jamais dans l'écran lui-même. Résultat : toutes les pages se ressemblent et se comportent de la même façon.

---

## Couleurs

Le design repose sur des **gris neutres** avec une **touche d'orange Kerpta** (#ff9900). L'orange est réservé à l'essentiel : le bouton d'action principal, l'élément actif du menu, le contour de l'élément sélectionné au clavier. Tout le reste est en gris.

Pour donner du sens aux états, on utilise **cinq tons, pas un de plus** : neutre (brouillon, annulé), information (envoyé, en cours), succès (accepté, payé, validé), attention (partiel, expiré, en attente) et danger (refusé, en retard, résilié). Chaque ton existe en version claire et sombre, avec un fond, une couleur de texte et une bordure. La même règle s'applique à tous les documents : un devis accepté et une facture payée ont exactement la même couleur.

Le **mode sombre** est complet : toutes les couleurs basculent automatiquement. Tous les textes respectent le niveau de contraste AA des normes d'accessibilité, en clair comme en sombre. Pour y parvenir partout, le gris des textes secondaires a été foncé d'un cran (décision de décembre 2026).

Le logo se lit **KER** en gris et **PTA** en orange, dans la police Sarpanch, réservée au logo.

---

## Typographie

La police est **Inter**, hébergée directement par Kerpta (plus d'appel à Google Fonts, donc plus rapide et plus respectueux de la vie privée). Une échelle de six tailles seulement est utilisée dans toute l'application, avec trois graisses. Pas de texte en capitales forcées.

---

## Structure de l'interface

L'écran se divise en deux zones : une **barre latérale** à gauche et la **zone de contenu** à droite.

En haut de la barre latérale se trouvent le logo Kerpta et le **sélecteur d'organisation**, qui affiche la miniature du logo de la société active (ou ses initiales) et permet de passer d'une société à l'autre. Viennent ensuite le tableau de bord, puis les sections Ventes (Clients, Catalogue, Devis, Suivi, Contrats, Factures, Import IA), Achats, RH et Comptabilité, et enfin la Configuration pour les propriétaires et administrateurs. Les entrées n'apparaissent que si le module est activé pour l'organisation et si l'utilisateur a les droits. En bas, on trouve la bascule clair / sombre et le profil.

Sur ordinateur, la barre latérale peut être repliée (bouton ou touche `[`). Sur tablette et mobile (moins de 1024 pixels de large), elle devient un tiroir qui s'ouvre par-dessus le contenu. Au clavier, la touche Tab ne passe que par les entrées visibles (pas par celles d'un groupe replié), et les noms lus par les lecteurs d'écran sont en français, sauf quelques-uns portés par les composants @fluid installés (« Sidebar », « Resize or collapse sidebar »...), qu'on ne peut pas changer sans les modifier.

Les modules Achats, RH et Comptabilité ne sont pas encore construits : ils affichent une page « module en cours de développement ». Tant qu'un utilisateur n'appartient à aucune organisation, seule la page d'onboarding s'affiche.

La connexion, le retour de connexion et l'invitation s'affichent hors de cette structure : une colonne centrée avec le logo, un titre et une seule carte, en clair ou en sombre selon le thème choisi. Leur titre a le même style que celui de toutes les pages.

---

## Composants clés

**Les badges de statut** sont toujours des pastilles colorées selon les cinq tons, jamais du texte brut.

**Les listes** (devis, factures, clients...) s'affichent en tableau sur ordinateur et en cartes empilées sur mobile. Elles permettent le tri, les filtres, la sélection multiple avec actions groupées et la pagination. Toute la ligne est cliquable, et accessible au clavier.

**Les panneaux** : créer, consulter ou modifier un document se fait toujours dans un panneau qui s'ouvre par-dessus la liste, jamais sur une nouvelle page. Le panneau a un en-tête (titre, statut, actions), un contenu organisé en sections et un pied fixe avec les boutons. La touche Échap le ferme.

**L'éditeur de lignes** des documents (désignation, quantité, unité, prix, remise, TVA) fonctionne en tableau sur ordinateur et en cartes sur mobile. Les totaux se recalculent instantanément, sans appel au serveur, avec exactement la même règle d'arrondi que le serveur (pour qu'il n'y ait jamais un centime d'écart entre l'écran et le PDF).

**Une information absente** s'affiche « Non renseigné » dans une fiche ; dans une liste, la case reste simplement vide. Aucun tiret ne sert à marquer un vide.

**Le contrôle des saisies** : le serveur reste juge, mais l'écran refuse déjà les valeurs manifestement fausses qui finiraient imprimées sur un document : remise hors de 0 à 100 %, taux de TVA hors de 0 à 20 ou en double, date d'échéance ou d'expiration avant la date d'émission, email ou adresse de site mal formés, taux de pénalités, d'escompte ou capital négatifs. Le message s'affiche sous le champ et rien n'est enregistré tant que la valeur n'est pas corrigée.

**Le type de devis « Attachement »** n'est plus proposé à la création d'un devis (les attachements sont des documents de suivi). Un devis déjà enregistré avec ce type le garde.

**Les états vides** ne se contentent jamais de « Aucune donnée » : ils affichent une icône, un message humain et, quand c'est possible, un bouton pour créer le premier élément.

**Le tableau de bord** montre les factures à encaisser, les devis en attente de réponse et les documents à finaliser ; chaque ligne s'ouvre dans le panneau du document, et deux boutons créent un devis ou une facture sans quitter la page. Il n'affiche aucun montant cumulé. Les indicateurs (chiffre d'affaires du mois, encaissements, impayés, dépenses, trésorerie sur 12 mois, alertes) viendront quand le serveur saura les calculer.

**Le site vitrine** (`/`) présente ce que l'application fait aujourd'hui, la mention de bêta privée et l'installation, sans tarifs ni statistiques. Son texte est écrit dans l'application ; la bascule clair / sombre est dans sa barre du haut.

---

## Comportements et interactions

Toute action confirmée affiche une notification dans le coin inférieur droit. Les chargements utilisent des squelettes animés plutôt que des roues qui bloquent l'écran.

Les confirmations sont réservées aux suppressions définitives, dans une vraie fenêtre de confirmation de l'application (plus de boîte d'alerte du navigateur). Les actions réversibles se font sans confirmation.

Des raccourcis clavier sont déjà en place : `[` pour replier la barre latérale, Échap pour fermer un panneau, Entrée pour ouvrir la ligne sélectionnée d'une liste. D'autres sont prévus : N pour créer un nouveau document, Cmd+S pour enregistrer, Cmd+Entrée pour enregistrer et envoyer, ? pour afficher l'aide.

Sur mobile, toutes les fonctionnalités du bureau restent disponibles : rien n'est caché.

---

## Voir les composants

Une page publique `/kit` montre chaque bloc dans tous ses états (normal, désactivé, chargement, vide, erreur), en clair et en sombre. L'adresse `/kit?ecran=devis` montre l'écran Devis complet sur des données fictives, sans connexion ni appel au serveur ; les autres écrans réécrits ont le leur (par exemple `connexion`, `invitation`, `onboarding`, `tableau-de-bord`), avec un paramètre `&etat=` pour choisir l'état affiché. Aucun lien de l'application ni du site vitrine ne mène à `/kit` : il faut taper l'adresse.
