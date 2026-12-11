# Contexte - Ce qui a été construit sur Kerpta

Ce document récapitule, en langage accessible, ce qui existe réellement dans Kerpta au 10 décembre 2026 (vérifié dans le code). À lire au début d'une nouvelle session pour reprendre là où on s'est arrêté. Ce qui est seulement prévu se trouve dans la roadmap.

---

## Le projet en bref

Kerpta est un logiciel de comptabilité en ligne (SaaS) destiné aux très petites entreprises et aux indépendants français. Il tourne sur React pour l'interface, FastAPI pour le serveur, PostgreSQL pour la base de données, et tout est hébergé chez OVH via Docker. Le code est sous licence AGPL-3.0. L'application est en beta privée.

La documentation est organisée en deux versions parallèles : `docs/Agent/` contient les spécifications détaillées destinées aux assistants IA, `docs/Humain/` (ce dossier) les mêmes sujets en prose. Une modification de spec est reportée dans la version humaine correspondante.

---

## Ce qu'on peut faire aujourd'hui

La partie **Ventes** est complète côté serveur : clients, catalogue, devis, contrats, suivi d'exécution (bons de commande, bons de livraison, attachements, situations), factures et avoirs avec PDF au format Factur-X, pièces jointes, et import de documents par l'IA. Les réglages (société, mise en page des documents, paramètres de vente, stockage, modules, clés API, IA) ont aussi leurs écrans.

Les sections **Achats**, **RH / paie**, **notes de frais** et **comptabilité** apparaissent dans le menu, mais n'affichent qu'une page « module en cours de développement » : leurs tables existent dans la base, rien de plus. Le **tableau de bord** montre les factures à encaisser, les devis en attente de réponse et les documents à finaliser, sans montant cumulé.

Chaque organisation choisit les modules qu'elle utilise ; seul le propriétaire peut les activer ou les désactiver.

L'interface a été réécrite entièrement : tous les écrans (coque, ventes, réglages, connexion, invitation, onboarding, tableau de bord, site vitrine). Le grand ménage final (ancien code retiré, contrôle des saisies) est écrit, relu et mis en ligne sur le serveur de test le 11 décembre 2026, avec l'autorisation d'Emmanuel ; il a été vérifié à l'écran sans compte connecté, les parcours avec un vrai compte restent à essayer. Seule la partie visible a été mise à jour sur le serveur : l'écran « Rejoindre une structure » est en ligne, mais la partie serveur qui va avec ne l'est pas encore. Le site vitrine n'interroge plus le serveur : son texte est écrit dans l'application.

---

## Quelques défauts connus

Lors de la refonte des documents d'exécution (avril 2026), d'anciennes tables (commandes, situations) ont été supprimées. Deux morceaux de code s'y réfèrent encore et ne fonctionnent donc pas : la validation d'un import IA en tant que commande, et la génération des factures récurrentes. Ils sont à corriger. Le bouton « marquer comme payée » d'une facture, qui avait le même défaut, a été corrigé en décembre 2026.

---

## Les devis peuvent changer de titre, et la quantité peut disparaître

On peut choisir l'intitulé d'un devis : "Devis", "BPU" (Bordereau de Prix Unitaires), ou un autre libellé configuré par l'organisation (d'après la lecture du code, non essayé : le serveur n'accepte que `devis`, `bpu` et `attachement`, un intitulé personnalisé serait refusé à l'enregistrement ; défaut porté au tableau).

Une option permet aussi de masquer complètement la colonne "quantité". Quand elle est masquée, tous les totaux disparaissent aussi : sans quantité, un montant global n'a pas de sens.

L'intitulé "Attachement" fait doublon avec les attachements devenus documents d'exécution. L'écran ne le propose plus à la création d'un devis (un devis existant de ce type le garde). Le retirer de la configuration des organisations et de la base touche les devis existants : cette décision-là est reportée.

---

## Un catalogue de produits riche et flexible

Les articles peuvent avoir des prix calculés par coefficient (par exemple, le prix d'achat multiplié par 1,2 pour couvrir la marge), définis globalement ou pour un client précis. Un même article peut avoir des variantes selon le client : référence, nom ou prix adaptés. Des liens entre articles et achats fournisseurs permettent de calculer un prix de vente depuis un prix d'achat. On peut aussi définir des remises par quantité et des articles composés de plusieurs autres.

---

## La référence de commande du client figure sur la facture

Une facture peut porter le numéro de bon de commande du client, affiché sur le PDF, ce qui facilite le rapprochement côté client. Le lien avec la commande elle-même passe désormais par les documents d'exécution.

---

## Où vont les fichiers

Le principe visé est que Kerpta ne stocke aucun document sur ses serveurs : chaque organisation branche son propre espace de stockage. Pour l'instant, les fichiers vont dans un espace S3 unique configuré par l'administrateur de la plateforme ; les connexions propres à chaque organisation peuvent être enregistrées mais ne servent pas encore.

---

## On se connecte uniquement via Google, Microsoft ou Apple

Il n'y a pas de connexion par email et mot de passe dans Kerpta. L'authentification passe exclusivement par Google, Microsoft ou Apple, via Supabase Auth installé sur notre serveur. Tout le monde peut créer un compte de cette façon, mais on n'accède à une société qu'en la créant, en y étant invité, ou en voyant sa demande d'adhésion acceptée.

---

## Un assistant guide la première installation

Au premier démarrage, un assistant en 3 étapes guide l'administrateur : configuration de la base de données, paramétrage des fournisseurs de connexion, puis premier login, qui crée le compte administrateur de la plateforme. Ensuite les pages de l'assistant se désactivent d'elles-mêmes.

---

## L'intelligence artificielle

L'administrateur de la plateforme configure les fournisseurs et modèles d'IA, et leur attribue trois rôles : vision (lire un document), rédaction et réflexion. Tout passe par la passerelle LiteLLM. La lecture des documents importés s'appuie sur PaddleOCR-VL et sur le modèle de vision. Sur le serveur, la passerelle LiteLLM n'est pas encore démarrée.

---

## La signature électronique est prévue avec DocuSeal

La signature des devis se fera avec DocuSeal, un outil open source qu'on hébergera nous-mêmes. Il n'est pas encore installé : seules les colonnes qui suivront l'état de la signature (en attente, consulté, signé, refusé) existent dans la base.

---

## Le logo de l'organisation est stocké à part

Pour ne pas alourdir les requêtes courantes, le logo de chaque organisation est rangé dans une table dédiée. À l'envoi, il est redimensionné et converti en PNG, et une petite miniature est générée. Cette miniature est fournie avec la liste des sociétés de l'utilisateur, ce qui permet de l'afficher dans le sélecteur d'organisation sans appel supplémentaire.

---

## Les informations des entreprises viennent des annuaires publics

Quand on cherche une société par son nom, son SIREN ou son SIRET, Kerpta interroge les annuaires publics (recherche-entreprises et registre national de l'INPI) et garde une copie locale des fiches entreprises et établissements. Un établissement fermé ne peut pas être choisi comme établissement de facturation, et ce contrôle est aussi fait côté serveur.

La mise à jour automatique de ces fiches chaque nuit n'est pas encore programmée.

## Les clients et fournisseurs étrangers

Chaque client et fournisseur a un champ "pays" (France par défaut). Pour une société française trouvée dans l'annuaire, les informations viennent de la fiche publique. Pour une société française introuvable, ou une société étrangère, la saisie est manuelle et les données restent propres à l'organisation qui les a saisies, sans partage. Pour les partenaires de l'Union européenne, on peut vérifier le numéro de TVA intracommunautaire via le service VIES de la Commission européenne.
