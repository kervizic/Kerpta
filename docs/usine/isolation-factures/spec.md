# Isolation entre sociétés des factures, des avoirs et des profils de facturation
Statut : livrée (sur `beta` à `c48a47c`, non déployée)

Demande d'Emmanuel du 2026-12-16 (« SUJET 1 », prioritaire, sécurité), avancée sans validation préalable de la spec à sa demande. Voie complète. Zones critiques « montants et TVA » (`services/invoices.py`, `services/billing.py`), « facture électronique » (`services/pdf.py`) et règle « isolation » (chaque requête filtre par `organization_id`). Suite directe de `docs/usine/isolation-situations/spec.md` (règles I1 à I4, contrôle unique `assert_owned`).

Constat et recensement : lus dans le code sur `beta` à `b791344`, avant correction ; le défaut a été reproduit par le SHA rouge `628e7fa` (section « Livraison »). Règles F1 à F4 : ce qui est livré à `c48a47c`.

## Besoin

Une société qui crée, modifie, valide ou annule (avoir) une facture, ou qui règle ses profils de facturation, ne doit jamais faire entrer dans sa facture une donnée d'une autre société (IBAN, BIC, banque, nom de profil, mentions légales, nom et identité d'un client, article) par un identifiant envoyé à l'API. Aujourd'hui, une facture peut recopier l'IBAN d'une autre société.

## Constat avant correction (`b791344`)

1. **Fuite principale : l'IBAN d'une autre société recopié.** `POST /api/v1/invoices` avec `billing_profile_id` = profil de la société B et sans `bank_details` : le nom du profil (`services/invoices.py` lignes 440 à 447) puis l'IBAN, le BIC et le nom de la banque (lignes 450 à 463) sont lus par le seul identifiant du profil, sans filtre de société, et enregistrés dans la facture de A (`bank_details`, `billing_profile_name`). Le PDF et le Factur-X de cette facture impriment ensuite cet IBAN (`pdf.py`, `bank_details` de la facture, lignes 1145 à 1150 ; `IBANID` ligne 778). Le client de A qui paie la facture paierait donc sur le compte de B.
2. **Deuxième entrée de l'IBAN : le compte bancaire d'un profil.** `POST` et `PATCH /api/v1/billing/profiles` enregistrent `bank_account_id` sans contrôle (`billing.py` lignes 1302 et 1337 à 1344). A peut rattacher à son propre profil le compte bancaire de B ; ensuite `GET /billing/profiles` de A rend l'IBAN, le BIC et la banque de B (jointure sans condition de société, ligne 1260), `POST /invoices` les recopie (jointure ligne 456, y compris par le profil par défaut) et le PDF les imprime (`_get_bank_details_from_profile`, `pdf.py` lignes 195 et 209 : profil filtré, compte non). Effet de bord : B ne peut plus supprimer son compte (clé étrangère, et compte de `delete_bank_account` sans filtre, `billing.py` 1091 à 1094).
3. **Autres identifiants de `POST` et `PATCH /invoices` non contrôlés** : `client_id`, `quote_id`, `contract_id`, `execution_document_id`, `billing_profile_id` et, par ligne, `product_id` (`invoices.py` lignes 499 à 507, 548 ; `PATCH` : 662 à 679, 705). Conséquences lues :
   - `client_id` de B : le nom n'est pas recopié (lecture filtrée, 421 à 426), mais `GET /invoices` et `GET /invoices/{id}` le rendent par `COALESCE(i.client_name, c.name)` sur une jointure sans condition de société (lignes 388 et 592) ; à la validation, `_build_snapshots` fige le nom, le SIRET, le numéro de TVA, l'adresse et l'email du client de B dans `client_snapshot` (lignes 744 à 765, jointure sans condition), puis le PDF et le Factur-X les impriment comme acheteur ; côté B, la fiche client (`clients.py` lignes 130 à 135, sans filtre) compte cette facture de A et additionne son montant.
   - `billing_profile_id` de B dans un `PATCH` : à la validation, les mentions légales du profil de B sont figées sur la facture de A (lignes 796 à 806 : jointure sans condition, `WHERE i.id` seul).
   - `contract_id` de B : la facture de A compte dans le contrat de B (`contracts.py` ligne 139) et empêche B de supprimer son contrat (ligne 194, 409).
   - `execution_document_id` de B : la suppression du document par B modifie la facture de A (clé étrangère `ON DELETE SET NULL`). Rien de B n'est lu (jointure déjà conditionnée par le sujet E).
   - `quote_id`, `product_id` de B : enregistrés sur la facture de A ; rien de B n'est lu aujourd'hui.
4. **Avoir.** `POST /invoices/{id}/credit-note` lit la facture d'origine avec le filtre de société (lignes 943 à 957) : une facture de B répond déjà comme une facture inexistante (404 `Facture introuvable`). Mais l'avoir recopie le `client_id`, le `contract_id` et les `product_id` enregistrés sur la facture d'origine (lignes 991, 994, 1037), et annule la facture d'origine par `UPDATE invoices ... WHERE id` seul (ligne 1054).
5. **Aujourd'hui, un identifiant qui n'existe nulle part** dans le corps répond 500 (clé étrangère) pour `client_id`, `quote_id`, `contract_id`, `execution_document_id`, `billing_profile_id`, `product_id` et `bank_account_id` ; un identifiant de B répond 201 ou 200. L'existence d'un objet de B se devine.
6. **RLS** : ne protège rien (constat de `isolation-situations`, inchangé ; aucune RLS sur `billing_profiles` ni `bank_accounts`). L'isolation repose sur les filtres du code.

## Recensement des chemins

Colonnes : chemin ; où (fichier:lignes à `b791344`) ; ce qui est reçu ou lu sans condition de société ; défaut (oui : une donnée d'une autre société entre, est lue ou est modifiée ; règle : requête sans filtre sans fuite ; non) ; suite.

### Factures et avoirs (`api/routes/invoices.py`, `services/invoices.py`)

| Chemin | Où | Reçu ou lu sans condition | Défaut | Suite |
|---|---|---|---|---|
| `POST /invoices` (`create_invoice`) | route 57-64 ; service 401-564 | corps : `client_id`, `quote_id`, `contract_id`, `execution_document_id`, `billing_profile_id`, `lines[].product_id` ; nom du profil 440-447 et IBAN 450-463 lus par identifiant seul ; profil par défaut filtré mais compte joint sans condition (456) | **oui** (IBAN, BIC, banque, nom de profil de B recopiés) | corrigé ici (F1, F3) |
| `PATCH /invoices/{id}` (`update_invoice`) | route 77-85 ; service 619-736 | corps : `client_id`, `billing_profile_id`, `lines[].product_id` (le schéma `InvoiceUpdate` n'a ni `quote_id`, ni `contract_id`, ni `execution_document_id`) | oui (effets à la validation, constat 3) | corrigé ici (F1) |
| `GET /invoices` (`list_invoices`) | route 29-54 ; service 304-398 | jointure `clients` 388 sans condition : nom du client de B | oui (liens déjà en base) | corrigé ici (F2) |
| `GET /invoices/{id}` (`get_invoice`) | route 67-74 ; service 567-616 | jointure `clients` 592 sans condition ; `quote_id`, `contract_id`, `lines[].product_id` rendus tels qu'enregistrés | oui (nom du client de B) | corrigé ici (F2) |
| `POST /invoices/{id}/validate` (`validate_invoice`) | route 88-95 ; service 811-861 | `_build_snapshots` 739-808 : client joint sans condition (749), mentions du profil jointes sans condition et `WHERE i.id` seul (796-806) | oui (identité du client et mentions de B figées sur une facture numérotée) | corrigé ici (F2) |
| `POST /invoices/{id}/send` (`send_invoice`) | route 98-105 ; service 864-912 | depuis un brouillon : mêmes `_build_snapshots` (893) | oui | corrigé ici (F2) |
| `POST /invoices/{id}/credit-note` (`create_credit_note`) | route 118-125 ; service 938-1059 | facture d'origine filtrée (943-957) ; recopie `client_id` (991), `contract_id` (994), `product_id` des lignes (1037) ; `UPDATE invoices` 1053-1056 par `id` seul | chemin : non (404 déjà identique) ; recopie : oui pour des liens déjà en base ; `UPDATE` : règle | corrigé ici (F2, F4) |
| `POST /invoices/{id}/mark-paid` | route 108-115 ; service 915-935 | filtré ; facture de B : 409 comme un inexistant | non | rien (garde testée, CA2.3) |
| `POST /invoices/batch/archive` | route 128-137 ; service 1062-1080 | filtré ; factures de B non comptées, comme des inexistantes | non | rien (garde testée) |
| `GET /invoices/{id}/pdf`, `POST /invoices/batch/pdf` (`generate_invoice_pdf`) | route 140-199 ; `pdf.py` 1062-1257 | facture filtrée (1075-1097) ; client vivant filtré (`_get_client_info` 318-324) ; note de règlement filtrée ; facture d'origine d'un avoir filtrée (1199-1208) ; repli du RIB sur le profil (`_get_bank_details_from_profile` 185-218) : compte joint sans condition (195, 209) ; `UPDATE invoices SET pdf_url` 1249 par `id` seul | oui (IBAN de B par le compte d'un profil) ; `UPDATE` : règle | corrigé ici (F3, F4) |
| `GET /invoices/{id}/import-data` | route 202-213 ; `document_import.py` 683-703 | filtré : facture de B = `{"import": null}`, comme un inexistant | non | rien (garde testée) |
| `POST /executions/{id}/invoice`, `POST /quotes/{id}/invoice` vers `create_invoice` | `executions.py` 1445-1457 | identifiants déjà lus comme absents s'ils sont d'une autre société (règle I2 du sujet précédent) | non | rien ; le contrôle F1 ajouté dans `create_invoice` doit les laisser passer (CA2.2) |
| `import_as_invoice` (import IA) | `document_import.py` 1148-1241 | client contrôlé (`_resolve_client_id` 145-172) ; profil par défaut filtré ; lignes sans `product_id` | non | rien (le reste des imports reste au tableau) |
| `tasks/recurring_invoices.py` | 163 | lit la table `orders`, supprimée en 0030 ; jamais lancé (Celery Beat ne tourne pas) | non (code mort) | tableau (inchangé) |
| `_create_invoice_from_quote` | `quotes.py` | code mort (RB5) | non | tableau (inchangé) |
| Paiements | | aucune route (table `payments` inutilisée) | non | rien |

### Profils de facturation et comptes bancaires (`api/routes/billing.py`, `services/billing.py`)

| Chemin | Où | Reçu ou lu sans condition | Défaut | Suite |
|---|---|---|---|---|
| `POST /billing/profiles` (`create_billing_profile`) | route 304 ; service 1269-1319 | `bank_account_id` (1302) | **oui** (IBAN de B rattaché au profil de A) | corrigé ici (F1) |
| `PATCH /billing/profiles/{id}` (`update_billing_profile`) | route 313 ; service 1322-1348 | `bank_account_id` (1337-1344) | oui | corrigé ici (F1) |
| `GET /billing/profiles` (`list_billing_profiles`) | route 296 ; service 1246-1266 | jointure `bank_accounts` 1260 sans condition : IBAN, BIC, banque de B | oui (lien déjà en base) | corrigé ici (F2) |
| `DELETE /billing/bank-accounts/{id}` (`delete_bank_account`) | route 259 ; service 1087-1105 | profils comptés sans filtre (1091-1094) : compte de B utilisé par un profil (de B ou de A) répond 409, un inexistant 404 | oui (existence révélée) | tableau : même famille que `DELETE /contracts/{id}`, que la demande laisse au tableau ; le contrôle F1 empêche désormais A de bloquer le compte de B |
| Autres routes de `billing.py` | | filtrées, aucun identifiant d'une autre table | non | rien |

### Voisins lus pendant le recensement, laissés au tableau

| Chemin | Où | Constat | Raison |
|---|---|---|---|
| `GET /clients/{id}` (`get_client`) | `clients.py` 129-137 | comptes et sommes de devis, factures, contrats par client sans filtre de société ; profil joint sans condition | audit des clients ; F1 ferme l'écriture de nouvelles factures sur le client d'une autre société |
| `GET /contracts/{id}`, `DELETE /contracts/{id}` | `contracts.py` 139, 194 | factures comptées sans filtre | laissé au tableau par la demande ; F1 ferme l'écriture de nouvelles factures sur le contrat d'une autre société |
| `POST /attachments` (`parent_type=invoice`) | `document_attachments.py` 107-116 | `parent_id` non contrôlé ; la pièce jointe reste dans la société qui l'envoie, rien de l'autre n'est lu | règle, rejoint les imports (`target_id`) |
| Lignes de `POST` et `PATCH /quotes` | | `product_id`, `client_product_variant_id` non contrôlés | laissé au tableau par la demande (ce n'est pas la même ligne de code) |
| `clients.billing_profile_id` | `clients.py` | profil d'une autre société enregistrable sur un client | audit des clients ; si l'écran le reprend dans une facture, F1 le refuse (404) |

## Comportement attendu

### Règle F1. Identifiant reçu = inexistant

La règle I1 de `isolation-situations` s'étend aux routes « corrigé ici (F1) » ci-dessus. Tout identifiant du corps qui désigne un objet d'une autre société reçoit **exactement la réponse d'un identifiant qui n'existe nulle part** : 404, même corps `{"detail": "<message>"}`, rien d'écrit, aucun numéro consommé (le document suivant de la société reçoit le numéro PF, FA ou AV qu'il aurait reçu sans la tentative), aucune ligne d'une autre société modifiée, refus avant tout calcul (pas de 422 de remise ou de montant avant le 404).

| Champ | Message (texte existant) |
|---|---|
| `client_id` | `Client introuvable` |
| `quote_id` | `Devis introuvable` |
| `contract_id` | `Contrat introuvable` |
| `execution_document_id` | `Document d'execution introuvable` |
| `billing_profile_id` | `Profil introuvable` |
| `product_id` d'une ligne de facture | `Article introuvable` |
| `bank_account_id` d'un profil | `Compte bancaire introuvable` |

Ordre des contrôles (premier identifiant faux dans cet ordre, le même pour une autre société et pour un inexistant) :

- `POST /invoices` : client, devis, contrat, document d'exécution, profil, puis l'article de chaque ligne dans l'ordre des lignes ; avant le calcul des totaux et avant le numéro PF.
- `PATCH /invoices/{id}` : après le 404 de la facture et les 409 de statut et de champs non modifiables d'une facture validée ; client, profil, puis articles des lignes ; avant le calcul des totaux.
- `POST /billing/profiles` : compte bancaire, avant toute écriture. `PATCH /billing/profiles/{id}` : après le 422 `Aucun champ à mettre à jour`, compte bancaire, puis le 404 `Profil introuvable` existant.

Un identifiant vide (`null` ou `""`) n'est pas contrôlé et garde sa réponse d'avant (écart E1 du sujet précédent). Un identifiant mal formé (pas un UUID) n'est pas concerné. `bank_details` est un texte saisi (IBAN tapé ou repris de l'écran), pas un identifiant : non contrôlé (D9).

### Règle F2. Lien déjà enregistré vers une autre société = absent

Une facture, un avoir ou un profil peut porter en base l'identifiant d'un objet d'une autre société (écrit avant ce sujet, ou à la main). Aucune donnée de cet objet n'est lue :

- **Lectures** (`GET /invoices`, `GET /invoices/{id}`) : `client_name` vaut `null` si la facture n'a pas de nom recopié et que son client est d'une autre société ; `quote_id`, `contract_id` et le `product_id` des lignes valent `null` s'ils désignent un objet d'une autre société ; `client_id` est rendu tel qu'enregistré (D4), de même que `billing_profile_id` et le nom recopié `billing_profile_name` du détail (D13) ; la source (`execution_document_*`) reste comme le sujet E l'a faite (déjà `null`).
- **Profils** (`GET /billing/profiles`) : un compte bancaire d'une autre société se lit comme absent : `bank_account_id`, `bank_account_label`, `bank_account_iban`, `bank_account_bic`, `bank_account_bank_name` à `null`.
- **IBAN** : `POST /invoices` (profil donné ou par défaut) et le PDF (repli sur le profil quand la facture n'a pas de `bank_details`) ne lisent que le compte bancaire de la société ; un profil dont le compte est d'une autre société se comporte comme un profil sans compte.
- **Validation et envoi d'un brouillon** (`/validate`, `/send` depuis `draft`) :
  - client d'une autre société : refus `404 {"detail": "Client introuvable"}`, avant le contrôle du motif de TVA à 0 % et avant le numéro ; rien d'écrit, aucun numéro FA ou AV consommé (D5) ;
  - profil d'une autre société : ignoré ; ses mentions légales ne sont pas lues (`legal_mentions` de la facture garde sa valeur) ; pas de refus (D6).
- **Avoir** (`/credit-note`) : client de la facture d'origine d'une autre société : refus `404 {"detail": "Client introuvable"}`, rien d'écrit, aucun PF consommé, facture d'origine non annulée (D7) ; contrat et articles des lignes d'une autre société : non recopiés (`null`).
- Aucune donnée existante n'est corrigée en base, ni chez A ni chez B. Une facture déjà validée qui porte l'IBAN ou l'identité du client d'une autre société les garde et les imprime toujours (D10) : lecture préalable ci-dessous.

Un brouillon sans client (`client_id` nul, possible par l'import IA) garde son comportement d'aujourd'hui à la validation (hors périmètre, tableau).

### Règle F3. Requêtes des comptes bancaires

Toute lecture d'un compte bancaire par un profil porte la condition de société du compte (`invoices.py`, `pdf.py`, `billing.py`). La fonction du PDF étant partagée, la correction vaut aussi pour le PDF des devis (même ligne de code).

### Règle F4. Requêtes de ces chemins

Chaque requête modifiée ou relevée « corrigé ici » filtre par `organization_id`, directement, ou par la facture parente contrôlée dans la même fonction pour `invoice_lines` (règle D12 du sujet précédent). En particulier : l'annulation de la facture d'origine par l'avoir, l'enregistrement de `pdf_url` et la lecture des mentions du profil portent le filtre de société.

### Pour une société seule

Rien ne change : mêmes réponses, mêmes montants, mêmes numéros, même PDF, même Factur-X, mêmes écrans. Aucun écran n'envoie d'identifiant d'une autre société ; aucun message nouveau n'apparaît en usage normal. Les factures créées par « Facturer » depuis un document d'exécution ou un devis sont inchangées.

## Critères d'acceptation

Fichier de test nouveau : `backend/tests/test_isolation_invoices.py` (nom au choix de l'architecte, avec un éventuel module d'aide non collecté). Fixtures `db` et `main_client`, base jetable du job `backend`. Il s'appuie sur `two_orgs` de `backend/tests/isolation_support.py` **sans modifier ce fichier ni `test_isolation_executions.py`** (preuve figée du sujet précédent) et ajoute dans sa propre préparation, pour chaque société, un compte bancaire rattaché à son profil par défaut, et pour B des mentions légales reconnaissables :

| | IBAN (fictif, invalide par construction) | BIC | Banque | Mentions du profil |
|---|---|---|---|---|
| A | `FR00TESTA00000000000000000` | `TESTAAAA001` | `Banque A` | `Mentions A` |
| B | `FR00TESTSECRETB0000000000` | `TESTSECRB01` | `Banque B secrète` | `Mentions B secrètes` |

« Inexistant » = UUID tiré au hasard, jamais inséré. « Numéros de A » = `proforma_number` et `number` de toutes les factures et avoirs de A, plus ceux de `numbers()` du module d'aide.

### CA1. Preuve du défaut (rouge, puis vert sans modification)

- [x] **CA1.0** Les tests de CA1.1 à CA1.8 sont commités seuls (aucun code applicatif) et poussés sur `beta` ; les contrôles GitHub de ce SHA (« SHA rouge ») sont rouges dans le job `backend` et n'y nomment en échec que des tests de ce fichier, chacun sur une assertion qui constate le défaut (pas sur une erreur de préparation) ; le job `frontend` est vert. Les fichiers ajoutés par ce commit ne sont plus modifiés : `git diff <SHA rouge> <SHA final> -- <ces fichiers>` est vide. Un test de CA1 vert sur le SHA rouge est signalé à l'analyste, jamais réécrit pour devenir rouge.
- [x] **CA1.1 IBAN par le profil (fuite principale).** A envoie `POST /invoices` avec son client, une ligne, `billing_profile_id` = profil de B, sans `bank_details`. Le test vérifie **d'abord** qu'aucune facture de A en base ne contient `FR00TESTSECRETB0000000000`, `TESTSECRB01`, `Banque B secrète` ni le nom du profil de B (colonnes `bank_details` et `billing_profile_name`) : sur le SHA rouge, c'est cette assertion qui échoue, en citant l'IBAN. Puis : la réponse est `404 {"detail": "Profil introuvable"}`, identique à celle du même appel avec un profil inexistant (aujourd'hui 500) ; aucune facture créée chez A ; numéros de A inchangés.
- [x] **CA1.2 IBAN par le compte d'un profil.** (a) A envoie `POST /billing/profiles` avec `bank_account_id` = compte de B, puis `PATCH /billing/profiles/{profil de A}` avec ce compte : le test vérifie d'abord que `GET /billing/profiles` de A ne contient ni l'IBAN, ni le BIC, ni la banque de B ; puis chaque réponse est `404 {"detail": "Compte bancaire introuvable"}`, identique à celle d'un compte inexistant ; aucun profil créé, profil de A inchangé. (b) Profil par défaut de A rattaché **en base** au compte de B : `GET /billing/profiles` de A n'en rend rien (champs `bank_account_*` à `null`) ; `POST /invoices` de A sans `billing_profile_id` ni `bank_details` crée une facture dont `bank_details` ne contient pas l'IBAN de B ; le PDF de cette facture (`GET /invoices/{id}/pdf`) ne le contient pas non plus (lu dans le HTML rendu du gabarit ou dans le XML extrait du PDF, au choix de l'architecte ; un XML extrait passe le validateur selon `.claude/rules/testing.md`).
- [x] **CA1.3 Autres identifiants de `POST /invoices`.** A envoie `POST /invoices` avec, tour à tour, `client_id`, `quote_id`, `contract_id`, `execution_document_id`, `lines[0].product_id` de B, puis les mêmes inexistants : réponses identiques deux à deux, 404 et message de la règle F1 ; aucune facture créée, numéros de A inchangés. Un appel qui porte à la fois une remise globale hors bornes (par exemple `discount_type` `percent`, `discount_value` `150`) et le `client_id` de B répond le 404, pas le 422.
- [x] **CA1.4 `PATCH /invoices`.** Sur un brouillon de A, `PATCH` avec `client_id`, `billing_profile_id`, puis une ligne à `product_id` de B : chacun identique au même appel avec un inexistant, 404 et message de F1 ; brouillon inchangé en base (en-tête, lignes, totaux, `updated_at`).
- [x] **CA1.5 Validation et envoi avec le client de B en base.** Brouillon de A dont `client_id` est posé en base sur le client de B. `POST /invoices/{id}/validate`, puis `POST /invoices/{id}/send` : chacun répond `404 {"detail": "Client introuvable"}` ; le brouillon reste `draft`, sans `number` ni `client_snapshot` ; numéros de A inchangés ; aucune réponse ne contient `Client B secret`.
- [x] **CA1.6 Validation avec le profil de B en base.** Brouillon de A, avec son client, dont `billing_profile_id` est posé en base sur le profil de B : la validation répond 200 et `legal_mentions` de la facture ne contient pas `Mentions B secrètes` (aujourd'hui elles sont recopiées).
- [x] **CA1.7 Lectures.** Brouillon de A dont, en base, `client_name` est nul et `client_id`, `quote_id`, `contract_id` et le `product_id` d'une ligne désignent des objets de B. `GET /invoices/{id}` et l'élément de cette facture dans `GET /invoices` : `client_name`, `quote_id`, `contract_id` et `lines[].product_id` valent `null` ; ni nom, ni numéro, ni montant de B dans le texte des réponses (`assert_no_trace`, en tolérant le seul `client_id` enregistré, D4).
- [x] **CA1.8 Avoir.** (a) Facture validée de A dont `client_id` est ensuite posé en base sur le client de B : `POST /invoices/{id}/credit-note` répond `404 {"detail": "Client introuvable"}` ; aucun avoir créé, la facture reste validée (pas `cancelled`), numéros de A inchangés. (b) Facture validée de A, avec son client, dont `contract_id` et le `product_id` d'une ligne sont posés en base sur des objets de B : l'avoir est créé (200), son `contract_id` et le `product_id` de ses lignes valent `null` en base.

### CA2. Fonctionnement normal d'une société seule, et gardes existantes

- [x] **CA2.1** Tous les tests existants de `backend/tests/` et de `scripts/` passent sur le SHA final sans qu'aucun fichier de test existant ait été modifié (`git diff <base du sujet> <SHA final> -- backend/tests/ scripts/` ne montre que des fichiers ajoutés) ; les 14 tests désactivés restent ceux d'avant.
- [x] **CA2.2** Le fichier nouveau contient aussi, verts sur le SHA rouge comme sur le SHA final, les mêmes parcours avec les identifiants de A : `POST /invoices` avec son client, son devis, son contrat, son document d'exécution, son profil (sans `bank_details` : l'IBAN, le BIC et la banque de A sont recopiés) et son article ; `PATCH` du brouillon ; validation (client et mentions de A figés) ; envoi ; avoir (contrat et articles de A recopiés, facture d'origine annulée) ; profil créé et modifié avec le compte de A (`GET /billing/profiles` rend l'IBAN de A) ; PDF d'une facture sans `bank_details` (IBAN de A par le profil) ; facturation d'un document d'exécution validé de A (une facture créée, comme avant).
- [x] **CA2.3** Gardes existantes, vertes sur le SHA rouge comme sur le SHA final : sur une facture de B, `GET /invoices/{id}`, `PATCH`, `/validate`, `/send`, `/mark-paid`, `/credit-note`, `GET /pdf`, `POST /batch/pdf` (un seul identifiant), `POST /batch/archive`, `GET /import-data` répondent chacun comme sur un identifiant inexistant (même statut, même corps) ; sur un profil de B, `PATCH` et `DELETE /billing/profiles/{id}` aussi ; les lignes de B (factures, lignes de facture, profils, comptes bancaires) sont inchangées.
- [x] **CA2.4** Job `frontend` vert sur le SHA final ; aucun fichier de `frontend/` modifié.

### CA3. Données et base

- [x] **CA3.1** Aucun fichier ajouté ni modifié dans `backend/migrations/` ; tête Alembic inchangée (`0032`).
- [x] **CA3.2** Dans les tests de CA1, les lignes de B (factures, lignes de facture, profils, comptes bancaires, clients, devis, contrats, documents d'exécution) lues avant et après chaque tentative de A sont identiques, `updated_at` compris.
- [x] **CA3.3** Aucun code de ce sujet ne corrige ni ne supprime un lien déjà enregistré (lecture du diff par le relecteur).
- [x] **CA3.4** La requête de diagnostic ci-dessous (« Factures déjà enregistrées ») est en lecture seule : une transaction `READ ONLY` fermée par `ROLLBACK`, uniquement des `SELECT`, aucun nom, numéro ni IBAN affiché, seulement des comptes. Le relecteur le vérifie ; l'usine ne la lance pas (aucun accès au serveur).

### CA4. Fin

- [x] **CA4.1** Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta` ; `python3 scripts/ci_status.py` sort à 0 sur ce SHA ; `usine.py verif` réussie.
- [x] **CA4.2** Specs de référence à jour à la clôture (section ci-dessous) ; relevés hors périmètre au tableau.

## Factures déjà enregistrées (lecture seule, avant le déploiement)

Le sujet ne modifie aucune donnée. Avant le déploiement, l'orchestrateur ou l'exploitant lance sur le serveur, base `kerpta`, la requête suivante. Elle n'affiche que des comptes.

```sql
BEGIN TRANSACTION READ ONLY;

-- 1. Liens enregistrés vers une autre société
SELECT 'facture-profil' AS lien, COUNT(*) AS nombre FROM invoices i JOIN billing_profiles x ON x.id = i.billing_profile_id WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'facture-client', COUNT(*) FROM invoices i JOIN clients x ON x.id = i.client_id WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'facture-devis', COUNT(*) FROM invoices i JOIN quotes x ON x.id = i.quote_id WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'facture-contrat', COUNT(*) FROM invoices i JOIN contracts x ON x.id = i.contract_id WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'facture-document-execution', COUNT(*) FROM invoices i JOIN execution_documents x ON x.id = i.execution_document_id WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'avoir-facture-origine', COUNT(*) FROM invoices i JOIN invoices x ON x.id = i.credit_note_for WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'ligne-facture-article', COUNT(*) FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id JOIN products x ON x.id = l.product_id WHERE x.organization_id <> i.organization_id
UNION ALL SELECT 'profil-compte-bancaire', COUNT(*) FROM billing_profiles bp JOIN bank_accounts x ON x.id = bp.bank_account_id WHERE x.organization_id <> bp.organization_id
UNION ALL SELECT 'facture-iban-d-une-autre-societe', COUNT(*) FROM invoices i
  WHERE i.bank_details ->> 'iban' IS NOT NULL
    AND EXISTS (SELECT 1 FROM bank_accounts x WHERE x.organization_id <> i.organization_id
                AND upper(replace(x.iban, ' ', '')) = upper(replace(i.bank_details ->> 'iban', ' ', '')))
    AND NOT EXISTS (SELECT 1 FROM bank_accounts x WHERE x.organization_id = i.organization_id
                AND upper(replace(x.iban, ' ', '')) = upper(replace(i.bank_details ->> 'iban', ' ', '')));

-- 2. Factures et avoirs concernés par au moins un lien d'en-tête ou un IBAN d'une autre société, par statut
SELECT i.is_credit_note, i.status, COUNT(*) AS nombre
FROM invoices i
LEFT JOIN billing_profiles bp ON bp.id = i.billing_profile_id
LEFT JOIN clients c ON c.id = i.client_id
WHERE bp.organization_id <> i.organization_id
   OR c.organization_id <> i.organization_id
   OR EXISTS (SELECT 1 FROM bank_accounts x WHERE x.organization_id <> i.organization_id
              AND upper(replace(x.iban, ' ', '')) = upper(replace(i.bank_details ->> 'iban', ' ', '')))
GROUP BY i.is_credit_note, i.status
ORDER BY i.is_credit_note, i.status;

ROLLBACK;
```

Attendu : 0 partout et aucune ligne dans la seconde requête (une seule société sur le serveur de test à la lecture du 2026-12-14). Dans ce cas, rien à décider. Sinon, Emmanuel décide facture par facture dans un sujet séparé : un brouillon se corrige à l'écran ; une facture validée, envoyée ou payée ne se modifie pas (voie légale : avoir, puis nouvelle facture), et un avoir sur une facture au client d'une autre société est refusé par D7 jusqu'à cette décision. La règle `facture-iban-d-une-autre-societe` compare l'IBAN saisi ou recopié à ceux des comptes enregistrés : un IBAN tapé à la main qui n'est le compte d'aucune société n'y apparaît pas.

## Hors périmètre

- Imports (`target_id`, `quote_ids`, `client_id` de `PATCH /imports/{id}`), catalogue, `product_id` et `client_product_variant_id` des lignes de devis, `DELETE /contracts/{id}` et lectures de contrat : laissés au tableau par la demande.
- `DELETE /billing/bank-accounts/{id}` (existence révélée par le 409), lectures de `GET /clients/{id}` (comptes et sommes sans filtre), `clients.billing_profile_id`, `parent_id` des pièces jointes : tableau, avec leur raison (recensement).
- Correction des factures déjà enregistrées : aucune donnée existante n'est modifiée (lecture préalable ci-dessus).
- Contrainte en base interdisant un lien entre sociétés, RLS effective : questions 2 et 3 du sujet précédent, inchangées.
- Validation d'une facture sans client (import IA) ; `PATCH /invoices` qui change `client_id` sans mettre à jour `client_name` (relevé ci-dessous) ; droits par rôle ; écrans.

## Contrats touchés

- Réponses HTTP nouvelles, 404 avec les messages de F1 : `POST` et `PATCH /invoices`, `POST` et `PATCH /billing/profiles` (un identifiant inexistant dans le corps passe de 500 à 404).
- 404 `Client introuvable` possible sur `/validate`, `/send` (depuis un brouillon) et `/credit-note` pour une facture dont le client enregistré est d'une autre société (D5, D7).
- Valeurs `null` dans `InvoiceOut`, `InvoiceDetailOut` (`client_name`, `quote_id`, `contract_id`, `lines[].product_id`) et `BillingProfileOut` (`bank_account_*`) pour un lien vers une autre société ; schémas inchangés.
- `assert_owned` : une seule fonction, désormais dans `backend/app/services/ownership.py` (qui n'importe aucun service), registre `NOT_FOUND` étendu à `bank_accounts` ; importée par `executions.py`, `contracts.py`, `quotes.py`, `invoices.py`, `billing.py`. `from app.services.executions import assert_owned` fonctionne toujours (même objet, testé), `test_isolation_rules.py` n'a pas été modifié.
- Aucun schéma de base, aucun format de fichier, aucun montant, aucun PDF ni Factur-X d'une société seule.

## Zones critiques concernées

- Montants et TVA : `services/invoices.py`, `services/billing.py` (test dans le même commit, ou dérogation motivée par le SHA rouge de CA1.0, comme aux sujets précédents).
- Facture électronique : `services/pdf.py` (jointure des comptes bancaires, filtre de `pdf_url`) ; aucun changement du XML ni du gabarit pour une société seule.
- Isolation : règle « chaque requête filtre par `organization_id` » ; `services/executions.py` (import de `assert_owned`) ; `services/ownership.py`, nouveau, hors de la liste des zones critiques tant qu'Emmanuel n'a pas répondu à la question 2.

## Specs de référence concernées (clôture)

- `docs/Agent/05 - Utilisateurs & Droits.md` : règles I1 et I2 étendues aux factures, avoirs, profils de facturation et comptes bancaires ; paragraphe « Pas encore couvert » réduit.
- `docs/Agent/01 - Vision & Modules.md` (Factures) et `docs/Agent/06 - Facturation Électronique.md` (figeage du client et des mentions, IBAN imprimé) : à relire, réponses 404 et lectures `null` si elles décrivent ces routes.
- `docs/Agent/19d - Inventaire fonctionnel Reglages.md` (profils, comptes bancaires) et `19b` (factures) : seulement si elles décrivent ces réponses.
- `docs/Agent/18 - Documents d'Execution.md` : seulement si la facturation y renvoie aux contrôles de `create_invoice`.
- `.claude/rules/architecture.md` (section Multi-tenant : liste « ne sont pas encore contrôlés »), `.claude/rules/testing.md` (fichier de test d'isolation), `docs/Agent/00 - Contexte Implémenté.md`, fiche section 6, tableau.

## Décisions prises pour vous

- **D1. Un seul contrôle.** `assert_owned` du sujet précédent est réutilisé, son registre reçoit `bank_accounts` -> `Compte bancaire introuvable` (texte déjà utilisé par les routes des comptes). Aucune seconde fonction. Son emplacement est au choix de l'architecte (voir « Contrats touchés »).
- **D2. Réponse** : 404 et message existant, identique octet pour octet à celle d'un identifiant inexistant, qui passe lui aussi de 500 à 404. Même choix que D1 du sujet précédent.
- **D3. Le compte bancaire des profils est corrigé ici**, bien qu'il passe par les Réglages et non par une route de facture : c'est la seconde porte par laquelle l'IBAN d'une autre société arrive sur une facture, et la demande vise « IBAN compris ». La demande ne le range pas parmi ce qui reste au tableau.
- **D4. `client_id` d'une facture lu tel qu'enregistré**, alors que la règle du projet rend `null` un lien vers une autre société. Raison : `InvoiceOut.client_id` est obligatoire ; le rendre `null` changerait le contrat (ou ferait une erreur 500). Seul l'identifiant est rendu, rien du client de l'autre société ; `quote_id`, `contract_id` et `product_id`, facultatifs, suivent la règle (`null`).
- **D5. Validation ou envoi d'un brouillon au client d'une autre société : refus 404**, avant de prendre un numéro. Raison : une facture numérotée ne se modifie plus et la numérotation ne tolère pas de trou ; figer l'identité d'un client d'une autre société, ou valider sans acheteur, serait pire. Même choix que D3 du sujet précédent. Cas atteignable seulement par des données déjà fausses.
- **D6. Profil d'une autre société à la validation : ignoré, pas de refus.** Le profil est facultatif ; ses mentions ne sont simplement pas lues.
- **D7. Avoir d'une facture au client d'une autre société : refus 404.** Raison : l'avoir porterait le client d'une autre société et ne pourrait pas être validé (D5). Contrepartie : il bloque l'annulation d'une telle facture tant qu'Emmanuel n'a pas décidé ; aucune n'est attendue (lecture préalable). Contrat et articles d'une autre société ne sont pas recopiés.
- **D8. Corrections d'une ligne incluses** (même ligne de code, règle F4) : filtre de société sur l'annulation par l'avoir, sur `pdf_url`, sur les mentions du profil ; jointure des comptes bancaires partagée avec le PDF des devis.
- **D9. `bank_details` non contrôlé** : c'est ce que la personne tape ou reprend de l'écran, pas un identifiant.
- **D10. Factures existantes non modifiées**, y compris celles qui porteraient déjà l'IBAN ou l'identité d'une autre société : le PDF les imprime toujours. La requête en lecture seule dit s'il en existe.
- **D11. Fichier de test nouveau** ; la preuve figée du sujet précédent n'est pas touchée ; IBAN fictifs invalides par construction (`FR00TEST...`).
- **D12. Périmètre** : routes des factures et des avoirs, création des factures, profils de facturation et comptes bancaires en tant qu'ils alimentent une facture. Le reste du recensement va au tableau avec sa raison.
- **D13. `billing_profile_id` d'une facture lu tel qu'enregistré** (décision de clôture, 2026-12-16, sur le point laissé par l'architecte). `GET /invoices/{id}` rend `billing_profile_id` et le nom recopié `billing_profile_name` tels qu'enregistrés, même si le profil est d'une autre société ; `GET /invoices` ne sélectionne pas `billing_profile_id` (toujours `null` dans la liste). Seul l'identifiant sort, aucune donnée du profil n'est lue ; `billing_profile_name` est un texte de la facture, qui ne peut plus venir d'une autre société depuis F1 (avant, donnée existante : D10). Exception à la règle du projet (lien vers une autre société lu `null`), notée comme D4 plutôt que corrigée à la clôture : aucun code ne change sans passer par la chaîne. Contrepartie connue (déduite du code de l'écran, non essayée) : l'écran de facture recharge `billing_profile_id` et `client_id` puis les renvoie à chaque enregistrement (`frontend/src/lib/invoices.ts`) ; un brouillon qui porte déjà en base le profil ou le client d'une autre société reçoit donc `404 Profil introuvable` ou `Client introuvable` tant que la personne ne choisit pas un profil ou un client de sa société. Cas atteignable seulement par des données déjà fausses (lecture seule : attendu 0). Alignement sur la règle (`bp.id::text`, `null`) porté au tableau.

## Questions

### Bloquantes

Aucune : aucune règle de calcul de montant, aucune donnée existante modifiée, aucune structure de base touchée.

### Non bloquantes (réponse par défaut appliquée)

1. **Factures existantes trouvées par la lecture seule.** Si la requête rend autre chose que 0, que faire de ces factures ? Exemple : une facture validée FA-2026-0007 qui porterait l'IBAN d'une autre société. **Réponse par défaut** : ne rien modifier ; décision facture par facture dans un sujet séparé (avoir puis nouvelle facture pour une facture validée).
2. **Emplacement du contrôle commun.** `assert_owned` vit désormais dans `backend/app/services/ownership.py` (T1). Faut-il ajouter ce fichier aux zones critiques de `.claude/usine/config.json` ? **Réponse par défaut** : oui, sur accord d'Emmanuel (l'usine ne modifie pas la configuration seule) ; d'ici là, un commit qui ne toucherait que ce fichier échapperait à la barrière « test dans le même commit », et le relecteur le relit comme une zone critique. En attente du propriétaire (tableau).
3. **Facture sans client.** Un brouillon créé sans client par l'import IA se valide aujourd'hui sans acheteur. **Réponse par défaut** : inchangé dans ce sujet, porté au tableau.

## Relevés hors périmètre (portés au tableau à la clôture)

- Les lignes « tableau » du recensement (`delete_bank_account`, `get_client`, `get_contract` et `delete_contract`, `parent_id` des pièces jointes, `clients.billing_profile_id`, lignes de devis).
- `PATCH /invoices/{id}` qui change `client_id` ne met pas à jour `client_name` : la liste et le détail continuent d'afficher l'ancien client (lu dans le code, non essayé ; comportement non décrit comme voulu).
- `InvoiceOut.client_id` est obligatoire alors que l'import IA crée des factures sans client : `GET /invoices` sur une telle facture répondrait probablement 500 (déduit, non essayé).
- Validation d'une facture sans client (question 3).
- Relevés du plan : `list_invoices` avec `client_search` (comptage qui cite `c.name` sans jointure, 500 probable, confirmé à la lecture de `c48a47c`) ; `UPDATE quotes SET pdf_url` de `generate_quote_pdf` sans filtre de société (règle, sans fuite).
- D13 : `billing_profile_id` d'une facture rendu tel qu'enregistré.

## Livraison

Commits sur `beta` (base de la spec `33403d3`), chacun relu et accepté :

| Tâche | Commit | Contenu |
|---|---|---|
| T0 | `628e7fa` | Tests seuls : `backend/tests/test_isolation_invoices.py` et module d'aide non collecté `backend/tests/invoice_isolation_support.py` (fixture `invoice_orgs` : compte bancaire et mentions par société, document d'exécution, brouillon et facture validée de B) |
| T1 | `1ea6910` | `assert_owned` et son registre `NOT_FOUND` déplacés dans `backend/app/services/ownership.py`, registre complété de `bank_accounts` ; `executions.py`, `contracts.py`, `quotes.py` l'importent de là ; tests de tâche dans `backend/tests/test_isolation_invoice_rules.py` (créé) |
| T2 | `99f9894` | Compte bancaire des profils : contrôle à `POST` et `PATCH /billing/profiles`, jointure conditionnée de `GET /billing/profiles` |
| T3 | `33eb1ac` | Contrôle à l'entrée de `POST` et `PATCH /invoices` ; nom du profil et RIB lus dans la seule société |
| T4 | `052bda2` | PDF : compte bancaire de la société seule (factures et devis), `pdf_url` des factures filtré |
| T5 | `632cfd8` | Lectures `GET /invoices` et `GET /invoices/{id}` (client, devis, contrat, article) |
| T6 | `78017db` | Validation et envoi : client contrôlé avant le numéro, mentions du profil de la société seule |
| T7 | `c48a47c` | Avoir : client contrôlé, contrat et articles d'une autre société non recopiés, annulation filtrée |

Preuves :

- **SHA rouge `628e7fa`**, exécution 49694512312 : job `backend` rouge sur 22 échecs, les 22 cas de CA1 de `test_isolation_invoices.py` (CA1.1 : 1 ; CA1.2 : 2 + 3 ; CA1.3 : 5 + 1 ; CA1.4 : 3 ; CA1.5 : 2 ; CA1.6 : 1 ; CA1.7 : 2 ; CA1.8 : 2), parcours de CA2.2 et gardes de CA2.3 verts ; décompte transmis par l'orchestrateur, journal non relu par l'analyste.
- **SHA vert `c48a47c`**, exécution 49706836043 : `frontend` et `backend` verts, `usine.py verif` réussie (transmis par l'orchestrateur ; nombre de tests passés non transmis).
- Code de `c48a47c` relu par l'analyste à la clôture (`ownership.py`, `invoices.py`, `billing.py`, `pdf.py`, imports de `executions.py`, `contracts.py`, `quotes.py`, noms des tests) : conforme aux règles F1 à F4. Tête Alembic `0032`, aucune migration nouvelle (CA3.1, lu). Les diffs de CA1.0 (`git diff 628e7fa c48a47c` des deux fichiers de T0 vide) et de CA2.1 (fichiers de test ajoutés seulement) sont attestés par le relecteur ; l'analyste, sans accès à `git`, ne les a pas relancés.

Écarts entre prévu et livré :

- **E1. Tests répartis en trois fichiers** au lieu d'un : `test_isolation_invoices.py` (CA1, CA2.2, CA2.3, figé depuis `628e7fa`), son module d'aide `invoice_isolation_support.py` (figé lui aussi), et `test_isolation_invoice_rules.py` pour les cas de chaque tâche (ordres de contrôle, vide ignoré, `bank_details` saisi gardé, PDF de devis, brouillon sans client, envoi d'une facture déjà validée non contrôlé, avoir à deux articles). Permis par la spec (« nom au choix de l'architecte »), prévu par le plan.
- **E2. Preuve PDF de CA1.2 b lue dans le HTML rendu du gabarit**, pas dans le XML : choix laissé ouvert par la spec ; aucun XML n'est produit par ces tests, donc pas de validateur.
- **E3. Ordres précisés par le plan** et livrés : à `/validate` et `/credit-note`, le 409 de statut passe avant le 404 du client ; à `/send`, le client n'est contrôlé que depuis un brouillon (une facture déjà validée au client d'une autre société s'envoie, 200, déjà figée).
- **E4. `billing_profile_id` lu tel qu'enregistré** : non nommé par F2, tranché à la clôture par D13.
- **E5. `.claude/rules/architecture.md`** : T1 y a changé l'emplacement de `assert_owned` mais a laissé `/invoices` et `bank_account_id` dans la liste « pas encore contrôlés » ; corrigé par l'analyste à la clôture.
- Rien d'ajouté hors spec trouvé dans le code relu. Non vérifié par l'analyste : si la jointure conditionnée du client dans `_vat_exemption_to_freeze` (`invoices.py`) date de ce sujet ou du sujet Factur-X ; elle est conforme à la règle dans les deux cas.

Non vérifié : aucun parcours à l'écran ; la requête de diagnostic (« Factures déjà enregistrées ») n'a pas été lancée (aucun accès au serveur) ; rien n'est déployé.

## Journal

- 2026-12-16 : création (demande d'Emmanuel du 2026-12-16, « SUJET 1 »). Code lu sur `beta` à `b791344`.
- 2026-12-16 : clôture par l'analyste sur `c48a47c` (T0 à T7 acceptés par le relecteur). Statut « livrée », critères cochés, section « Livraison » (preuves, écarts E1 à E5), décision D13 (`billing_profile_id` lu tel qu'enregistré, sur le point laissé par l'architecte, décidée par l'analyste), question 2 en attente du propriétaire. Specs de référence mises à jour : 05, 06, 18, `.claude/rules/architecture.md`, `.claude/rules/testing.md`, fiche (sections 3, 5, 6), tableau ; 00, 01, 15, 19b, 19d relues, inchangées.
