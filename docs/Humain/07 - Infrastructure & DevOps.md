# Infrastructure & DevOps

## Stack technique

**Backend** : Python avec le framework **FastAPI** pour l'API. La base de données est **PostgreSQL 18**. Les tâches longues (comme l'extraction IA d'un document importé) sont confiées à **Celery**, avec **Redis** comme file d'attente. Les PDF sont produits par **WeasyPrint** et embarquent le fichier **Factur-X**.

**Frontend** : **React 19** avec **TypeScript**, servi par un petit serveur nginx.

**Authentification** : **Supabase Auth** installé sur notre propre serveur. Connexion uniquement par Google, Microsoft ou Apple : il n'y a aucun mot de passe dans Kerpta.

**Hébergement** : un **VPS OVH** (en France, important pour le RGPD). Tous les services tournent dans des conteneurs **Docker**, décrits dans un seul fichier `docker-compose.yml`. Le nginx du serveur fait le lien entre les adresses (kerpta.fr, api.kerpta.fr, auth.kerpta.fr) et les conteneurs, et gère les certificats HTTPS.

**Licence** : **AGPL-3.0**. Quiconque modifie le code et le propose comme service en ligne doit publier ses modifications.

---

## Les services qui tournent

Sur le serveur, six conteneurs sont en marche : la base de données, Redis, l'authentification, l'API, le worker Celery et le frontend. Un septième, **LiteLLM** (la passerelle vers les modèles d'intelligence artificielle), est décrit dans la configuration mais **n'est pas démarré**. Tant qu'il ne l'est pas, l'extraction automatique des documents importés ne peut pas fonctionner.

Il n'y a pas non plus de planificateur de tâches (Celery Beat) : les tâches prévues à heure fixe ne tournent donc pas.

Quelques réglages de développement sont encore actifs sur le serveur (rechargement automatique du code, réinitialisation à chaque démarrage de l'ancien contenu du site vitrine, sans effet visible depuis que la vitrine a son texte écrit dans l'application). Ils devront être retirés avant la mise en service.

---

## Des versions figées pour éviter les mauvaises surprises

Le 9 décembre 2026, une simple reconstruction a fait passer la base de données de PostgreSQL 18 à PostgreSQL 19 sans qu'on le demande : la nouvelle version a refusé de démarrer sur les données existantes. Aucune donnée n'a été perdue, mais la leçon est retenue : les versions sont désormais **figées**. PostgreSQL est bloqué en 18.7 et Redis en 8.12. Passer à une nouvelle version majeure de PostgreSQL demandera une migration planifiée, jamais une simple reconstruction.

Le même jour, une bibliothèque de Celery (kombu) a été mise à jour toute seule et a empêché le worker de démarrer. Ses versions et celles de ses dépendances sont maintenant figées elles aussi, et on les fera évoluer ensemble.

---

## Les données et leur sauvegarde

Les données de PostgreSQL vivent dans un volume Docker nommé, monté à l'emplacement attendu par les versions récentes de PostgreSQL. Avant l'incident, elles se trouvaient en réalité dans un volume « anonyme » qu'un simple nettoyage Docker aurait pu effacer. Elles ont été recopiées à l'identique dans le bon volume, et l'ancien volume est conservé comme seconde copie tant que la nouvelle organisation n'est pas validée. Il ne faut jamais lancer de nettoyage des volumes Docker sur ce serveur.

**Il n'y a pas encore de sauvegarde automatique.** Une copie complète des données a été faite à la main le 9 décembre 2026 et rangée dans un dossier protégé du serveur. La procédure de sauvegarde (archive du volume, base arrêtée, ou export SQL à chaud) et de restauration (remonter l'ancien volume ou restaurer une archive dans un nouveau volume, puis redémarrer la base en premier) est décrite pas à pas dans la version Agent de ce document.

---

## Comment on déploie

Pendant la phase beta, chaque modification est fusionnée sur la branche `beta`, puis déployée **explicitement** : on se connecte au serveur, on récupère le code et on reconstruit uniquement les services concernés (l'API et le worker pour le backend, le frontend pour l'interface).

Il n'y a plus de déploiement automatique déclenché à chaque envoi de code : ce mécanisme avait démarré tous les services en cascade et provoqué l'incident de la base de données. Il a été retiré.

Attention aux changements de structure de la base (migrations) : le serveur les applique tout seul, dès la récupération du code, avant même la reconstruction (déduit de la lecture du code, pas encore constaté sur le serveur). Une migration ne se déploie donc que sur accord écrit d'Emmanuel, après une sauvegarde vérifiée de la base et des contrôles en lecture seule. Pour revenir en arrière, on défait d'abord la migration avec le nouveau code, puis seulement on remet l'ancien code ; dans l'autre ordre, l'API et le worker ne redémarrent plus. Au 2026-12-15, la migration 0031 (numéros propres à chaque société) est prête mais pas appliquée : la branche `beta` ne doit pas être déployée telle quelle d'ici là.

**Chaque envoi de code est contrôlé automatiquement chez GitHub**, sur `beta` comme sur toute branche de travail (seule `main` est à part). Deux contrôles tournent sans action humaine : l'interface (vérification des types, environ 300 tests, construction complète de la version de production) et le serveur (tests du backend, avec une base de données jetable créée pour l'occasion puis détruite, sans aucun accès aux vraies données). Une partie des tests du backend travaille réellement dans cette base, sur le schéma que produisent les migrations : ils vident la base à chaque test, et refusent donc de tourner sur toute base qui n'est pas explicitement une base de test. Le résultat est rattaché à chaque version du code et se consulte sur GitHub. Rien ne se lance sur l'ordinateur de travail.

**Pas de déploiement sans contrôles verts** : avant de mettre une version sur le serveur de test, l'usine demande à GitHub le résultat des contrôles de cette version exacte. Si un contrôle a échoué, est encore en cours, ou si la version n'a pas été envoyée, le déploiement est refusé. Dans le doute (GitHub injoignable), il est refusé aussi.

Les tests de l'interface tournent encore une fois à la construction sur le serveur : si l'un échoue, la nouvelle version n'est pas construite et l'ancienne reste en ligne. Les tests du backend peuvent toujours être relancés sur le serveur, mais ce n'est plus la référence.

Pour la phase de production, des automatismes GitHub Actions sont écrits (tests stricts sur chaque demande de fusion, construction et déploiement à chaque fusion sur `main`), mais le déploiement ne fonctionne pas encore en l'état : il fait référence à un fichier de configuration et à un utilisateur qui n'existent pas sur le serveur. Il sera réparé avant la mise en service.

---

## Stockage des fichiers

L'objectif reste que **Kerpta ne stocke aucun fichier sur ses serveurs** : chaque organisation branche son propre espace (Google Drive, OneDrive, Dropbox, FTP ou S3) et Kerpta n'en conserve que l'adresse.

Aujourd'hui, la réalité est plus simple : les fichiers (pièces jointes, RIB, documents importés) partent dans **un espace S3 unique de la plateforme**, configuré par l'administrateur. Les connexions propres à chaque organisation peuvent être enregistrées, mais ne sont pas encore utilisées, et seul le S3 est programmé. Les identifiants de ces connexions sont pour l'instant enregistrés sans chiffrement : c'est à corriger avant la mise en service.

---

## Premier démarrage : assistant de configuration

À la première installation, un assistant en trois étapes, servi directement par le serveur, guide l'administrateur : connexion à la base de données (les tables sont créées automatiquement), choix des fournisseurs de connexion (Google, Microsoft, Apple, avec leurs identifiants), puis premier login, qui fait de la personne le super-administrateur de la plateforme (son jeton de connexion est vérifié). Ensuite l'assistant se désactive : toutes ses adresses répondent comme des pages inexistantes, et plus personne ne peut devenir super-administrateur par lui. Le mot de passe de la base n'est jamais affiché par l'assistant : on le saisit soi-même.

N'importe qui peut créer un compte en se connectant avec Google, Microsoft ou Apple, mais on n'accède à une organisation qu'en la créant, en y étant invité ou en voyant sa demande d'adhésion acceptée.

---

## Sécurité

Les échanges sont chiffrés en HTTPS. Chaque requête de l'application filtre les données par organisation : c'est ce qui isole aujourd'hui les sociétés les unes des autres. Des règles d'isolation existent aussi dans la base de données, mais l'application s'y connecte avec un compte qui les contourne : elles n'apportent donc pas encore de seconde protection. Aucun secret n'est dans le code.

Restent à mettre en place avant l'ouverture : les sauvegardes automatiques, le chiffrement des identifiants de stockage, un journal d'audit complet et une configuration de production propre.

---

## Signature électronique

La signature des devis est prévue avec **DocuSeal**, un outil open source qu'on hébergera nous-mêmes (sur `sign.kerpta.fr`). Il n'est pas encore installé : seules les colonnes qui recevront l'état de la signature existent dans la base.

---

## Infrastructure et coûts par phase (objectif)

Au départ (jusqu'à 500 utilisateurs), un seul VPS OVH suffit : c'est la situation actuelle. Ensuite, on séparera l'API et la base de données sur deux serveurs, puis, au-delà de 5 000 utilisateurs, on passera sur Kubernetes chez OVH, avec les mêmes conteneurs, sans réécriture.

---

## OAuth : configuration à faire une seule fois

Pour activer « Se connecter avec Google », il faut créer des identifiants OAuth dans la Google Cloud Console avec l'adresse de retour `https://auth.kerpta.fr/auth/v1/callback`. Même procédure pour Microsoft dans le portail Azure. Apple demande en plus une clé privée générée dans l'espace Apple Developer. Ordre conseillé : Google, puis Microsoft, Apple en option.
