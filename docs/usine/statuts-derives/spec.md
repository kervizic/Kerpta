# Statuts « Expiré », « En retard » et « Partiel » calculés à la lecture
Statut : livrée (sur `beta` à `6db8d09`, relue, contrôles verts, `usine.py verif` réussie ; **non déployée**)

Sujet C de la demande d'Emmanuel du 2026-12-12, voie complète, zones critiques « Montants et TVA » (`services/quotes.py`, `invoices.py`, `contracts.py` touchés en lecture seule de leurs montants). Spec écrite pour avancer sans validation préalable (cadre de la demande). Aucune question bloquante : la solution retenue n'écrit aucune donnée, ne change aucun montant et ne demande ni migration ni tâche planifiée.

Les sections « Constat avant correction » et « Solutions comparées » décrivent l'état d'avant le sujet ; l'état livré est dans « Comportement attendu » et « Livré ». Règles de référence reportées dans la spec 01 (Devis, Factures, Tableau de bord).

## Besoin
L'utilisateur qui suit ses devis et ses factures (listes Devis et Factures, tableau de bord) a besoin de voir, et de filtrer, les devis dont la validité est passée, les factures dont l'échéance est passée sans être payées, et les factures payées en partie.
Aujourd'hui ces trois statuts existent à l'écran (registre `lib/status.ts`, filtres, sections du tableau de bord) mais aucun traitement ne les pose : un devis expiré reste « Envoyé », une facture en retard reste « Envoyée », et les filtres « Expiré », « En retard », « Partiel » ne trouvent jamais rien.

## Constat avant correction, lu dans le code (`beta`, `7a1262a`)

### Où les statuts sont posés
- **Devis** (`services/quotes.py`) : `create_quote` et `duplicate_quote` posent `draft` ; `send_quote` `draft` -> `sent` ; `accept_quote` et `refuse_quote` acceptent `draft` ou `sent` ; `update_quote` n'accepte que `draft` ou `sent` (409 sinon). Aucun code n'écrit `expired`.
- **Factures** (`services/invoices.py`) : `create_invoice` pose `draft` et `amount_paid = 0` ; `validate_invoice` `draft` -> `validated` ; `send_invoice` `draft|validated` -> `sent` ; `mark_paid` `sent|partial|overdue` -> `paid` avec `amount_paid = total_ttc` ; `create_credit_note` passe la facture d'origine à `cancelled`. `document_import.import_as_invoice` pose `draft` et `amount_paid = 0`. Aucun code n'écrit `partial` ni `overdue`.
- **Paiements** : `invoices.amount_paid` (NUMERIC(15,2)) ne vaut jamais que `0` ou `total_ttc` (écrit par `mark_paid` seul). La table `payments` (migration 0001, modèle `Payment`) existe mais aucun service, aucune route ne la lit ni ne l'écrit. **Aucune saisie de paiement partiel n'existe** : sans autre changement, une facture ne peut pas être « Partiel » par l'application.
- **Base** : aucune contrainte CHECK sur `quotes.status` ni `invoices.status` (seules `check_exec_status` en 0030 et `ck_join_request_status` en 0001 existent) ; colonnes `String(20)`. `quotes.expiry_date` et `invoices.due_date` sont nullables.
- **Tâches planifiées** : `tasks/celery_app.py` déclare un `beat_schedule` (factures récurrentes, cassées, voir le tableau) mais `docker-compose.yml` ne lance que `celery ... worker` : **aucun Celery Beat ne tourne**. Aucune tâche ne touche aux statuts.
- **Échéance absente** : `invoice_execution` (`services/executions.py`, « Facturer » et « Accepter et facturer ») crée la facture sans `due_date` ; l'import IA ne la pose que si le document en porte une.

### Où ces statuts sont lus
- **Backend** : `list_invoices` et `list_quotes` filtrent `status = :status` sur la colonne et renvoient la colonne (`total` compté par la même condition) ; `get_invoice`, `get_quote`, `contracts.get_contract_quotes`, `quotes.search_quote_lines` (filtre multi-statut par virgules, import IA) renvoient la colonne. `clients.get_client_quotes`, `clients.get_client_invoices` et `executions.get_chain` la renvoient aussi, mais aucun écran n'affiche ces statuts.
- **Frontend** :
  - `lib/status.ts` : `expired` « Expiré » (warning), `partial` « Partiel » (warning), `overdue` « En retard » (danger) ; filtres multi-statut des listes Devis et Factures (`statusOptions`) ; un seul statut coché = filtre serveur, plusieurs = filtre de la page reçue.
  - Tableau de bord (`DashboardPage.tsx`, `hooks/useInvoices.ts` `useReceivables`, `hooks/useQuotes.ts` `usePendingQuotes`, `lib/dashboard.ts`) : « Factures à encaisser » = une requête par statut `sent`, `partial`, `overdue` (hors avoirs), nombre = somme des `total` ; « Devis en attente de réponse » = statut `sent` seul. Les colonnes (`components/app/dashboard/columns.tsx`) ajoutent « Échéance dépassée » et « Validité dépassée » d'après la date du navigateur (`isPastDate`), indépendamment du statut.
  - `lib/quotes.ts` `isQuoteEditable` : `expired` est en lecture seule (`QuoteOverlay` n'offre alors que « Dupliquer »), alors que le backend accepte modification, acceptation et refus d'un devis `sent` quelle que soit sa date.
  - `lib/invoices.ts` `invoiceActions` : « Marquer payée » sur `sent`, `partial`, `overdue` ; filtre « Payé » (Non / Partiellement / Oui) calculé sur `amount_paid` et `total_ttc`, indépendant du statut.
  - `hooks/useImports.ts` : la recherche de lignes de devis de l'import demande `draft,sent,accepted`.
  - Aperçus `/kit` (`pages/kit/previewApi.ts`, `previewDocuments.ts`) : données factices qui contiennent déjà `partial`, `overdue` et des devis `sent` à validité passée.

## Solutions comparées

| | (a) Statut calculé à la lecture | (b) Statut écrit paresseusement (à la lecture ou à l'écriture) | (c) Tâche planifiée qui écrit le statut |
|---|---|---|---|
| Juste à tout instant | Oui : calculé à chaque réponse avec la date du jour | Non : « Expiré » et « En retard » dépendent du temps ; un document que personne ne lit ni n'écrit garde un statut faux, et un filtre ou un compteur ne voit que les documents déjà touchés | Non entre deux passages (jusqu'à 24 h de retard) |
| Infrastructure | Aucune | Aucune | Celery Beat à déployer et surveiller (absent aujourd'hui) |
| Données existantes | Aucune écriture | Réécrit `status` (et `updated_at`) de documents existants, factures validées comprises ; une lecture (GET) devient une écriture | Réécrit `status` de documents existants |
| Retour en arrière | Redéployer le commit précédent | Il faut aussi réécrire les statuts posés | Idem (b) |
| Coût | Une expression SQL partagée, dans le `SELECT` et le `WHERE` ; filtre non indexé, sans effet à l'échelle d'une TPE | Écritures et verrous à chaque lecture | Un service de plus |

**Retenu : (a).** C'est la seule correcte sans infrastructure : (b) reste faux pour les documents non lus, donc pour les filtres et les compteurs, et change des données existantes ; (c) demande une tâche planifiée. (a) n'écrit rien : la colonne `status` garde ce que les actions y posent (`draft`, `sent`, `validated`, `paid`, `accepted`, `refused`, `cancelled`), et l'API renvoie un statut affiché qui en dérive.

## Comportement attendu

### Date du jour
« Aujourd'hui » (A) est la date calendaire à Paris (`Europe/Paris`) au moment de la requête, la même pour toutes les lignes d'une réponse et pour son `total`. Elle ne dépend ni du fuseau du conteneur `api`, ni du fuseau de la session ou de la base, ni de la présence de la base de fuseaux de l'image Python. Le plan la fait calculer par PostgreSQL : `(now() AT TIME ZONE 'Europe/Paris')::date`. Critère : CA1.8.

### Règle des devis
Pour un devis dont la colonne `status` vaut `sent` (ou `expired`, valeur qu'aucun code n'écrit, traitée comme `sent`) :
- `expiry_date` renseignée et strictement antérieure à A : statut affiché `expired` ;
- sinon (date absente, égale à A ou postérieure) : `sent`.
Tout autre statut enregistré (`draft`, `accepted`, `refused`) est affiché tel quel, quelle que soit la date. Les montants et les lignes n'interviennent pas (un devis sans ligne suit la même règle).

### Règle des factures
Pour une facture qui n'est pas un avoir (`is_credit_note = false`) et dont la colonne `status` vaut `sent` (ou `partial`, `overdue`, valeurs qu'aucun code n'écrit, traitées comme `sent`), avec D = `due_date`, P = `amount_paid`, T = `total_ttc` enregistrés (comparés exactement, au centime) :
1. T > 0, P < T, D renseignée et strictement antérieure à A : `overdue` (prime sur « partiel » : le reste dû est en retard) ;
2. sinon, 0 < P < T : `partial` ;
3. sinon : `sent`.
Conséquences : échéance aujourd'hui = pas en retard ; échéance absente = jamais en retard ; facture à montant nul (T = 0, document sans ligne compris) = jamais en retard ni partielle ; P = T - 0,01 = partielle ; P >= T = ni en retard ni partielle (affichée `sent` ; inatteignable par l'application, `mark_paid` pose `paid`).
Tout autre statut enregistré (`draft`, `validated`, `paid`, `cancelled`) et tout avoir sont affichés tels quels. Une facture `validated` non envoyée n'est jamais « En retard » : elle reste dans « À finaliser » du tableau de bord.

### Ce que voit et fait l'utilisateur
1. **Listes Devis et Factures** : la colonne Statut montre le statut affiché. Filtrer sur un statut (« Expiré », « En retard », « Partiel », « Envoyé(e) »...) rend exactement les documents qui ont ce statut affiché, et le nombre total annoncé par la liste est celui de ces documents. Plusieurs statuts cochés : filtre de la page reçue, sur le statut affiché (comportement actuel inchangé).
2. **Fenêtre d'un document** : le badge de statut est le même que dans la liste.
3. **Devis expiré** : il reste modifiable et garde les mêmes actions qu'un devis envoyé (Enregistrer, Envoyer, Accepter, Facturer) ; reporter sa date de validité à aujourd'hui ou plus tard le fait revenir à « Envoyé » sans autre action. L'accepter ou le refuser fonctionne comme pour un devis envoyé.
   **Limite connue** : un devis dont la colonne `status` vaut déjà `expired` (valeur qu'aucun code n'écrit, données éventuelles de Q1) s'affiche modifiable, mais l'enregistrer, l'accepter ou le refuser répond 409, car ces actions lisent la colonne et n'acceptent que `draft` ou `sent`. Non traité dans ce sujet (voir D5 et Q1).
4. **Facture en retard ou partielle** : mêmes actions qu'une facture envoyée (« Marquer payée », avoir). « Marquer payée » la fait passer à « Payée ».
5. **Tableau de bord** :
   - « Factures à encaisser » : inchangé dans sa composition (hors avoirs, statuts affichés `sent`, `partial`, `overdue`) ; ces trois statuts étant disjoints, le nombre est celui des factures envoyées non payées, comme aujourd'hui. Le badge de statut remplace la marque « Échéance dépassée » (retirée : elle doublait « En retard » avec une autre date, celle du navigateur).
   - « Devis en attente de réponse » : devis aux statuts affichés `sent` et `expired` (les mêmes devis qu'aujourd'hui, un devis expiré pouvant encore être accepté) ; une colonne Statut (badge) remplace la marque « Validité dépassée ».
   - « À finaliser » : inchangé.
6. **Import IA** (recherche d'une ligne de devis) : les devis expirés restent proposés, avec le libellé « Expiré ».
7. **Contrat** (onglet des devis du contrat) : badge du statut affiché.
8. **Aperçus `/kit`** : l'adaptateur factice suit les mêmes règles (un devis envoyé à validité passée y est `expired`), pour que les aperçus du tableau de bord et des listes restent cohérents. Le devis factice de statut `expired` (déclaré sans date de validité dans `KitPageData.ts`, inchangé) reçoit une date de validité passée quand l'adaptateur construit son détail (`toDetail` de `pages/kit/previewApi.ts`), pour rester « Expiré » sous la règle.
9. **PDF et Factur-X** : inchangés (ils ne lisent le statut que pour le filigrane du brouillon).

## Critères d'acceptation

Notations : A = date du jour à Paris, lue par le test à la même source et par la même expression que le service (`SELECT (now() AT TIME ZONE 'Europe/Paris')::date` sur la base) ; A-1 = hier, A+n = dans n jours. Montants en `Decimal`. Tests backend sur la base jetable (fixtures de `backend/tests/conftest.py`), par les routes HTTP de l'application réelle, documents préparés en base pour les états que l'application ne sait pas produire (paiement partiel).

### CA1. Devis (backend)
Preuves : `backend/tests/test_display_status.py` (commit `0e2f03b`, inchangé ensuite), rouge sur `0e2f03b` (exécution 49027231061), vert sur `e5519e5` (exécution 49027858933 : 290 passés, 14 sautés) et sur chaque commit suivant (49028368833, 49028902021).

- [x] **CA1.1** Devis `sent`, validité A-1 : `GET /quotes` et `GET /quotes/{id}` renvoient `expired`. Preuve : `test_statut_affiche_du_devis` (paramétré, `QUOTE_CASES`).
- [x] **CA1.2** Devis `sent`, validité A : `sent`. Validité A+1 : `sent`. Sans date de validité : `sent`. Preuve : idem.
- [x] **CA1.3** Devis `sent` sans ligne (totaux à 0), validité A-1 : `expired`. Preuve : idem (`with_line` faux).
- [x] **CA1.4** Devis `draft`, `accepted`, `refused` à validité A-10 : statut renvoyé identique à la colonne. Preuve : idem.
- [x] **CA1.5** `GET /quotes?status=expired` rend exactement les devis de CA1.1 et CA1.3, `total` égal à leur nombre ; `GET /quotes?status=sent` ne contient aucun d'eux ; la somme des `total` de `status=sent` et `status=expired` est égale au nombre de devis dont la colonne vaut `sent`. Preuve : `test_filtre_des_devis_sur_le_statut_affiche`.
- [x] **CA1.6** `GET /contracts/{id}/quotes` et `GET /quotes/lines?status=sent,expired` renvoient le statut affiché ; `GET /quotes/lines?status=sent` exclut les lignes d'un devis expiré. Preuve : `test_devis_du_contrat_avec_le_statut_affiche`, `test_lignes_de_devis_envoyes_et_expires_avec_le_statut_affiche`, `test_lignes_de_devis_envoyes_excluent_le_devis_expire`.
- [x] **CA1.7** Sur un devis expiré : `PATCH` qui reporte la validité à A+10 répond 200 et `GET` renvoie ensuite `sent` ; `POST /quotes/{id}/accept` répond 200 et le devis est `accepted` ; `POST /quotes/{id}/refuse` (autre devis expiré) répond 200 et le devis est `refused`. Devis préparés avec la colonne `sent` et `assigned_to` renseigné (sans lui, l'acceptation répond 500 pour une autre raison, voir Relevés). Preuve : `test_devis_expire_reporte_redevient_envoye`, `test_devis_expire_accepte`, `test_devis_expire_refuse`.
- [x] **CA1.8** Indépendance du fuseau (section « Date du jour ») : test paramétré sur deux fuseaux extrêmes, `Pacific/Kiritimati` (UTC+14) et `Etc/GMT+12` (UTC-12), appliqués à la fois au processus de l'application et comme fuseau par défaut de la base jetable. Dans chacun : devis `sent` validité A-1 `expired`, validité A `sent` ; facture `sent` T = 120.00, P = 0, échéance A-1 `overdue`, échéance A `sent`. À toute heure l'un des deux fuseaux donne un autre jour que Paris : une « date du jour » prise au fuseau du conteneur ou de la session échoue sur l'un des deux. Preuve : `test_date_du_jour_a_paris_quel_que_soit_le_fuseau` (`utc_plus_14`, `utc_moins_12`).

### CA2. Factures (backend)
Facture de référence : non-avoir, colonne `sent`, T = 120.00, sauf mention. Preuve de CA2.1 à CA2.7 : `test_statut_affiche_de_la_facture` (paramétré, `INVOICE_CASES`, liste et détail).
- [x] **CA2.1** Échéance A-1, P = 0 : `overdue` (liste et détail).
- [x] **CA2.2** Échéance A, P = 0 : `sent`. Sans échéance, P = 0 : `sent`. Échéance A+5, P = 0 : `sent`.
- [x] **CA2.3** Échéance A+5, P = 0.01 : `partial`. P = 119.99 : `partial`. P = 120.00 : `sent`. P = 130.00 : `sent`.
- [x] **CA2.4** Échéance A-1, P = 50.00 : `overdue`. Échéance A-1, P = 120.00 : `sent`.
- [x] **CA2.5** T = 0.00 (facture sans ligne), échéance A-1, P = 0 : `sent`.
- [x] **CA2.6** Échéance A-1 : colonne `draft`, `validated`, `paid`, `cancelled` renvoyées telles quelles ; avoir (`is_credit_note = true`, T = -120.00) colonne `sent` : `sent`.
- [x] **CA2.7** Colonne `overdue`, échéance A+5, P = 0 : `sent` ; colonne `partial`, P = 0, échéance A+5 : `sent` (valeurs qu'aucun code n'écrit, recalculées par la même règle).
- [x] **CA2.8** `GET /invoices?status=overdue`, `?status=partial`, `?status=sent` rendent exactement les factures de ce statut affiché, `total` compris ; avec `is_credit_note=false`, la somme des `total` des trois est égale au nombre de non-avoirs dont la colonne vaut `sent`, `partial` ou `overdue` (le nombre « à encaisser » du tableau de bord ne change pas du fait du correctif). Même règle avec `archived=true`. Preuve : `test_filtre_des_factures_sur_le_statut_affiche` (`non_archivees`, `archivees`).
- [x] **CA2.9** `POST /invoices/{id}/mark-paid` sur une facture de colonne `sent` échue A-1 avec P = 0 (la situation de CA2.1), puis sur une facture de colonne `sent` échéance A+5 avec P = 50.00 (la situation de CA2.3) : 200, colonne `paid`, `amount_paid = total_ttc`. Le test n'affirme pas le statut affiché avant l'action (prouvé par CA2.1 et CA2.3) : il est donc vert dès le commit rouge (CA5.1). Preuve : `test_marquer_payee_une_facture_en_retard_ou_partielle` (`echue_hier`, `payee_en_partie`).

### CA3. Rien n'est écrit, rien n'est recalculé
- [x] **CA3.1** Après les `GET` de CA1 et CA2, pour chaque document : `status`, `updated_at`, `subtotal_ht`, `total_vat`, `total_ttc`, `amount_paid`, `number` et les lignes sont identiques en base à leurs valeurs d'avant les `GET` (une facture validée, envoyée ou en retard n'est jamais recalculée). Preuve : `test_les_lectures_ne_modifient_aucun_document`.
- [x] **CA3.2** Le diff du sujet ne contient aucune migration, aucun `UPDATE` ni `INSERT` nouveau sur `quotes`, `invoices`, `payments`, aucun fichier de `.github/workflows/`, et ne change ni `_calc_line`, ni `_calc_invoice_line`, ni `services/pdf.py`. Preuve : diff de `e5519e5` vérifié par le relecteur (ni migration ni `UPDATE`/`INSERT` ajouté) ; lu à `6db8d09` : `display_status.py` (trois constantes) n'est employé que dans les `SELECT`/`WHERE` de `list_quotes`, `get_quote`, `search_quote_lines`, `get_contract_quotes`, `list_invoices`, `get_invoice`. L'analyste, sans `git`, n'a pas relancé le diff lui-même.

### CA4. Isolation
- [x] **CA4.1** Seule une autre organisation détient une facture en retard (colonne `sent`, échéance A-1, P = 0) et un devis expiré (colonne `sent`, validité A-1) ; l'organisation qui interroge n'en a aucun. Pour elle : `GET /quotes?status=expired` et `GET /invoices?status=overdue` rendent `total = 0` et aucun de ces identifiants, les listes sans filtre ne les contiennent pas, et `GET` de leur détail répond 404. Vert dès le commit rouge (aucun document de l'organisation qui interroge n'a ces statuts avant ni après le correctif), significatif après : il échouerait si l'expression du statut affiché perdait le filtre `organization_id`. Preuve : `test_documents_d_une_autre_organisation_jamais_visibles` ; chaque requête modifiée garde son filtre `organization_id` (relu).

### CA5. Preuve rouge puis verte
- [x] **CA5.1** Preuve : `0e2f03b` (seul `backend/tests/test_display_status.py`), exécution 49027231061 rouge : 19 échecs, 271 passés, 14 sautés, échecs sur les assertions attendues (revue acceptée). Les tests backend de CA1 à CA4 sont dans un commit qui ne contient qu'eux ; ses contrôles GitHub (job `backend`, base jetable) sont rouges, et chaque échec est une assertion sur un statut ou un `total` attendu (`expired`, `overdue`, `partial`, filtres), pas une erreur d'import, de fixture, de signature, ni une réponse 302 ou 500.
  - Rouges attendus : CA1.1, CA1.3, CA1.5, CA1.6, CA1.7 (précondition `expired`), CA1.8 (les deux fuseaux), CA2.1, CA2.3 (P = 0.01 et 119.99), CA2.4 (P = 50.00), CA2.7, CA2.8.
  - Verts dès ce commit : CA1.2, CA1.4, CA2.2, CA2.3 (P = 120.00 et 130.00), CA2.4 (P = 120.00), CA2.5, CA2.6, CA2.9, CA3.1, CA4.1, et le reste de la suite.
  Un rouge pour une autre raison se corrige par un nouveau commit de tests seul ; le commit rouge de référence est le dernier de ces commits.
- [x] **CA5.2** Preuve : `git diff 0e2f03b e5519e5 -- backend/tests/` vide (vérifié par le relecteur) ; `7ec7c28` et `6db8d09` ne touchent que `frontend/` (notes de livraison et revues). Les commits suivants les font passer sans les modifier : `git diff <commit rouge> <commit final> -- backend/tests/` est vide. Ce critère ne vise que les tests backend : le test vitest existant `frontend/src/lib/quotes.test.ts`, qui attend qu'un devis `expired` soit en lecture seule, est réécrit (CA6.1), la règle changeant par D5.

### CA6. Écran (vitest et lecture)
- [x] **CA6.1** `isQuoteEditable('expired')` est vrai (test vitest) ; `accepted` et `refused` restent faux. L'assertion actuelle de `frontend/src/lib/quotes.test.ts` (`expired` en lecture seule, ligne 110) est remplacée par celle-ci, pas supprimée. Preuve : `lib/quotes.ts` ligne 70, `lib/quotes.test.ts` lignes 107 à 111 (`7ec7c28`, exécution 49028368833).
- [x] **CA6.2** Les statuts demandés par « Devis en attente de réponse » sont `sent` et `expired`, ceux de « Factures à encaisser » restent `sent`, `partial`, `overdue` (constantes de `lib/` testées par vitest) ; le nombre affiché est la somme des `total` des requêtes. Preuve : `PENDING_QUOTE_STATUSES`, `RECEIVABLE_STATUSES` et `mergeStatusLists` de `lib/dashboard.ts`, testés dans `lib/dashboard.test.ts` (nombre = somme des `total`, fusion, chargement, erreur, relance) ; `useReceivables` et `usePendingQuotes` les emploient.
- [x] **CA6.3** La recherche de lignes de devis de l'import demande `draft,sent,expired,accepted` (testé par vitest si la constante est dans `lib/`, sinon vérifié à la relecture). Preuve : `IMPORT_QUOTE_STATUSES` de `lib/imports.ts`, testé dans `lib/imports.test.ts`, employé par `hooks/useImports.ts`.
- [ ] **CA6.4** Les colonnes du tableau de bord n'affichent plus « Échéance dépassée » ni « Validité dépassée » ; « Devis en attente de réponse » a une colonne Statut (badge) ; vérifié à la relecture et dans l'aperçu `/kit` du tableau de bord. **En partie** : relecture faite (`components/app/dashboard/columns.tsx` à `6db8d09` : dates en `DateText` seul, colonne Statut en `StatusBadge` sur les deux listes, plus aucun `isPastDate` ni « dépassée » dans `frontend/src/` hors une notification de démonstration du kit) ; **aperçu `/kit` non vu à l'écran** (non déployé).
- [x] **CA6.5** Aperçus `/kit` : un devis envoyé à validité passée y est `expired`, le devis factice de statut `expired` a une validité passée et reste affiché `expired`, et filtrer sur `expired` les retrouve (test vitest de l'adaptateur s'il existe déjà un fichier de test pour lui, sinon vérification à l'écran de l'aperçu). Preuve : `pages/kit/preview.test.ts` (nouveau, `6db8d09`, exécution 49028902021), `test_filtre_expired_retrouve_les_devis_expires` (q5 de colonne `expired`, q6 envoyé à validité passée, liste filtrée et détail). Non vu à l'écran (non déployé). Voir l'écart 2 sur le test des factures `overdue`.
- [x] **CA6.6** Job `frontend` vert (tsc, vitest, build) sur le commit final. Preuve : exécution 49028902021 sur `6db8d09`, vitest 26 fichiers / 325 tests.

### CA7. Fin
- [x] **CA7.1** Contrôles GitHub `frontend` et `backend` verts sur le commit final de `beta`, `usine.py verif` réussie. Preuve : 49028902021 verte sur `6db8d09` (backend 290 passés, 14 sautés), `usine.py verif` réussie sur `e5519e5`, `7ec7c28` et `6db8d09`.
- [x] **CA7.2** Specs de référence à jour (liste ci-dessous) et carte du sujet au tableau, avec la question Q1 et ses requêtes. Preuve : clôture du 2026-12-12 (journal) ; Q1 au tableau renvoie aux requêtes de cette spec.

## Hors périmètre
- **Saisie de paiements partiels** (table `payments` inutilisée, aucune route) : nouvelle fonctionnalité, pas un statut à poser. Sans elle, « Partiel » ne s'affiche que pour une facture dont `amount_paid` a été posé autrement (aucun chemin aujourd'hui). Question Q2.
- **Échéance par défaut** des factures sans `due_date` (factures issues de « Facturer » et « Accepter et facturer ») : question Q3 ; elles ne sont jamais « En retard » dans ce sujet.
- `GET /clients/{id}/quotes`, `GET /clients/{id}/invoices`, chaîne documentaire (`executions.get_chain`) : gardent le statut enregistré, aucun écran ne l'affiche (relevé).
- Filtre de plusieurs statuts limité à la page reçue (comportement d'origine, existant).
- Alertes du tableau de bord (« devis expirant dans moins de 3 jours », relances) : cible non construite de la spec 01.
- Correction de documents existants : aucune (voir ci-dessous).

## Contrats touchés
- **Sens du champ `status`** dans les réponses de `GET /quotes`, `GET /quotes/{id}`, `GET /quotes/lines` (`quote_status`), `GET /contracts/{id}/quotes`, `GET /invoices`, `GET /invoices/{id}` : statut affiché (dérivé), et non plus copie de la colonne. Valeurs possibles inchangées (déjà déclarées dans le modèle, la spec 02 et `lib/status.ts`).
- **Sens du paramètre `status`** de ces listes : filtre sur le statut affiché, `total` compris.
- Schéma de base, routes d'action (`send`, `accept`, `refuse`, `mark-paid`, `credit-note`, `PATCH`), PDF, Factur-X : inchangés. Les routes d'action continuent de lire la colonne (conséquence pour une colonne `expired` enregistrée : limite connue, « Ce que voit et fait l'utilisateur », point 3).

## Zones critiques concernées
« Montants et TVA » : `services/quotes.py`, `invoices.py`, `contracts.py` sont modifiés dans leurs requêtes de lecture (test obligatoire dans le même commit, ou dérogation motivée par CA5 comme aux sujets précédents). Aucun calcul de montant n'est modifié (CA3.2). Isolation : chaque requête modifiée garde son filtre `organization_id` (CA4).

## Specs de référence concernées
- `docs/Agent/01 - Vision & Modules.md` : Devis (statuts), Factures (statuts, règle des statuts affichés), Tableau de bord (composition des sections, marques retirées).
- `docs/Agent/02 - Base de Données.md` : `quotes.status` et `invoices.status` (valeurs enregistrées et valeurs seulement affichées), `payments` inutilisée.
- `docs/Agent/03 - Interface Utilisateur.md` : marques « Échéance dépassée » / « Validité dépassée » si décrites.
- `docs/Agent/08 - Roadmap.md` : « Statuts automatiques (paid / overdue via Celery Beat) ».
- `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md` : constat H.2 (corrigé en partie : `partial` sans saisie de paiement).
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : points 8 et 61 si besoin.
- `docs/Agent/00 - Contexte Implémenté.md`, fiche (tests), tableau.

## Documents déjà enregistrés
- **Faux aujourd'hui, à l'écran** : tout devis `sent` dont la validité est passée s'affiche « Envoyé » au lieu de « Expiré » ; toute facture `sent` dont l'échéance est passée s'affiche « Envoyée » au lieu de « En retard » ; les filtres et la liste des statuts n'en trouvent aucun. Les données elles-mêmes ne sont pas fausses : la colonne contient le dernier statut posé par une action. Après le correctif ils s'affichent juste **sans aucune écriture**.
- **Pourraient rester ou devenir faux** :
  1. documents dont la colonne vaut `expired`, `partial` ou `overdue` (posés à la main ou par un outil disparu) : ils sont recalculés par la règle et peuvent changer d'affichage ; un devis de colonne `expired` s'affiche modifiable mais refuse modification, acceptation et refus (409, limite connue) ;
  2. factures à encaisser sans échéance (issues de « Facturer » ou d'un import sans date) : jamais « En retard » (Q3) ;
  3. factures non `paid` avec `amount_paid` non nul : affichées « Partiel » ou « En retard » ; factures `paid` avec `amount_paid` différent du TTC : inchangées, mais incohérentes.
- **Rien n'est corrigé**, aucune migration. Question Q1 au tableau, avec les requêtes à lire.

## Décisions prises pour Emmanuel
- **D1** Solution (a), statut calculé à la lecture, rien n'est écrit (raisons dans « Solutions comparées »).
- **D2** « Aujourd'hui » = date calendaire à Paris ; la validité et l'échéance sont comprises jusqu'à la fin de leur jour (en retard ou expiré à partir du lendemain).
- **D3** « En retard » prime sur « Partiel » ; le filtre « Payé : Partiellement » continue de montrer les factures en retard payées en partie.
- **D4** Seuls les devis envoyés expirent (un brouillon à validité passée reste « Brouillon ») ; seules les factures envoyées sont en retard ou partielles (pas les validées non envoyées, pas les avoirs).
- **D5** Un devis expiré reste modifiable, acceptable et refusable, comme aujourd'hui où il est affiché « Envoyé » : aucune action perdue. Exception, laissée en limite connue : un devis dont la colonne vaut déjà `expired`, que les actions refusent (409). L'élargir aux actions demanderait de changer les gardes de `update_quote`, `accept_quote` et `refuse_quote` (zone critique) pour des documents dont l'existence n'est pas établie ; si la requête 1 de Q1 en trouve, le traitement est décidé avec Q1.
- **D6** Tableau de bord : « Devis en attente » garde les devis expirés ; les marques fondées sur la date du navigateur sont remplacées par le badge de statut, pour une seule règle, celle du serveur.
- **D7** Le statut des routes sans écran (`clients/{id}/quotes|invoices`, chaîne) n'est pas changé (le plus petit changement qui répond au besoin).
- **D8** Le sens du champ `status` de l'API change (statut affiché) : l'API n'a pas d'autre client documenté que le front de Kerpta, et ce changement se défait en redéployant le commit précédent ; il n'est donc pas traité comme un contrat public irréversible.

## Questions
- **Bloquantes** : aucune.
- **Non bloquantes** (réponse par défaut retenue) :
  - **Q1. Documents déjà enregistrés** (au tableau). Faut-il corriger des données ? Réponse par défaut : non, rien n'est écrit ; lire d'abord, en lecture seule, sur le serveur (orchestrateur ou exploitant), sans afficher de nom de client :
    ```sql
    -- 1. Statuts enregistrés
    SELECT 'devis' AS doc, status, COUNT(*) FROM quotes GROUP BY status
    UNION ALL
    SELECT CASE WHEN is_credit_note THEN 'avoir' ELSE 'facture' END, status, COUNT(*)
    FROM invoices GROUP BY 1, 2 ORDER BY 1, 2;
    -- 2. Ce que le correctif affichera autrement
    WITH t AS (SELECT (now() AT TIME ZONE 'Europe/Paris')::date AS today)
    SELECT 'devis expirés' AS cas, COUNT(*) FROM quotes, t
      WHERE status IN ('sent', 'expired') AND expiry_date < t.today
    UNION ALL SELECT 'factures en retard', COUNT(*) FROM invoices, t
      WHERE NOT is_credit_note AND status IN ('sent', 'partial', 'overdue')
        AND total_ttc > 0 AND amount_paid < total_ttc AND due_date < t.today
    UNION ALL SELECT 'factures partielles', COUNT(*) FROM invoices, t
      WHERE NOT is_credit_note AND status IN ('sent', 'partial', 'overdue')
        AND amount_paid > 0 AND amount_paid < total_ttc
        AND (due_date IS NULL OR due_date >= t.today)
    UNION ALL SELECT 'factures à encaisser sans échéance', COUNT(*) FROM invoices
      WHERE NOT is_credit_note AND status IN ('sent', 'partial', 'overdue') AND due_date IS NULL;
    -- 3. Paiements incohérents
    SELECT status, COUNT(*) FROM invoices
    WHERE (status = 'paid' AND amount_paid <> total_ttc)
       OR (status <> 'paid' AND amount_paid <> 0)
    GROUP BY status;
    -- 4. Table des paiements (attendu : 0)
    SELECT COUNT(*) FROM payments;
    ```
    Si la requête 1 ne montre ni `expired`, ni `partial`, ni `overdue` et la requête 3 rien, la question est close. Sinon Emmanuel décide, document par document (sujet séparé avec retour arrière) ; un devis de colonne `expired` y est à traiter en priorité, ses actions répondant 409 (limite connue de D5).
  - **Q2. Saisie de paiements partiels** : faut-il permettre d'enregistrer un règlement partiel (la table `payments` existe) ? Réponse par défaut : sujet séparé, voie complète, à demander par Emmanuel ; « Partiel » reste dormant d'ici là.
  - **Q3. Factures sans échéance** : faut-il considérer comme échéance, quand `due_date` est vide, la date d'émission plus le délai `payment_terms` (le PDF imprime « 30 jours net ») ? Réponse par défaut : non dans ce sujet, une facture sans échéance n'est jamais « En retard » (aucun retard annoncé sur une date qui n'est pas écrite sur la facture) ; poser `due_date` à la création par « Facturer » relève du sujet E ou d'un sujet séparé.

## Relevés (hors périmètre, pour le tableau)
- `invoice_execution` crée les factures sans `due_date` (Q3).
- Le front envoie `assigned_to=me` à `GET /quotes` et `GET /invoices`, paramètre que le backend ignore (lu dans le code, non essayé).
- `mark_paid` refuse une facture `validated` non envoyée (409) : une facture payée avant d'être marquée envoyée ne peut pas être marquée payée sans être d'abord envoyée. Comportement existant, à confirmer comme voulu.
- `list_quotes` et `list_invoices` : la requête de comptage (`SELECT COUNT(*) FROM quotes q` / `FROM invoices i`) n'a pas la jointure `clients c`, alors que le filtre de recherche par client porte sur `c.name` : toute recherche par nom de client doit répondre 500 (lu dans le code, non essayé). Non corrigé ici.
- `accept_quote` sur un devis sans `assigned_to` (import, données anciennes) crée le document d'exécution avec l'identifiant nul `00000000-...` : la clé étrangère `execution_documents.created_by` doit le refuser, 500 (lu, non essayé ; même famille que R2 de tva-situations).
- Les listes ne rendent pas `total_pages`, contrairement à la règle de pagination du projet (`{items, total, page, page_size, total_pages}`) : existant.

## Livré

Commits sur `beta` (base `25aa411`), chacun relu et accepté :
- `0e2f03b` (T1) : `backend/tests/test_display_status.py` seul ; exécution 49027231061 rouge, 19 échecs, 271 passés, 14 sautés.
- `e5519e5` (T2) : `services/display_status.py` (nouveau : `PARIS_TODAY`, `QUOTE_DISPLAY_STATUS`, `INVOICE_DISPLAY_STATUS`), `quotes.py` (`search_quote_lines`, `list_quotes`, `get_quote`), `invoices.py` (`list_invoices`, `get_invoice`), `contracts.py` (`get_contract_quotes`) ; exécution 49027858933 verte, 290 passés, 14 sautés. **Dérogation à la barrière « zone critique »** (`quotes.py`, `invoices.py`, `contracts.py` sans test dans le même commit), motivée par CA5.2 : la preuve est le commit rouge, inchangé. Ni migration, ni `UPDATE`/`INSERT` ajouté.
- `7ec7c28` (T3) : `lib/dashboard.ts` (`PENDING_QUOTE_STATUSES`, `mergeStatusLists`, `isPastDate` retiré), `lib/quotes.ts` (`isQuoteEditable`), `lib/imports.ts` (`IMPORT_QUOTE_STATUSES`), hooks `useQuotes`, `useInvoices`, `useImports`, `components/app/dashboard/columns.tsx`, `pages/app/DashboardPage.tsx`, et leurs tests ; exécution 49028368833 verte, vitest 313.
- `6db8d09` (T4) : `pages/kit/preview.ts` (`previewQuoteStatus`, `previewInvoiceStatus`), `preview.test.ts` (nouveau), `previewApi.ts`, `previewDocuments.ts` ; exécution 49028902021 verte, vitest 26 fichiers / 325 tests, backend 290 passés / 14 sautés.

`usine.py verif` réussie sur `e5519e5`, `7ec7c28` et `6db8d09`. **Non déployé.**

### Écarts entre prévu et livré
1. **`KitPageData.ts` non modifié** (point 8 et CA6.5 prévoyaient d'y donner une validité passée au devis factice `expired`) : la validité passée est posée par `toDetail` de `pages/kit/previewApi.ts` (devis de colonne `expired`, et un devis envoyé sur huit). Même résultat à l'écran et au test ; jugé acceptable par le relecteur. Point 8 réécrit en conséquence.
2. **Test des factures `overdue` de l'adaptateur factice peu probant** (relevé i4 du relecteur) : `test_filtre_overdue_retrouve_les_factures_echues` retrouve `i6`, dont la colonne factice vaut déjà `overdue` avec une échéance passée ; il passerait même si l'adaptateur n'appliquait pas la règle. Les deux fonctions de règle, elles, sont testées sur tous les cas de CA1 et CA2. Au tableau.
3. **CA6.4 et CA6.5 non vus à l'écran** : l'aperçu `/kit` n'est pas déployé ; CA6.4 reste en partie non vérifié, CA6.5 est couvert par vitest seulement.
4. **CA3.2 et CA5.2** : les `git diff` exigés ont été lancés par le relecteur, pas par l'analyste (sans accès à `git`).

### Comportements trouvés dans le code, non demandés ni décrits
Aucun introduit par le sujet. Existant, relevé à la clôture : `useQuotesWithLines` (`hooks/useImports.ts`, « Importer un devis ») envoie `status=draft,sent,expired,accepted` à `GET /quotes`, qui compare ce paramètre à un seul statut (`= :status`) : la liste ne doit rien rendre (lu, non essayé ; même défaut avant le sujet avec `draft,sent,accepted`). Le docstring de `services/display_status.py` renvoie à cette spec de travail plutôt qu'à la spec 01, qui porte désormais la règle de référence. Les deux au tableau.

### Specs de référence mises à jour à la clôture
`docs/Agent/01` (Devis, Factures, Tableau de bord), `02` (`quotes.status`, `expiry_date`, `invoices.status`, `due_date`, `amount_paid`), `03` (tableau de bord), `08` (statuts automatiques), `00` (statuts affichés, `display_status.py`), `19` (§ tableau de bord), `19a` (point 84), `19b` (point 8), `19e` (point 53, constat H.2) ; fiche sections 6 et 7 ; tableau.

## Journal
- 2026-12-12 : création (sujet C de la demande d'Emmanuel du 2026-12-12), instruite sur `beta` à `7a1262a`. Solution (a) retenue, aucune question bloquante.
- 2026-12-12 : report des écarts relevés par le plan de l'architecte (`plan.md`), vérifiés dans le code (analyste, à la demande de l'orchestrateur). Ajout de CA1.8 (fuseaux UTC+14 / UTC-12, A = `(now() AT TIME ZONE 'Europe/Paris')::date`) ; CA2.9 reformulé sans assertion préalable du statut affiché ; CA4.1 précisé (documents expirés ou en retard réservés à l'autre organisation) ; CA5.1 avec la liste des rouges et des verts attendus ; CA5.2 et CA6.1 : réécriture du test vitest `quotes.test.ts` ; CA6.5 et point 8 : validité passée du devis factice `expired` ; limite connue sur la colonne `expired` enregistrée (409 des actions, D5, Q1), non traitée : changement de gardes en zone critique pour des données non établies ; trois relevés ajoutés (comptage sans jointure clients, acceptation sans `assigned_to`, `total_pages` absent).
- 2026-12-12 : clôture (usine-analyste), d'après le code lu à `6db8d09` et les exécutions transmises par l'orchestrateur (49027231061 rouge ; 49027858933, 49028368833, 49028902021 vertes). Statut « livrée », non déployée. Critères cochés avec leur preuve, sauf CA6.4 (aperçu `/kit` non vu à l'écran). Point 8 réécrit (validité passée posée par `toDetail`, `KitPageData.ts` inchangé). Écarts 1 à 4 et comportements existants relevés dans « Livré ». Specs de référence, fiche et tableau mis à jour.
