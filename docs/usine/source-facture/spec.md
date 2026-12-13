# Document d'exécution source d'une facture
Statut : livrée (sur `beta` à `300a8de`, relue, contrôles verts, NON déployée)

Sujet E de la demande d'Emmanuel (transmise le 2026-12-13 par l'orchestrateur), voie complète. Zones critiques touchées en lecture seule : « Montants et TVA » (`services/invoices.py`, deux requêtes de lecture) et l'isolation entre organisations (règle de la fiche, section 5). Avancé sans validation préalable de la spec, à la demande d'Emmanuel : les décisions de détail sont dans « Décisions prises pour Emmanuel ». Couvre la ligne du tableau « Factures : `InvoiceOut` n'expose pas `execution_document_id` (point 110 de `19b`) ».

## Besoin
L'utilisateur qui consulte une facture créée par « Facturer » un document d'exécution (commande, bon de livraison, attachement, situation) a besoin de savoir de quel document elle vient.
Aujourd'hui, la base connaît ce lien mais l'API ne le renvoie pas : l'écran Factures ne l'affiche jamais.
Il doit voir le type et le numéro du document, sans qu'aucune information d'une autre organisation ne lui parvienne.

## Constat avant correction, lu dans le code (`beta`, `64b8799`)

Non essayé sur le serveur.

1. **Base** : `invoices.execution_document_id` existe depuis la migration `0030` (UUID, nullable, clé étrangère vers `execution_documents.id`, `ON DELETE SET NULL`). Une facture a donc **au plus un** document source. Dans l'autre sens, `execution_documents.invoice_id` ne garde que la première facture créée (mode `by_origin`).
2. **Service** : `list_invoices` et `get_invoice` (`services/invoices.py` lignes 106 et 301) sélectionnent `i.execution_document_id::text`, sans jointure ni contrôle d'organisation sur le document désigné.
3. **Schéma** : `InvoiceOut` (`schemas/invoices.py` lignes 81 à 120) n'a pas de champ `execution_document_id` : FastAPI le retire des réponses de `GET /invoices` et `GET /invoices/{id}` (`response_model`). C'est le défaut. `InvoiceOut` a en revanche un champ `situation_id`, colonne supprimée en `0030`, toujours `null`.
4. **Qui écrit le lien** : `invoice_execution` (`services/executions.py` ligne 1143), toujours avec un document de la même organisation, déjà contrôlé par `get_execution`. Mais `InvoiceCreate` accepte aussi `execution_document_id` dans le corps de `POST /invoices`, et `create_invoice` l'enregistre **sans vérifier qu'il appartient à l'organisation** (même chose pour `client_id`, `quote_id`, `contract_id`). Le front ne l'envoie jamais (`buildInvoicePayload`), mais un appel direct à l'API peut créer un lien vers le document d'une autre organisation : c'est le « lien incohérent en base » à ne pas révéler.
5. **Ne posent jamais le lien** : la saisie directe (`POST /invoices` depuis l'écran), l'avoir (`create_credit_note` ne recopie pas la colonne), l'import IA (`document_import.py` ligne 1198), la facture directe depuis un devis (`_create_invoice_from_quote`), les factures récurrentes.
6. **Modes de facturation** : `global` (une facture), `by_origin` (une facture par devis d'origine des lignes, toutes avec le même `execution_document_id`), `by_lot` (accepté par le schéma, traité comme `global` : aucun lot n'existe). Une facture issue d'un document créé par `from-execution` pointe vers ce document, pas vers celui dont il est tiré.
7. **Suppression** : seul un brouillon de document d'exécution se supprime (`delete_execution`) ; un document facturé est `invoiced`, donc jamais supprimé par l'API. La base met alors `execution_document_id` à `NULL` sur les factures qui le désignaient (lien posé par `POST /invoices` seulement).
8. **Écran** : `InvoiceHeaderFields.tsx` affiche déjà « Document d'exécution source » avec le bloc `DescriptionList` quand il reçoit un identifiant, en relisant le document par un second appel (`useExecution`, `GET /executions/{id}`) et en traduisant le type par `execTypeLabel` (`lib/executions.ts`, registre `EXEC_TYPES` : Commande, Bon de livraison, Attachement, Situation). Comme l'identifiant n'arrive jamais, rien ne s'affiche. `lib/invoices.ts` commente le champ comme « ABSENT du schéma ». La liste n'a pas de colonne de source (19b, point 7). Les aperçus `/kit` (`pages/kit/previewDocuments.ts`) n'ont aucune facture avec source.

**Migration : aucune n'est nécessaire.** La colonne, sa clé étrangère et le numéro et le type du document (`execution_documents.number`, `exec_type`) existent depuis `0030`. Le correctif ne fait que lire.

## Comportement attendu

### API

`GET /invoices/{id}` et chaque élément de `GET /invoices` contiennent toujours trois champs :

| Champ | Valeur |
|---|---|
| `execution_document_id` | identifiant du document source |
| `execution_document_type` | son `exec_type` : `order`, `delivery`, `work_report` ou `progress` |
| `execution_document_number` | son numéro (`BC-`, `BL-`, `AT-`, `SA-AAAA-NNNN`) |

Les trois valent `null` ensemble quand la facture n'a pas de document source, quand ce document n'existe plus, ou quand il appartient à une autre organisation que la facture. Dans ce dernier cas, la réponse ne contient ni l'identifiant, ni le numéro, ni le type du document de l'autre organisation, et aucune erreur n'est rendue : la facture se lit comme une facture sans source.

Le document source se lit au moment de la requête ; son statut (brouillon, validé, facturé), son archivage et l'activation des types d'exécution de l'organisation ne changent rien à l'affichage. Rien n'est écrit en base par ces lectures. Aucune autre route ne change (`POST /invoices`, `PATCH`, validation, envoi, avoir, PDF, Factur-X : inchangés).

### À l'écran (fiche d'une facture, toutes situations : brouillon ou consultation)

1. Facture avec source : en tête de la section « En-tête », la ligne « Document d'exécution source » affiche le libellé du type tiré du registre existant (`EXEC_TYPES`) suivi du numéro, par exemple « Situation SA-2026-0003 », « Bon de livraison BL-2026-0012 ». Bloc `DescriptionList` existant, aucun nouveau style.
2. Facture sans source (saisie directe, avoir, import, source supprimée ou d'une autre organisation) : la ligne n'apparaît pas (pas de « Non renseigné » : l'information n'est pas manquante, elle ne s'applique pas).
3. Nouvelle facture : la ligne n'apparaît pas.
4. La fiche affiche la source à partir de la réponse de `GET /invoices/{id}` seule, sans relire le document par `GET /executions/{id}`.
5. Liste des factures : inchangée (aucune colonne ajoutée).

## Critères d'acceptation

Tests backend : tests HTTP sur la base jetable (fixtures `main_client` et `db`, comme `test_display_status.py` et `test_progress_vat.py`), dans un nouveau fichier de test du sujet. Un critère « les trois champs valent X » vérifie que **les trois clés sont présentes** dans le JSON et ont cette valeur ; pour `GET /invoices`, sur l'élément de la facture concernée.

### CA1. Facture issue d'un document d'exécution

- [x] **CA1.1 Les quatre types** (paramétré) : pour chaque type `order`, `delivery`, `work_report`, `progress`, un document créé par `POST /executions` avec une ligne facturable (situation : ligne sans `source_line_id`, `total_contract` et `current_pct` non nuls), validé, facturé en mode `global` : la facture créée rend dans `GET /invoices/{id}` et dans `GET /invoices` `execution_document_id` = identifiant du document, `execution_document_type` = son type, `execution_document_number` = son numéro relu par `GET /executions/{id}`.
- [x] **CA1.2 Après validation de la facture** : la même facture, validée (`POST /invoices/{id}/validate`), puis envoyée (`POST /invoices/{id}/send`), rend toujours les mêmes trois valeurs.
- [x] **CA1.3 Mode `by_origin`** : un document dont les lignes portent deux `source_quote_id` différents (deux devis de l'organisation) facturé en `by_origin` crée deux factures ; chacune rend les trois mêmes valeurs (le document source).
- [x] **CA1.4 Mode `by_lot`** : facturé en `by_lot`, un document crée une seule facture (comportement actuel) qui rend son document source.
- [x] **CA1.5 Document tiré d'un autre** : un document D créé par `POST /executions/from-execution/{S}` depuis un document S validé, puis validé et facturé : la facture rend D (identifiant, type, numéro de D), jamais S.

### CA2. Factures sans document source

- [x] **CA2.1 Saisie directe** : une facture créée par `POST /invoices` avec le corps qu'envoie l'écran (sans `execution_document_id`) rend les trois champs à `null`.
- [x] **CA2.2 Avoir** : l'avoir (`POST /invoices/{id}/credit-note`) d'une facture du CA1.2 rend les trois champs à `null` ; la facture d'origine rend toujours sa source.
- [x] **CA2.3 Source supprimée** : un document brouillon de l'organisation, une facture brouillon dont `execution_document_id` est posé sur lui en base (préparation par `UPDATE` SQL), puis `DELETE /executions/{id}` (200) : la facture rend les trois champs à `null` ; ses lignes et ses totaux sont inchangés.

### CA3. Isolation entre organisations

Préparation : deux organisations A et B, chacune avec son membre. Dans A, un document d'exécution validé et facturé (numéro connu). Dans B, une facture créée par `POST /invoices` ; puis, en base (`UPDATE` SQL), son `execution_document_id` est posé sur le document de A (lien incohérent, possible aujourd'hui par l'API, voir constat 4).

- [x] **CA3.1** Pour le membre de B, `GET /invoices/{id}` de cette facture répond 200 et rend les trois champs à `null`.
- [x] **CA3.2** Pour le membre de B, l'élément de cette facture dans `GET /invoices` rend les trois champs à `null`.
- [x] **CA3.3** Le texte brut des deux réponses du membre de B ne contient ni l'identifiant ni le numéro du document de A.
- [x] **CA3.4** Pour le membre de A, sa propre facture (issue du document de A) rend toujours sa source ; et le membre de B reçoit 404 sur `GET /invoices/{id}` de la facture de A (comportement actuel inchangé).

### CA4. Données et factures existantes

- [x] **CA4.1 Une facture validée n'est ni recalculée ni modifiée** : pour la facture validée du CA1.2, toutes les colonnes de sa ligne `invoices` (dont `number`, `status`, `subtotal_ht`, `total_vat`, `total_ttc`, `updated_at`, `execution_document_id`) et toutes ses lignes `invoice_lines` relues en base avant et après une série de lectures (`GET /invoices/{id}` deux fois, `GET /invoices` deux fois) sont identiques.
- [x] **CA4.2** Aucune migration (dernière migration toujours `0030`), aucun script, aucune donnée existante corrigée. Dans `services/invoices.py`, seules les requêtes de lecture de `list_invoices` et `get_invoice` changent (diff cité dans la note de livraison) ; aucune requête d'écriture n'est ajoutée ni modifiée. `services/executions.py` et `services/pdf.py` inchangés.

### CA5. Front

- [x] **CA5.1 Vitest** : une fonction pure de `src/lib/` rend, pour une facture, « Commande BC-2026-0001 », « Bon de livraison BL-2026-0002 », « Attachement AT-2026-0003 », « Situation SA-2026-0004 » selon le type (libellés pris dans le registre `EXEC_TYPES`, pas recopiés), et rien quand les champs sont `null` ou absents (y compris un type renseigné sans numéro, ou l'inverse).
- [x] **CA5.2** La fiche (`InvoiceHeaderFields.tsx`) affiche la ligne « Document d'exécution source » avec ce libellé quand il existe, rien sinon ; elle n'appelle plus `useExecution` ni `GET /executions/{id}`. Vérifié par lecture du code et sur l'aperçu `/kit?ecran=factures` s'il est déployé ; non vérifiable connecté sans déploiement (dit tel quel). Preuve : lecture à `300a8de` (prop `sourceLabel`, plus d'import de `useExecution` ni d'`execTypeLabel` dans la fiche, `DescriptionList` affichée si le libellé est non vide) ; **non vu à l'écran** (aperçus non déployés).
- [x] **CA5.3** Les types de `lib/invoices.ts` décrivent les trois champs ; le commentaire « ABSENT du schéma » disparaît.
- [x] **CA5.4 Aperçus `/kit`** : au moins une facture factice a une source (livré : la facture `i5` a pour source l'attachement factice `e3`, `AT-2026-0003`, écart 2) et les autres ont les trois champs à `null` ; un test de `pages/kit/preview.test.ts` le vérifie sur la réponse de `GET /invoices/{id}` de l'adaptateur.
- [x] **CA5.5** Rendu par les blocs existants (`DescriptionList`) ; aucune classe de couleur en dur, aucun nouveau style, aucun nouveau bloc.

### CA6. Preuve du défaut (critère 1 de la demande)

- [x] **CA6.1** Un commit qui ne contient que les tests backend du sujet est poussé sur `beta` avant toute correction ; l'exécution `Verification` de ce SHA est rouge (job `backend`, tests exécutés sur la base jetable, aucun saut).
  - **Rouges attendus** (les clés manquent dans la réponse) : CA1.1 (quatre cas), CA1.2, CA1.3, CA1.4, CA1.5, CA2.1, CA2.2, CA2.3, CA3.1, CA3.2, la première moitié de CA3.4 (source de la facture de A), soit 14 tests (CA3.4 en deux tests, écart 1).
  - **Verts attendus avant correction** : CA3.3 (rien n'est renvoyé aujourd'hui), la seconde moitié de CA3.4 (404), CA4.1. Ils restent verts après.
  - Tout rouge pour une autre raison (préparation, erreur 500) se corrige par un nouveau commit de tests seul ; le SHA rouge de référence est le dernier.
- [x] **CA6.2** Après correction, l'exécution du SHA final est verte et `git diff <SHA rouge> <SHA final> -- <fichier de test du sujet>` est vide.
- [x] **CA6.3** La note de livraison donne les numéros des deux exécutions (rouge, verte), le nombre de tests en échec dans la rouge et leurs noms.

### CA7. Fin

- [x] **CA7.1** Contrôles `frontend` (vitest, `tsc`, build) et `backend` verts sur le commit final de `beta` ; `usine.py verif` réussie.
- [x] **CA7.2** Specs à jour à la clôture (liste « Specs de référence concernées ») et tableau.

## Livré

Commits sur `beta` (base du sujet `1978fc9`) : `34da163` (T1, tests seuls, `backend/tests/test_invoice_source.py`, exécution 49087481789 rouge : 14 échecs, ceux attendus), `5913deb` (T2, API, ligne `Derogation-usine` pour la zone critique motivée par CA6.2, exécution 49087977939 verte : backend 337 passés, 17 sur 17 dans `test_invoice_source.py`), `300a8de` (T3, fiche facture et aperçus, exécution 49088476099 verte, `usine.py verif` réussie). Chacun relu et accepté. **Non déployé.**

Preuves backend (CA1 à CA4) : les 14 fonctions de test de `test_invoice_source.py` (17 cas, CA1.1 paramétré sur les quatre types), de `test_facture_rend_son_document_source_pour_chaque_type` à `test_lectures_ne_modifient_pas_la_facture_validee`, rouges sur `34da163` et vertes sur `5913deb` sans modification (CA6.2, diff vide accepté en revue, non relancé par l'analyste, sans accès à `git`). Preuves front (CA5.1, CA5.4) : `lib/invoices.test.ts` (`invoiceSourceLabel`, attendus construits depuis `EXEC_TYPES`), `pages/kit/preview.test.ts`, dans 49088476099.

État du code à `300a8de` :
- `services/invoices.py` : constantes `EXECUTION_SOURCE_COLUMNS` et `EXECUTION_SOURCE_JOIN` (`LEFT JOIN execution_documents ed ON ed.id = i.execution_document_id AND ed.organization_id = i.organization_id`), utilisées par les requêtes des éléments de `list_invoices` et par `get_invoice` ; requête `COUNT(*)`, écritures et calculs inchangés.
- `schemas/invoices.py` : `InvoiceOut` gagne `execution_document_id`, `execution_document_type`, `execution_document_number` (défaut `None`, toujours présents).
- Front : `lib/invoices.ts` (trois champs dans `Invoice`, `invoiceSourceLabel` sur `execTypeLabel`) ; `InvoiceHeaderFields.tsx` (prop `sourceLabel`, plus de `useExecution`) ; `InvoiceOverlay.tsx` (passe le libellé) ; `pages/kit/previewDocuments.ts` (trois champs dans `makeInvoice`, source sur `i5`).
- Migrations, `services/executions.py`, `services/pdf.py` : inchangés (dernière migration `0030`).

### Écarts entre prévu et livré

1. **CA3.4 en deux tests** (`test_isolation_membre_de_a_voit_sa_source`, rouge avant correction ; `test_isolation_membre_de_b_recoit_404_sur_la_facture_de_a`, vert avant et après). Rouges attendus et obtenus : 14. Le plan annonçait 15 par erreur d'addition (corrigé dans le plan).
2. **Facture factice avec source** : `i5`, issue de l'attachement `e3` (`AT-2026-0003`), et non d'une situation comme le suggérait l'exemple de CA5.4 ; sans effet sur le critère.
3. **Type inconnu** : `invoiceSourceLabel` rend le code brut d'un type hors registre (comportement d'`execTypeLabel`) ; impossible en base (contrainte `check_exec_type`).

Aucun comportement non demandé trouvé dans le code lu (`services/invoices.py` lignes 15 à 140 et 305 à 335, `schemas/invoices.py`, `lib/invoices.ts`, `InvoiceHeaderFields.tsx`, `InvoiceOverlay.tsx`, `previewDocuments.ts`).

### Relevés de la revue (au tableau, non corrigés)

- Filtre `client_search` de `list_invoices` (`invoices.py` lignes 90 à 106) et de la liste des devis (`quotes.py` lignes 135 à 148) : la condition sur `c.name` passe dans la requête `COUNT(*)`, qui ne joint pas `clients c` ; erreur 500 probable dès qu'on filtre par client. Défaut antérieur, déjà relevé par le sujet C ; écrire d'abord le test rouge.
- `InvoiceOut.situation_id` sans colonne (déjà dans les relevés ci-dessous).
- Aperçus `/kit` : les documents d'exécution factices `e6` et `e9` pointent aussi vers la facture `i5`, qui n'a pour source que `e3`.

## Hors périmètre

- **Refuser à l'écriture un `execution_document_id` d'une autre organisation** dans `POST /invoices` (et, de la même famille, `client_id`, `quote_id`, `contract_id` non vérifiés) : la demande porte sur l'affichage ; la lecture filtrée suffit à ne rien révéler. Voir Q1, au tableau.
- **Colonne « Source » dans la liste**, lien cliquable vers le document depuis la fiche : non demandés (l'API les rendrait possibles plus tard sans nouveau contrat). Voir Q4.
- **Source d'un avoir** (document de la facture qu'il annule) : non demandé, l'avoir reste sans source.
- **Mention de la source sur le PDF ou dans le Factur-X** (par exemple référence du bon de livraison) : non demandé ; `pdf.py` inchangé. Voir Q2.
- **`execution_documents.invoice_id`** qui ne garde que la première facture en `by_origin` : inchangé, l'affichage n'en dépend pas.
- **Champ `situation_id` obsolète** d'`InvoiceOut` (toujours `null`), et `bank_details`, `billing_profile_name` sélectionnés par `get_invoice` mais absents du schéma (le front lit `bank_details`, toujours vide) : relevés, non corrigés.
- **Correction des données existantes** : aucune (critère 4 de la demande).

## Contrats touchés

- `GET /invoices` et `GET /invoices/{id}` (`InvoiceOut`, donc `InvoiceDetailOut`) : trois champs ajoutés, `execution_document_id`, `execution_document_type`, `execution_document_number`, nullables, toujours présents. Ajout seulement : aucun champ retiré ni renommé.
- Front : types `Invoice` / `InvoiceDetail` de `lib/invoices.ts` ; `InvoiceHeaderFields` ne reçoit plus d'identifiant à relire mais le libellé ou les champs de la facture.
- Aucun schéma de base, aucune migration, aucun corps de requête modifié.

## Zones critiques concernées

- Montants et TVA : `services/invoices.py`, requêtes de lecture seulement ; aucun calcul touché (CA4). Test dans le même commit ou dérogation motivée par CA6.2, comme pour les sujets A, C et D.
- Isolation : la lecture du document source est filtrée par l'organisation de la facture (CA3) ; toute requête nouvelle filtre par `organization_id`.

## Specs de référence concernées (clôture)

- `docs/Agent/18 - Documents d'Execution.md` : section « Facturation d'un document d'exécution » (la facture garde son document source et le rend dans `GET /invoices` ; en `by_origin` toutes les factures ont la même source) ; section « Modifications sur `invoices` » (dit que `is_situation` / `situation_number` sont remplacés, alors qu'ils existent toujours : à rectifier).
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : point 110 et ligne de synthèse (« point 110 : `execution_document_id` absent de `InvoiceOut` »).
- `docs/Agent/01 - Vision & Modules.md`, section Factures : source affichée.
- `docs/Agent/02 - Base de Données.md`, table `invoices` : décrit encore `situation_id` (FK `situations`) au lieu d'`execution_document_id`, et l'index `idx_invoices_situation`.
- `docs/Agent/19 - Refonte UI.md` (étape 4a, ligne sur l'affichage de la source) et `docs/Agent/00 - Contexte Implémenté.md` si elles décrivent l'état.
- Tableau (`docs/usine/TABLEAU.md`) : ligne « Factures : `InvoiceOut` n'expose pas `execution_document_id` » ; fiche, sections 6 et 7.

## Contradictions relevées

- **19b point 110** annonce un « correctif backend d'une ligne » (ajouter `execution_document_id` à `InvoiceOut`). Il ne suffit pas au besoin : il renverrait tel quel l'identifiant d'un document d'une autre organisation (constat 4), et la fiche devrait relire le document par un second appel. La spec retient une lecture filtrée qui rend aussi le type et le numéro (E1, E4).
- **Spec 18** (« Modifications sur `invoices` ») : `is_situation` et `situation_number` devaient être remplacés par la référence au document source ; ils existent toujours et sont remplis par `invoice_execution`.

## Documents déjà enregistrés (critère 4 de la demande)

Aucun n'est corrigé par le sujet, qui ne fait que lire. D'après `CHECKPOINT.md` (relevé sur le serveur pendant l'étape 4a, date non revérifiée) : aucun document d'exécution et aucune facture liée sur le serveur de test (`execution_documents` : 0 ; factures avec `execution_document_id` : 0 sur 7). Les sujets A et D, qui rendent « Facturer » utilisable, ne sont pas déployés.

**Pourraient être faux** (lien enregistré qui ne dit pas la vérité) :
1. Factures dont `execution_document_id` désigne un document d'une **autre organisation** (seul moyen : `POST /invoices` appelé directement avec cet identifiant). Après le sujet, elles s'affichent sans source ; le lien faux reste en base.
2. Factures liées par `POST /invoices` à un document de la même organisation qui **ne les a pas produites** (document brouillon ou validé non facturé, ou client différent) : la source affichée serait fausse.
3. Factures dont la source a été **supprimée** (brouillon lié par `POST /invoices`, puis supprimé) : lien perdu par `ON DELETE SET NULL`, irrécupérable, affichées sans source.
4. Factures d'**anciennes situations** créées avant la migration `0030` (`is_situation` vrai) : la colonne `situation_id` a été supprimée par `0030`, leur source est perdue ; affichées sans source.

**Requêtes en lecture seule, à lancer plus tard sur le serveur** (orchestrateur ou exploitant, aucun nom de client affiché) :

```sql
-- 1. Factures liées à un document d'une autre organisation (cas 1)
SELECT inv.organization_id AS org_facture, ed.organization_id AS org_document,
       inv.status, inv.number IS NOT NULL AS numerotee
FROM invoices inv
JOIN execution_documents ed ON ed.id = inv.execution_document_id
WHERE ed.organization_id <> inv.organization_id;

-- 2. Factures liées à un document qui ne les a pas produites (cas 2)
SELECT inv.organization_id, inv.status, ed.exec_type, ed.number, ed.status AS statut_document,
       ed.client_id IS DISTINCT FROM inv.client_id AS client_different,
       ed.invoice_id IS NULL AS document_sans_facture
FROM invoices inv
JOIN execution_documents ed ON ed.id = inv.execution_document_id
WHERE ed.organization_id = inv.organization_id
  AND (ed.status <> 'invoiced' OR ed.client_id IS DISTINCT FROM inv.client_id);

-- 3. Factures de situation sans document source (cas 3 et 4)
SELECT organization_id, status, number IS NOT NULL AS numerotee, created_at::date
FROM invoices
WHERE is_situation AND execution_document_id IS NULL
ORDER BY organization_id, created_at;

-- 4. Vue d'ensemble : factures liées par type de document et statut
SELECT ed.exec_type, inv.status, COUNT(*)
FROM invoices inv JOIN execution_documents ed ON ed.id = inv.execution_document_id
GROUP BY 1, 2 ORDER BY 1, 2;
```

Lecture : si les requêtes 1 à 3 ne rendent rien, aucun document enregistré n'est concerné et la question Q3 est close. Le cas 3 hors situations (facture quelconque liée puis source supprimée) n'est pas détectable : la base n'en garde aucune trace.

## Décisions prises pour Emmanuel

- **E1. Contrat** : trois champs plats dans `InvoiceOut` (`execution_document_id`, `execution_document_type`, `execution_document_number`), dans la liste et dans le détail, toujours présents, `null` ensemble quand il n'y a pas de source lisible. Le type est rendu en code (`order`...) et traduit par le front avec son registre existant, comme partout ailleurs.
- **E2. Source d'une autre organisation = pas de source** : réponse 200, trois champs `null`, aucune erreur, aucun indice. C'est le plus prudent : ni l'identifiant, ni le numéro, ni l'existence du document ne sortent.
- **E3. Rien n'est écrit** : lecture seule, aucune donnée corrigée, aucune migration, aucune route d'écriture modifiée (le refus à l'écriture est Q1).
- **E4. La fiche lit la source dans la réponse de la facture**, plus par `GET /executions/{id}` : une seule source de vérité, filtrée côté serveur, et la ligne s'affiche même si la relecture du document échouait.
- **E5. Fiche seulement** : pas de colonne dans la liste, pas de lien cliquable ; la demande dit « l'affiche (numéro et type) ».
- **E6. Facture sans source : la ligne n'apparaît pas** (pas de « Non renseigné », qui laisserait croire à une information manquante).
- **E7. Une seule source par facture**, celle que porte la facture : en `by_origin`, chaque facture affiche le même document ; une facture d'un document tiré d'un autre affiche le document facturé, pas ses origines. Aucune liste de sources (la base n'en connaît qu'une).
- **E8. Affichage indépendant** du statut, de l'archivage du document source et de l'activation des types d'exécution de l'organisation.
- **E9. Avoir sans source**, comme aujourd'hui.
- **E10. PDF et Factur-X inchangés.**

## Questions

**Bloquantes : aucune.** Pas de migration, aucun montant ni calcul touché, aucune donnée modifiée, aucune route d'écriture changée.

**Non bloquantes** (réponse par défaut appliquée) :
- **Q1. Refuser à l'écriture les identifiants d'une autre organisation** dans `POST /invoices` (`execution_document_id`, mais aussi `client_id`, `quote_id`, `contract_id`, `billing_profile_id`, jamais vérifiés). Par défaut : non dans ce sujet ; sujet séparé de la famille « audit des accès par identifiant d'une autre organisation (IDOR) » déjà au tableau, zone critique isolation.
- **Q2. Source sur le PDF / Factur-X** (le numéro de bon de livraison a sa place dans Factur-X). Par défaut : non ; sujet séparé si Emmanuel le veut (zone critique facture électronique).
- **Q3. Documents déjà enregistrés au lien faux** : par défaut, ne rien corriger ; lire d'abord les requêtes ci-dessus. S'il en existe, Emmanuel décide (sujet séparé, modification de données avec retour arrière ; une facture validée ne se modifie pas).
- **Q4. Colonne « Source » dans la liste des factures, lien cliquable vers le document** : par défaut, non ; l'API les permet sans changer de contrat.

## Relevés hors périmètre (pour le tableau)

- `POST /invoices` enregistre `execution_document_id`, `client_id`, `quote_id`, `contract_id` sans vérifier qu'ils appartiennent à l'organisation (Q1) ; `create_invoice` lit aussi le nom du profil de facturation (`billing_profiles`) sans filtre d'organisation.
- La clé étrangère `ON DELETE SET NULL` de `invoices.execution_document_id` modifie une facture, même validée, quand le document lié est supprimé (possible seulement pour un brouillon lié par `POST /invoices`).
- `InvoiceOut.situation_id` : champ d'une colonne supprimée en `0030`, toujours `null`, à retirer.
- `get_invoice` sélectionne `bank_details` et `billing_profile_name`, absents d'`InvoiceOut` : le front (`invoiceToForm`) reçoit toujours des coordonnées bancaires vides en modification d'un brouillon.
- `execution_documents.invoice_id` ne désigne que la première facture en `by_origin` : la chaîne documentaire du document (`get_chain`) n'en montre qu'une.
- `by_lot` accepté par l'API mais sans effet (aucun lot sur les lignes) : spec 18 à aligner ou mode à retirer.

## Journal
- 2026-12-13 : création (usine-analyste), d'après la demande d'Emmanuel transmise le 2026-12-13 par l'orchestrateur et le code de `beta` à `64b8799`. Aucune migration nécessaire. Décisions E1 à E10 prises sans validation préalable, selon le cadre de la demande ; aucune question bloquante.
- 2026-12-13 : clôture (usine-analyste), d'après le code lu à `300a8de` et les exécutions transmises par l'orchestrateur (49087481789 rouge, 14 échecs ; 49087977939 verte ; 49088476099 verte, `verif` réussie). Statut « livrée », non déployée. Tous les critères cochés ; CA5.2 vérifié par lecture seulement. Écarts 1 à 3 et relevés de la revue notés dans « Livré » ; nombre de rouges corrigé à 14 (spec et plan). Specs de référence : 01, 02, 18, 19, 19b ; tableau ; fiche sections 6 et 7.
