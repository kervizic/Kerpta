# Numérotation des documents propre à chaque société
Statut : livrée (2026-12-15, `beta` à `a6a0778`) ; **migration `0031` NON appliquée au serveur**, mise en ligne en
attente de l'autorisation écrite d'Emmanuel (D8)

## Besoin
Une société qui facture avec Kerpta doit pouvoir émettre sa facture FA-2026-0001, son devis DV-2026-0001
et son contrat CT-2026-0001 même si une autre société de la plateforme a déjà les mêmes numéros.
Aujourd'hui, la base refuse la seconde : toute deuxième société est bloquée à son premier document.

## Constat

Lu dans le dépôt (`beta`, `43af62e`) le 2026-12-15, et sur le serveur de test le 2026-12-14 en lecture
seule (`docs/usine/TABLEAU.md`, « Mise en ligne du 2026-12-14 »). Numéros de ligne de cet état.

### Contraintes d'unicité actuelles

Construites par les migrations du dépôt (celles de la base jetable des contrôles). Les noms sont ceux
que PostgreSQL donne par défaut à une colonne `unique=True` sans nom (`<table>_<colonne>_key`) : déduits,
non lus en base. Sur le serveur, l'existence des règles globales est confirmée, leurs noms n'ont pas été relevés.

| Document | Table, colonne | Règles actuelles | Source |
|---|---|---|---|
| FA, AV | `invoices.number` (nullable depuis 0011) | unique sur `number` seul, toutes sociétés (`invoices_number_key`) ; unique sur `(organization_id, number)` (index `idx_invoice_number`) | 0001 lignes 551 et 1691 à 1696 ; 0011 ligne 27 ; modèle `invoice.py` ligne 43 |
| PF | `invoices.proforma_number` (nullable) | **aucune** | 0011 ligne 29 ; modèle `invoice.py` ligne 44 |
| DV | `quotes.number` (non nul) | unique sur `number` seul (`quotes_number_key`) ; unique sur `(organization_id, number)` (index `idx_quote_number`) | 0001 lignes 485 et 1697 à 1699 ; modèle `quote.py` ligne 27 |
| CT | `contracts.reference` (non nul) | unique sur `reference` seul (`contracts_reference_key`) ; rien par société | 0001 ligne 1510 ; modèle `contract.py` ligne 48 |
| PJ | `attachments.reference` (non nul) | **aucune** | 0012 ligne 36 ; modèle `attachment.py` ligne 35 |
| BC, BL, AT, SA | `execution_documents.number` (non nul) | unique sur `(organization_id, number)` (contrainte sans nom, par défaut `execution_documents_organization_id_number_key`) | 0030 ligne 76 ; modèle `execution.py` lignes 90 et 91 |
| Devis fournisseur | `supplier_quotes.number` (non nul) | unique sur `number` seul (`supplier_quotes_number_key`) | 0001 ligne 807 ; modèle `purchase.py` ligne 32 |
| Commande fournisseur | `supplier_orders.number` (non nul) | unique sur `number` seul (`supplier_orders_number_key`) | 0001 ligne 768 ; modèle `purchase.py` ligne 94 |
| Facture fournisseur | `supplier_invoices.number` (non nul) | unique sur `number` seul (`supplier_invoices_number_key`) | 0001 ligne 913 ; modèle `purchase.py` ligne 153 |

Autres constats :
- **Les proformas** sont dans la table des factures (`invoices`), colonne à part `proforma_number`, attribuée à la
  création de tout brouillon de facture ou d'avoir (`invoices.py` lignes 302 et 827, `document_import.py` ligne 1185).
  Le numéro définitif FA ou AV (`number`) reste vide jusqu'à la validation. Une facture peut donc avoir
  `number` vide (brouillon) et, si elle date d'avant 0011, `proforma_number` vide.
- **Le calcul du prochain numéro est déjà par société** : `generate_number` (`numbering.py` lignes 110 à 121) et
  `_next_number` (`executions.py` lignes 54 à 65) lisent le `MAX` avec `WHERE organization_id = :org_id`, sous le
  verrou de la séquence (société, préfixe, année). Le défaut est uniquement dans les règles de la base.
- **Le numéro contient le préfixe et l'année** (`FA-2026-0001`) : une règle « unique par société et par numéro »
  vaut donc « unique par société, par type et par année ». FA et AV partagent la colonne `number`, leurs
  préfixes les séparent.
- **Documents fournisseurs** : aucun service, aucune route, aucune tâche n'écrit dans ces trois tables (recherche
  `supplier_(invoices|quotes|orders)` hors migrations : seuls les modèles et la spec 02 les citent). La règle du
  projet (`CLAUDE.md` : « Documents fournisseurs : pas de prefixe interne, numerotation du fournisseur conservee »)
  et la spec 02 (« référence du fournisseur ») font de `number` le numéro du fournisseur ; les docstrings des
  modèles (`DRF-YYYY-NNNN`, `BCF-YYYY-NNNN`, `FF-YYYY-NNNN`) disent le contraire, et la spec 02 décrit en plus une
  colonne `supplier_reference` « numéro de facture du fournisseur ». Contradiction signalée (voir « Hors périmètre ») ;
  ce sujet suit la règle du projet.
- Sur le serveur de test (2026-12-14) : une seule société, 3 FA, 0 AV, 6 proformas, 4 brouillons sans numéro FA,
  7 devis, 0 contrat, 0 document d'exécution, aucun doublon ; pièces jointes et documents fournisseurs non comptés.

### Inventaire du critère 5 : ce qui dépend de l'unicité globale

Recherches faites le 2026-12-15 dans `backend/app/` (services, routes, tâches, imports, `numbering.py`) et
`frontend/src/` : motifs `number`, `reference`, `proforma_number` dans les `WHERE`, `ON CONFLICT`,
`IntegrityError`, chemins `{number}` des routes, clés React.

1. **Aucune requête ne cherche un document par son seul numéro.** Les seuls filtres sur un numéro sont la
   recherche des listes (`invoices.py` ligne 230, `quotes.py` lignes 66 et 134, `executions.py` ligne 309), toutes
   précédées de `organization_id = :org_id` (`invoices.py` 206, `quotes.py` 45 et 111, `executions.py` 287), et le
   calcul du prochain numéro (déjà par société, voir plus haut). Les liens entre documents passent par les
   identifiants (`execution_documents.invoice_id`, `source_quote_id`...), jamais par le numéro.
2. **Aucun `ON CONFLICT` ni aucune capture d'erreur d'unicité ne porte sur un numéro** (les `ON CONFLICT` existants
   portent sur des profils de facturation, des unités, des domaines de messagerie, des modèles d'IA, SIRENE).
3. **Aucune route n'a de numéro dans son chemin** ; le frontend ne cherche ni n'indexe un document par son numéro.
4. **Copies PDF et pièces jointes sur le S3 de plateforme : collision de fichiers possible.** Le chemin d'une copie
   est construit à partir du SIREN de la société, du dossier du client et du numéro
   (`storage.py` `build_document_path` lignes 302 à 354, `get_org_siren` ligne 247 qui rend `sans-siren` sans SIREN ;
   `pdf.py` lignes 1132 à 1142 et 1261 à 1271 : `Facture_FA-2026-0001.pdf` ; `attachment.py` ligne 87 et
   `billing.py` ligne 1161 : `PJ-2026-0001-<libellé>.pdf`). `organizations.siren` n'est pas unique (0001 ligne 61) et
   le dossier client vaut `<nom>_<SIREN du client>`. Deux sociétés **sans SIREN, ou de même SIREN**, qui facturent
   **un client de même nom et de même SIREN** écriraient leur `FA-2026-0001` au même endroit : la seconde copie
   écrase la première. Aujourd'hui l'unicité globale l'empêche pour FA, AV et DV ; le risque existe déjà pour PF et PJ.
   Le PDF montré à l'utilisateur est régénéré à chaque demande (routes `invoices.py` 153 à 198, `quotes.py` 194 à 243) ;
   `pdf_url` n'est lu par aucun écran. La perte porte donc sur la copie de sauvegarde, pas sur l'affichage.
   **Non corrigé dans ce sujet, porté au tableau** (décision D9, question 1).
5. `services/numbering.py` : l'entrée `purchase_order` vise une table supprimée (`client_purchase_orders`, 0017) et
   `delivery_note` une table jamais créée ; sans appelant (déjà au tableau). Non concernées par ce sujet.

### Application automatique des migrations (vérifié dans le dépôt)

- `backend/entrypoint.sh` lignes 6 et 9 : `set -e` puis `alembic upgrade head` au démarrage de tout conteneur
  construit depuis `backend/Dockerfile` (ligne 44, `ENTRYPOINT`), donc `api` **et** `worker`
  (`docker-compose.yml` lignes 89 à 160). Si la migration échoue, le conteneur s'arrête avant de servir ;
  `restart: unless-stopped` (lignes 95 et 144) le relance en boucle : **api et worker hors service**.
- `backend/app/main.py` lignes 145 à 162 (`lifespan`) : relance `alembic upgrade head` à chaque démarrage de
  l'application, délai de 60 s ; un échec n'est qu'un avertissement dans le journal, l'application continue
  sur l'ancien schéma.
- `docker-compose.yml` ligne 127 : `./backend` monté dans `/app` ; ligne 135 : `uvicorn ... --reload`. Un `git pull`
  qui apporte un fichier Python de `backend/` (la migration en est un) recharge uvicorn, qui relance `lifespan`,
  donc **la migration est appliquée par le seul `git pull`** (déduit du code, non essayé), avant toute
  reconstruction, même si l'exploitant ne pensait déployer que le frontend. Le `worker` (Celery, sans rechargement) ne l'applique qu'à son redémarrage.
- Alembic passe toutes les migrations dans une seule transaction (`migrations/env.py` lignes 42 à 49) et
  PostgreSQL annule aussi les changements de structure : une migration qui échoue ne laisse rien.

## Comportement attendu

Rien ne change à l'écran ni dans le format des numéros.

1. Une société crée ses documents comme aujourd'hui : chaque séquence (société, préfixe, année) commence à `0001`
   et avance de un, indépendamment de ce que font les autres sociétés.
2. Deux sociétés peuvent avoir le même numéro (FA, AV, PF, DV, CT, PJ, BC, BL, AT, SA) sans erreur.
3. Dans une même société, la base refuse un deuxième document de même numéro dans la même colonne, proformas
   et pièces jointes compris. Ce refus est un filet de sécurité : le calcul sous verrou ne produit pas de doublon,
   l'utilisateur ne doit pas le rencontrer.
4. Documents fournisseurs : dans une société, deux fournisseurs différents peuvent avoir le même numéro ; un même
   fournisseur ne peut pas avoir deux fois le même numéro dans le même type de document (protection contre la
   double saisie) ; deux sociétés peuvent saisir le même numéro du même fournisseur.
5. Les brouillons sans numéro (facture sans FA, document sans PF) restent possibles en nombre quelconque.

## Décisions prises pour vous

- **D1. Règle cible : unique par société et par numéro**, sur chaque colonne de numéro interne :
  `invoices(organization_id, number)`, `invoices(organization_id, proforma_number)`, `quotes(organization_id, number)`,
  `contracts(organization_id, reference)`, `attachments(organization_id, reference)`,
  `execution_documents(organization_id, number)`. Le numéro contenant le préfixe et l'année, inutile d'ajouter le
  type ou l'année à la règle. Raison : la plus petite règle qui dit exactement le besoin.
- **D2. Les règles globales sont retirées** sur `invoices.number`, `quotes.number`, `contracts.reference` et les
  trois `number` des documents fournisseurs, et **la montée garantit qu'à sa fin chacune des neuf règles de D1 et
  D4 existe**, y compris sur `invoices.number`, `quotes.number` et `execution_documents.number`, déjà protégées
  dans les migrations du dépôt mais dont la présence sur le serveur n'a pas été relevée. Pour chaque règle :
  - une règle existante est reconnue **par sa forme**, lue dans le catalogue (`pg_index`) : unique, hors clé
    primaire, valide, non partielle, sans expression, sans `NULLS NOT DISTINCT`, colonnes clés = exactement les
    colonnes de la règle (ordre indifférent). Elle est gardée telle quelle, contrainte ou index, **quel que soit son
    nom**, sans renommage (cas de `idx_invoice_number`, `idx_quote_number` et de la contrainte
    d'`execution_documents` sur la base jetable) ;
  - sinon la règle est créée sous le nom prévu par le plan, et l'index créé est **marqué par un commentaire
    d'index** ;
  - si le nom prévu est déjà pris par un objet qui n'a pas cette forme, la montée refuse (message comme en D6,
    nommant l'objet en cause) au lieu de choisir un autre nom ou de retirer cet objet ;
  - **contrôle de fin** : avant de valider, la montée relit le catalogue ; si l'une des neuf règles manque, elle
    échoue et ne laisse rien (base restée en `0030`).
  Aucune règle globale n'est donc retirée sans que sa remplaçante par société soit présente dans la même
  transaction. Décidé le 2026-12-15 par le chef d'orchestre (choix prudent), d'après le plan.
- **D3. Proformas et pièces jointes reçoivent la règle par société.** Ils sont numérotés par la même fonction que
  les autres ; un doublon y serait aujourd'hui enregistré sans erreur.
- **D4. Documents fournisseurs : unique par société, par fournisseur et par numéro**
  (`organization_id, supplier_id, number`), pour chacune des trois tables. Raison : le numéro est celui du
  fournisseur (règle du projet) ; deux fournisseurs différents ont couramment le même numéro (`F-0001`), une
  règle par société seule bloquerait la saisie ; mais un même fournisseur n'émet jamais deux fois le même numéro,
  et refuser cette seconde saisie évite de compter deux fois la même facture (et sa TVA). Aucun code n'écrit encore
  dans ces tables : la règle ne peut rien casser aujourd'hui.
- **D5. Numéros vides** : plusieurs lignes sans numéro restent permises (comportement par défaut de PostgreSQL ;
  l'option `NULLS NOT DISTINCT` est exclue).
- **D6. Une seule migration Alembic** qui suit `0030`, réversible, sans aucune écriture de données :
  - vérification préalable, avant tout changement, des doublons qui empêcheraient l'une des neuf règles de D1 et D4
    (y compris celles qui existent déjà, pour couvrir une base où elles manqueraient) ; s'il y en a,
    elle s'arrête avec un message en français qui dit, pour chaque table et colonne, combien de numéros sont en
    double, en donne au moins un exemple (identifiant de société et numéro, jamais de nom de client) et la requête à
    lancer pour les lister, et précise que rien n'a été modifié ;
  - retrait des règles globales **d'après leur définition** (règle d'unicité, contrainte ou index, portant sur cette
    seule colonne), pas d'après un nom supposé : les noms du serveur n'ont pas été relevés ;
  - le retour arrière retire **seulement les index qui portent la marque de création de la montée** (D2), quel que
    soit leur nom actuel, puis remet les règles globales : une règle par société qui existait avant la montée
    reste, une règle que la montée a créée parce qu'elle manquait part, et la base revient aux règles d'avant ; il
    s'arrête de la même façon, sans rien changer, si un même numéro apparaît plusieurs fois dans l'une des six
    colonnes à unique globale, toutes sociétés et tous fournisseurs confondus (deux sociétés, ou pour les documents
    fournisseurs deux fournisseurs d'une même société) : la règle globale ne peut plus être remise ; voir
    « Déploiement », retour arrière.
- **D7. Code de numérotation inchangé** (`numbering.py`, `executions._next_number`) : il est déjà par société.
  Les modèles SQLAlchemy sont alignés sur la base (plus d'`unique=True` global sur ces colonnes, nouvelles règles
  déclarées), pour que la description du schéma dans le code reste vraie.
- **D8. Migration prête, non appliquée au serveur.** Sa mise en ligne attend une autorisation écrite d'Emmanuel et
  suit la procédure de « Déploiement ». Tant qu'elle n'est pas autorisée, un déploiement de `beta` qui contiendrait
  la migration est interdit ; la remise globale (sujet B, non déployée) peut être déployée seule en déployant le
  commit `43af62e` (ou le dernier commit d'avant la migration), pas par `git pull` de `beta`.
- **D9. Copies PDF sur le S3 (inventaire, point 4) : portées au tableau, pas corrigées ici.** Les corriger change
  l'emplacement des fichiers de toutes les sociétés (choix de rangement, sujet à part). Le risque suppose une
  deuxième société sans SIREN ou de même SIREN ; il n'existe pas tant que le serveur n'a qu'une société.
- **D10. Test rouge d'abord, par le comportement.** Le test du critère 1 passe par les fonctions ou routes qui
  existent déjà (création et validation de facture, création de devis, création de contrat), sans fonction nouvelle,
  et il est commité seul (tests uniquement). Les tests de la règle du critère 2 peuvent l'accompagner (rouges pour PF,
  PJ, CT et fournisseurs). Les tests de la migration (critères 3 et 4) arrivent avec la migration : avant elle, ils
  échoueraient faute de révision, ce qui ne prouverait rien.

## Critères d'acceptation

**1. Reproduction (test rouge puis vert)**
- [x] CA1.1. Sur la base jetable des contrôles, un test crée deux sociétés A et B ; chacune crée et **valide** sa
  première facture de l'année, crée son premier devis et son premier contrat de l'année, par les fonctions ou routes
  existantes. Attendu après correction : les six documents sont enregistrés sans erreur ; A et B ont chacune
  `FA-AAAA-0001`, `DV-AAAA-0001`, `CT-AAAA-0001` (AAAA = année du jour) ; chaque document relu en base appartient à
  sa société.
- [x] CA1.2. Ce test échoue sur le commit de tests seuls (exécution des contrôles GitHub citée par son numéro), et
  l'échec est le refus d'unicité de la base pour la société B (pas une erreur d'import, de fixture ou de
  préparation) ; il passe sur le commit de la migration, sans modification entre les deux
  (`git diff <rouge> <final> -- <fichier du test>` vide). Les deux exécutions sont citées dans la note de livraison.

**2. Règle par société, proformas compris**
- [x] CA2.1. Pour chaque colonne `invoices.number` (un FA et un AV), `invoices.proforma_number`, `quotes.number`,
  `contracts.reference`, `attachments.reference`, `execution_documents.number` : écrire en base deux documents de
  même numéro dans **la même société** est refusé par la base (erreur d'unicité PostgreSQL), test par colonne.
- [x] CA2.2. Pour les mêmes colonnes, le même numéro dans **deux sociétés** est accepté (test).
- [x] CA2.3. Dans une même société, deux factures sans `number` sont acceptées, et deux factures sans
  `proforma_number` aussi (test).
- [x] CA2.4. Documents fournisseurs, pour chacune des trois tables : même numéro, même société, deux fournisseurs :
  accepté ; même numéro, même société, même fournisseur : refusé ; même numéro, même fournisseur, deux sociétés :
  accepté (test).
- [x] CA2.5. Après la migration, le catalogue de PostgreSQL ne montre plus aucune règle d'unicité (contrainte ou
  index) portant sur la seule colonne `number` de `invoices`, `quotes`, `supplier_quotes`, `supplier_orders`,
  `supplier_invoices`, ni sur la seule colonne `reference` de `contracts`, et montre chacune des neuf règles de D1 et
  D4 **une seule fois** (la montée n'a pas doublé `idx_invoice_number`, `idx_quote_number` ni la contrainte
  d'`execution_documents`) (test qui lit `pg_index` ou `pg_constraint`).
- [x] CA2.7. Marque de création : sur la base jetable montée normalement, les six index créés par la montée
  (`invoices.proforma_number`, `contracts.reference`, `attachments.reference`, trois tables fournisseurs) portent le
  commentaire de marque, et `idx_invoice_number`, `idx_quote_number` et l'index de la contrainte
  d'`execution_documents` n'en portent aucun (test).
- [x] CA2.6. Pas de régression de la numérotation : la société B reçoit `FA-AAAA-0001` alors que A en est à
  `FA-AAAA-0003` ; le `PF` et le `DV` suivants de A restent `MAX + 1` de A (test).

**3. Migration réversible, sans toucher aux données**
- [x] CA3.1. Une migration Alembic `0031` (`down_revision = "0030"`) a un `upgrade` et un `downgrade`.
- [x] CA3.2. Dans les contrôles GitHub, sur la base jetable : montée, descente à `0030`, remontée. Après la
  descente, les règles d'unicité des tables concernées sont celles d'avant la montée (comparées par table et
  colonnes) ; après la remontée, celles de CA2.5. À la fin du test, la base jetable est revenue à la tête, schéma
  complet, pour les tests suivants.
- [x] CA3.3. Aucune donnée modifiée ni supprimée : le contenu des tables concernées (nombre de lignes et empreinte de
  toutes les colonnes, ligne par ligne, triées par `id`) est identique avant la montée, après la montée et après la
  descente (test). Le fichier de migration ne contient ni `INSERT`, ni `UPDATE`, ni `DELETE`, ni `TRUNCATE` (lecture).
- [x] CA3.4. Base en `0030` avec un doublon dans une société, un cas par colonne nouvellement protégée :
  `invoices.proforma_number` et `attachments.reference` (doublon posé directement, aucune règle ne l'empêche en
  `0030`) ; `contracts.reference` : en `0030` la règle globale rend ce doublon impossible à créer, le test retire donc
  d'abord cette règle globale (trouvée par sa forme, pas par un nom supposé), pose le doublon, et l'état de référence
  est celui d'après ce retrait. La montée échoue ; le message est en français, nomme la table, la colonne, le nombre
  de numéros en double, au moins un exemple (identifiant de société et numéro), la requête qui les liste, et dit que
  rien n'a été modifié ; après l'échec, `alembic_version` vaut toujours `0030`, les règles d'unicité (comparées par
  table et colonnes) et les données sont identiques à l'état de référence (test). Les trois tables fournisseurs sont
  dans le même cas que `contracts` (doublon impossible en `0030` sans retirer d'abord la règle globale) : le refus y
  est assuré par le même contrôle, sans test demandé.
- [x] CA3.5. Base en `0031` où deux sociétés ont le même `FA-AAAA-0001` : la descente échoue avec un message en
  français qui explique pourquoi (numéro partagé, règle globale impossible) et dit que rien n'a été modifié ; la base
  reste en `0031`, inchangée (test).
- [x] CA3.6. La montée retire la règle globale quel que soit son nom : test où le nom de la contrainte globale de
  `invoices.number` est changé avant la montée (par exemple `ALTER TABLE invoices RENAME CONSTRAINT`), et un test où
  elle est remplacée par un simple index unique sans contrainte sur `invoices (number)` : montée réussie, CA2.5
  vérifié.
- [x] CA3.8. Règle par société absente avant la montée, recréée : base en `0030` dont on retire
  `idx_invoice_number` (règles relevées après ce retrait : R1 ; empreinte E). La montée réussit ; `invoices` a
  exactement une règle unique sur `(organization_id, number)`, nommée `idx_invoice_number` et portant la marque de
  création ; deux factures de même `number` dans une même société sont refusées (erreur d'unicité PostgreSQL). La
  descente ramène les règles à R1 (l'index créé par la montée est retiré) ; la remontée redonne CA2.5. Empreinte E à
  chaque étape. Même essai pour `quotes.number` (retrait de `idx_quote_number`) et pour
  `execution_documents.number` (retrait de sa contrainte) (test).
- [x] CA3.9. Règle par société équivalente sous un autre nom, gardée : base en `0030` où `idx_quote_number` est
  renommé et où `idx_invoice_number` est remplacé par un index unique sur `(number, organization_id)` sous un autre
  nom. La montée réussit ; chacune de ces tables a une seule règle par société (celle d'avant, sous son nom), aucun
  index au nom prévu n'est créé, aucune marque n'est posée sur elles ; après la descente, elles sont toujours là (test).
- [x] CA3.10. Nom prévu occupé par une règle d'une autre forme : base en `0030` où `idx_invoice_number` est remplacé
  par un index unique **partiel** de même nom sur `(organization_id, number)`. La montée échoue avec un message en
  français qui nomme `idx_invoice_number` et dit que rien n'a été modifié ; `alembic_version` vaut `0030`, règles et
  données inchangées (test).
- [x] CA3.11. Contrôle de fin : la montée relit le catalogue après ses changements et échoue, sans rien laisser, si
  l'une des neuf règles de D1 et D4 manque (lecture du fichier de migration ; le cas n'est pas reproductible par un
  test sans modifier la migration).
- [x] CA3.7. Les modèles SQLAlchemy (`invoice.py`, `quote.py`, `contract.py`, `attachment.py`, `purchase.py`) ne
  déclarent plus d'unicité globale sur ces colonnes et déclarent les règles de D1 et D4 (lecture).

**4. Essai sur une base peuplée comme le serveur**
- [x] CA4.1. Base en `0030` peuplée comme le serveur de test : une société, 3 factures validées (FA), 4 brouillons
  sans FA, 6 proformas, 7 devis, plus un contrat et une pièce jointe. Montée réussie, données identiques (CA3.3), puis
  la société continue sa numérotation : facture suivante `FA-AAAA-0004`, proforma suivant `PF-AAAA-0007`, devis
  suivant `DV-AAAA-0008` (test, exécuté chez GitHub).
- [x] CA4.2. Même essai avec deux sociétés en `0030` : B a ses propres documents, dont un proforma de même numéro
  qu'un proforma de A (possible avant la migration) ; montée réussie ; B valide ensuite une facture qui reçoit le même
  numéro FA qu'une facture de A, acceptée (test, exécuté chez GitHub).

**5. Rien d'autre ne dépend de l'unicité globale**
- [x] CA5.1. L'inventaire de cette spec est revérifié à la clôture sur le diff final : aucune requête de
  `backend/app/` ne cherche une facture, un avoir, un proforma, un devis, un contrat, une pièce jointe, un document
  d'exécution ou fournisseur par son numéro sans filtre de société (recherches citées dans la note de livraison).
- [x] CA5.2. Le point 4 de l'inventaire (copies sur le S3) et les autres relevés hors périmètre sont au tableau.

**6. Contrôles, specs, tableau**
- [x] CA6.1. Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta`,
  `python3 scripts/ci_status.py` accepté (`usine.py verif`).
- [x] CA6.2. Specs de référence à jour à la clôture (liste plus bas). Le tableau porte la ligne
  « migration prête, NON appliquée au serveur », avec la procédure de « Déploiement ».
- [x] CA6.3. Aucun fichier de `.github/workflows/` modifié, rien sur `main`, aucun accès au serveur pendant le sujet.
  (Déclaré par les notes de livraison et les revues ; `.github/` inchangé entre `43af62e` et `8f5c6c4` revérifié par
  le relecteur à la revue de la clôture ; non revérifié par l'analyste, sans accès à `git log`.)

### Preuves (clôture du 2026-12-15)

- CA1.1, CA1.2 : `backend/tests/test_numbering_per_organization.py`, commit seul `b65a0a3`, exécution 49577456187
  rouge (1 échec, 472 passés : refus `invoices_number_key`, `quotes_number_key`, `contracts_reference_key` pour B),
  vert sans modification sur `27239e6`, exécution 49579817120 (`git diff` vide constaté en revue, non relancé par
  l'analyste).
- CA2.1 à CA2.7, CA3.1, CA3.7 : `backend/tests/test_unique_numbers.py` (29 cas, exécution 49579817120).
- CA3.2 à CA3.6, CA3.8 à CA3.10 : `backend/tests/test_migration_0031.py` (14 cas, exécution 49584359131 sur
  `d802193`) ; CA3.3 (lecture) et CA3.11 (étape 4 de `upgrade`) lus dans le fichier de migration.
- CA4.1, CA4.2 : `backend/tests/test_migration_0031_populated.py` (2 cas, exécution 49585935692 sur `a6a0778`).
- CA5.1 : revérifié par l'analyste sur `a6a0778` dans `backend/app/` : seuls filtres sur un numéro, la recherche des
  listes (`invoices.py` 230, `quotes.py` 66 et 134, `executions.py` 309, toutes après `organization_id = :org_id`) et
  le calcul du prochain numéro (`executions.py` 62, par société) ; les autres `number = :number` sont des `SET`
  (`invoices.py` 714, 757, 771) ; aucun `ON CONFLICT` ni `IntegrityError` sur un numéro (seul `IntegrityError` :
  `organizations/service.py`, SIRET). Inventaire inchangé.
- CA6.1 : exécution 49585935692 verte, `usine.py verif` réussie sur `a6a0778` (d'après l'orchestrateur).
- CA6.2 : specs et tableau mis à jour à la clôture (journal).

## Déploiement (pour l'exploitant, plus tard, sur autorisation écrite d'Emmanuel)

Pas dans ce sujet : la migration n'est **pas** appliquée au serveur. Quand Emmanuel l'autorisera :

1. **Avant tout `git pull`**, sauvegarde de la base, hors du dépôt, puis contrôle que le fichier n'est pas vide :
   `docker exec kerpta-postgres pg_dump -U postgres -Fc kerpta > ~/kerpta-avant-0031-AAAAMMJJ.dump`
   et `docker exec -i kerpta-postgres pg_restore -l < ~/kerpta-avant-0031-AAAAMMJJ.dump | head`.
2. Lecture seule (transaction `READ ONLY`, aucun nom affiché) : état `SELECT version_num FROM alembic_version;`
   (attendu `0030`) ; noms des règles d'unicité actuelles (requête Q1 de `docs/usine/numerotation-verrou/spec.md`,
   étendue à `supplier_quotes`, `supplier_orders`, `supplier_invoices`) ; doublons qui feraient échouer la montée
   (attendu : aucune ligne) :
   ```sql
   SELECT 'invoices.proforma_number' AS colonne, organization_id::text, proforma_number AS numero, COUNT(*)
     FROM invoices WHERE proforma_number IS NOT NULL GROUP BY 2, 3 HAVING COUNT(*) > 1
   UNION ALL SELECT 'contracts.reference', organization_id::text, reference, COUNT(*)
     FROM contracts GROUP BY 2, 3 HAVING COUNT(*) > 1
   UNION ALL SELECT 'attachments.reference', organization_id::text, reference, COUNT(*)
     FROM attachments GROUP BY 2, 3 HAVING COUNT(*) > 1
   UNION ALL SELECT 'supplier_quotes.number', organization_id::text, supplier_id::text || ' ' || number, COUNT(*)
     FROM supplier_quotes GROUP BY 2, 3 HAVING COUNT(*) > 1
   UNION ALL SELECT 'supplier_orders.number', organization_id::text, supplier_id::text || ' ' || number, COUNT(*)
     FROM supplier_orders GROUP BY 2, 3 HAVING COUNT(*) > 1
   UNION ALL SELECT 'supplier_invoices.number', organization_id::text, supplier_id::text || ' ' || number, COUNT(*)
     FROM supplier_invoices GROUP BY 2, 3 HAVING COUNT(*) > 1;
   ```
   Une ligne rendue : ne pas déployer, revenir à l'analyste (le `git pull` appliquerait une migration qui échoue, et
   le prochain redémarrage d'`api` ou de `worker` les laisserait hors service, voir « Constat »).
3. Le `git pull` **applique la migration** (rechargement d'uvicorn ; déduit du code, non essayé). Vérifier aussitôt : `alembic_version` = `0031`,
   journal de l'api sans « Alembic a retourné une erreur », règles d'unicité de CA2.5. Puis reconstruire les services
   modifiés comme d'habitude ; leur `entrypoint.sh` ne fera plus rien (base déjà en tête).
4. **Retour arrière**, dans cet ordre (l'inverse casse l'api) :
   1. avec le code qui contient encore `0031` : `docker exec kerpta-api alembic downgrade 0030` ;
   2. puis seulement, revenir au commit précédent et reconstruire
      (`git reset --hard <SHA d'avant>` puis `docker compose up -d --build api worker frontend`).
   Si le code est ramené avant la descente, la base reste en `0031`, révision que l'ancien code ne connaît pas :
   au prochain redémarrage, `entrypoint.sh` échoue et `api` et `worker` ne démarrent plus.
   Si la descente refuse (un même numéro apparaît plusieurs fois dans l'une des six colonnes : deux sociétés, ou pour
   les documents fournisseurs deux fournisseurs d'une même société ; CA3.5) : ne rien forcer, Emmanuel décide ; la
   restauration de la sauvegarde perdrait tout ce qui a été écrit depuis.

## Hors périmètre

Au tableau, pas dans ce sujet :
- **Copies PDF et PJ sur le S3** : collision de chemins entre deux sociétés sans SIREN ou de même SIREN (inventaire,
  point 4 ; D9, question 1).
- **Application automatique des migrations** au démarrage (`entrypoint.sh` avec `set -e`, `lifespan`, `--reload` sur
  le code monté) : une migration en échec met `api` et `worker` en boucle de redémarrage ; un `git pull` applique les
  migrations sans étape explicite ; `api` et `worker` lancent chacun `alembic upgrade head` à leur démarrage, en même
  temps lors d'un `docker compose up` des deux. Changer cela touche le déploiement : sujet à part.
- **Documents fournisseurs** : sens de `number` contradictoire entre la règle du projet, la spec 02
  (`number` « référence du fournisseur » et `supplier_reference` « numéro de facture du fournisseur ») et les
  docstrings des modèles (`DRF-`, `BCF-`, `FF-`) ; à trancher quand le module Achats sera construit.
- Spec 02 : décrit encore `client_purchase_orders` (supprimée par 0017) et `situations` (supprimée par 0030) ;
  spec 18 : nomme `ix_exec_docs_org_number` une règle sans nom en base. Retards de documentation, corrigés à la
  clôture seulement pour ce qui touche l'unicité des numéros.
- Limites connues de la numérotation, inchangées (au tableau) : au-delà de `9999`, année de l'horloge du serveur,
  numéros libérés par suppression, entrées mortes de `_DOC_CONFIG`.
- Aucune renumérotation, aucune correction de données, aucun changement d'écran ni d'API.

## Contrats touchés

- **Schéma de base** : règles d'unicité de `invoices`, `quotes`, `contracts`, `attachments`, `supplier_quotes`,
  `supplier_orders`, `supplier_invoices` (D1, D2, D4), et d'`execution_documents` seulement si sa règle par société
  manquait (D2) ; commentaire de marque sur les index créés par `0031`, lu par sa descente ; nouvelle révision
  Alembic `0031`, tête des migrations.
- **Comportement** : une deuxième société peut émettre des numéros déjà pris ailleurs ; une société ne peut plus
  enregistrer deux fois le même PF, CT ou PJ.
- Aucun changement d'API, de format de numéro, de PDF ni de Factur-X.

## Zones critiques concernées

- « Numérotation légale » (`services/numbering.py`) : non modifié a priori (D7) ; si le plan y touche, test dans
  le même commit.
- Migrations (`backend/migrations/`) : hors barrière automatique, « à relire de près » (fiche, section 5).
- « Isolation » : la règle par société ne doit jamais permettre de lire ou d'écrire le document d'une autre société
  (aucune requête nouvelle sans `organization_id`).

## Specs de référence concernées

À mettre à jour à la clôture (mode 3) :
- `docs/Agent/02 - Base de Données.md` : lignes de `quotes.number` (294), `invoices.number` et `proforma_number`
  (350, 351), `contracts.reference` (785), `supplier_quotes`, `supplier_orders`, `supplier_invoices` (437, 471, 505) ;
  section « Numérotation : unicité et verrou » (tableau des contraintes, paragraphe sur les uniques globales, mention
  « base du serveur non lue ») ; table `attachments` si elle y est décrite.
- `docs/Agent/01 - Vision & Modules.md`, « Numérotation des documents » (ligne 194) : chaque société a ses propres
  séquences ; le même numéro peut exister dans deux sociétés.
- `docs/Agent/18 - Documents d'Execution.md` (lignes 37 et 62) : `number` unique par société, nom réel de la règle.
- `docs/Agent/07 - Infrastructure & DevOps.md` (ligne 58) : tête `0031`, application par `lifespan` et par le
  rechargement d'uvicorn, et procédure de déploiement d'une migration.
- `docs/Agent/00 - Contexte Implémenté.md` si la tête des migrations y figure ; fiche (section 8, chantier 2 :
  « contraintes d'unicité ») ; `docs/usine/TABLEAU.md` (carte « Numérotation : contraintes d'unicité en base »
  remplacée, « migration prête, NON appliquée au serveur »).

## Questions

- Bloquantes : aucune. Le principe de la modification de la base est accepté par Emmanuel (2026-12-13) ; sa mise en
  ligne lui sera demandée à part.
- Non bloquantes, pour Emmanuel (réponse par défaut appliquée) :
  1. **Copies de sauvegarde des PDF.** Si deux sociétés n'ont pas de SIREN (ou ont le même) et facturent le même
     client, par exemple « Mairie de Brest », leurs deux factures « FA-2026-0001 » seraient rangées sous le même nom
     dans le même dossier de sauvegarde, et la seconde effacerait la copie de la première (le PDF affiché dans Kerpta,
     lui, reste juste). **Réponse par défaut** : on ne le corrige pas dans ce sujet, c'est noté au tableau comme
     sujet suivant, à faire avant d'accueillir une deuxième société sans SIREN ou de même SIREN.
  2. **Factures de fournisseurs.** Un même fournisseur peut-il vous envoyer deux factures portant exactement le même
     numéro, par exemple « 0001 » en 2026 puis encore « 0001 » en 2027 ? **Réponse par défaut** : non ; Kerpta
     refusera la seconde saisie du même numéro pour le même fournisseur, ce qui évite de compter deux fois la même
     facture. Deux fournisseurs différents peuvent avoir le même numéro.
  3. **Retour en arrière limité.** Une fois la modification en ligne, dès qu'un même numéro existera deux fois (deux
     sociétés avec chacune leur « FA-2026-0001 », ou deux fournisseurs d'une même société qui lui ont chacun envoyé
     une facture « F-0001 »), on ne pourra plus revenir à l'ancienne règle (elle l'interdit) sans restaurer la
     sauvegarde et perdre ce qui a été saisi depuis. **Réponse par défaut** : accepté ; le retour arrière reste
     possible tant qu'aucun numéro n'apparaît deux fois, ce qui est le cas aujourd'hui (une seule société, et aucun
     écran ne permet encore de saisir un document fournisseur).

## Écarts entre prévu et livré

Constatés à la clôture sur les fichiers de `a6a0778` (diff complet non lu par `git`, l'analyste n'y a pas accès :
fichiers livrés lus en entier). Aucun ne change un critère.

1. **CA4.1, bon de commande ajouté au peuplement** : la base peuplée contient aussi un `BC-AAAA-0001` posé par SQL
   (`test_migration_0031_populated.py`), non demandé par CA4.1 ni par le plan. Il ajoute `execution_documents` à
   l'empreinte comparée ; aucun critère n'en dépend. Gardé.
2. **Démontage de `migration_sandbox` différent du plan.** Prévu : retour en arrière, vidage, `upgrade head`, et si
   échec reconstruction complète **puis échec signalé**. Livré (`numbering_support.py`) : la fixture relève au début
   l'état du schéma (version Alembic et chaque index unique des huit tables, avec son nom et son commentaire) ;
   au démontage, vidage, puis `upgrade head` si l'état diffère, puis reconstruction complète (`build_schema`) s'il
   diffère encore, puis assertion que l'état est celui du début. Plus strict sur le critère (noms et marques
   comparés, pas seulement le succès d'`upgrade head`) ; **moins strict sur le signal** : un essai qui laisse la base
   abîmée, réparée par la reconstruction, passe sans échec (seul un échec de la reconstruction est signalé). Le test
   témoin final de `test_migration_0031.py` reste en place.
3. **Noms et formes des aides de test** : `numbering_support.py` contient, en plus du plan, `unique_indexes` (règles
   avec nom et commentaire), `rules_at_0030` (règles attendues après descente, déduites de la tête selon D2 : c'est la
   référence indépendante demandée par la revue de `5face2c`), `insert_document`, `insert_supplier_doc`,
   `migration_module` (lit `CREATED_MARK` dans la migration), `DOCUMENT_SQL`, et ses propres listes `GLOBAL_RULES`,
   `KEPT_RULES`, `CREATED_RULES`, `PER_ORG_RULES` (réécrites, non importées de la migration) ; `Sandbox.migrate`
   (Alembic qui doit réussir) s'ajoute à `Sandbox.alembic`. `conftest.py` expose en plus `truncate_tables` (corps du
   vidage de la fixture `db`, extrait pour la fixture). Dans la migration, `_created_by_0031` rend les seuls noms
   d'index (le plan prévoyait des couples table, index) et une aide `_shared_listing_sql` sert à la descente.
4. **Textes de la migration** : marque `kerpta-0031 index cree par la migration 0031, retire par sa descente` (sans le
   deux-points du plan) ; en-tête du refus de montée « Migration 0031 refusée : la règle d'unicité par société ne peut
   pas être posée. » (le plan citait les numéros en double) ; « 1 numéros en double » au singulier comme au pluriel.
   Les critères ne fixent pas ces textes.
5. **Descente refusée au-delà de « deux sociétés »** : D6 parlait d'un numéro partagé par deux sociétés.
   `_shared_listing_sql` regroupe par la seule colonne, toutes sociétés et tous fournisseurs confondus : la descente
   refuse dès qu'un même numéro apparaît deux fois dans l'une des six colonnes à unique globale, y compris **dans une
   seule société entre deux fournisseurs** (`supplier_*.number`, permis par `0031`). C'est la conséquence exacte de
   « l'ancienne règle ne peut pas être remise » ; D6, le retour arrière de « Déploiement », la question 3, les specs
   02 et 07 et le tableau ont été élargis en conséquence (correction après revue de `8f5c6c4`). CA3.5 ne teste que
   le cas de deux sociétés ; le cas des fournisseurs n'est pas testé.
6. **CA3.8** : les règles R1 sont comparées à une référence déduite (`rules_at_0030` moins la règle retirée), en plus
   de leur relevé ; plus strict que demandé.

Comportements trouvés dans le code et décrits par aucune spec : aucun.

## Journal
- 2026-12-15 : correction de la clôture après refus du relecteur sur `8f5c6c4` (analyste, mode 3) : refus de la
  descente décrit tel que le code le fait (numéro présent plusieurs fois dans une colonne, toutes sociétés et tous
  fournisseurs confondus, vérifié dans `_shared_listing_sql`) dans D6, « Déploiement » point 4, question 3, écart 5,
  specs 02 et 07, tableau ; « déduit du code, non essayé » ajouté là où le `git pull` est dit appliquer la migration
  (Constat, Déploiement point 3, spec 07, `CLAUDE.md`, fiche) ; spec 02 : seuls les noms des règles du serveur n'ont
  pas été relevés ; CA6.3 : revérification du relecteur notée. Aucun critère d'acceptation changé.
- 2026-12-15 : clôture (analyste, mode 3) sur `a6a0778` : critères cochés avec leurs preuves, écarts relevés,
  statut « livrée », migration non appliquée au serveur. Specs de référence mises à jour : `docs/Agent/` 00, 01, 02,
  07 (« Services Docker Compose », nouvelle section « Déploiement d'une migration »), 18 ; `docs/Humain/` 02 et 07 ;
  `CLAUDE.md` (une ligne : le `git pull` applique les migrations) ; fiche sections 4, 6, 7, 8 ; tableau (carte en
  « Fait » avec avertissement, procédure et retour arrière ; autorisation et Q1 à Q3 en « En attente du
  propriétaire » ; relevés en « À faire » ; carte « Numérotation : contraintes d'unicité en base » retirée, réglée).
  Ajout à la procédure de retour arrière (spec 07, tableau) : ne pas redémarrer `api` ni `worker` entre la descente
  et le retour du code (déduction de l'analyste, non essayée).
- 2026-12-15 : création (analyste, mode 1), d'après la demande d'Emmanuel du 2026-12-13 transmise le 2026-12-15
  (avancer sans validation préalable de la spec ; principe de la modification de la base accepté, mise en ligne à
  redemander). Inventaire lu dans le dépôt à `43af62e` ; base du serveur non relue.
- 2026-12-15 : correction après le plan (analyste, mode 2), décidée par le chef d'orchestre (choix prudent) :
  D2 révisée (la montée garantit les neuf règles par société, règle existante reconnue par sa forme et gardée quel
  que soit son nom, sinon créée et marquée par un commentaire d'index, contrôle de fin) ; D6 (contrôle des doublons
  sur les neuf règles, descente limitée aux index marqués) ; CA2.5 précisé (chaque règle une seule fois), CA3.4
  reformulé (doublon de `contracts.reference` posé après retrait de la règle globale, remarque de l'architecte ;
  fournisseurs dans le même cas, sans test), CA3.6 étendu (règle globale en simple index) ; ajout de CA2.7, CA3.8 à
  CA3.11.
