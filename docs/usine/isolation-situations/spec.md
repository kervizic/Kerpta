# Isolation entre sociétés des situations et des documents d'exécution
Statut : livrée (non déployée)

Demande d'Emmanuel du 2026-12-16 (sujet 1, prioritaire, sécurité), avancée sans validation préalable de la spec à sa demande. Voie complète. Zones critiques « montants et TVA » (`executions.py`, `contracts.py`, `quotes.py`) et règle « isolation » (chaque requête filtre par `organization_id`).

**Livré** sur `beta` (base `b7e8a92`) : `d84cc0f` (T0, tests seuls, SHA rouge, exécution 49675569213 : 33 échecs sur l'assertion de fuite), `42702ab` (T1), `9e04049` (T2), `27922e7` (T3), `449bd34` (T4), `246a15a` (T5, contrôles GitHub verts, exécution 49678013295), chacun relu et accepté. Aucune migration, aucune donnée modifiée, aucun écran ni Factur-X changé. **Non déployé** : la lecture seule « Documents déjà enregistrés » est à lancer avant ; `beta` porte aussi `0032`, non autorisée. Écarts entre prévu et livré : section « Écarts » en fin de spec. Chiffres des exécutions transmis par l'orchestrateur ; l'analyste a lu le code à `246a15a` (services, tests), sans accès à `git diff`.

## Besoin

Une société qui crée une situation depuis un contrat, ou qui passe à la main un identifiant de devis, de contrat, de client ou de document, ne doit jamais voir entrer dans ses documents des données d'une autre société, ni en lire, ni en modifier. Aujourd'hui, lu dans le code et jamais reproduit, une société peut rattacher à son contrat le BPU d'une autre et voir ses lignes (libellés, quantités, prix) reprises dans sa situation.

## Constat avant correction, lu dans le code (`beta`, `8e363d8`)

1. **Fuite principale (lue, non reproduite).** `POST /api/v1/contracts` enregistre `bpu_quote_id` sans vérifier qu'il appartient à la société (`services/contracts.py` lignes 77 à 118 ; `PATCH` : lignes 160 à 182, même défaut). Ensuite, `POST /api/v1/executions/from-contract/{id}` lit les lignes du BPU et des avenants sans filtre de société (`services/executions.py` lignes 1184 à 1196) : la société A obtient dans sa situation les lignes du BPU de la société B, puis les lit par `GET /executions/{id}`.
2. **Injection par un avenant.** `POST /api/v1/quotes` enregistre `contract_id` sans contrôle (`quotes.py` lignes 221 à 262) : la société B peut créer un avenant accepté rattaché au contrat de A, que `from-contract` de A reprend (même requête, lignes 1184 à 1196). L'acceptation de ce devis par B réécrit aussi le budget du contrat de A (`_update_contract_budget`, `quotes.py` lignes 749 à 761, sans filtre).
3. **Relevé R6 confirmé.** Dans `create_from_contract`, le contrôle du brouillon existant (lignes 1171 à 1177) et le calcul de `situation_number` (lignes 1202 à 1209) comptent les situations de toutes les sociétés qui portent ce `contract_id` ; `get_linked_documents` et `get_chain` lisent sans filtre (détail au recensement).
4. **Identifiants passés à la main.** `POST /api/v1/executions` et `PATCH` enregistrent `client_id`, `source_quote_id`, `contract_id`, `billing_profile_id` et, par ligne, `source_quote_id` et `product_id` sans contrôle ; `GET /executions/{id}` rend ensuite le nom du client, le numéro du devis et la référence du contrat de l'autre société (jointures sans filtre, lignes 555 à 559). Facturer ce document met à jour les totaux du contrat de l'autre société (`update_contract_totals`, `contracts.py` lignes 258 à 275, sans filtre).
5. **Liens entre documents.** `POST /executions/{id}/links` relie deux documents sans vérifier qu'ils appartiennent à la société ; `GET /executions/{id}/links` répond pour n'importe quel identifiant et rend le numéro, les totaux et le nom du client de l'autre document.
6. **Aujourd'hui, un identifiant qui n'existe nulle part** (UUID jamais créé) dans le corps d'une requête provoque une violation de clé étrangère, donc une erreur 500 ; un identifiant d'une autre société est accepté (201). Les deux réponses diffèrent : l'existence d'un objet d'une autre société se devine.

### RLS PostgreSQL : ne protège rien, ni en test ni, par déduction, sur le serveur

- La RLS n'est activée que sur 20 tables par la migration `0001` (`invoices`, `quotes`, `clients`, `products`...), politique `org_isolation` fondée sur `auth.uid()` (réglage `request.jwt.claim.sub`). `execution_documents`, `execution_lines`, `execution_links`, `contracts`, `quote_lines`, `billing_profiles`, `bank_accounts` n'ont aucune RLS. Aucune autre migration n'en ajoute (recherche dans `backend/migrations/`).
- L'application ne règle jamais `request.jwt.claim.sub` (`core/database.py` : session simple, aucun `SET`).
- En test (`verification.yml`), l'application et les migrations se connectent avec le rôle `kerpta`, créé comme `POSTGRES_USER` par l'image officielle PostgreSQL, donc **superutilisateur** : il contourne toute RLS, `FORCE ROW LEVEL SECURITY` compris. Il est aussi propriétaire des tables (il lance les migrations), ce qui la contourne aussi sans `FORCE`. Déduit du workflow et de la documentation de l'image, non exécuté.
- Sur le serveur : relevé « RLS contournée (connexion superutilisateur) » du tableau, non revérifié.
- Conséquence : l'isolation repose entièrement sur les filtres `organization_id` du code. Le test de ce sujet prouve le comportement de l'application, pas celui de la RLS. Rendre la RLS effective (rôle non superutilisateur, politiques sur les tables manquantes, réglage par requête) est un sujet séparé (question 3).

## Recensement des chemins (services et routes)

Colonnes : chemin ; où (fichier:lignes) ; requête ou écriture fautive ; défaut (oui : une donnée d'une autre société entre, est lue ou est modifiée ; règle : requête sans filtre, identifiant déjà contrôlé, aucune fuite) ; suite.

### Documents d'exécution (`services/executions.py`, `api/routes/executions.py`)

| Chemin | Où | Requête ou écriture fautive | Défaut | Suite |
|---|---|---|---|---|
| `POST /executions` (`create_execution`) | route 51-57 ; service 598-714 | `INSERT` 623-663 : `client_id`, `source_quote_id`, `contract_id`, `billing_profile_id` non contrôlés ; `INSERT` des lignes 668-711 : `source_quote_id`, `product_id` non contrôlés | oui | corrigé ici (règle I1) |
| `PATCH /executions/{id}` (`update_execution`) | route 69-76 ; service 717-845 | `UPDATE` 761-772 : `client_id`, `billing_profile_id` non contrôlés ; lignes renvoyées : `source_quote_id`, `product_id` | oui | corrigé ici (I1) |
| `POST /executions/from-contract/{id}` (`create_from_contract`) | route 179-186 ; service 1143-1274 | contrat lu avec filtre (1152-1162) ; brouillon existant 1171-1177, lignes du BPU et des avenants 1184-1196, `situation_number` 1202-1209 sans filtre ; `UPDATE situation_number` 1264-1271 sans filtre (identifiant issu de la création) | oui | corrigé ici (I2, I3) |
| `POST /executions/from-quote/{id}` (`create_from_quote`) | route 159-166 ; service 961-1054 | devis lu avec filtre (970-981) ; lignes 985-996 lues par `quote_id` seul ; `client_id`, `contract_id`, `billing_profile_id` du devis recopiés sans contrôle | oui si le devis porte un identifiant d'une autre société (possible par `POST /quotes`) ; lignes : règle | corrigé ici (I2) |
| `POST /quotes/{id}/accept` et `/invoice` (`accept_quote`, `invoice_quote`) | route quotes 111-135 ; `quotes.py` 459-553 | crée par `create_from_quote` (ci-dessus) ; `_update_contract_budget` 749-761 (appel 489-490) : `UPDATE contracts WHERE id` sans filtre, somme des devis de toutes les sociétés ; lecture de `assigned_to` 499-502 par `id` seul | oui (écriture dans le contrat d'une autre société) ; `assigned_to` : règle | corrigé ici (I3) |
| `POST /executions/from-execution/{id}` (`create_from_execution`) | route 169-176 ; service 1057-1140 | source lue avec filtre ; quantités déjà livrées 1071-1085 : BL liés lus sans filtre de société | oui (un BL d'une autre société relié par lien compte dans le restant) | corrigé ici (I2) |
| `POST /executions/{id}/duplicate` (`duplicate_execution`) | route 107-113 ; service 896-934 | recopie `client_id`, `source_quote_id`, `contract_id`, `billing_profile_id` et les `source_quote_id`, `product_id` des lignes du document lu | oui si le document porte déjà un identifiant d'une autre société | corrigé ici (I2) |
| `POST /executions/{id}/invoice` (`invoice_execution`) | route 97-104 ; service 1280-1407 | document lu avec filtre ; `client_id`, `quote_id`, `contract_id` passés à `create_invoice` (1366-1378) sans contrôle ; `UPDATE execution_documents` 1386-1393 par `id` seul ; `update_contract_totals` (`contracts.py` 258-275) : `UPDATE contracts WHERE id` et sommes sur `quotes` et `execution_documents` sans filtre | oui (écriture dans le contrat d'une autre société, identifiants recopiés sur la facture) | corrigé ici (I2, I3) |
| `POST /executions/{id}/links` (`create_link`) | route 137-144 ; service 1413-1439 | `INSERT execution_links` sans vérifier ni le document du chemin ni `execution_b_id` | oui | corrigé ici (I1) |
| `GET /executions/{id}/links` (`get_linked_documents`, aussi appelé par `get_execution`) | route 128-134 ; service 1442-1479 | liens lus pour tout identifiant (1446-1455) ; autre document lu sans filtre (1460-1471) : numéro, statut, totaux, nom du client | oui (lecture directe par identifiant) | corrigé ici (I1, I2) |
| `GET /executions/{id}/chain` (`get_chain`) | route 147-153 ; service 1482-1545 | document lu avec filtre ; devis 1492-1499 et facture 1534-1541 lus par `id` seul | oui si le document porte un identifiant d'une autre société | corrigé ici (I2) |
| `GET /executions/{id}` (`get_execution`) | route 60-66 ; service 536-595 | jointures `quotes`, `contracts`, `invoices`, `clients` 555-559 sans condition de société ; lignes 570-585 lues par l'identifiant du document déjà contrôlé | oui (numéro, référence, nom d'une autre société) ; lignes : règle tenue par le document parent | corrigé ici (I2) |
| `GET /executions`, `GET /contracts/{id}/executions` (`list_executions`) | routes 29-48 et contracts 97-112 ; service 451-533 | jointure `clients` 495 et 517 sans condition de société | oui (nom du client) | corrigé ici (I2) |
| Valider, supprimer, archiver | service 848-876, 879-893, 937-955 | filtrés ; un identifiant d'une autre société reçoit déjà la même réponse qu'un identifiant inexistant (409, 409, `count: 0`) | non | rien |
| `_previous_by_line`, `_market_discounts`, `_next_number` | 158-200, 296-342, 45-69 | filtrés | non | rien |

### Contrats (`services/contracts.py`, `api/routes/contracts.py`)

| Chemin | Où | Requête ou écriture fautive | Défaut | Suite |
|---|---|---|---|---|
| `POST /contracts` (`create_contract`) | route 42-48 ; service 77-118 | `client_id` (103) et `bpu_quote_id` (112) non contrôlés | oui (entrée de la fuite principale) | corrigé ici (I1) |
| `PATCH /contracts/{id}` (`update_contract`) | route 60-67 ; service 160-182 | `bpu_quote_id` non contrôlé | oui | corrigé ici (I1) |
| `update_contract_totals` | 258-275 | voir `invoice_execution` | oui | corrigé ici (I3) |
| `POST /quotes/{id}/convert-to-contract` (`create_contract_from_quote`) | route quotes 158-165 ; service 278-334 | devis lu avec filtre ; `UPDATE quotes` 328-331 par `id` seul | règle | corrigé ici (filtre ajouté) |
| `supplier_id` de `POST /contracts` | 104 | non contrôlé ; lu par aucune route | règle (aucune donnée lue) | tableau : aucun écran Fournisseurs, rien n'entre dans un document d'exécution |
| `GET /contracts/{id}`, `GET /contracts` | 121-157, 54-71 | comptes de devis, documents et factures 135-137 et jointure `clients` 65, 139 sans condition de société | oui pour des liens déjà en base (le sujet ferme leur création) | tableau : lecture de contrat, hors création et facturation des documents d'exécution |
| `DELETE /contracts/{id}` | 190-193 | factures comptées sans filtre : un contrat d'une autre société avec factures répond 409, un identifiant inexistant 404 | oui (existence révélée) | tableau : suppression, hors création et facturation ; correction d'une ligne, sujet isolation suivant |

### Devis (`services/quotes.py`, `api/routes/quotes.py`)

| Chemin | Où | Requête ou écriture fautive | Défaut | Suite |
|---|---|---|---|---|
| `POST /quotes` (`create_quote`) | route 70-77 ; service 182-298 | `client_id`, `contract_id`, `bpu_source_id`, `billing_profile_id` non contrôlés (242-250) ; `avenant_number` 210-219 compté sur toutes les sociétés | oui (avenant injecté dans le contrat d'une autre société ; identifiants recopiés dans un document d'exécution à l'acceptation) | corrigé ici (I1, I3) |
| `PATCH /quotes/{id}` (`update_quote`) | route 90-98 ; service 344-439 | `client_id`, `billing_profile_id` non contrôlés | oui (recopiés dans le document d'exécution à l'acceptation) | corrigé ici (I1) |
| `GET /quotes`, `GET /quotes/{id}` | 170, 318 | jointure `clients` sans condition de société | oui pour des liens déjà en base | tableau : lecture de devis, hors exécution |
| `POST /quotes/{id}/duplicate` | 586-610 | `INSERT ... SELECT FROM quotes WHERE id` sans filtre | règle (déjà au tableau) | tableau (inchangé) |
| `_create_invoice_from_quote` | 689-746 | code mort (RB5) | non | tableau (inchangé) |

### Factures (`services/invoices.py`, `api/routes/invoices.py`) et réglages (`services/billing.py`)

| Chemin | Où | Requête ou écriture fautive | Défaut | Suite |
|---|---|---|---|---|
| `invoice_execution` vers `create_invoice` | `invoices.py` 401-564 | `billing_profile_id` non transmis par `invoice_execution` : profil par défaut de la société, lu avec filtre ; nom du client lu avec filtre | non par ce chemin | rien (les identifiants recopiés sont traités par I2 côté exécution) |
| `POST /invoices`, `PATCH /invoices/{id}` | route 57-86 ; service 401-564, 619-736 | `client_id`, `quote_id`, `contract_id`, `execution_document_id`, `billing_profile_id` non contrôlés ; nom du profil 440-447 et **IBAN, BIC, banque** 450-463 lus par `billing_profile_id` seul ; mentions légales du profil 796-806 (`_build_snapshots`) | oui : l'IBAN d'une autre société est recopié sur la facture | **tableau, prioritaire** : facturation directe, pas un document d'exécution (Q1 du sujet E) ; question 1 |
| `GET /invoices`, `GET /invoices/{id}` | 388, 575 et 592 | `COALESCE(i.client_name, c.name)` sans condition de société sur `c` | oui pour des liens déjà en base | tableau, avec la ligne précédente |
| `POST /invoices/{id}/credit-note` | 1053-1056 | `UPDATE invoices` par `id` seul (facture déjà contrôlée) | règle | tableau |
| Profils de facturation (`billing.py`) | 1269-1319, 1322-1348 | `bank_account_id` non contrôlé ; `pdf.py` 194-196 joint `bank_accounts` sans condition de société | oui (IBAN d'une autre société imprimé) | tableau, avec `POST /invoices` |
| Autres fonctions de `billing.py` | toutes | réglages filtrés, aucun identifiant de devis, de contrat ou de document | non | rien |

## Comportement attendu

### Règle I1. Identifiant passé par une requête

Tout identifiant reçu dans le chemin ou dans le corps d'une des routes corrigées ici (tableaux ci-dessus, « corrigé ici (I1) ») qui désigne un objet d'une autre société reçoit **exactement la réponse d'un identifiant qui n'existe nulle part** :

- même code HTTP, 404 ;
- même corps JSON, `{"detail": "<message>"}`, message selon l'objet désigné, texte existant repris à l'identique :

| Champ | Message |
|---|---|
| `client_id` | `Client introuvable` |
| `source_quote_id`, `bpu_quote_id`, `bpu_source_id`, `source_quote_id` d'une ligne | `Devis introuvable` |
| `contract_id` | `Contrat introuvable` |
| `billing_profile_id` | `Profil introuvable` |
| `product_id` d'une ligne | `Article introuvable` |
| identifiant du chemin ou `execution_b_id` des liens | `Document d'execution introuvable` |

- rien n'est écrit, aucun numéro n'est consommé (le document suivant de la société reçoit le numéro qu'il aurait reçu sans la tentative), aucune ligne d'une autre société n'est modifiée ;
- le refus a lieu avant tout calcul qui pourrait répondre autrement (pas de 422 de montant avant le 404) : seul l'ordre des contrôles d'identifiants détermine le message quand plusieurs identifiants sont faux ; cet ordre est le même pour un identifiant d'une autre société et pour un identifiant inexistant.

Avant ce sujet, un identifiant inexistant dans le corps donnait 500 (clé étrangère) : il reçoit désormais lui aussi ce 404. Un identifiant vide (`null` ou chaîne vide `""`) n'est pas contrôlé et garde la réponse d'avant ce sujet. Un identifiant mal formé (pas un UUID) n'est pas concerné (D9).

Réalisation : une seule fonction, `assert_owned(org_id, db, *refs)` de `services/executions.py` (registre `_NOT_FOUND` table -> message, une requête par table, premier identifiant faux dans l'ordre des `refs`), appelée par `create_execution`, `update_execution`, `create_link`, `get_linked_documents` (`services/executions.py`), `create_contract`, `update_contract` (`services/contracts.py`), `create_quote`, `update_quote` (`services/quotes.py`). Ordre des contrôles : `POST /executions` client, devis, contrat, profil, puis par ligne devis et article ; `PATCH /executions` (après le 404 du document et le 409 du statut) client, profil, lignes ; liens : document du chemin puis `execution_b_id` (avant l'écriture, donc 404 et non 409) ; `POST /contracts` client puis BPU ; `PATCH /contracts` (après le 422 « Aucun champ ») BPU ; `POST /quotes` client, contrat, BPU source, profil ; `PATCH /quotes` (après le 404 et le 409 du statut) client, profil.

### Règle I2. Lien déjà enregistré vers une autre société

Un document de la société peut porter en base un identifiant d'une autre société (écrit avant ce sujet, ou inséré à la main). Il est lu **comme si l'objet n'existait pas**, sans erreur :

- lectures (`GET /executions`, `GET /executions/{id}`, `/links`, `/chain`) : l'identifiant vaut `null`, ainsi que le nom, le numéro, la référence ou les totaux qui en dépendent ; un lien vers un document d'une autre société n'apparaît pas ;
- `from-contract` : un BPU d'une autre société vaut « pas de BPU » (422 `Le contrat n'a pas de BPU rattache`, comme un contrat sans BPU) ; les avenants d'une autre société sont ignorés ; les situations d'une autre société ne comptent ni dans le contrôle du brouillon existant (409) ni dans `situation_number` ;
- `from-execution` : un BL d'une autre société relié à la commande ne compte pas dans les quantités déjà livrées ;
- créations dérivées (`from-quote`, `accept`, `from-contract`, `from-execution`, `duplicate`) et facturation (`invoice_execution`) : un identifiant d'une autre société n'est jamais recopié (il devient `null`) ; exception, le client, obligatoire pour un document d'exécution et pour une facture : s'il appartient à une autre société, la création ou la facturation répond 404 `Client introuvable` et rien n'est écrit (D3) ;
- les données d'une autre société restent inchangées en base ; ce sujet ne corrige aucun lien déjà enregistré.

Réalisation : chaque lien est lu par un `LEFT JOIN` qui porte la condition de société, et la réponse rend l'identifiant de la table jointe (`_CLIENT_JOIN`, `_DOC_JOINS`, `_DOC_REFS` de `services/executions.py` ; jointures `quotes` et `products` des lignes sur `:org_id`). Le client obligatoire d'une création dérivée ou d'une facture passe par `_doc_client` (404 `Client introuvable`). Conséquences visibles, voulues par la règle : la recherche de `GET /executions` (`search`) ne trouve plus un document par le nom d'un client d'une autre société ; une ligne dont le devis d'origine est d'une autre société n'est plus marquée ligne Remise (`is_discount` faux) ; en facturation `by_origin`, une telle ligne va dans le groupe sans devis ; `/chain` d'un document dont le devis source est d'une autre société regroupe par son contrat, sinon le document seul.

### Règle I3. Aucune écriture dans une autre société

Aucune requête de ces chemins ne modifie une ligne d'une autre société : `update_contract_totals` et `_update_contract_budget` ne touchent que le contrat de la société et ne somment que ses devis et ses documents ; le `situation_number` et le statut `invoiced` ne sont posés que sur le document de la société ; `avenant_number` ne compte que les avenants de la société.

### Règle I4. Requêtes de ces chemins

Chaque requête modifiée ou relevée ci-dessus filtre par `organization_id`, directement, ou par le document parent quand la table n'a pas cette colonne (`execution_lines`, `execution_links`, `quote_lines`) et que le parent est contrôlé dans la même fonction (D12).

### Pour une société seule

Rien ne change : mêmes réponses, mêmes montants, mêmes numéros, mêmes écrans. Aucun écran n'envoie d'identifiant d'une autre société ; aucun message nouveau n'apparaît à l'écran en usage normal.

## Critères d'acceptation

Fichier de test nouveau : `backend/tests/test_isolation_executions.py` (nom au choix de l'architecte, avec un éventuel module d'aide non collecté). Fixtures `db` et `main_client` de `backend/tests/conftest.py` (D5), base jetable du job `backend`, deux sociétés A et B ayant chacune un membre propriétaire, un client, un profil de facturation, un article, un devis, un BPU à lignes reconnaissables (libellés « Ligne B secrète ... », montants distincts de ceux de A) et un contrat. « Inexistant » = UUID tiré au hasard, jamais inséré.

### CA1. Preuve du défaut (rouge, puis vert sans modification)

- [x] **CA1.0** Les tests de CA1.1 à CA1.10 sont commités seuls (aucun code applicatif) et poussés sur `beta` ; les contrôles GitHub de ce SHA (« SHA rouge ») sont rouges dans le job `backend` et ne nomment en échec que des tests de ce fichier, chacun sur une assertion qui constate le défaut (pas sur une erreur de préparation) ; le job `frontend` est vert. Les fichiers ajoutés par ce commit ne sont plus modifiés : `git diff <SHA rouge> <SHA final> -- <ces fichiers>` est vide. Un test de CA1 vert sur le SHA rouge est signalé à l'analyste (pas de défaut à prouver), jamais réécrit pour devenir rouge.
- [x] **CA1.1** BPU d'une autre société par l'API : A envoie `POST /contracts` avec `bpu_quote_id` = BPU de B, puis avec un inexistant : les deux réponses sont identiques, `404 {"detail": "Devis introuvable"}` ; aucun contrat créé chez A, prochain `CT` de A inchangé. Même chose pour `PATCH /contracts/{contrat de A}` (contrat inchangé) et pour `client_id` = client de B (`Client introuvable`).
- [x] **CA1.2** BPU d'une autre société déjà en base : contrat de A dont `bpu_quote_id` = BPU de B (inséré par le test). `POST /executions/from-contract/{contrat}` en `progress` puis en `order` répond comme pour un contrat de A sans BPU, `422 {"detail": "Le contrat n'a pas de BPU rattache"}` ; aucun document créé ; aucun libellé, montant ou identifiant de B dans aucune réponse.
- [x] **CA1.3** Avenant d'une autre société : avenant accepté de B, à lignes reconnaissables, rattaché en base au contrat de A (qui a son propre BPU). La situation créée par `from-contract` de A ne contient que les lignes du BPU de A (libellés, `total_contract`, nombre de lignes égaux à ceux d'un contrat sans avenant de B). Et B ne peut pas créer cet avenant par l'API : `POST /quotes` de B avec `contract_id` = contrat de A, `is_avenant` vrai, répond comme un inexistant, `404 {"detail": "Contrat introuvable"}`.
- [x] **CA1.4** Situations d'une autre société sur le même contrat : un brouillon de situation de B et une situation validée de B de `situation_number` 5, portant en base le `contract_id` du contrat de A. `from-contract` de A répond 201 (pas 409) et sa situation a `situation_number` = 1.
- [x] **CA1.5** `POST /executions` de A avec, tour à tour, `client_id`, `source_quote_id`, `contract_id`, `billing_profile_id`, `lines[0].source_quote_id`, `lines[0].product_id` de B, puis inexistants : réponses identiques deux à deux, 404 et message de la règle I1 ; aucun document créé, prochain `SA` et `BC` de A inchangés. `PATCH /executions/{brouillon de A}` avec `client_id`, `billing_profile_id`, ligne à `source_quote_id` ou `product_id` de B : même règle, brouillon inchangé (lignes et totaux).
- [x] **CA1.6** `POST /quotes` de A avec `client_id`, `bpu_source_id`, `billing_profile_id` de B, et `PATCH /quotes/{devis de A}` avec `client_id`, `billing_profile_id` de B : réponses identiques à celles d'un inexistant (404, message de la règle I1) ; rien n'est écrit.
- [x] **CA1.7** Liens : `POST /executions/{document de A}/links` avec `execution_b_id` = document de B, et `POST /executions/{document de B}/links` par A : chacun identique au même appel avec un inexistant, `404 {"detail": "Document d'execution introuvable"}`, aucun lien créé ; `GET /executions/{document de B}/links` par A : identique à un inexistant, même 404. Un lien A-B inséré en base n'apparaît ni dans `GET /executions/{document de A}/links` ni dans `linked_documents` de `GET /executions/{document de A}` (ni le numéro, ni les totaux, ni le nom du client de B).
- [x] **CA1.8** Quantités livrées : commande de A de 10 unités ; BL validé de B de 4 unités sur la même ligne, relié en base à la commande. Le BL créé par `from-execution` de A propose 10 unités.
- [x] **CA1.9** Aucune écriture chez l'autre : (a) situation validée de A dont `contract_id` est, en base, le contrat de B : sa facturation laisse le contrat de B identique (`total_budget`, `total_invoiced`, `updated_at`) et la facture créée a `contract_id` nul ; (b) devis de B rattaché en base au contrat de A, accepté par B : le contrat de A est identique avant et après.
- [x] **CA1.10** Lectures : document de A portant en base le `client_id`, le `source_quote_id`, le `contract_id` et l'`invoice_id` d'objets de B. `GET /executions/{id}`, `GET /executions` et `GET /executions/{id}/chain` ne contiennent aucun nom, numéro, référence ni total de B ; ces identifiants et `client_name`, `source_quote_number`, `contract_reference`, `invoice_number` valent `null`, `chain.quote` et `chain.invoice` aussi.

### CA2. Fonctionnement normal d'une société seule

- [x] **CA2.1** Tous les tests existants de `backend/tests/` et de `scripts/` passent sur le SHA final, sans qu'aucun fichier de test existant ait été modifié (`git diff <base du sujet> <SHA final> -- backend/tests/ scripts/` ne montre que des fichiers ajoutés). Les 14 tests désactivés restent ceux d'avant.
- [x] **CA2.2** Le fichier nouveau contient aussi, verts sur le SHA rouge comme sur le SHA final, les mêmes parcours avec les identifiants de la société elle-même : contrat avec son BPU et son client, `from-contract` (lignes du BPU et des avenants acceptés de A, `situation_number` 1 puis 2), `POST` et `PATCH /executions` avec ses propres client, devis, contrat, profil, article, `POST /quotes` avenant sur son contrat (numéro d'avenant 1 puis 2), liens entre deux de ses documents, BL depuis sa commande (restant), facturation qui met à jour son contrat. Ils protègent contre un refus de trop.
- [x] **CA2.3** Job `frontend` vert sur le SHA final ; aucun fichier de `frontend/` modifié.

### CA3. Données et base

- [x] **CA3.1** Aucun fichier ajouté ni modifié dans `backend/migrations/` ; tête Alembic inchangée (`0032`).
- [x] **CA3.2** Dans les tests de CA1, les lignes de B (devis, lignes de devis, contrat, documents, lignes, liens, factures) lues avant et après chaque tentative de A sont identiques, `updated_at` compris.
- [x] **CA3.3** Aucun code de ce sujet ne corrige ni ne supprime un lien déjà enregistré (lecture du diff par le relecteur).

### CA4. Fin

- [x] **CA4.1** Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta` ; `python3 scripts/ci_status.py` sort à 0 sur ce SHA ; `usine.py verif` réussie. Preuve (transmise par l'orchestrateur) : `usine.py verif` réussie sur `246a15a`, dernier commit de code (exécution 49678013295), et sur `64c688e`, clôture des specs (exécution 49680915031, `frontend` et `backend` verts).
- [x] **CA4.2** Specs à jour à la clôture (section « Specs de référence concernées ») ; relevés hors périmètre au tableau. Clôture du 2026-12-16 : 05, 15, 18, `.claude/rules/testing.md`, tableau ; 01, 00 et la fiche (section 6) inchangés (voir « Écarts »).

### Preuves

- CA1.0 : SHA rouge `d84cc0f`, exécution 49675569213, 33 échecs sur l'assertion de fuite (décompte de l'orchestrateur ; résultat du job `frontend` sur ce SHA non transmis). Fichiers du commit rouge : `backend/tests/isolation_support.py`, `backend/tests/test_isolation_executions.py` (16 fonctions de CA1, paramétrées, 6 parcours de société seule, `test_gardes_existantes`) ; inchangés jusqu'à `246a15a` d'après la revue.
- Tests de T1 à T5 : `backend/tests/test_isolation_rules.py` (15 fonctions : `assert_owned` direct, ordre des refus, refus avant le 422 d'un pourcentage, duplication et facturation au client d'une autre société, `from-quote` et `accept`, `from-contract` au client ou à l'article d'une autre société, totaux et budget du contrat, numéro d'avenant, `bpu_quote_id` vidé, ordre client puis BPU).
- CA2.1 : `test_progress_discount.py::test_remise_d_un_devis_d_une_autre_organisation_jamais_lue` rouge sur T1 et T2, vert sur T3 sans modification (écart E2).
- CA2.3, CA3.1, CA3.3 : lecture du diff par le relecteur (revue acceptée de chaque tâche).

## Hors périmètre

- `POST` et `PATCH /invoices` (dont l'IBAN d'une autre société recopié par `billing_profile_id`), profils de facturation (`bank_account_id`), jointure des comptes bancaires de `pdf.py` : facturation directe, pas un document d'exécution ; au tableau, prioritaire (question 1).
- Lectures de devis, de contrats et de factures sur des liens déjà en base, `DELETE /contracts` (existence révélée), `supplier_id`, `duplicate_quote`, `create_credit_note` : au tableau (recensement).
- Contrainte en base interdisant un lien entre sociétés (clé étrangère composée avec `organization_id`) : migration, exclue par la demande (question 2).
- RLS effective (question 3).
- Correction des liens déjà enregistrés : aucune donnée existante n'est modifiée ; lecture préalable ci-dessous.
- Identifiant mal formé (pas un UUID) : réponse actuelle inchangée (D9) ; droits par rôle sur les routes d'exécution et de contrat (aucune `require_permission`, au tableau) ; écrans.

## Documents déjà enregistrés

Le sujet ne modifie aucune donnée. Avant le déploiement, lecture seule sur le serveur (orchestrateur ou exploitant, transaction `READ ONLY`, aucun nom ni numéro affiché) :

```sql
SELECT 'execution-client' AS lien, COUNT(*) FROM execution_documents d JOIN clients x ON x.id = d.client_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'execution-devis', COUNT(*) FROM execution_documents d JOIN quotes x ON x.id = d.source_quote_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'execution-contrat', COUNT(*) FROM execution_documents d JOIN contracts x ON x.id = d.contract_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'execution-facture', COUNT(*) FROM execution_documents d JOIN invoices x ON x.id = d.invoice_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'execution-profil', COUNT(*) FROM execution_documents d JOIN billing_profiles x ON x.id = d.billing_profile_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'ligne-devis', COUNT(*) FROM execution_lines l JOIN execution_documents d ON d.id = l.execution_document_id JOIN quotes x ON x.id = l.source_quote_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'ligne-article', COUNT(*) FROM execution_lines l JOIN execution_documents d ON d.id = l.execution_document_id JOIN products x ON x.id = l.product_id WHERE x.organization_id <> d.organization_id
UNION ALL SELECT 'lien', COUNT(*) FROM execution_links k JOIN execution_documents a ON a.id = k.execution_a_id JOIN execution_documents b ON b.id = k.execution_b_id WHERE a.organization_id <> b.organization_id
UNION ALL SELECT 'contrat-bpu', COUNT(*) FROM contracts c JOIN quotes x ON x.id = c.bpu_quote_id WHERE x.organization_id <> c.organization_id
UNION ALL SELECT 'contrat-client', COUNT(*) FROM contracts c JOIN clients x ON x.id = c.client_id WHERE x.organization_id <> c.organization_id
UNION ALL SELECT 'devis-contrat', COUNT(*) FROM quotes q JOIN contracts x ON x.id = q.contract_id WHERE x.organization_id <> q.organization_id
UNION ALL SELECT 'devis-bpu-source', COUNT(*) FROM quotes q JOIN quotes x ON x.id = q.bpu_source_id WHERE x.organization_id <> q.organization_id
UNION ALL SELECT 'devis-client', COUNT(*) FROM quotes q JOIN clients x ON x.id = q.client_id WHERE x.organization_id <> q.organization_id
UNION ALL SELECT 'devis-profil', COUNT(*) FROM quotes q JOIN billing_profiles x ON x.id = q.billing_profile_id WHERE x.organization_id <> q.organization_id
UNION ALL SELECT 'facture-profil', COUNT(*) FROM invoices i JOIN billing_profiles x ON x.id = i.billing_profile_id WHERE x.organization_id <> i.organization_id;
```

Attendu : 0 partout (une seule société sur le serveur de test à la lecture du 2026-12-14). Si c'est le cas, rien à décider ; sinon Emmanuel décide, lien par lien, dans un sujet séparé (une facture validée ne se modifie pas). D'ici là, ces liens sont neutralisés à la lecture par la règle I2.

## Contrats touchés

- Réponses HTTP nouvelles, 404 avec les messages de la règle I1 : `POST` et `PATCH /executions`, `POST /executions/{id}/links`, `GET /executions/{id}/links` (identifiant inexistant : 404 au lieu de 200 `[]`, D4), `POST` et `PATCH /contracts`, `POST` et `PATCH /quotes` ; 404 `Client introuvable` possible sur les créations dérivées et `POST /executions/{id}/invoice` pour un document dont le client est d'une autre société (D3).
- Valeurs `null` dans `ExecutionOut`, `ExecutionDetailOut`, `ExecutionChainOut` pour les liens vers une autre société ; schémas inchangés.
- `situation_number`, `total_budget`, `total_invoiced`, `avenant_number` : calculés sur la seule société.
- Aucun schéma de base, aucun format de fichier, aucun écran, aucun montant d'une société seule.

## Zones critiques concernées

- Montants et TVA : `services/executions.py`, `contracts.py`, `quotes.py` (barrière : test dans le même commit, ou dérogation motivée par le SHA rouge de CA1.0, comme aux sujets précédents). `invoices.py` et `billing.py` ne devraient pas être modifiés.
- Isolation et droits : règle « chaque requête filtre par `organization_id` » ; `core/` ne devrait pas être modifié (si l'architecte y place un contrôle commun, test obligatoire).

## Specs de référence concernées (clôture)

- `docs/Agent/05 - Utilisateurs & Droits.md` : règles I1 à I3 (identifiant d'une autre société traité comme inexistant ; liens enregistrés lus comme absents ; aucune écriture chez une autre société) ; constat RLS.
- `docs/Agent/18 - Documents d'Execution.md` : règle 8 précisée (filtre direct ou par le parent contrôlé), routes et réponses 404, liens, `from-execution`, facturation, règle 3 (`situation_number` par société).
- `docs/Agent/15 - Contrats & Situations.md` : `from-contract` (BPU et avenants de la société seule, BPU d'une autre société = pas de BPU), `POST`/`PATCH /contracts`, totaux du contrat.
- `docs/Agent/01 - Vision & Modules.md` : seulement si elle décrit ces chemins (à vérifier à la clôture). `06` (Factur-X) et `19b` (écran) : inchangées, rien ne change à l'écran ni dans le XML.
- `docs/Agent/00 - Contexte Implémenté.md`, fiche section 6 (tests), `.claude/rules/testing.md` (fichier de test d'isolation), tableau.

## Décisions prises pour Emmanuel

- **D1. Réponse à un identifiant d'une autre société** : 404 et message existant de l'objet, identique octet pour octet à celle d'un identifiant inexistant, qui passe lui aussi de 500 à 404. Raison : c'est le sens de « comme si le document n'existait pas » ; 404 est déjà la réponse des routes qui reçoivent ces identifiants dans le chemin.
- **D2. Liens déjà en base lus comme absents (`null`), sans erreur.** Raison : même choix que le sujet E (source d'une facture) ; aucune donnée modifiée, rien de l'autre société révélé, et la société n'est pas bloquée sur ses propres documents.
- **D3. Client d'une autre société sur une création dérivée ou une facturation : refus 404 `Client introuvable`.** Raison : le client est obligatoire, on ne peut pas le mettre à `null` ; refuser sans rien écrire est le plus prudent. Cas atteignable seulement par des données déjà fausses (aucune attendue, lecture préalable).
- **D4. `GET /executions/{id}/links` sur un identifiant inexistant : 404 au lieu de 200 `[]`.** Raison : même réponse que `GET /executions/{id}` ; aucun écran n'appelle cette route avec un identifiant inconnu.
- **D5. Fixture `main_client` plutôt que `client`.** Raison : `client` ne monte que les routes `organizations` et `ai` ; `main_client` (même `conftest.py`) monte l'application réelle, comme les tests d'isolation existants (`test_invoice_source.py`, `test_progress_cumulative.py`).
- **D6. Périmètre** : documents d'exécution, contrats (BPU, client, totaux) et devis (identifiants recopiés dans un document d'exécution, budget du contrat, numéro d'avenant). Factures saisies, profils de facturation et PDF portés au tableau, en priorité. Raison : la demande vise la création et la facturation des documents d'exécution ; le plus petit sujet qui ferme toutes les entrées de données d'une autre société dans une situation.
- **D7. Aucune contrainte en base** : la demande exclut les migrations ; la protection est dans le code, prouvée par le test.
- **D8. La RLS n'est pas utilisée comme protection** dans ce sujet (constat ci-dessus).
- **D9. Identifiant mal formé** : hors périmètre, ce n'est pas une donnée d'une autre société ; réponse actuelle inchangée.
- **D10. `source_line_id` des lignes non contrôlé** : pas de clé étrangère, aucune donnée lue par lui ; il ne sert que de clé de cumul entre situations de la même société (déjà filtrées).
- **D11. `product_id` des lignes d'exécution contrôlé** (`Article introuvable`) : c'est un identifiant passé à la main dans une situation ; même contrôle que les autres, sans coût.
- **D12. Tables sans `organization_id`** (`execution_lines`, `execution_links`, `quote_lines`) : filtrées par le document parent contrôlé dans la même fonction ; la règle 8 de la spec 18 est précisée en ce sens à la clôture. Toutes les requêtes relevées par R6 reçoivent un filtre.

## Questions

### Bloquantes

Aucune : ni règle de calcul d'un montant légal, ni donnée existante, ni structure de la base.

### Non bloquantes (réponse par défaut appliquée)

1. **Fermer aussi tout de suite la facture saisie à la main ?** Aujourd'hui, une société qui crée une facture avec l'identifiant du profil de facturation d'une autre société recopie sur sa facture l'IBAN, le BIC et le nom de la banque de cette autre société. **Réponse par défaut** : sujet suivant, juste après celui-ci, en priorité (au tableau) ; il touche `invoices.py`, `billing.py` et `pdf.py`, hors documents d'exécution.
2. **Interdire en base tout lien entre deux sociétés** (clé étrangère qui inclut la société) ? Il faudrait une migration. **Réponse par défaut** : non dans ce sujet (la demande exclut les migrations) ; sujet séparé à décider.
3. **Rendre la RLS réellement protectrice** (connexion de l'application avec un rôle non superutilisateur, politiques sur les tables d'exécution et de contrat) ? Aujourd'hui elle ne protège rien. **Réponse par défaut** : sujet séparé, à décider ; il touche la base et le déploiement.

## Relevés hors périmètre (pour le tableau)

Voir les lignes « tableau » du recensement, plus : aucune `require_permission` sur les routes `/executions` et `/contracts` (tout membre, quel que soit son rôle, crée, valide et facture) ; `product_id` et `client_product_variant_id` des lignes de `POST` et `PATCH /quotes` non contrôlés ; relevés du plan (`_update_contract_budget` et `update_contract_totals` recalculent tous deux `total_budget` ; `total_invoiced` recalculé seulement à la facturation d'une situation ; `from-contract` sur un contrat sans client : 500). Tous portés au tableau le 2026-12-16.

## Écarts entre prévu et livré

- **E1. Chaîne vide.** `assert_owned` ignore un identifiant `None` **et** `""` (test `test_identifiants_de_la_societe_acceptes_et_vides_ignores`), alors que la spec ne parlait que de `null`. Une chaîne vide n'est donc pas transformée en 404 : elle garde la réponse d'avant ce sujet (non mesurée ; probablement une erreur de conversion en UUID côté base, donc 500, comme un identifiant mal formé, D9). Règle I1 corrigée en ce sens.
- **E2. Test existant rouge pendant le sujet.** `backend/tests/test_progress_discount.py::test_remise_d_un_devis_d_une_autre_organisation_jamais_lue` (avenant d'une autre société rattaché en base au contrat) était rouge sur T1 (`42702ab`) et T2 (`9e04049`) : `from-contract` reprenait encore la ligne de l'avenant de l'autre société, que le nouveau contrôle d'entrée de `create_execution` refusait (404 `Devis introuvable`) ; vert sur T3 (`27922e7`), qui ne lit plus que les devis de la société, **sans modification du test**. Le plan annonçait qu'aucun test hors CA1 ne serait rouge entre deux tâches. Sur le SHA final, CA2.1 tient.
- **E3. Recherche de la liste.** `GET /executions?search=` ne trouve plus un document par le nom d'un client d'une autre société (jointure conditionnée, I2). Conséquence directe de la règle, non écrite dans la spec ; sans effet pour une société seule.
- **E4. Une requête de plus.** `GET /executions/{id}` (et tout ce qui le lit : `validate`, `invoice`, `duplicate`, `from-execution`, `chain`) refait un `assert_owned` du document par `get_linked_documents`, déjà contrôlé par `get_execution` : une requête SQL de plus par lecture, sans effet sur les réponses.
- **E5. Effets de I2 sur des données déjà fausses**, non énumérés par la spec, cohérents avec D2 : `is_discount` faux pour une ligne dont le devis d'origine est d'une autre société ; en `by_origin`, cette ligne va dans le groupe sans devis ; `/chain` regroupe alors par contrat, sinon le document seul.
- **E6. Specs de référence.** `01` relue : elle ne décrit pas ces chemins, inchangée. `00 - Contexte Implémenté.md` relue : rien n'y est devenu faux, inchangée. Fiche section 6 (décompte des tests) non mise à jour : la clôture demandée par l'orchestrateur ne la comprenait pas, et le décompte des tests de `246a15a` n'a pas été transmis.
- Fait comme prévu : règles I1 à I4, D1 à D12, tâches T0 à T5 du plan, `.claude/rules/architecture.md` (deux lignes, section Multi-tenant). Aucune dérogation de barrière signalée à l'analyste.

## Comportements trouvés dans le code, non demandés

- `list_executions` : les filtres `client_id` et `contract_id` comparent encore la colonne du document (`ed.client_id = :client_id`), pas l'objet joint. Filtrer par l'identifiant d'un client d'une autre société rend les documents de la société qui le portent en base (avec `client_id` à `null` dans la réponse). Aucune donnée de l'autre société n'est rendue ; signalé, non décrit comme voulu.
- `.claude/rules/architecture.md` dit que « tout identifiant reçu d'une requête passe par `assert_owned` » : vrai pour les routes de ce sujet, pas encore pour `/invoices`, les profils de facturation, les clients, le catalogue (tableau).

## Journal

- 2026-12-16 : création (demande d'Emmanuel du 2026-12-16, sujet 1). Code lu sur `beta` à `8e363d8`.
- 2026-12-16 : clôture (analyste, mode 3) sur `246a15a`. Statut « livrée (non déployée) » ; critères cochés sauf CA4.1 (`verif` non transmise) ; règles I1 et I2 complétées par leur réalisation ; écarts E1 à E6 ; specs 05, 15, 18, `testing.md` et tableau mis à jour.
- 2026-12-16 : correction de la clôture après refus du relecteur (analyste, mode 3, sur `64c688e`). CA4.1 coché (`verif` réussie sur `246a15a` et `64c688e`) ; spec 18 : client absent (`_doc_client` seul en 404, `from-contract` en 500), 409 de `DELETE` et `/validate` seuls, règle 8 bornée aux routes contrôlées avec les exceptions nommées ; spec 15 : `ContractUpdate` sans `client_id` ; `.claude/rules/architecture.md` aligné sur la règle 8.
