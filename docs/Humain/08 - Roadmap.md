# Roadmap

## Principe de priorisation

Une fonctionnalité n'entre dans un sprint que si elle peut être utilisée de bout en bout sans dépendre d'un module qui n'est pas encore construit. On construit des verticales complètes, pas des couches horizontales incomplètes.

Ce document a été remis à jour le 10 décembre 2026 en vérifiant le code : ce qui est indiqué comme fait existe réellement. Kerpta est en beta privée et n'est pas encore en service.

Quelques choix ont été arrêtés depuis la première version de cette roadmap : la connexion se fait **uniquement par Google, Microsoft ou Apple** (pas de mot de passe), la lecture automatique des documents utilise **PaddleOCR-VL** et des modèles d'IA passant par **LiteLLM** (pas Mindee), les PDF sont produits par **WeasyPrint**, la signature électronique se fera avec **DocuSeal** (pas YouSign), et aucun service d'envoi d'emails n'est encore branché (pas de Resend).

---

## La refonte de l'interface : écrite, dernière étape à mettre en ligne

Depuis décembre 2026, l'interface est réécrite à neuf, en sept étapes. Les six premières sont faites : remise en ordre du projet, nouvelle base technique, boîte à outils de composants avec sa page de démonstration `/kit`, la nouvelle coque et l'écran Devis (validé par Emmanuel le 10 décembre), les écrans de vente (Factures, Suivi, Contrats avec une règle de calcul de TVA unique identique à celle du serveur, puis Clients, Catalogue et Import IA), les réglages, et enfin l'entrée dans l'application (connexion, invitation, onboarding), un premier tableau de bord et le site vitrine (livrés sur le serveur de test le 10 décembre ; les parcours avec un vrai compte restent à vérifier). Le grand ménage final (étape 7 : ancien code et dépendances inutiles retirés, derniers écarts de cohérence corrigés, contrôle des saisies, « Attachement » retiré de la création des devis) est écrit et relu le 11 décembre 2026, et vérifié par les contrôles automatiques de GitHub (types, tests, construction : tout est vert) ; il n'est pas encore déployé et attend l'autorisation d'Emmanuel, puis une vérification à l'écran.

Une question reste ouverte : retirer ou non l'intitulé « Attachement » de la configuration des organisations et de la base. Cela touche les documents existants, donc la décision est reportée.

---

## Ce qui fonctionne déjà

**Les fondations** : connexion OAuth, assistant d'installation, gestion de plusieurs sociétés par utilisateur avec invitations, demandes d'adhésion, rôles et modules activables. La création d'une société se fait en cherchant son SIREN : les informations sont récupérées automatiquement depuis les annuaires publics (recherche-entreprises et registre INPI). Les fiches clients (avec contacts et vérification de TVA européenne) et le catalogue d'articles (variantes par client, coefficients de prix, remises par quantité) sont en place.

**La vente** : les devis (avec intitulé au choix : Devis, BPU ou un intitulé de l'organisation), leur envoi, acceptation, refus, duplication et transformation en facture ou en contrat ; les contrats avec leur budget ; le suivi d'exécution unifié (bons de commande, bons de livraison, attachements, situations d'avancement) et la facturation à partir de ces documents ; les factures avec leur numérotation (proforma puis définitive), les avoirs, et les PDF au format Factur-X ; les pièces jointes ; l'import de documents par l'IA.

**L'IA** : l'administrateur de la plateforme configure les fournisseurs de modèles, les modèles et leurs trois rôles (vision, rédaction, réflexion), et suit la consommation.

---

## Ce qui est commencé mais incomplet

Plusieurs fonctions existent à moitié et doivent être terminées avant l'ouverture :

- **L'envoi des factures** change seulement leur statut : aucun email n'est envoyé.
- **Les paiements** : une facture peut être marquée payée (corrigé en décembre 2026), mais ni paiement partiel ni rapprochement bancaire.
- **Le passage automatique en retard** des factures impayées et les **factures récurrentes** ne tournent pas (pas de planificateur, et la tâche récurrente lit encore d'anciennes tables).
- **L'import IA** ne peut pas extraire les documents tant que la passerelle LiteLLM n'est pas démarrée sur le serveur, et la validation d'un import en commande écrit encore dans une ancienne table.
- **Le stockage par organisation** : les fichiers vont pour l'instant dans un espace unique de la plateforme.
- **La mise à jour automatique des informations SIRENE** des entreprises n'est pas programmée.

---

## Ce qui reste à construire

**Le tableau de bord complet** : chiffre d'affaires, encaissements, impayés, dépenses, courbe de trésorerie sur 12 mois et alertes (impayés, devis qui expirent). Aujourd'hui la page montre les factures à encaisser, les devis en attente et les documents à finaliser, sans montant cumulé : les indicateurs demandent un calcul côté serveur. L'export CSV des factures est aussi à faire.

**Les achats** : fournisseurs, devis, commandes et factures fournisseurs. Les tables sont prêtes, les écrans non.

**Les notes de frais** : saisie, photo du justificatif lue par l'IA, classement automatique dans le bon compte comptable, validation et remboursement.

**Les RH et la paie** : fiches salariés, conventions collectives, calcul des cotisations, bulletins de paie en PDF, déclaration DSN, absences, congés, heures supplémentaires et archivage légal.

**La comptabilité** : écritures générées automatiquement à partir des factures et des dépenses, grand livre, balance, export FEC, déclaration de TVA pré-remplie. Puis le bilan simplifié, le compte de résultat, la clôture guidée, les liasses fiscales 2033 et 2035, et un accès en lecture pour l'expert-comptable.

**La signature électronique** des devis avec DocuSeal.

**Le rapprochement bancaire** : d'abord par import d'un fichier de la banque, puis par connexion automatique (Powens ou Bridge).

**La facturation électronique obligatoire** : connexion à une plateforme agréée (PDP), suivi des statuts, e-reporting, et Chorus Pro pour les marchés publics. La réception est obligatoire depuis septembre 2026 et l'émission le sera pour les TPE en septembre 2027 : c'est le chantier réglementaire prioritaire après la refonte.

**Plus tard** : application mobile, multi-devises, API publique, catégorisation automatique des dépenses et détection d'anomalies par l'IA.

---

## Avant l'ouverture au public

Au-delà des fonctionnalités, l'exploitation doit être solidifiée : sauvegardes automatiques de la base (et test de restauration), planificateur de tâches, configuration de production propre, automatismes de déploiement GitHub réparés, chiffrement des identifiants de stockage, et une couverture de tests backend suffisante (deux fichiers de tests seulement aujourd'hui).

---

## Objectifs de croissance

| Étape | Utilisateurs | Revenu mensuel visé |
|---|---|---|
| MVP | 100 bêta gratuits | 0 |
| Notes de frais + comptabilité | 300, dont 10 % payants | 500 € |
| Paie | 1 000, dont 20 % payants | 3 000 € |
| Bilan | 2 500, dont 25 % payants | 10 000 € |
| Au-delà | 10 000 | 50 000 € |

---

## Points d'attention importants

**Facturation électronique** : le format Factur-X est déjà produit pour chaque facture, ce qui est un vrai atout. Mais la connexion à une plateforme agréée n'est pas commencée, alors que la réception est obligatoire depuis septembre 2026.

**Sécurité des données** : l'hébergement est en France chez OVH et les échanges sont chiffrés. Les sauvegardes automatiques, le journal d'audit et le chiffrement des identifiants de stockage restent à mettre en place.
