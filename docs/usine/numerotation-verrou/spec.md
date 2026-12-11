# Numérotation légale : clé de verrou identique dans tous les processus
Statut : livrée (sur `beta` à `2f954ed`, relue, contrôles verts ; non déployée sur le serveur de test)

## Besoin
Une TPE qui facture avec Kerpta doit obtenir des numéros de documents (FA, AV, PF, DV, CT, BC, BL, AT, SA,
et PJ pour les pièces jointes) uniques et consécutifs par organisation et par année, même quand plusieurs
processus du serveur créent des documents au même instant. C'est une obligation légale pour les factures
et les avoirs. Aujourd'hui, la protection contre les accès simultanés ne vaut qu'à l'intérieur d'un seul processus.

## Constat (critère 1 d'Emmanuel)

Lu dans le code de `beta` le 2026-12-11, avant la correction (base `98da0b5`) ; numéros de ligne de cet
état. Reproduit ensuite par le test rouge de `9142a7b`, corrigé par `2f954ed` (voir « Livraison »).

**Le constat est confirmé.**
- `backend/app/services/numbering.py`, lignes 71 et 72 : la clé de `pg_advisory_xact_lock` vaut
  `abs(hash((str(organization_id), doc_type))) % (2**31)`. `hash()` d'une chaîne Python est tiré au hasard
  à chaque démarrage de processus (aucun `PYTHONHASHSEED` n'est fixé dans le dépôt : ni Dockerfile, ni compose).
  Deux processus calculent donc, pour la même organisation et le même type, deux clés différentes : ils ne
  s'attendent pas, lisent le même `MAX` (lignes 76 à 86) et rendent le même numéro.
- Le même défaut existe une seconde fois, hors de `numbering.py` : `backend/app/services/executions.py`,
  lignes 45 et 46 (`_next_number`, numéros BC, BL, AT, SA), clé `abs(hash((str(org_id), f"exec_{exec_type}"))) % (2**31)`.
  Seul appelant : `create_execution` (ligne 273), par lequel passent aussi les créations depuis un devis,
  un document d'exécution et un contrat.
- À l'intérieur d'un seul processus, le verrou fonctionne : la clé y est stable, et deux requêtes simultanées
  (deux sessions, deux connexions) s'attendent bien.

**Conditions réelles sur le serveur de test (d'après le dépôt, sans aller sur le serveur).**
- `api` : `docker-compose.yml` ligne 135 remplace la commande du Dockerfile par
  `uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`, sans `--workers` : un seul processus sert les
  requêtes (le superviseur de `--reload` ne sert pas de requêtes et arrête l'ancien processus avant de lancer
  le nouveau). L'`ENTRYPOINT` (`backend/entrypoint.sh`) lance Alembic puis `exec "$@"` : rien de plus.
- `worker` : `docker-compose.yml` ligne 160, Celery en `--concurrency=2` (deux processus enfants). Mais aucune
  tâche ne numérote en pratique : `extract_document` ne numérote pas ; `generate_recurring_invoices`
  (`tasks/recurring_invoices.py`) appellerait `create_invoice` (numéro PF), mais elle n'est lancée que par
  Celery Beat (`tasks/celery_app.py`, lignes 42 à 47), qui ne tourne pas (aucun service `beat`, pas d'option `-B`),
  et elle lit la table `orders` (ligne 96), supprimée par la migration 0030 : elle échouerait avant de numéroter.
- **Aujourd'hui, un seul processus numérote sur le serveur de test : le défaut ne peut pas s'y produire.**
- Il se produit dès que deux processus numérotent pour la même organisation : la commande par défaut du
  Dockerfile (`backend/Dockerfile`, ligne 46 : `--workers 2`), c'est-à-dire toute installation qui retire la
  commande du compose (le commentaire du compose ligne 127 annonce une configuration de production différente) ;
  plusieurs conteneurs `api` ; une tâche Celery qui numérote pendant que l'api numérote (factures récurrentes,
  le jour où Beat tourne).

**Ce que la base empêche déjà (critère 4 d'Emmanuel).** Déduit des migrations du dépôt (celles qui
construisent la base jetable des contrôles) ; la base du serveur n'a pas été lue.

| Séquence | Colonne | Contrainte d'unicité | Source |
|---|---|---|---|
| FA, AV | `invoices.number` | unique sur `(organization_id, number)` ET unique sur `number` seul, toutes organisations confondues | 0001, lignes 551 et 1691 à 1696 ; rendue nullable par 0011, ligne 27 |
| PF | `invoices.proforma_number` | **aucune** | 0011, ligne 29 |
| DV | `quotes.number` | unique sur `(organization_id, number)` ET unique sur `number` seul | 0001, lignes 485 et 1697 à 1699 |
| CT | `contracts.reference` | unique sur `reference` seul (pas de contrainte par organisation) | 0001, ligne 1510 |
| BC, BL, AT, SA | `execution_documents.number` | unique sur `(organization_id, number)` | 0030, ligne 76 |
| PJ | `attachments.reference` | **aucune** | 0012, ligne 36 |

Conséquences :
- FA, AV, DV, CT, BC, BL, AT, SA : un doublon dans une organisation est refusé par la base. Le défaut produit
  alors une erreur (500 à l'écran, action à refaire) et non un doublon enregistré.
- PF et PJ : un doublon serait enregistré sans erreur. Ajouter une contrainte demande une migration : décision
  d'Emmanuel, au tableau, hors de ce sujet.
- **Constat plus grave, hors de ce sujet** : les contraintes uniques sur `invoices.number`, `quotes.number` et
  `contracts.reference` seuls portent sur toutes les organisations. Si la base du serveur les a, une deuxième
  organisation ne peut pas valider sa facture FA-2026-0001, ni créer son devis DV-2026-0001 ou son contrat
  CT-2026-0001, quand une autre organisation a déjà ce numéro : erreur à l'écran. À vérifier en lecture seule
  sur le serveur (requête proposée dans « Questions »), puis correction par migration : décision d'Emmanuel.

## Comportement attendu

Rien ne change à l'écran ni dans les formats de numéros. Seul change ce qui se passe quand deux processus
numérotent en même temps :

1. Pour une même organisation, une même séquence (préfixe) et une même année, la numérotation est attribuée
   un document à la fois, quel que soit le processus (api, worker, plusieurs processus d'api).
2. Le second document attend que le premier soit enregistré, puis reçoit le numéro suivant.
3. Deux séquences différentes (autre organisation, autre préfixe ou autre année) ne sont pas tenues de
   s'attendre. Si, rarement, elles s'attendent (clés qui se recoupent), c'est seulement plus lent, jamais faux.

## Décisions prises pour vous

- **D1. Clé de verrou stable.** La clé du verrou de numérotation est calculée de façon déterministe à partir de
  l'organisation, de la séquence (préfixe du numéro) et de l'année : même résultat dans tout processus, à tout
  démarrage, sur toute machine, quelle que soit la valeur de `PYTHONHASHSEED`. Interdit : `hash()` de Python ou
  tout calcul dont le résultat dépend du processus. Le moyen (calcul en Python par un hachage cryptographique,
  calcul côté PostgreSQL, forme à deux clés de `pg_advisory_xact_lock`) est laissé à l'architecte.
  Raison : c'est la cause du défaut ; c'est la correction la plus petite, sans migration ni dépendance.
- **D2. Une seule règle de calcul** pour `numbering.py` et pour `executions.py` (BC, BL, AT, SA) : même défaut,
  corrigé dans ce sujet (critère 5 d'Emmanuel). Pas de deuxième exemplaire de la règle.
- **D3. L'année entre dans la clé** (critère 3 d'Emmanuel : « triplet organisation, type, année »). Un recoupement
  entre deux triplets différents est toléré (attente inutile), un écart entre deux processus pour le même triplet
  ne l'est jamais.
- **D4. Pas de recoupement avec le verrou de l'assistant `/setup`** (`setup/service.py`, ligne 433 :
  `SETUP_LOCK_KEY = 2**31`, choisi « hors de la plage de `numbering.py` », spec 07). Aucune clé de numérotation ne
  doit pouvoir prendre la même place que ce verrou.
- **D5. Aucune migration, aucun changement de format, aucun changement de la règle `MAX + 1`.** Les contraintes
  manquantes ou trop larges vont au tableau comme décisions d'Emmanuel.
- **D6. Test rouge d'abord, par le comportement.** Le test qui reproduit le défaut passe par les fonctions qui
  existent déjà (`generate_number`, et `create_execution` ou `_next_number`), pas par une fonction nouvelle :
  sinon il échouerait avant la correction pour une raison d'import, ce qui ne prouve rien. Il est commité seul
  (commit rouge, tests uniquement, donc hors barrière de zone critique), puis la correction arrive dans un commit
  qui contient lui aussi un test (barrière de zone critique sur `numbering.py` et `executions.py`), par exemple
  celui des clés (CA3).

## Livraison

Commits sur `beta` : `9142a7b` (T1, tests seuls : `backend/tests/numbering_worker.py`,
`test_numbering_concurrency.py`, `test_numbering.py`), `2f954ed` (T2, correction et tests des clés). Chacun relu
et accepté. Non déployé.

Ce qui existe maintenant :
- `services/numbering.py` : `sequence_lock_key(organisation, préfixe, année)` rend deux entiers signés de
  32 bits tirés des 8 premiers octets du SHA-256 de `kerpta-numbering:<UUID minuscule>:<préfixe>:<année>` ;
  `lock_sequence` prend `pg_advisory_xact_lock(integer, integer)` avec ces deux clés. `generate_number`
  l'appelle avant de lire le `MAX`. Docstring de tête complétée (PJ, AT, SA, règle du verrou).
- `services/executions.py` : `_next_number` appelle le même `lock_sequence` (plus de calcul de clé propre ;
  l'ancienne clé `exec_<type>` disparaît, la séquence est le préfixe).
- `setup/service.py` : seul le commentaire de `SETUP_LOCK_KEY` change (forme à une clé `bigint`, espace
  distinct) ; valeur inchangée.
- Règle décrite pour la suite dans les specs de référence : 01 (« Numérotation des documents »), 02
  (« Numérotation : unicité et verrou »), 07 (verrou de `/setup`), 18 (règle métier 2).

**Écarts entre prévu et livré**
- Aucun écart de comportement. Le processus de test de la séquence d'exécution appelle `_next_number`
  directement et non `create_execution` : choix permis par CA2.2 et D6, prévu au plan.
- La docstring de tête de `numbering.py` mélange maintenant sept tirets cadratins hérités (lignes FA à CT)
  et des tirets simples (lignes PJ, AT/SA) ; elle garde l'entrée « BC Bon de commande client » de
  l'entrée morte `purchase_order`. Relevé du relecteur, au tableau.
- Conséquence prévue au plan et acceptée : l'entrée morte `purchase_order` (préfixe BC, aucun appelant)
  partagerait la clé de verrou des BC d'exécution.

## Critères d'acceptation

**Constat**
- [x] CA1. La section « Constat » de cette spec dit, fichiers et lignes à l'appui, où est le défaut et combien
  de processus numérotent aujourd'hui sur le serveur de test d'après `docker-compose.yml` et le Dockerfile.
  (Rempli par cette spec ; à revoir à la clôture si le code a bougé.)
  Preuve : section « Constat » ; `docker-compose.yml` et Dockerfile non modifiés par le sujet.

**Reproduction (test rouge puis vert)**
- [x] CA2.1. Un test lance deux processus Python distincts (deux processus du système, pas deux tâches d'un même
  processus), avec deux valeurs différentes et fixées de `PYTHONHASHSEED`, qui demandent chacun un numéro de la
  même séquence (même organisation, même type, même année) sur la base jetable des contrôles, pendant que le
  premier garde sa transaction ouverte. Attendu : le second attend la fin du premier et reçoit le numéro suivant ;
  à la fin, deux numéros distincts et consécutifs (par exemple `DV-AAAA-0001` et `DV-AAAA-0002`), et aucune erreur.
  Preuve : `backend/tests/test_numbering_concurrency.py`, cas `[quote]` (processus `tests.numbering_worker`,
  `PYTHONHASHSEED` 1 et 2, B vu en attente dans `pg_locks`, numéros `DV-AAAA-0001` puis `0002`, table relue).
- [x] CA2.2. Le même test, ou un test jumeau, couvre une séquence d'exécution (BC, BL, AT ou SA, par
  `create_execution` ou `_next_number`).
  Preuve : même test, cas `[order]` (`_next_number(..., "order")`, `BC-AAAA-0001` puis `0002`).
- [x] CA2.3. Ces tests échouent sur le commit rouge (exécution des contrôles GitHub citée par son numéro, échec sur
  l'assertion du défaut : même numéro rendu deux fois, ou erreur d'unicité, ou absence d'attente), puis passent
  après la correction, sans modification entre les deux (`git diff <rouge> <final> -- <fichiers de ces tests>` vide).
  Preuve : exécution 48856072597 sur `9142a7b`, 2 échecs (les cas `[quote]` et `[order]`), 217 passés,
  14 désactivés ; exécution 48857163251 sur `2f954ed`, 223 passés, 0 échec, 14 désactivés ;
  `git diff 9142a7b 2f954ed -- backend/tests/test_numbering_concurrency.py backend/tests/numbering_worker.py`
  vide (constaté par l'orchestrateur et le relecteur). Le message exact de l'échec rouge n'a pas été relu par
  l'analyste : l'acceptation de T1 par le relecteur en tient lieu.
- [x] CA2.4. Le résultat ne dépend pas du hasard : les valeurs de `PYTHONHASHSEED` sont fixées dans le test, et
  l'ordre des deux processus est imposé (le premier tient le verrou avant que le second ne commence).
  Preuve : graines `"1"` et `"2"` et organisation fixe en constantes ; B n'est lancé qu'après l'événement
  `held` de A ; délais bornés, processus tués dans le `finally`.

**Clé du verrou**
- [x] CA3.1. Pour un même triplet (organisation, séquence, année), la clé calculée est identique dans au moins
  deux processus lancés avec des `PYTHONHASHSEED` différents (test).
  Preuve : `test_numbering.py::test_cle_de_verrou_identique_dans_deux_processus` (et `hash()` différent entre
  les deux, preuve que les graines agissent).
- [x] CA3.2. Dans les cas testés, la clé diffère quand seule l'organisation change, quand seule la séquence change
  (par exemple FA et AV, BC et BL) et quand seule l'année change.
  Preuve : `test_cle_de_verrou_differe_par_organisation_sequence_et_annee` (et même clé pour un `UUID`, son
  texte et son texte en majuscules).
- [x] CA3.3. Aucune clé de numérotation des cas testés ne peut se confondre avec le verrou `SETUP_LOCK_KEY` de
  l'assistant `/setup` (test, ou forme de verrou qui l'exclut par construction, dite dans le plan).
  Preuve : exclusion par construction (forme à deux clés, plan) et
  `test_verrou_de_facture_a_deux_cles_hors_de_l_espace_de_setup` (`objsubid` 2 pour la numérotation, 1 pour
  `SETUP_LOCK_KEY`, les deux verrous tenus ensemble), `test_verrou_de_commande_a_deux_cles`.
- [x] CA3.4. `numbering.py` et `executions.py` utilisent la même règle de calcul ; plus aucun `hash(` ne sert à
  calculer une clé de verrou dans `backend/app/` (recherche à citer dans la note de livraison).
  Preuve : `executions._next_number` importe et appelle `numbering.lock_sequence` ; recherche `hash\(` dans
  `backend/app` sur `2f954ed` : une seule occurrence, dans la docstring de `sequence_lock_key` (« Interdit :
  hash() de Python »).

**Pas de régression**
- [x] CA4.1. Dans une seule organisation, deux demandes successives d'une même séquence donnent `NNNN` puis
  `NNNN + 1` ; la première de l'année donne `0001` (test).
  Preuve : `test_devis_premier_de_l_annee_puis_suivant`, `test_commande_premiere_de_l_annee_puis_suivante`.
- [x] CA4.2. Les compteurs restent indépendants par préfixe : un FA ne fait pas avancer AV, un BC ne fait pas
  avancer BL (test).
  Preuve : `test_facture_ne_fait_pas_avancer_les_avoirs`, `test_commande_ne_fait_pas_avancer_les_bons_de_livraison`.
- [x] CA4.3. Le verrou reste tenu jusqu'à la fin de la transaction qui enregistre le document : aucun appelant de
  `generate_number` ou de `_next_number` ne valide (`commit`) sa transaction entre l'attribution du numéro et
  l'écriture du document. Vérifié par lecture de chaque appelant, listés dans la note de livraison
  (`invoices.py` 137, 534, 584, 598, 654 ; `quotes.py` 185, 565 ; `contracts.py` 81, 296 ; `document_import.py`
  1097, 1185 ; `attachment.py` 83 ; `billing.py` 1156 ; `executions.py` 273).
  Preuve (relue à la clôture sur `2f954ed`, lignes inchangées) : premier `commit` après l'écriture du document,
  sans `commit` entre les deux : `invoices.py` 137 puis 287, 534 puis 560, 584 et 598 puis 606, 654 puis 745 ;
  `quotes.py` 185 puis 297, 565 puis 618 ; `contracts.py` 81 puis 116, 296 puis 332 ; `document_import.py`
  1097 et 1185 (dans `import_as_quote` / `import_as_invoice`, sans `commit`) puis 918 (`validate_import`) ;
  `attachment.py` 83 puis 133 ; `billing.py` 1156 puis 1205 ; `executions.py` 273 puis 392.

**Contrôles et specs**
- [x] CA5. Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta`, `python3 scripts/ci_status.py`
  accepté (`usine.py verif`).
  Preuve : exécution 48857163251 sur `2f954ed` (backend et frontend verts) ; `usine.py verif` réussie.
- [x] CA6. À la clôture : specs de référence à jour (voir plus bas), et les points « Hors périmètre » portés au
  tableau par l'orchestrateur.
  Preuve : 01, 02, 07, 18 mises à jour le 2026-12-11 (00 ne décrit pas la numérotation : inchangée) ; fiche
  sections 6 à 8 ; points hors périmètre et questions Q1, Q2 portés à `docs/usine/TABLEAU.md` à la clôture.

## Hors périmètre

Au tableau, pas dans ce sujet :
- **Contraintes d'unicité** (migration, décision d'Emmanuel) : ajouter `(organization_id, proforma_number)` et
  `(organization_id, reference)` sur `attachments` ; remplacer les uniques globales de `invoices.number`,
  `quotes.number` et `contracts.reference` par des uniques par organisation. La seconde est probablement un défaut
  bloquant pour toute deuxième organisation (voir « Constat ») : à vérifier en priorité.
- **Au-delà de 9 999 numéros par an et par séquence** : `SUBSTRING(... FROM '.{4}$')` (`numbering.py` ligne 113 sur `2f954ed`,
  `executions.py` ligne 51) ne lit que les 4 derniers caractères. Après `FA-AAAA-9999`, le numéro suivant est
  `FA-AAAA-10000`, puis le calcul relit 9 999 comme maximum et rend encore `10000` : erreur d'unicité à chaque
  validation (FA, AV, DV, BC...) ou doublon (PF, PJ). Improbable pour une TPE.
- **Année du numéro** : `date.today()` (`numbering.py` ligne 104 sur `2f954ed`, `executions.py` ligne 43), et non la date
  d'émission. Le conteneur est probablement à l'heure UTC : une facture validée le 1er janvier entre minuit et
  1 h (heure de Paris) recevrait un numéro de l'année précédente. Non vérifié.
- **Entrées mortes de `_DOC_CONFIG`** : `purchase_order` (table `client_purchase_orders`, supprimée par 0017,
  ligne 132) et `delivery_note` (table `delivery_notes`, jamais créée) ; aucun appelant. (La docstring de
  `numbering.py`, incomplète avant le sujet, a été complétée de PJ, AT, SA par `2f954ed`.)
- **Verrou tenu pendant un envoi au stockage** : `attachment.py` (ligne 83) et `billing.py` (ligne 1156) prennent
  le numéro PJ avant l'envoi du fichier au stockage, puis écrivent : la séquence PJ de l'organisation reste
  bloquée pendant l'envoi. Lenteur possible, pas d'erreur.
- **Trous et réutilisation hors factures** : la suppression d'un document d'exécution brouillon
  (`executions.py`, `delete_execution`) ou d'un contrat (`contracts.py` ligne 201) libère son numéro, réattribué
  s'il était le dernier, laissant un trou sinon. Les factures et avoirs ne sont jamais supprimés : pas de trou FA
  ou AV par ce chemin. Une transaction annulée ne consomme pas de numéro (calcul `MAX + 1`) : pas de trou.
- **Tâche des factures récurrentes** : lit `orders` et écrit `order_invoices`, supprimées par 0030 (déjà au tableau,
  « à revérifier ») ; confirmé à la lecture.
- Fixer `PYTHONHASHSEED` dans le Dockerfile ou le compose : écarté, car cela masquerait le défaut au lieu de le
  corriger, dépendrait de la configuration de chaque installation, et toucherait au déploiement.

## Contrats touchés

Aucun contrat d'API, de schéma ou de format. Comportement interne seulement : les verrous consultatifs
PostgreSQL pris pendant la numérotation changent de clé. Contrat implicite avec l'assistant `/setup` : son verrou
`SETUP_LOCK_KEY` doit rester hors des clés de numérotation (D4).

## Zones critiques concernées

- « Numérotation légale » : `services/numbering.py`.
- « Montants et TVA » : `services/executions.py` (fichier en zone critique ; seule `_next_number` est concernée).
  Un commit qui touche l'un des deux contient un test.

## Specs de référence concernées

À mettre à jour à la clôture (mode 3) ; aucune ne doit l'être avant le code, car la règle d'unicité sous
concurrence est déjà promise (« séquentielle, sans trou ») et le code est en écart avec elle :
- `docs/Agent/01 - Vision & Modules.md` (lignes 108, 140, 141, 375) : écrire que l'unicité vaut aussi entre
  processus simultanés, par organisation, séquence et année.
- `docs/Agent/18 - Documents d'Execution.md` (ligne 309) : même règle pour BC, BL, AT, SA.
- `docs/Agent/07 - Infrastructure & DevOps.md` (ligne 422) : « hors de la plage de `numbering.py` » devient faux ou
  imprécis selon la forme de clé retenue ; à réécrire d'après le plan.
- `docs/Agent/02 - Base de Données.md` (ligne 350) : décrit `number` « UNIQUE » avec PF, alors que PF vit dans
  `proforma_number`, sans contrainte ; à corriger avec l'état réel des contraintes.
- `docs/Agent/00 - Contexte Implémenté.md` si la numérotation y est décrite ; fiche du projet (section 7, ligne
  « Tests obligatoires... ni sur `numbering` »).

## Questions

- Bloquantes : aucune pour ce sujet.
- Pour Emmanuel, hors de ce sujet (au tableau) :
  - Q1. Lire en lecture seule la base du serveur pour savoir si les uniques globales existent :
    `SELECT conrelid::regclass, conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid IN ('invoices'::regclass, 'quotes'::regclass, 'contracts'::regclass, 'attachments'::regclass, 'execution_documents'::regclass) AND contype = 'u';`
    et `SELECT indexname, indexdef FROM pg_indexes WHERE tablename IN ('invoices', 'quotes', 'contracts', 'attachments', 'execution_documents') AND indexdef LIKE 'CREATE UNIQUE%';`.
    Réponse par défaut : l'orchestrateur ou l'exploitant la lance avec un sujet de suite.
  - Q2. Corriger les contraintes par migration (uniques par organisation partout, PF et PJ compris). Réponse par
    défaut : oui, sujet séparé, voie complète, migration avec `downgrade`, après Q1.
- Non bloquantes, hypothèse retenue :
  - L'année fait partie de la clé (D3).
  - PJ (pièces jointes) est corrigé avec le reste, puisqu'il passe par `generate_number` ; il n'est pas dans la
    liste d'Emmanuel mais aucune correction ne peut l'exclure sans code en plus.
  - Si deux séquences prises dans une même transaction l'étaient dans un ordre inverse par deux requêtes,
    PostgreSQL détecterait l'interblocage et annulerait l'une d'elles (erreur, jamais doublon) ; non recherché
    dans le code, hors de ce sujet.

## Journal
- 2026-12-11 : création (demande d'Emmanuel du 2026-12-11, avancer sans validation préalable de la spec).
- 2026-12-11 : clôture (analyste, mode 3) sur `2f954ed` : statut « livrée », section « Livraison » et écarts,
  critères cochés avec leur preuve, numéros de ligne des relevés hors périmètre mis à jour ; specs de
  référence 01, 02, 07, 18, fiche et tableau mis à jour. Non déployé.
