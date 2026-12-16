# Plan - Isolation entre sociétés des factures, des avoirs et des profils de facturation

Spec : `docs/usine/isolation-factures/spec.md` (statut prête, `33403d3`). Code lu sur `beta` à `33403d3` (identique à
`b791344` pour le code) : `services/invoices.py` (en entier), `services/billing.py` (comptes bancaires et profils,
lignes 1008 à 1362), `services/pdf.py` (imports, `_get_bank_details_from_profile`, `_build_common_context`,
`generate_invoice_pdf`, `pdf_url` des devis), `services/executions.py` (isolation, `invoice_execution`),
`services/storage.py` (`build_document_path`), `services/display_status.py`, imports de `contracts.py` et `quotes.py`,
`api/routes/invoices.py`, `api/routes/billing.py` (profils), `schemas/invoices.py`, `schemas/billing.py` (profils),
`core/database.py` (`get_db` : rollback sur exception), migration `0001` (`bank_accounts`) ;
`tests/isolation_support.py`, `tests/test_isolation_rules.py`, en-tête de `tests/test_isolation_executions.py`,
`tests/global_discount_support.py` (`call`, `rows`, `capture_pdf`, `generated`), appels directs à `create_invoice` dans
`test_unique_numbers.py`, `test_migration_0031_populated.py`, `test_numbering_per_organization.py` (chacun avec le
client de sa société) ; `.claude/usine/config.json`. Les numéros de ligne du recensement de la spec sont exacts.

## Approche retenue

1. **Un contrôle, un module neuf.** `assert_owned` et son registre quittent `executions.py` pour
   `services/ownership.py` (aucun import d'un autre service), registre complété de `bank_accounts`. `executions.py`,
   `contracts.py`, `quotes.py`, `invoices.py`, `billing.py` l'importent de là ; `executions.py` l'ayant dans son espace
   de noms, `from app.services.executions import assert_owned` reste valide sans ligne de plus.
2. **Entrée (F1)** : appel en tête de `create_invoice`, après les 409 de `update_invoice`, en tête de
   `create_billing_profile`, après le 422 de `update_billing_profile`.
3. **Lien enregistré (F2, F3)** : jointures qui portent la condition de société et rendent l'identifiant de la table
   jointe (motif I2 du sujet précédent, constantes comme `EXECUTION_SOURCE_JOIN`) ; le client enregistré d'un brouillon
   ou d'une facture d'origine passe par le même `assert_owned` à la validation, à l'envoi et à l'avoir (D5, D7).
4. **Requêtes (F4)** : `AND organization_id = :org_id` sur les trois requêtes relevées.

Pourquoi : c'est la seule manière de réutiliser le contrôle unique (D1) depuis `invoices.py` sans cycle d'import, et
« on généralise au deuxième cas réel » : les factures sont ce deuxième cas, annoncé par le plan précédent.

## Approches écartées

| Approche | Ce qu'elle change | Ce qu'elle coûte / rend difficile | Verdict |
|---|---|---|---|
| B. Déplacer `assert_owned` dans `invoices.py` | Aucun fichier neuf, reste en zone critique, `executions.py` importe déjà `invoices.py` | Un contrôle de sécurité commun à cinq domaines rangé dans le service des factures ; `billing.py`, `contracts.py`, `quotes.py` dépendent des factures pour une raison qui n'a rien à voir ; le prochain lecteur ne le cherchera pas là | Écartée (lisibilité) |
| C. Garder `assert_owned` dans `executions.py`, import local dans les fonctions de `invoices.py` et `billing.py` | Aucun déplacement | Cycle `executions` -> `invoices` -> `executions` masqué par des imports dans les fonctions ; `billing.py` (importé au chargement par `pdf.py`) tirerait tout le service d'exécution ; un import remonté en tête par un outil casse le démarrage | Écartée (fragile) |
| D. Contrôles écrits à la main dans chaque service (`SELECT 1 ... AND organization_id`) | Pas de fonction commune | Contraire à D1 de la spec ; messages et ordre à réécrire dans chaque fonction | Écartée |
| E. Refus D5 par la jointure de `_build_snapshots` (client absent après jointure conditionnée = 404) | Pas de lecture de plus | Confond « pas de client » (brouillon de l'import IA, comportement à garder) et « client d'une autre société » ; le refus arriverait après le numéro | Écartée |
| F. Lectures neutralisées en Python (relire chaque lien puis le vider) | Requêtes inchangées | Une requête par lien et par lecture ; la donnée de l'autre société est lue puis effacée | Écartée (même motif qu'au sujet précédent) |
| G. Clés étrangères composées ou RLS effective | Garantie en base | Migration exclue par la spec (CA3.1) | Hors sujet |

## Contrats

### `services/ownership.py` (nouveau, T1)

```python
# En-tête de licence du projet
"""Appartenance a la societe des identifiants recus d'une requete (regle I1 de isolation-situations,
F1 de isolation-factures)."""

# Table d'une societe -> message d'un identifiant absent
NOT_FOUND = {
    "clients": "Client introuvable",
    "quotes": "Devis introuvable",
    "contracts": "Contrat introuvable",
    "billing_profiles": "Profil introuvable",
    "products": "Article introuvable",
    "execution_documents": "Document d'execution introuvable",
    "bank_accounts": "Compte bancaire introuvable",
}

async def assert_owned(org_id: uuid.UUID, db: AsyncSession, *refs: tuple[str, str | None]) -> None:
    """Corps inchangé (déplacé de executions.py) : 404 NOT_FOUND[table] au premier identifiant renseigné
    qui n'est pas une ligne de la société ; vide ignoré ; une requête par table ; n'écrit rien."""
```

- Imports du module : `uuid`, `fastapi.HTTPException`, `sqlalchemy.text`, `AsyncSession`. Aucun service.
- `executions.py` : `from app.services.ownership import NOT_FOUND, assert_owned` ; suppression de `_NOT_FOUND` et de
  `assert_owned` locaux ; `_doc_client` lève `NOT_FOUND["clients"]`. `_line_refs`, `_CLIENT_JOIN`, `_DOC_JOINS`,
  `_DOC_REFS`, `_doc_client` restent dans `executions.py` (propres aux documents d'exécution).
- `contracts.py`, `quotes.py` : `from app.services.ownership import assert_owned` (une seule convention d'import).
- Graphe d'import après T1 : `ownership` <- `executions`, `contracts`, `quotes`, `invoices`, `billing` ; aucun cycle
  (`ownership` n'importe aucun service).

### Ordre des contrôles (F1, D5, D7)

| Service | Appel `assert_owned`, à cet endroit |
|---|---|
| `create_invoice` (en tête, avant `_calc_invoice_line`, `check_global_discount`, `generate_number`) | `("clients", data.client_id)`, `("quotes", data.quote_id)`, `("contracts", data.contract_id)`, `("execution_documents", data.execution_document_id)`, `("billing_profiles", data.billing_profile_id)`, puis `("products", line.product_id)` de chaque ligne dans l'ordre |
| `update_invoice` (après le 404 et les deux 409 de statut et de champs, avant `_calc_invoice_line`) | `("clients", data.client_id)`, `("billing_profiles", data.billing_profile_id)`, puis `("products", line.product_id)` de `data.lines or []` |
| `validate_invoice` (après le 409 de statut, avant `_vat_exemption_to_freeze`) | `("clients", <client_id enregistré>)` : `client_id::text` ajouté à la lecture du statut |
| `send_invoice` (branche `draft` seulement, avant `_vat_exemption_to_freeze`) | idem |
| `create_credit_note` (après le 409 de statut, avant `generate_number`) | `("clients", <client_id de la facture d'origine>)` |
| `create_billing_profile` (en tête, avant la remise à zéro de `is_default`) | `("bank_accounts", data.bank_account_id)` |
| `update_billing_profile` (après le 422 « Aucun champ », avant la remise à zéro de `is_default` et l'`UPDATE`) | `("bank_accounts", updates.get("bank_account_id"))` |

Un client enregistré nul (brouillon de l'import IA) n'est pas contrôlé : comportement d'aujourd'hui (spec).
`invoice_execution` et `_create_invoice_from_quote` (mort) passent par `create_invoice` avec des identifiants déjà
neutralisés par I2 : ils passent le contrôle (CA2.2).

### `services/invoices.py` - lectures (F2)

```python
# Regle F2 : un lien d'une facture vers une autre societe se lit comme absent ; client_id rendu tel
# qu'enregistre (D4), rien d'autre du client
INVOICE_LINK_JOINS = """
    LEFT JOIN clients c ON c.id = i.client_id AND c.organization_id = i.organization_id
    LEFT JOIN quotes q ON q.id = i.quote_id AND q.organization_id = i.organization_id
    LEFT JOIN contracts ct ON ct.id = i.contract_id AND ct.organization_id = i.organization_id
"""
INVOICE_LINK_COLUMNS = (
    "COALESCE(i.client_name, c.name) AS client_name, q.id::text AS quote_id, ct.id::text AS contract_id"
)
```

| Lecture | Changement |
|---|---|
| `list_invoices` (éléments) | `INVOICE_LINK_JOINS` remplace `LEFT JOIN clients c ON c.id = i.client_id` ; `INVOICE_LINK_COLUMNS` remplace `COALESCE(...)`, `i.quote_id::text`, `i.contract_id::text`. Requête de comptage inchangée (voir Risques, relevé) ; filtres `client_id`, `contract_id` inchangés (colonnes enregistrées) |
| `get_invoice` (en-tête) | idem ; `billing_profile_id`, `billing_profile_name`, `bank_details` inchangés (la spec ne les nomme pas, voir « Décisions ») |
| `get_invoice` (lignes) | `LEFT JOIN products p ON p.id = il.product_id AND p.organization_id = :org_id`, `p.id::text AS product_id` (lignes lues par la facture contrôlée, D12 du sujet précédent) |
| `_build_snapshots` | client : `JOIN clients c ON c.id = i.client_id AND c.organization_id = i.organization_id` ; mentions : `LEFT JOIN billing_profiles bp ON bp.id = i.billing_profile_id AND bp.organization_id = i.organization_id ... WHERE i.id = :iid AND i.organization_id = :org_id` (D6 : profil d'une autre société = mentions `NULL`, `COALESCE` garde celles de la facture) |
| `create_credit_note` (facture d'origine) | `FROM invoices i LEFT JOIN contracts ct ON ct.id = i.contract_id AND ct.organization_id = i.organization_id`, `ct.id::text AS contract_id` (autres colonnes préfixées `i.`, ordre des colonnes inchangé) |
| `create_credit_note` (lignes) | `LEFT JOIN products p ON p.id = il.product_id AND p.organization_id = :org_id`, `p.id::text` à la place de `product_id::text` |

### Comptes bancaires (F3) et requêtes (F4)

| Endroit | Changement |
|---|---|
| `invoices.create_invoice`, nom du profil | `WHERE id = :bpid AND organization_id = :org_id` |
| `invoices.create_invoice`, RIB du profil | `JOIN bank_accounts ba ON ba.id = bp.bank_account_id AND ba.organization_id = bp.organization_id WHERE bp.id = :bpid AND bp.organization_id = :org_id` |
| `invoices.create_credit_note`, annulation de l'origine | `WHERE id = :iid AND organization_id = :org_id` |
| `billing.list_billing_profiles` | `LEFT JOIN bank_accounts ba ON ba.id = bp.bank_account_id AND ba.organization_id = bp.organization_id` ; `ba.id::text AS bank_account_id` à la place de `bp.bank_account_id::text` |
| `pdf._get_bank_details_from_profile` (deux requêtes) | `JOIN bank_accounts ba ON ba.id = bp.bank_account_id AND ba.organization_id = bp.organization_id`. Un profil dont le compte est d'une autre société se comporte comme un profil sans compte : repli sur le profil par défaut, comme aujourd'hui. Vaut aussi pour le PDF des devis (D8) |
| `pdf.generate_invoice_pdf`, `pdf_url` | `WHERE id = :iid AND organization_id = :org_id` |

### Réponses HTTP

Celles de la section « Contrats touchés » de la spec, rien de plus. Aucun schéma Pydantic, aucun schéma de base, aucun
fichier de `frontend/`, de `backend/migrations/` ni de `.github/`. Aucun changement du gabarit ni du XML pour une
société seule.

## Tâches

Ordre : T0, puis T1 à T7. Chaque tâche de T1 à T7 touche au moins un fichier de zone critique et apporte ses tests
dans le même commit, dans `backend/tests/test_isolation_invoice_rules.py` (créé en T1, complété ensuite ; ce n'est pas
un fichier de T0). **Aucune dérogation prévue.** `test_isolation_rules.py`, `test_isolation_executions.py` et
`isolation_support.py` existent avant le sujet : ils ne sont pas modifiés (CA2.1, CA1.0 du sujet précédent). Le job
`backend` reste rouge de T0 à T7 sur les tests de CA1 pas encore corrigés : c'est attendu ; chaque note de livraison
liste les tests de CA1 passés au vert et vérifie qu'aucun autre test n'est rouge.

### T0 - Écrire le test d'intégration des factures entre deux sociétés (rouge)

- Périmètre : `backend/tests/invoice_isolation_support.py` (module d'aide non collecté) et
  `backend/tests/test_isolation_invoices.py`. Aucun code applicatif. Commit seul, poussé, SHA noté « SHA rouge » ; ces
  deux fichiers ne sont plus jamais modifiés (CA1.0) : le module d'aide doit d'emblée servir aussi aux tests de T1 à T7.
- Fait quand : CA1.0 (rouge dans `backend` sur les seuls tests de CA1 de ce fichier, chacun sur l'assertion du défaut ;
  `frontend` vert) ; tests de CA2.2 et CA2.3 verts sur ce même SHA.
- Zone critique : non (tests seuls).
- Dépend de : -

**Module d'aide** (s'appuie sur `isolation_support.py` et `global_discount_support.py` sans les modifier ; noms
indicatifs) :

- Constantes : IBAN, BIC, banque et mentions du tableau de la spec (A : `FR00TESTA00000000000000000`, `TESTAAAA001`,
  `Banque A`, `Mentions A` ; B : `FR00TESTSECRETB0000000000`, `TESTSECRB01`, `Banque B secrète`,
  `Mentions B secrètes`). Ils contiennent tous « secr » côté B : `assert_no_trace` les attrape.
- Fixture `invoice_orgs(db, main_client, two_orgs)` : pour A et B, en SQL `text()` paramétré, `INSERT INTO
  bank_accounts (id, organization_id, label, iban, bic, bank_name)` puis `UPDATE billing_profiles SET bank_account_id,
  legal_mentions` sur le profil par défaut ; par l'API et avec les identifiants de la société : un document d'exécution
  (`create_execution`) ; pour B, un brouillon et une facture validée (`POST /invoices`, `/validate`) pour les gardes.
  Le test qui l'utilise importe aussi `two_orgs` (résolution des fixtures par module).
- `invoice_body(org, **fields)` : corps de `POST /invoices` (client de la société, date du jour, une ligne 2 x 100.00
  à TVA 20, sans `bank_details`) ; montants distincts de `B_AMOUNTS`.
- `invoice_numbers(db, org)` : `numbers()` + `proforma_number` et `number` de toutes les factures et avoirs.
- `invoice_snapshot(db, org)` : `snapshot()` + `invoice_lines` (par ses factures), `billing_profiles`,
  `bank_accounts`, `clients`, `updated_at` compris (CA3.2).
- `invoice_state(db, invoice_id)` : en-tête et lignes enregistrés.
- `assert_no_trace_but_client(body, b)` : `assert_no_trace` sur le texte dont l'identifiant du client de B est retiré
  (D4, CA1.7).
- PDF : `capture_pdf(monkeypatch)` et `generated(...)` de `global_discount_support.py` ; la preuve lit le HTML rendu du
  vrai gabarit (choix de la spec : pas de XML, donc pas de validateur à faire tourner ici).

**Tests et résultat attendu sur le SHA rouge** (un test par comportement, paramétré quand la spec énumère des champs ;
chaque test de CA1 finit par `invoice_snapshot` de B identique avant et après) :

| Test (nom indicatif) | CA | Aujourd'hui (code lu) | Vert après |
|---|---|---|---|
| `test_iban_d_une_autre_societe_par_son_profil` | 1.1 | facture créée avec l'IBAN de B : **rouge** sur l'assertion en base qui cite l'IBAN | T3 |
| `test_compte_bancaire_d_une_autre_societe_refuse` [POST, PATCH] | 1.2 a | `GET /billing/profiles` rend l'IBAN de B : **rouge** | T2 |
| `test_compte_bancaire_enregistre_vers_autre_societe_ignore` (liste, facture sans profil, PDF) | 1.2 b | IBAN de B rendu, recopié, imprimé : **rouge** | T4 (après T2, T3) |
| `test_creation_facture_identifiant_autre_societe` [`client_id`, `quote_id`, `contract_id`, `execution_document_id`, `lines[0].product_id`] | 1.3 | 201 au lieu de 404 : **rouge** | T3 |
| `test_creation_facture_refus_avant_remise_hors_bornes` | 1.3 | 422 ou 201 au lieu de 404 : **rouge** | T3 |
| `test_modification_brouillon_identifiant_autre_societe` [`client_id`, `billing_profile_id`, ligne `product_id`] | 1.4 | 200 au lieu de 404 : **rouge** | T3 |
| `test_validation_et_envoi_client_autre_societe` [`/validate`, `/send`] | 1.5 | 200, numéro FA pris, identité de B figée : **rouge** | T6 |
| `test_validation_profil_autre_societe_mentions_ignorees` | 1.6 | `Mentions B secrètes` figées : **rouge** | T6 |
| `test_lectures_facture_liens_autre_societe` (détail, liste) | 1.7 | nom du client, devis, contrat, article de B rendus : **rouge** | T5 |
| `test_avoir_facture_client_autre_societe` | 1.8 a | avoir créé, facture annulée : **rouge** | T7 |
| `test_avoir_ne_recopie_ni_contrat_ni_article_autre_societe` | 1.8 b | contrat et article de B recopiés : **rouge** | T7 |
| `test_parcours_societe_seule_*` (création avec ses six identifiants, IBAN de A recopié ; `PATCH` ; validation avec client et `Mentions A` figés ; envoi ; avoir avec contrat et article de A, origine annulée ; profil créé et modifié avec son compte ; PDF d'une facture sans `bank_details` avec l'IBAN de A ; `POST /executions/{id}/invoice` d'un document validé de A) | 2.2 | **vert** | reste vert |
| `test_gardes_existantes_factures` [`GET`, `PATCH`, `/validate`, `/send`, `/mark-paid`, `/credit-note`, `GET /pdf`, `POST /batch/pdf` à un identifiant, `POST /batch/archive`, `GET /import-data` sur une facture de B comparés au même appel sur un inexistant ; `PATCH` et `DELETE /billing/profiles/{profil de B}`] | 2.3 | **vert** : routes déjà filtrées | reste vert |

Un test de CA1 vert sur le SHA rouge est signalé à l'analyste, jamais réécrit (CA1.0).

### T1 - Extraire le contrôle d'appartenance dans `services/ownership.py`

- Périmètre : `backend/app/services/ownership.py` (créé), `backend/app/services/executions.py` (import, suppression des
  définitions locales, `_doc_client`), `backend/app/services/contracts.py` et `backend/app/services/quotes.py` (une
  ligne d'import chacun) ; `.claude/rules/architecture.md`, section Multi-tenant (emplacement `services/ownership.py`
  au lieu de `services/executions.py` : changement de structure, même tâche) ; `backend/tests/test_isolation_invoice_rules.py` (créé).
- Fait quand : registre étendu à `bank_accounts` (D1) ; `from app.services.executions import assert_owned` fonctionne ;
  tous les tests d'isolation du sujet précédent restent verts sans modification.
- Tests à écrire (base jetable, fixtures de T0) : `assert_owned` sur `bank_accounts` : compte de A accepté, compte de B
  et inexistant lèvent la même `HTTPException(404, "Compte bancaire introuvable")` ; `app.services.executions.assert_owned
  is app.services.ownership.assert_owned`.
- Zone critique : oui (`executions.py`, `contracts.py`, `quotes.py`). Taille estimée : 40 lignes (déplacement).
- Dépend de : T0.

### T2 - Contrôler le compte bancaire des profils de facturation

- Périmètre : `backend/app/services/billing.py` (`create_billing_profile`, `update_billing_profile`,
  `list_billing_profiles`) ; `test_isolation_invoice_rules.py`.
- Fait quand : CA1.2 a vert ; partie « liste » de CA1.2 b ; F1 et F2 pour les profils.
- Tests à écrire : `PATCH /billing/profiles/{profil de A}` avec `bank_account_id` `null` : 200 (vide ignoré) ; `PATCH`
  avec `{}` : 422 avant tout contrôle ; `PATCH /billing/profiles/{profil de B}` avec le compte de B : 404 `Compte
  bancaire introuvable`, avec le compte de A : 404 `Profil introuvable` (ordre) ; `POST` avec `is_default` vrai et le
  compte de B : 404, le profil par défaut de A l'est toujours.
- Zone critique : oui. Taille estimée : 10 lignes.
- Dépend de : T1.

### T3 - Refuser à l'entrée des factures les identifiants d'une autre société

- Périmètre : `backend/app/services/invoices.py` (`create_invoice` : contrôle, nom du profil et RIB filtrés ;
  `update_invoice` : contrôle) ; `test_isolation_invoice_rules.py`.
- Fait quand : CA1.1, CA1.3, CA1.4 verts ; partie « création » de CA1.2 b.
- Tests à écrire : `POST /invoices` avec client inexistant et profil de B : 404 `Client introuvable` (ordre) ; ligne 2
  inexistante et ligne 1 à l'article de A : 404 `Article introuvable` ; `PATCH` d'une facture validée de A avec le
  client de B : 409 (champs non modifiables), pas 404 ; facture créée avec un profil de A rattaché en base au compte
  de B et `bank_details` envoyé : `bank_details` enregistré tel qu'envoyé (D9).
- Zone critique : oui. Taille estimée : 25 lignes.
- Dépend de : T2 (ordre des commits).

### T4 - N'imprimer que le compte bancaire de la société

- Périmètre : `backend/app/services/pdf.py` (`_get_bank_details_from_profile`, `pdf_url`) ;
  `test_isolation_invoice_rules.py`.
- Fait quand : CA1.2 b vert en entier ; F3, F4 du PDF.
- Tests à écrire : brouillon de A sans `bank_details` dont le profil (second profil de A) est rattaché en base au
  compte de B : le HTML rendu contient l'IBAN de A du profil par défaut, pas celui de B ; PDF d'un devis de A dont le
  profil par défaut est rattaché en base au compte de B : HTML sans l'IBAN de B (D8). Le filtre de `pdf_url` n'est pas
  atteignable en test (stockage non configuré dans le job) : vérifié à la relecture.
- Zone critique : oui. Taille estimée : 5 lignes.
- Dépend de : T3.

### T5 - Lire comme absents les liens d'une facture vers une autre société

- Périmètre : `backend/app/services/invoices.py` (`INVOICE_LINK_JOINS`, `INVOICE_LINK_COLUMNS`, `list_invoices`,
  `get_invoice`) ; `test_isolation_invoice_rules.py`.
- Fait quand : CA1.7 vert ; F2 des lectures.
- Tests à écrire : facture de A dont `client_name` est enregistré et dont le client est posé en base sur celui de B :
  `client_name` rendu = nom enregistré ; facture de A avec son devis, son contrat et son article : identifiants rendus
  (pas `null`) dans le détail et la liste ; filtre `contract_id` de la liste inchangé.
- Zone critique : oui. Taille estimée : 25 lignes.
- Dépend de : T3 (même fichier, ordre des commits).

### T6 - Ne figer à la validation que le client et les mentions de la société

- Périmètre : `backend/app/services/invoices.py` (`validate_invoice`, `send_invoice`, `_build_snapshots`) ;
  `test_isolation_invoice_rules.py`.
- Fait quand : CA1.5, CA1.6 verts ; D5, D6.
- Tests à écrire : brouillon au client de B **et** à ligne à 0 % sans motif : 404 `Client introuvable`, pas 422 (ordre) ;
  brouillon sans client (`client_id` nul posé en base) : validation inchangée (200) ; facture déjà validée de A dont
  le client est ensuite posé en base sur celui de B : `/send` répond 200 (contrôle limité à l'envoi d'un brouillon) ;
  brouillon au profil de B avec `legal_mentions` déjà renseignées : gardées.
- Zone critique : oui. Taille estimée : 20 lignes.
- Dépend de : T5.

### T7 - Isoler l'avoir

- Périmètre : `backend/app/services/invoices.py` (`create_credit_note`) ; `test_isolation_invoice_rules.py`.
- Fait quand : CA1.8 vert : tous les tests de T0 sont verts ; D7, F4 de l'annulation ; CA2.1, CA3.1.
- Tests à écrire : brouillon de A au client de B : `/credit-note` répond 409 (statut contrôlé avant le client) ;
  facture validée de A à deux lignes, l'une à l'article de A, l'autre à l'article de B : l'avoir garde l'article de A
  et met `null` sur l'autre, montants des lignes inchangés (`Decimal`).
- Zone critique : oui. Taille estimée : 20 lignes.
- Dépend de : T6.

Après T7 : `git diff <SHA rouge> <SHA final> -- backend/tests/test_isolation_invoices.py
backend/tests/invoice_isolation_support.py` vide ; `git diff 33403d3 <SHA final> -- backend/tests/ scripts/` ne montre
que des fichiers ajoutés (CA2.1) ; rien dans `backend/migrations/`, `frontend/`, `.github/`.

## Décisions du propriétaire

1. **Ajouter `backend/app/services/ownership.py` aux zones critiques de `.claude/usine/config.json`** (question 2 de
   la spec). Le contrôle d'isolation y vit désormais ; hors de la liste, un commit qui le modifie échapperait à la
   barrière « test dans le même commit ». **Réponse par défaut : oui**, la ligne est ajoutée par l'orchestrateur après
   l'accord d'Emmanuel (l'usine ne modifie pas `config.json` seule). Non bloquant : d'ici là, ce plan fait porter des
   tests à T1, seul commit qui crée ou modifie ce fichier, et le relecteur le relit comme une zone critique.

Rien d'autre ne relève du propriétaire : aucune migration, aucune donnée modifiée, aucun montant, aucun contrat public
nouveau en dehors de ceux que la spec décrit. Les questions 1 et 3 de la spec gardent leur réponse par défaut.

Décisions prises par l'architecte (réversibles) :

- `contracts.py` et `quotes.py` importent désormais de `ownership.py` (une seule convention d'import).
- PDF de CA1.2 b lu dans le HTML rendu, pas dans le XML (pas de validateur nécessaire).
- Avoir sur un brouillon : le 409 de statut passe avant le contrôle du client ; validation : le 409 de statut avant le
  404 du client (même règle que l'ordre « après le 404 et les 409 » de la spec pour `PATCH`).
- Tests des tâches dans un fichier neuf `test_isolation_invoice_rules.py` : `test_isolation_rules.py` existe avant le
  sujet et CA2.1 interdit de le modifier.

À signaler à l'analyste (pas bloquant, aucune action dans ce sujet) : `GET /invoices/{id}` et `GET /invoices` rendent
`billing_profile_id` tel qu'enregistré (comme `client_id`), et le nom recopié `billing_profile_name` ; la règle F2 ne les
nomme pas, le plan ne les touche donc pas. Seul l'identifiant sort, aucune donnée du profil de B. À trancher à la
clôture : les ajouter à F2 (`bp.id::text`) dans un sujet suivant, ou noter l'exception comme D4.

## Risques

| Risque | Ce qui casserait | Comment on le saura |
|---|---|---|
| **Principal** : une jointure conditionnée mal écrite dans `get_invoice` ou `list_invoices` (alias `q`, `ct`, `c`, condition) met à `null` le devis, le contrat ou l'article de la société elle-même | Fiche facture (lien vers le devis ou le contrat), liste filtrée par contrat, écrans qui relisent `quote_id` | Parcours de CA2.2 et test de T5 (identifiants de A rendus) ; suites existantes qui lisent des factures : `test_invoice_source.py`, `test_display_status.py`, `test_global_discount_documents.py` |
| `assert_owned` placé avant le 409 de `update_invoice` | Une facture validée recevrait 404 au lieu de 409 | Test de T3 (409 sur facture validée) |
| Contrôle dans `create_invoice` qui refuse un appel interne légitime | `POST /executions/{id}/invoice` en 404 | Parcours de CA2.2 (facturation d'un document validé de A) ; `test_progress_*`, `test_global_discount_executions.py` |
| Import circulaire après le déplacement | L'application ne démarre plus | `ownership.py` n'importe aucun service ; tout test `main_client` échouerait dès T1 |
| `from app.services.executions import assert_owned` cassé | `test_isolation_rules.py` (non modifiable) en erreur de collecte | Test d'identité de T1 ; job `backend` |
| Sorties « identiques à avant » du PDF et du Factur-X | `test_facturx_references.py` rouge | Seules les jointures des comptes changent ; aucun compte bancaire dans ces références (`grep bank` dans `backend/tests` : vide) |
| Réponses changées pour des données déjà fausses (404 à la validation ou à l'avoir, `null` à la lecture) | Une société dont la base porte déjà un lien entre sociétés | Lecture seule de la spec avant déploiement : attendu 0 partout |
| Specs de référence qui situent `assert_owned` dans `executions.py` (`docs/Agent/05` ligne 214, `docs/Agent/18` lignes 431 et 472, nom `_NOT_FOUND`) | Documentation fausse après T1 | Mise à jour par l'analyste à la clôture (seul à modifier les specs) ; `.claude/rules/architecture.md` corrigé dès T1 |

Relevés pour le tableau (hors périmètre, lus pendant ce plan) :

- `list_invoices` avec `client_search` : la requête de comptage (`SELECT COUNT(*) FROM invoices i WHERE ...`) cite
  `c.name` sans jointure ; probablement une erreur 500 (déduit, non essayé). T5 ne la touche pas.
- `pdf.generate_quote_pdf` : `UPDATE quotes SET pdf_url ... WHERE id = :qid` sans filtre de société (règle, sans fuite :
  le devis est lu filtré plus haut).
