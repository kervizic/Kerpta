# Utilisateurs & Droits

## Le principe multi-tenant

Kerpta est une application **multi-tenant** : plusieurs organisations (sociétés clientes) coexistent sur la même plateforme, avec une isolation stricte de leurs données. Un utilisateur peut appartenir à plusieurs organisations — par exemple un comptable indépendant qui gère 5 clients — et avoir un rôle différent dans chacune.

Il y a trois niveaux d'accès distincts dans Kerpta.

**Niveau Plateforme** : les super-administrateurs de Kerpta (l'équipe interne) accèdent à un back-office séparé sur admin.kerpta.fr. Ils peuvent voir les métadonnées des organisations (mais pas les données comptables), gérer les abonnements et suspendre des comptes.

**Niveau Organisation** : chaque membre d'une organisation a un rôle qui détermine ce qu'il peut faire dans cette organisation spécifique.

**Niveau Multi-société** : un même utilisateur peut être propriétaire de plusieurs sociétés et avoir n'importe quel rôle dans d'autres.

---

## Le système de permissions

Plutôt que d'avoir des rôles aux frontières floues, Kerpta utilise **12 permissions atomiques** (appelées "tokens") qui peuvent être combinées librement. Chaque permission correspond à une action précise.

**Devis** : lire les devis (quotes:read) / créer, modifier, supprimer et convertir des devis (quotes:write).

**Factures** : lire les factures et avoirs (invoices:read) / créer, modifier et supprimer des factures et avoirs (invoices:write).

**Paie** : consulter ses propres fiches de paie, poser des congés et justifier ses absences (payroll:self) / gérer toutes les fiches de paie, valider les congés et les contrats (payroll:manage).

**Dépenses** : soumettre ses propres notes de frais (expenses:submit) / valider ou rejeter les notes de frais des autres (expenses:validate).

**Comptabilité** : afficher et exporter tous les documents comptables — FEC, bilan, CA3, DSN (accounting:read) / saisir et modifier des écritures manuelles (accounting:write).

**Administration** : inviter des membres, révoquer des accès et modifier les rôles (members:manage) / gérer les paramètres de la société, l'abonnement et la suppression (org:manage).

Une règle de sécurité importante : les permissions payroll:self et expenses:submit filtrent automatiquement les données au niveau de l'API pour ne montrer que les données de l'utilisateur lui-même. Un employé ne peut jamais voir les fiches de paie d'un collègue, même s'il a techniquement accès au module.

---

## Les quatre rôles prédéfinis

**Owner (propriétaire)** — le gérant ou fondateur. Il a accès à tout, toutes les 12 permissions. C'est le seul rôle qui peut modifier les paramètres de la société et gérer les membres.

**Accountant (comptable)** — l'expert-comptable ou le comptable interne. Il a accès à tout sauf la gestion des membres et les paramètres de la société (10 permissions sur 12). Il peut voir, modifier et exporter toute la comptabilité, gérer les factures, devis, paie et dépenses.

**Commercial** — le commercial ou chargé d'affaires. Il a accès uniquement aux devis et factures en lecture et en écriture (4 permissions sur 12). Il ne voit pas la comptabilité, ni la paie, ni les dépenses des autres.

**Employee (employé)** — le salarié ou prestataire. Il peut uniquement consulter ses propres fiches de paie et soumettre ses propres notes de frais (2 permissions sur 12).

---

## Le rôle Custom

Quand aucun rôle prédéfini ne correspond exactement au profil d'un collaborateur, le propriétaire peut créer un rôle sur-mesure en cochant individuellement les permissions souhaitées parmi les 12. Ce rôle est stocké en base de données sous forme de liste de permissions.

Exemples courants : un responsable RH aura payroll:manage + payroll:self + expenses:validate + expenses:submit. Un manager commercial aura quotes:write + invoices:write + expenses:validate + payroll:self. Un chef de projet aura quotes:read + quotes:write + invoices:read + expenses:submit.

---

## S'inscrire et rejoindre une organisation

### Authentification — OAuth uniquement

**Kerpta ne propose pas de connexion par email et mot de passe.** La seule façon de se connecter est via un compte Google, Microsoft ou Apple. Il n'y a donc aucun mot de passe à créer, aucune réinitialisation à gérer, et aucun mot de passe stocké dans la base de données. Cette délégation aux fournisseurs OAuth transfère toute la responsabilité de la sécurité des mots de passe à des infrastructures spécialisées.

### Inscription en libre-service

Il n'y a pas de page d'inscription à part : n'importe qui crée son compte Kerpta en se connectant pour la première fois depuis la page de connexion avec son fournisseur OAuth. Tant que l'utilisateur n'est rattaché à aucune organisation, l'application ne lui montre que l'assistant d'onboarding, qui propose deux chemins.

**Créer son entreprise** : l'utilisateur cherche son SIREN ou son SIRET ; le nom est prérempli et modifiable, puis il choisit le régime de TVA et peut ajouter un email et un téléphone. L'organisation est créée, il en devient automatiquement propriétaire (owner), et elle devient son organisation active.

**Rejoindre une structure existante** : l'utilisateur saisit le SIREN (9 chiffres) ou le SIRET (14 chiffres) de la structure ; les espaces sont ignorés et « Rechercher » reste inactif tant que la saisie n'est pas l'un des deux. Kerpta lui montre les structures qui portent exactement ce SIREN (nom et SIREN, dix au plus), il choisit la sienne et envoie une demande de rattachement avec un message facultatif (500 caractères au plus). La demande est enregistrée et l'écran le confirme. Aucune notification n'est envoyée aujourd'hui, et l'écran qui permettra de traiter la demande n'existe pas encore. Une structure qui n'a pas de SIREN renseigné ne peut pas être trouvée ainsi ; son propriétaire peut l'ajouter dans Réglages, Ma structure.

**Ce qu'un compte qui n'est pas membre peut savoir d'une organisation** : uniquement son identifiant interne, son nom et son SIREN, et seulement s'il connaît déjà ce SIREN exact. Il n'existe pas de recherche par nom, ni par morceau de numéro : personne ne peut parcourir la liste des clients de Kerpta. Le reste (données, réglages, IA, documents) est réservé aux membres de l'organisation : un non-membre est refusé, avec le message « Vous n'êtes pas membre de cette organisation », ou, pour la fiche de l'organisation, « Organisation introuvable ou accès refusé », la même réponse que pour une organisation qui n'existe pas. Deux autres cas montrent une organisation à un non-membre : la création d'une organisation refusée parce que son SIRET existe déjà, et l'invitation, au seul porteur du lien. Seule exception : le super-administrateur de la plateforme voit, sans être membre, la consommation d'IA de chaque organisation et le nom des cinq plus consommatrices. On ne devient super-administrateur que par l'assistant d'une installation neuve (un seul compte, connexion vérifiée), ou par une écriture manuelle en base ; l'assistant se ferme ensuite, et se connecter à Kerpta ne donne jamais ce rôle. Cette correction est écrite et relue mais pas encore déployée sur le serveur de test au 2026-12-11 : d'ici là, l'ancien défaut (l'assistant donnait ce rôle à n'importe qui) y reste ouvert. Limite connue : sans limitation du nombre de requêtes, quelqu'un peut essayer un à un des SIREN publics pour savoir lesquels sont clients de Kerpta.

### Rejoindre une organisation supplémentaire

Un utilisateur déjà membre d'une ou plusieurs organisations peut en créer ou en rejoindre d'autres depuis le sélecteur d'organisation (« Créer une structure », « Rejoindre une structure »). C'est particulièrement utile pour les comptables qui gèrent plusieurs clients, ou pour un gérant qui est aussi salarié d'une autre structure. Le parcours est le même que lors de l'inscription.

### Traitement d'une demande de rattachement

Prévu, pas encore construit dans l'interface. Les owners et les membres avec la permission `members:manage` verront les demandes en attente dans l'onglet "Demandes en attente" de la page Membres, avec le profil du demandeur et son message de présentation. Ils pourront accepter (en choisissant le rôle à attribuer) ou refuser, et le demandeur recevra un email dans les deux cas. En cas de refus, une nouvelle demande peut être soumise après 30 jours.

### Premier accès via invitation

Quand un collaborateur ouvre un lien d'invitation sans être connecté, il est envoyé vers la page de connexion ; après la connexion (compte créé ou retrouvé), il revient automatiquement sur l'invitation. Il y voit l'organisation, le rôle proposé, la date d'expiration et, si l'invitation lui est réservée, l'adresse attendue. « Accepter l'invitation » le fait entrer dans l'organisation avec ce rôle, sans passer par l'assistant d'onboarding, et cette organisation devient son organisation active. « Plus tard » le ramène à l'application ; l'invitation reste valable. Une invitation inconnue, déjà utilisée, révoquée, expirée ou destinée à une autre adresse affiche « Invitation invalide ».

### Inviter un collaborateur

Prévu, pas encore construit (aucun écran ni aucune route ne crée d'invitation aujourd'hui). Depuis Paramètres → Membres → Inviter, le propriétaire choisira le rôle à attribuer. Si le rôle est Custom, il sélectionne les permissions individuellement. Deux options d'envoi sont disponibles : par email nominatif (seule cette personne peut accepter l'invitation), ou par lien générique partageable librement. Le lien est valable 7 jours.

### Sélecteur d'organisation (multi-société)

Les utilisateurs membres de plusieurs organisations voient en haut de la sidebar le nom de l'organisation active avec un chevron. Un clic ouvre une liste déroulante de toutes leurs organisations. Changer d'organisation est instantané et ne nécessite pas de reconnexion. Chaque organisation a son propre contexte de données, ses propres permissions et son propre abonnement.

### Transfert de propriété

Si le propriétaire souhaite passer la main à quelqu'un d'autre, il peut transférer la propriété depuis la page Membres. L'opération demande une double confirmation. L'ancien propriétaire devient automatiquement accountant.

---

## Sécurité des invitations

Les tokens d'invitation sont générés aléatoirement avec 32 caractères (256 bits d'entropie). Seule une empreinte cryptographique (SHA-256) est stockée en base — le token lui-même ne peut donc pas être récupéré même si la base de données était compromise. Chaque token ne peut être utilisé qu'une seule fois et est invalidé immédiatement à l'acceptation. Si l'invitation était nominative (adresse email précisée), le système vérifie que le compte qui accepte correspond bien à cet email.

---

## Super-administration de la plateforme

L'interface d'administration interne de Kerpta est accessible uniquement sur un sous-domaine séparé (admin.kerpta.fr), jamais exposé dans l'application cliente. Les super-admins peuvent consulter les métadonnées des organisations, gérer les abonnements, suspendre des comptes, et se connecter en tant qu'un utilisateur ("impersonation") pour le support client. Cette dernière action est systématiquement journalisée : qui, quand, quelle organisation, et pourquoi (raison obligatoire). Un super-admin ne peut pas accéder aux données comptables d'une organisation sans passer par l'impersonation, et chaque impersonation laisse une trace dans le journal d'audit.
