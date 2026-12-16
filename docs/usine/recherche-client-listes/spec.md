# Recherche par client dans les listes Devis et Factures, et « Importer un devis »
Statut : livrée (non déployée) ; `beta` à `a33d554`, relu, contrôles verts ; aucune question bloquante, réponses par défaut appliquées. Ne part pas sur le serveur de test tant qu'Emmanuel n'a pas autorisé `0032`, que `beta` porte.

Demande d'Emmanuel, transmise mot pour mot par l'orchestrateur le 2026-12-16 (« SUJET 2 ») : deux fonctions des listes probablement cassées, relevées en revue, jamais reproduites. (a) La recherche par nom de client dans les listes Factures et Devis répondrait 500. (b) « Importer un devis » ne trouverait aucun devis. Elles doivent marcher, pour la société de l'utilisateur seulement. Chaque défaut est d'abord reproduit par un test ; un défaut qui n'existe pas n'entraîne aucune modification.

## Besoin

Une personne qui gère les devis et les factures de sa société veut retrouver les documents d'un client en tapant une partie de son nom dans le filtre « Client » des listes Devis et Factures, avec un nombre de résultats et des pages justes. Pendant la vérification d'un import IA, elle veut associer d'un coup les lignes extraites à un devis existant du client (« Importer un devis »). Aujourd'hui, d'après le code, la recherche fait une erreur et le panneau d'import reste vide.

## Constat à la lecture du code (`a8b4eb0`, avant correction)

Constat d'origine, gardé pour l'histoire du sujet ; tous ces défauts ont été reproduits par les tests rouges (`4344b51`) puis corrigés (`a33d554`), voir « Livraison ». Les numéros de ligne sont ceux de `a8b4eb0`.

### Défaut a. Recherche par client : erreur 500. **Certain à la lecture**, pour les deux listes

- Factures, `backend/app/services/invoices.py`, `list_invoices` : le filtre `client_search` ajoute la condition `(COALESCE(i.client_name, c.name) ILIKE :client_search)` (lignes 361 à 365). La requête de comptage est `SELECT COUNT(*) FROM invoices i WHERE {where}` (lignes 375 à 377), **sans** la jointure `clients c`, que seule la requête des éléments porte (`INVOICE_LINK_JOINS`, lignes 293 à 297 et 400). PostgreSQL refuse un alias inconnu (« missing FROM-clause entry for table "c" ») : l'erreur remonte, la route répond 500. Le filtre est envoyé par l'écran (`frontend/src/lib/invoices.ts` ligne 159, filtre de colonne « Client »).
- Devis, `backend/app/services/quotes.py`, `list_quotes` : même cause. Condition `c.name ILIKE :client_search` (lignes 137 à 139), comptage `SELECT COUNT(*) FROM quotes q WHERE {where}` (lignes 149 à 151) sans jointure ; la requête des éléments a `JOIN clients c ON c.id = q.client_id` (ligne 171). Écran : `frontend/src/lib/quotes.ts` ligne 90.
- L'aperçu public `/kit` filtre lui-même par nom de client (`pages/kit/previewApi.ts` ligne 140, `previewDocuments.ts` ligne 203) : il masque le défaut, ce qui explique qu'on ne l'ait jamais vu à l'écran de démonstration.

Défauts voisins trouvés sur les mêmes requêtes, que la correction doit couvrir pour tenir les critères de la demande (total juste, rien d'une autre société) :

- **a2. Total faux des devis, même sans filtre. Certain à la lecture, effet seulement sur des données particulières.** La requête des éléments joint les clients par une jointure interne : un devis sans client enregistré (`quotes.client_id` est nullable ; cas possible par `PATCH /quotes/{id}` avec `client_id: null` ou par l'import IA, voir le tableau) n'est jamais rendu, mais il est compté par `total`. Le nombre de pages annoncé dépasse alors les devis visibles.
- **a3. Nom du client d'une autre société lisible dans la liste des devis. Certain à la lecture, sur des données déjà fausses seulement.** La jointure `JOIN clients c ON c.id = q.client_id` ne porte pas la condition de société (relevé du tableau « Lectures de devis et de contrats sur des liens déjà en base »). Un devis de la société A dont `client_id` désignerait en base un client de B est rendu avec le nom du client de B, et une fois le comptage réparé, il serait **trouvé** en cherchant ce nom. Côté factures, la jointure porte déjà la condition (`INVOICE_LINK_JOINS`) : rien à faire.
- **a4. `total_pages` absent des deux réponses.** La demande le cite parmi ce qui doit rester juste ; la règle du projet (« Pagination : toujours retourner `{items, total, page, page_size, total_pages}` ») ne l'est pas tenue : `list_quotes` et `list_invoices` rendent `items`, `total`, `page`, `page_size` (ligne 180 de `quotes.py`, 410 de `invoices.py`), et les schémas `PaginatedQuotes` (`schemas/quotes.py` ligne 108) et `PaginatedInvoices` (`schemas/invoices.py` ligne 146) n'ont pas le champ. Seule la liste du Suivi le rend (`executions.py` ligne 657 : `0` quand `total` vaut 0).

### Défaut b. « Importer un devis » ne trouve rien. **Certain à la lecture**

- Écran : bouton « Importer un devis » du mapping des lignes d'un import IA (`frontend/src/components/app/imports/LineMapper.tsx` lignes 81 à 105, panneau `QuoteImportPanel` lignes 135 à 184), actif seulement quand l'import a un client.
- Le panneau appelle `useQuotesWithLines` (`frontend/src/hooks/useImports.ts` lignes 195 à 219), qui envoie `GET /quotes` avec `page_size=10`, `client_id=<client de l'import>`, `search=<saisie>` si non vide, et `status=draft,sent,expired,accepted` (constante `IMPORT_QUOTE_STATUSES`, `frontend/src/lib/imports.ts` ligne 448, fixée par vitest dans `lib/imports.test.ts` ligne 155) ; puis `GET /quotes/{id}` pour les lignes de chaque devis rendu.
- `list_quotes` compare ce paramètre à **un seul** statut : `{QUOTE_DISPLAY_STATUS} = :status` (`quotes.py` lignes 122 à 124). Aucun devis n'a le statut affiché `draft,sent,expired,accepted` : la liste est toujours vide, le panneau affiche « Aucun devis trouvé ». Seule `GET /quotes/lines` (`search_quote_lines`, lignes 53 à 63) découpe une liste séparée par des virgules ; c'est pourquoi la recherche ligne par ligne, elle, trouve les lignes de devis.
- Ici aussi l'aperçu `/kit` découpe la liste lui-même (`previewApi.ts` ligne 141) et masque le défaut.

Isolation pour b : `list_quotes` filtre déjà `q.organization_id` ; un `client_id` d'une autre société ne peut rendre que des devis de la société de l'utilisateur. À garder par un test.

## Comportement attendu

### Listes Devis et Factures (`GET /quotes`, `GET /invoices`)

1. La personne tape une partie du nom d'un client dans le filtre « Client » de la liste. La liste montre les documents de sa société dont le client correspond (sans distinction de casse, comme aujourd'hui pour les autres filtres texte), avec les autres filtres et l'onglet Archivés appliqués en même temps.
   - Factures : le nom cherché est celui recopié sur la facture (`client_name`), sinon celui du client de la société (règle existante, inchangée).
   - Devis : le nom du client de la société.
2. `total` est le nombre de documents que la liste rendrait, tous filtres appliqués, sans pagination : la somme des éléments de toutes les pages est égale à `total`. `page` et `page_size` sont ceux de la demande. `total_pages` vaut `ceil(total / page_size)`, et 0 quand `total` vaut 0 (même règle que la liste du Suivi). Une page au-delà de la dernière rend `items` vide avec le même `total`.
3. Rien d'une autre société : un client d'une autre société n'est jamais trouvé, son nom n'apparaît dans aucune réponse.
4. Devis dont le client enregistré est d'une autre société (données déjà fausses seulement) : le devis reste listé, avec `client_name` à `null` et `client_id` tel qu'enregistré (identifiant seul, comme D4 de `isolation-factures` pour les factures) ; il n'est jamais trouvé par une recherche de nom de client.
5. Devis sans client enregistré : non listé et non compté (avant le sujet : non listé mais compté). Conséquence : tout nombre de devis lu dans `total` les exclut, dont le compteur « Devis en brouillon » du tableau de bord (« À finaliser »).

### « Importer un devis » (import IA)

1. Sur un import qui a un client, la personne ouvre « Importer un devis » : le panneau propose jusqu'à 10 devis de ce client, de sa société, non archivés, dont le statut affiché est brouillon, envoyé, expiré ou accepté, les plus récents d'abord, chacun avec ses lignes.
2. La saisie filtre par numéro de devis (comportement actuel de `search`).
3. Choisir un devis associe ses lignes (logique existante, inchangée).
4. Aucun devis ne correspond : « Aucun devis trouvé » (existant).

Pour cela, le paramètre `status` de `GET /quotes` accepte une liste de statuts affichés séparés par des virgules, comme `GET /quotes/lines` : un document est rendu si son statut affiché est l'un d'eux, `total` compris. Un seul statut se comporte exactement comme aujourd'hui. Les espaces autour des valeurs et les valeurs vides sont ignorés ; un statut inconnu ne correspond à rien ; un paramètre fait seulement de virgules ou d'espaces ne filtre rien (décision du plan, comme `GET /quotes/lines`). « Les plus récents d'abord » = date de création décroissante, ordre de la liste Devis. L'écran ne change pas.

## Critères d'acceptation

Tests nouveaux dans un fichier nouveau de `backend/tests/` (nom au choix de l'architecte, par exemple `test_list_client_search.py`), fixtures `db` et `main_client` sur la base jetable du job `backend`, sociétés A et B par `two_orgs` de `backend/tests/isolation_support.py` (client de B : « Client B secret »), **sans modifier `isolation_support.py` ni aucun fichier de test existant**. Les documents supplémentaires sont créés par les routes (`POST /quotes`, `POST /invoices`) ou posés en base pour les données déjà fausses (`set_in_db`). « Inexistant » = UUID jamais inséré.

### CA1. Preuve des défauts (rouge, puis vert sans modification)

- [x] **CA1.0** Les tests de CA1.1 à CA1.6 sont commités seuls (aucun code applicatif) et poussés sur `beta`. Sur ce SHA (« SHA rouge »), le job `backend` est rouge et n'y nomme en échec que des tests de ce fichier, chacun sur une assertion qui constate le défaut (statut 500 au lieu de 200, liste vide, `total` ou `total_pages` faux, nom de B présent), pas sur une erreur de préparation ; le job `frontend` est vert. Attendus rouges : CA1.1, CA1.2, CA1.3, CA1.4 (a) et la partie devis de (b), CA1.5, la partie société A de CA1.6. Les assertions marquées « garde » ci-dessous sont déjà vraies aujourd'hui et peuvent être vertes ; elles sont dans des tests séparés des tests attendus rouges. Ces tests ne sont plus modifiés ensuite : `git diff <SHA rouge> <SHA final> -- <ces fichiers>` est vide.
- [x] **CA1.0 bis** (sans objet : aucun test attendu rouge n'était vert sur `4344b51`) Un test attendu rouge **vert sur le SHA rouge** prouve que le défaut correspondant n'existe pas : il est signalé à l'analyste, jamais réécrit pour devenir rouge, et aucun code n'est changé pour ce défaut (le test reste comme garde). Défauts considérés un par un : a factures (CA1.1, CA1.3, CA1.4 a), a devis (CA1.2, CA1.3, CA1.4 a), a2 (CA1.5), a3 (CA1.4 b, devis), a4 (`total_pages` de CA1.3), b (CA1.6).
- [x] **CA1.1 Recherche dans les factures.** A a trois factures sur son client « Client A » et une sur un second client de A au nom distinct (créé par `POST /clients` ou en base). `GET /invoices?client_search=client a` répond 200 ; `items` contient exactement les trois factures de « Client A » ; `total` = 3. Même appel avec `client_search=CLIENT A` : même résultat. `client_search` sans correspondance : 200, `items` vide, `total` 0, `total_pages` 0.
- [x] **CA1.2 Recherche dans les devis.** Même jeu avec des devis : `GET /quotes?client_search=client a` répond 200, `items` = les trois devis de « Client A », `total` = 3.
- [x] **CA1.3 Pagination avec le filtre.** Avec `client_search=client a` et `page_size=2` sur chaque liste : page 1 rend 2 éléments, page 2 en rend 1, page 3 en rend 0 ; sur chaque page `total` = 3, `page` = numéro demandé, `page_size` = 2, `total_pages` = 2 ; les éléments des pages 1 et 2 sont distincts et forment les trois documents attendus. Le filtre combiné avec un autre (`status=draft`, ou `search` sur un numéro) donne un `total` égal au nombre d'éléments rendus.
- [x] **CA1.4 Rien de B.** (a) `GET /invoices` et `GET /quotes` de A avec `client_search=secret` : 200, `items` vide, `total` 0 ; le texte des réponses ne contient pas « Client B secret ». (b) Un devis de A et un brouillon de facture de A dont, en base, `client_id` désigne le client de B (et, pour la facture, `client_name` nul) : `client_search=secret` ne les rend pas (`total` 0) ; dans `GET /quotes` et `GET /invoices` sans filtre, ces documents sont présents avec `client_name` à `null`, et le texte des réponses ne contient pas « Client B secret » (`assert_no_trace` du module d'aide, en tolérant le seul `client_id` enregistré ; partie factures sans filtre : garde, déjà vraie depuis `isolation-factures`). (c) Garde : les documents de B ne sont jamais rendus à A, quel que soit le filtre.
- [x] **CA1.5 Total juste sans filtre (devis sans client).** A a deux devis avec client et un devis dont `client_id` est posé à `NULL` en base. `GET /quotes` : `total` = 2 = nombre d'éléments rendus, `total_pages` = 1 ; le devis sans client n'est pas rendu.
- [x] **CA1.6 « Importer un devis ».** Pour le client de A : un devis brouillon, un envoyé à validité future, un envoyé à validité passée (statut affiché `expired`), un accepté, un refusé, un archivé. L'appel exact de l'écran `GET /quotes?page_size=10&client_id=<client de A>&status=draft,sent,expired,accepted` répond 200 avec exactement les quatre premiers (statuts affichés `draft`, `sent`, `expired`, `accepted`), `total` = 4. Avec en plus `search=<numéro du brouillon>` : le seul brouillon. `status=draft, sent` (espace) : brouillon et envoyé. Garde : le même appel avec `client_id` = client de B, puis avec un client inexistant, donne des réponses identiques (200, `items` vide, `total` 0), sans aucun devis de B.

### CA2. Rien d'autre ne change

- [x] **CA2.1** Verts sur le SHA rouge comme sur le SHA final, dans le même fichier : `GET /quotes?status=sent` et `GET /invoices?status=draft` (un seul statut) rendent les mêmes documents qu'avant ; une liste sans aucun filtre rend les mêmes `items` et le même `total` qu'avant quand tous les documents ont un client de la société.
- [x] **CA2.2** Tous les tests existants de `backend/tests/` et `scripts/` passent sur le SHA final sans modification (`git diff <base du sujet> <SHA final> -- backend/tests/ scripts/` ne montre que des fichiers ajoutés) ; les 14 tests désactivés restent ceux d'avant.
- [x] **CA2.3** Aucun fichier de `frontend/` modifié ; job `frontend` vert (vitest, dont `lib/imports.test.ts` qui fixe `IMPORT_QUOTE_STATUSES` à `draft,sent,expired,accepted`, `lib/quotes.test.ts` et `lib/invoices.test.ts` qui fixent l'envoi de `client_search`). Si l'architecte choisit de modifier l'écran, ce critère devient : tests vitest ajoutés pour le changement et verts.
- [x] **CA2.4** Aucune migration, aucune donnée modifiée : tête Alembic inchangée (`0032`), les correctifs sont des lectures.

### CA3. Fin

- [x] **CA3.1** Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta` ; `usine.py verif` réussie.
- [x] **CA3.2** Specs de référence à jour à la clôture ; relevés hors périmètre au tableau.

## Hors périmètre

- Recherche de « Client » insensible aux accents, recherche par SIREN ou par contact : non demandé.
- Caractères `%` et `_` tapés dans le filtre, interprétés comme jokers par `ILIKE` (comportement existant, aussi pour le filtre de numéro) : au tableau.
- Afficher les devis sans client : demanderait de changer `QuoteOut.client_id` (obligatoire) ; ils restent non listés, au tableau.
- Les autres lectures sur la jointure `clients` sans condition (`get_quote`, `list_contracts`, `get_contract`) : restent au tableau, seule `list_quotes` est traitée ici parce que la recherche l'atteint.
- Paramètre `assigned_to=me` envoyé par l'écran et ignoré par le serveur : au tableau, inchangé.
- Libellé du champ du panneau « Rechercher un devis (numéro, client) » alors que seule la recherche par numéro existe (le client est déjà fixé par l'import) : au tableau.
- `total_pages` des autres listes paginées (clients, contrats, messagerie) : au tableau.
- Facture sans client (`InvoiceOut.client_id` obligatoire, 500 probable) : déjà au tableau.

## Contrats touchés

- `GET /api/v1/quotes` : `client_search` répond 200 au lieu de 500 ; `status` accepte une liste séparée par des virgules (ajout compatible) ; `total` exclut les devis sans client ; un devis dont le client est d'une autre société rend `client_name: null` (au lieu du nom de l'autre société) ; réponse enrichie de `total_pages` (schéma `PaginatedQuotes`).
- `GET /api/v1/invoices` : `client_search` répond 200 au lieu de 500 ; réponse enrichie de `total_pages` (schéma `PaginatedInvoices`).
- Écran : aucun changement attendu (l'écran envoie déjà `client_search` et la liste de statuts ; il n'utilise pas `total_pages`).

## Zones critiques concernées

- « Montants et TVA » : `backend/app/services/quotes.py` et `invoices.py` (barrière : test dans le même commit). Aucun calcul de montant n'est touché.
- « Isolation et droits » par le fond (CA1.4, CA1.6) : jointure des clients et filtre de société des deux listes, à relire comme toute requête SQL nouvelle.

## Specs de référence concernées (clôture)

- `docs/Agent/01 - Vision & Modules.md`, Devis, « Statut affiché » : le paramètre `status` de `GET /quotes` accepte une liste.
- `docs/Agent/00 - Contexte Implémenté.md` (paragraphe « Statuts affichés », listes paginées).
- `docs/Agent/19a - Inventaire fonctionnel Devis et coque.md` point 30 et `19b - Inventaire fonctionnel Factures Suivi Contrats.md` point 1 : filtre Client fonctionnel, pagination.
- `docs/Agent/19c - Inventaire fonctionnel Clients Catalogue Imports.md` point 138 (« Importer un devis ») : marqué fait alors qu'il ne trouvait rien ; statuts proposés à corriger (« brouillon, envoyé, accepté » dans la spec, la constante inclut « expiré » depuis les statuts calculés) ; point 133 idem pour les statuts des lignes de devis.
- Tableau : relevés du sujet C (« Recherche par client », « Importer un devis »), de `isolation-factures` (`client_search`) et ligne `list_quotes` du relevé des lectures de devis.

## Décisions prises pour vous

- **D1. La preuve d'abord, sur la base jetable.** Les trois défauts sont certains à la lecture, mais rien n'a jamais été essayé : un test rouge les constate avant toute correction ; un test vert sur le SHA rouge clôt son défaut sans code (CA1.0 bis).
- **D2. « Importer un devis » se répare côté serveur** : `GET /quotes` accepte la liste de statuts que l'écran envoie déjà, comme `GET /quotes/lines`. Raisons : la preuve (CA1.6, l'appel exact de l'écran) reste valide sans modification ; l'écran, sa constante et ses tests vitest ne bougent pas ; l'aperçu `/kit` se comporte déjà ainsi ; la même constante sert déjà aux deux routes. L'architecte peut proposer l'autre voie (l'écran découpe la requête), à condition de faire corriger cette spec d'abord.
- **D3. Statuts proposés par « Importer un devis » : brouillon, envoyé, expiré, accepté**, comme la constante actuelle (un devis expiré reste proposable) ; refusé et archivé exclus. La spec 19c sera alignée à la clôture.
- **D4. `total_pages` ajouté** aux deux réponses : demandé explicitement et règle du projet ; ajout compatible, aucun écran ne casse. Règle de la liste du Suivi (0 si `total` vaut 0).
- **D5. Total des devis aligné sur ce qui est rendu**, même sans filtre (a2) : la même correction le couvre ; les devis sans client restent non listés, comme aujourd'hui.
- **D6. Devis dont le client est d'une autre société : listé sans nom de client** (`client_name: null`, `client_id` tel qu'enregistré), jamais trouvé par la recherche. Raisons : c'est la règle du projet pour un lien vers une autre société, avec la même exception que D4 de `isolation-factures` (`QuoteOut.client_id` obligatoire) ; le devis, qui est bien de la société, ne disparaît pas de sa liste. Données déjà fausses seulement : depuis `isolation-situations`, `POST` et `PATCH /quotes` refusent le client d'une autre société.
- **D7. Aucune donnée modifiée, aucune migration**, donc pas de lecture préalable en base avant le déploiement.

## Questions

### Bloquantes

Aucune : aucune donnée existante modifiée, aucune structure de base touchée, aucun montant.

### Non bloquantes (réponse par défaut appliquée)

1. **Devis dont le client enregistré est celui d'une autre société** (cas anormal, sans doute inexistant). Faut-il le laisser dans la liste sans nom de client, ou le cacher ? Exemple : le devis DV-2026-0012 de votre société pointerait par erreur vers le client d'une autre société ; il apparaîtrait avec une colonne Client vide. **Réponse par défaut** : le laisser visible, colonne Client vide (D6).
2. **Devis sans client** (par exemple un brouillon créé par l'import IA sans client reconnu). Ils sont aujourd'hui absents de la liste Devis ; seul le compteur les comptait. Faut-il les afficher ? **Réponse par défaut** : non dans ce sujet, ils restent absents et ne sont plus comptés ; leur affichage est porté au tableau.

## Livraison

Commits sur `beta` (base `7dcab17`) :

- `4344b51` (T0) : `backend/tests/test_list_client_search.py` seul. SHA rouge, exécution 49742579913 : 11 échecs, tous sur l'assertion du défaut, chaque défaut (a factures, a devis, a2, a3, a4, b) reproduit ; aucun cas CA1.0 bis. Fichier figé depuis.
- `a33d554` (T1) : `services/quotes.py`, `services/invoices.py`, `schemas/quotes.py`, `schemas/invoices.py`. Exécution 49745082786 verte (backend 862 passés, 14 désactivés inchangés, 0 échec ; frontend vert) ; `usine.py verif` réussie. Dérogation de barrière (`Derogation-usine`, zones critiques couvertes par les tests de T0). Fichier de test inchangé entre rouge et vert ; aucun fichier `frontend/` ni migration.

Ce qui est livré, conforme au plan : comptage et éléments partagent la même clause de jointure (devis : `LEFT JOIN clients` avec la condition de société et `q.client_id IS NOT NULL` dans le filtre commun ; factures : `INVOICE_LINK_JOINS`) ; `status` de `GET /quotes` accepte une liste (découpe commune avec `GET /quotes/lines`) ; `total_pages` dans les deux réponses (fonction `page_count` de `services/invoices.py`, importée par `quotes.py`).

### Écarts entre prévu et livré

- **Aucun écart de comportement** sur les critères.
- **Ajouté par décision du plan** (non écrit dans la spec d'origine, reporté dans « Comportement attendu ») : un `status` fait seulement de virgules ou d'espaces ne filtre plus rien sur `GET /quotes` (avant : comparé tel quel, liste vide).
- **Effet visible non nommé par la spec d'origine** (conforme à D5, relevé par le relecteur) : le compteur « Devis en brouillon » du tableau de bord (`useQuoteCount('draft')`, qui lit `total`) n'inclut plus les devis sans client, qu'il comptait sans que la liste les montre.
- **Non couvert par un test** : l'ordre « les plus récents d'abord » de « Importer un devis » (`ORDER BY q.created_at DESC`, inchangé, lu dans le code).
- **Non vu** : la cause SQL exacte des 500 (« missing FROM-clause entry ») n'a pas été lue dans les journaux du job ; déduite du code, cohérente avec les tests rouges puis verts.
- **Non vérifié à l'écran** : recherche par client et « Importer un devis » en session réelle (non déployé).
- `executions.py` garde sa propre ligne de calcul de `total_pages` (identique à `page_count`) : au tableau.

## Journal

- 2026-12-16 : création (analyste, mode 1), sur demande d'Emmanuel transmise par l'orchestrateur ; spec non soumise à validation préalable, à la demande d'Emmanuel.
- 2026-12-16 : clôture (analyste, mode 3) sur `a33d554` : critères cochés, statut « livrée (non déployée) », règle du `status` vide (décision du plan) et effet sur le compteur du tableau de bord (relecteur) reportés dans « Comportement attendu », section « Livraison » ajoutée ; specs de référence 00, 01, 19a, 19b, 19c, 19e, fiche, `testing.md` et tableau mis à jour.
- 2026-12-16 : correction de clôture (analyste, mode 3) après refus du relecteur : saut de ligne rétabli dans le tableau avant « Relevés des remises de ligne des situations » ; catalogue (`services/catalog.py`) ajouté aux listes paginées sans `total_pages` dans la spec 00 et le tableau. Aucun critère d'acceptation modifié.
