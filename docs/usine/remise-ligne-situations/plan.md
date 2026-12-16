# Plan - Remises de ligne dans les situations d'avancement

Spec : `docs/usine/remise-ligne-situations/spec.md` (statut prête, `55f6e1b`). Code lu sur `beta` à `55f6e1b` :
`services/executions.py` (calculs, cumul, section « Remise du marché », `create_execution`, `update_execution`,
`duplicate_execution`, `create_from_quote`, `create_from_execution`, `create_from_contract`, `invoice_execution`),
`services/quotes.py` (`accept_quote`), `schemas/execution.py` (`ExecutionLineIn`), `models/quote.py` (`QuoteLine`) ;
`frontend/src/lib/executions.ts` (`buildExecutionPayload`), `money.ts` (exports des situations) ; modules d'aide
`progress_discount_support.py`, `progress_percent_support.py`, `facturx_support.py`, `global_discount_support.py` ;
`test_progress_discount.py` (C8, isolation), `test_progress_percent_discount.py` (C5, C6),
`test_progress_discount_facturx.py` (`_xml_lines`, `_views`), `test_progress_percent_discount_facturx.py`,
`test_progress_vat.py`, `test_progress_cumulative.py`, `test_global_discount_executions.py` (insertions de lignes de
devis, `from-quote`, `accept_quote`) ; plans `remise-situations` et `remise-pourcentage-situations`.

## Décisions du propriétaire (en tête, aucune ne bloque le plan)

Pas de migration, pas de dépendance, aucune donnée corrigée, aucun contrat public au-delà de ceux de la spec.
À remonter à Emmanuel au compte rendu :
1. **Mention de la remise de ligne sur la facture de situation** (question 1 de la spec, art. 242 nonies A de
   l'annexe II au CGI, non vérifié dans les textes) : le plan applique la réponse par défaut, aucune mention ;
   à confirmer avec l'expert-comptable ; sinon sujet séparé (libellé ou forme de toutes les factures de situation).
2. **Chantiers commencés avant la correction** (question 2) : rien n'est corrigé ; la lecture seule de la spec
   (« Données existantes ») est à lancer avant tout déploiement, sur son autorisation ; attendu : aucun cas.
3. **Deux dérogations de barrière prévues** (T1, T2 : zone critique sans test dans le même commit ; T1b, ajoutée
   par l'analyste le 2026-12-16, porte ses propres tests et n'en demande pas), motivées par le
   SHA rouge de T0, comme aux sujets `remise-globale`, `remise-situations`, `remise-pourcentage-situations`.
4. Hors de ce plan, rappel : `beta` porte `0032`, non autorisée, donc aucun `git pull` de `beta` sur le serveur.

## Approche retenue

Le montant du marché d'une ligne venue d'un devis est **lu**, pas recalculé : `create_from_quote` et
`create_from_contract` posent `total_contract = quote_lines.total_ht` (HT enregistré et imprimé par le devis,
remise de ligne déduite), au lieu de arrondi(quantité x prix). Tout le reste (cumul, lignes Remise, défaut,
refus existants, facture à quantité 1, Factur-X) est réutilisé tel quel et suit seul (règles L3, L4). Un seul
ajout de règle : le refus L2 d'une remise de ligne sur une ligne du marché, une fonction appelée au début de
`_progress_line_dicts` (donc `POST`, `PATCH`, duplication). `pdf.py`, `quotes.py`, `invoices.py`, schémas et
écran inchangés. Environ 45 lignes de code en tout.

## Approches écartées

| Approche | Ce qu'elle change | Ce qu'elle coûte / rend difficile | Verdict |
|---|---|---|---|
| B. Recalculer le montant du marché sur la situation (`_calc_line` sur quantité, prix, remise du devis) | Formule recopiée dans `executions.py` | Deux calculs du HT d'une ligne de devis (`quotes._calc_line` et `executions._calc_line`) qui peuvent diverger d'un centime sur une ligne enregistrée autrement (import, prix à 4 décimales, données anciennes) ; contraire à L1 (« jamais recalculé sur la situation ») | Écartée |
| C. Recopier la remise de ligne du devis sur la ligne de situation (`discount_percent`), montant du marché brut | Règle 9 de la spec 18 appliquée à chaque situation | Arrondi refait à chaque situation : la somme peut dépasser le devis (D1 a, 1,53 au lieu de 1,52) ; l'écran envoie toujours 0 et l'effacerait (constat 2) ; Factur-X BT-146 brut (RL1) | Écartée (D1) |
| D. Refus L2 sans lecture du marché : toute ligne non Remise à `source_line_id` et remise non nulle | Pas de requête | Refuserait aussi des lignes qui ne sont pas du marché : `create_from_execution` vers une situation (identifiant de ligne d'exécution, remise recopiée d'une commande), identifiant inventé par l'API ; contraire au Vocabulaire et à « inchangés » (Hors périmètre) | Écartée |
| E. Refus L2 dans `_line_dicts` (synchrone) | Message au même endroit que les autres refus de ligne | `_line_dicts` sert aussi aux commandes, BL et attachements et n'a pas de base : il faudrait lui passer les identifiants du marché | Écartée ; fonction propre appelée par `_progress_line_dicts` |

## Contrats

### `services/executions.py` (zone critique)

**L1, création** (aucune signature changée) :
- `create_from_quote`, branche `progress` : `total_contract = Decimal(str(ql["total_ht"]))` (colonne déjà lue) ;
  `discount_percent=Decimal("0")` inchangé.
- `create_from_contract` : `ql.total_ht` ajouté au `SELECT` des lignes du BPU et des avenants ; branche `progress` :
  `total_contract = Decimal(str(bl["total_ht"]))` ; la variable calculée quantité x prix disparaît (inutilisée hors
  situation). Aucun `discount_percent` passé (défaut 0, inchangé). Branche non `progress` inchangée.
- `accept_quote` passe par `create_from_quote` : `quotes.py` inchangé.

**L2, refus**, section « Remise du marché (situations) » :
```python
# Devis du marché d'une situation (Vocabulaire de remise-situations), à placer après
# "LEFT JOIN contracts ct ON ct.id = :contract_id AND ct.organization_id = :org_id"
# et "q.organization_id = :org_id" ; partagé par _market_discounts et _refuse_market_line_discount.
_IN_MARKET = """(q.id = ct.bpu_quote_id
                 OR (q.contract_id = ct.id AND q.is_avenant AND q.status = 'accepted')
                 OR q.id = :quote_id)"""

MARKET_LINE_DISCOUNT = (
    "Ligne {n} : la remise de cette ligne du marché est déjà comprise dans son montant ; "
    "elle ne peut pas porter de remise de ligne."
)

async def _refuse_market_line_discount(
    org_id: uuid.UUID, contract_id: str | None, quote_id: str | None,
    lines: list[ExecutionLineIn], db: AsyncSession,
) -> None:
    """Règle L2 : 422 MARKET_LINE_DISCOUNT au premier rang envoyé (n = i + 1) dont la ligne, hors ligne Remise,
    porte une remise de ligne non nulle et un source_line_id (comparé en minuscules) qui est une ligne d'un
    devis du marché. Aucune requête si aucune ligne envoyée ne porte de remise de ligne, ni pour une situation
    autonome. N'écrit rien."""
    # SQL : SELECT ql.id::text FROM quote_lines ql JOIN quotes q ON q.id = ql.quote_id
    #       LEFT JOIN contracts ct ON ct.id = :contract_id AND ct.organization_id = :org_id
    #       WHERE q.organization_id = :org_id AND {_IN_MARKET}
```
- `_market_discounts` : sa condition de marché est remplacée par `_IN_MARKET`, SQL équivalent (même filtre de
  société, mêmes colonnes `is_bpu` / `is_avenant`, même ordre) ; aucun autre changement.
- Appel unique : première instruction de `_progress_line_dicts`, sur les lignes **envoyées** (avant
  `_with_discount_lines`, donc rang = rang envoyé). Couvre `create_execution` (`POST /executions`, `from-quote`,
  `from-contract`, `accept_quote`, duplication) et `update_execution` avec lignes, avant toute écriture et tout
  numéro (`_next_number` vient après dans `create_execution`). Ordre choisi : ce refus passe avant les autres
  refus de ligne d'une situation (décision réversible de l'architecte).
- Inchangés : `_line_dicts` (la règle 9 reste vraie pour une ligne qui n'est pas du marché), le cumul, les
  lignes Remise, `_discount_default` et `_check_discount_lines` (formules inchangées, ils lisent désormais des
  montants remisés : C6), `invoice_execution`, `create_from_execution`, `get_execution`, `pdf.py`, tout le frontend.

### Valeurs partagées
Fichier **nouveau** `frontend/src/lib/progressLineDiscount.cases.json` (montants en chaînes), même forme que
`progressPercentDiscount.cases.json` pour être lu par les outils existants (`expected_lines`, `expected_rates`,
`expected_invoice_amounts`, `run_steps`) :
- `markets` : M1, M1 à 5 %, M1 à 250,00, M3, M3 à 5 %, M3 à 500,00, C1, C2, avenant de C7 ; lignes avec
  `discount_percent`, `discount_type`, `discount_value` ;
- `scenarios` : V1 à V6 (`pcts`, `remise_pcts` à `null`, `defaults`, `lines`, `totals`, `rates`, `sum`), C1, C6 ;
  C4 (`inserted` + `steps`, comme C6 du sujet précédent), C2 et C7 si le développeur le juge plus lisible.
`progressDiscount.cases.json` et `progressPercentDiscount.cases.json` ne sont pas touchés (preuves figées).

## Tâches

### T0 - Écrire les tests (commit rouge, tests seuls)
- Périmètre (**aucun commit suivant ne modifie ces fichiers**, CA1.2) :
  - `frontend/src/lib/progressLineDiscount.cases.json` (nouveau, ci-dessus).
  - `backend/tests/progress_line_discount_support.py` (nouveau, non collecté) : lit le nouveau fichier ;
    `create_quote`, `create_contract`, `add_avenant`, `market_for` sur ses marchés (corps construit avec
    `quote_lines` de `progress_discount_support.py`, remise de ligne comprise) ; `insert_situation` à **plusieurs
    lignes du marché** (C4 validée puis facturée, C8 brouillon, avec les montants du marché d'aujourd'hui) ; constante
    du message L2. Importe sans les modifier `call`, `rows` (`global_discount_support.py`), `situation_org`,
    `facturx_org`, `from_contract`, `from_quote`, `set_pcts`, `lines_body`, `patch_lines`, `detail_lines`,
    `validate`, `invoice`, `run_steps`, `stored_lines`, `totals`, `rates`, `invoice_lines`, `expected_*`, `state`
    (`progress_discount_support.py`). La recopie d'une quarantaine de lignes (création de devis et de contrat)
    est assumée : les `create_quote` figés sont liés à leur propre fichier de cas.
  - `backend/tests/test_progress_line_discount.py` (nouveau) :
    - CA1.1 a, b, c, d et CA2.1 : parcours V1 à V6 par `from-contract` (totaux, lignes enregistrées, ventilation
      par taux de la situation et de la facture, lignes de facture, somme des trois factures = devis) ;
    - CA2.2 : V2 et V5 par `from-quote` ; CA2.3 : `total_invoiced` / `total_budget` après chaque facture de V2 ;
    - CA2.4 : `discount_percent` 0 sur chaque ligne de situation venue du devis, remise de ligne 0 et quantité 1 sur
      les lignes de facture (Remise : -1) ;
    - CA3.1 : C1, C2, C3 (a `PATCH`, b `POST /executions` : 422, message exact, `state` inchangé, aucun numéro ;
      plus ligne ajoutée à la main avec remise acceptée), C4, C5 (422, message exact, aucun document, aucun
      numéro), C6 (défaut 50,00, montants), C7 (`by_origin`, deux factures), C8 (montants enregistrés inchangés
      après `GET` puis `PATCH`) ;
    - CA3.2 : `accept_quote(..., exec_type="progress")` sur le devis de V2 (service) ;
    - CA3.3 : (a) avenant accepté d'une autre organisation, rattaché au contrat, ligne remisée : absent de
      `from-contract` ; (b) ligne envoyée avec `source_line_id` = ligne de ce devis d'une autre organisation et une
      remise de ligne : pas traitée comme ligne du marché (acceptée, règle 9) ;
    - CA6.1 (S1 de V6 et sa facture identiques après S2 et S3) ; CA6.2 (C4 et C8 : ni lecture, ni PDF, ni
      situation suivante, ni refus ne les modifient).
  - `backend/tests/test_progress_line_discount_facturx.py` (nouveau) :
    - **garde** (ne dépend pas de la correction, lisible dès T0) : facture de S2 de V6 saisie directement par
      `POST /invoices` (lignes du marché à quantité 1, Remise à quantité -1), validée, XML extrait du PDF de la
      route, `assert_valid`, TVA 10 % = 111,30 ;
    - CA5.1, CA5.2 : factures validées de V1 à V6, `assert_valid` ; pour les lignes du marché : BT-129 = 1,
      BT-146 = BT-131 = à facturer, aucun `GrossPriceProductTradePrice` (BT-148, BT-147) ni
      `SpecifiedTradeAllowanceCharge` de ligne (BG-27) ; BT-106, BT-116, BT-117, BT-110, BT-112 (`_xml_lines`,
      `_views` importés de `test_progress_discount_facturx.py`, non modifié) ;
    - CA5.3 : S2 de V6, base, HTML du gabarit réel (`produce`, `totals_rows`, `plain_rows`) et Factur-X.
  - `frontend/src/lib/progressLineDiscount.test.ts` (nouveau) : CA4.1 (`calcProgressLine`, `calcProgressTotals`
    sur V1 à V6 et C1 ; `progressDiscountDefault` = 50,00 pour C6), sur le modèle de `progressPercentDiscount.test.ts`.
  - `backend/tests/test_progress_percent_discount.py` : **commentaire de la ligne 180 seul** (CA7.1, D8), aucune
    assertion touchée.
- Fait quand : poussé, exécution `Verification` terminée, lue test par test :
  - **garde verte** -> on continue ; rouge -> **arrêt**, aucune tâche suivante, retour à l'analyste et à Emmanuel
    (CA5.1) ; aucun montant changé sans sa décision ;
  - `backend` rouge **sur des assertions** : CA1.1 a à e, V1 à V6, C1 à C7, CA2.3, CA3.2, CA5.1 à CA5.3 ; verts
    possibles : garde, C8, CA2.4, CA3.3, CA6.1, CA6.2 ; tous les tests existants verts ;
  - `frontend` vert attendu (fonctions existantes, valeurs telles que le serveur les rendra) ;
  - un rouge d'une autre cause (import, fixture, `INSERT`) se corrige par un nouveau commit de tests seuls ; le SHA
    rouge de référence est le dernier de T0. Note : SHA, numéro d'exécution, échecs par job, liste des rouges.
- Taille comptée : le JSON seul, environ 350 lignes. Zone critique : non. Dépend de : -.
- Retour arrière : `git revert` (tests seuls).

### T1 - Prendre le HT remisé de la ligne de devis comme montant du marché (L1)
- Périmètre : `backend/app/services/executions.py` seulement : `create_from_quote` et `create_from_contract`.
- Fait quand : verts dans le job `backend` : CA1.1 a à d, CA2.1 à CA2.4, CA3.1 sauf C3 et C4, CA3.2, CA3.3,
  CA5.1 à CA5.3, CA6.1, CA6.2 sauf C4 ; restent rouges seulement les tests de C3 (CA1.1 e) et les deux tests de C4
  (`test_chantier_commence_avant_la_correction_c4`, `test_situation_d_avant_la_correction_et_sa_facture_figees_c4`,
  levés par T1b) ; **constaté** à `ea06d33`, exécution 49729565180 (4 échecs : 2 C3, 2 C4) ; tests existants verts (CA7.1, dont
  `test_progress_discount.py` C8 et `test_progress_percent_discount.py` C5) ; `git diff <SHA rouge> HEAD` sur les
  fichiers de T0 vide.
- Tests à écrire : aucun (ceux de T0). Taille : environ 8 lignes.
- Zone critique : **oui** : `Derogation-usine: correction prouvee par les tests de T0 (<SHA rouge>, execution <n>),
  inchanges entre rouge et vert (CA1.2 de la spec remise-ligne-situations)`.
- Dépend de : T0 (rouge observé, garde verte). Retour arrière : `git revert` (brouillons créés entre-temps : leur
  montant enregistré reste, règle L5).

### T1b - Pré-remplir une ligne déjà facturée au-delà de son cumul au plus petit pourcentage qui le couvre (L6)
Tâche ajoutée par l'analyste le 2026-12-16 (règle L6, décision D9 de la spec), après le constat du développeur à
T1 ; l'architecte peut en revoir la forme, pas l'attendu.
- Périmètre : `backend/app/services/executions.py` : pourcentage pré-rempli de `create_from_contract` et
  `create_from_quote` (branche `progress`), une seule fonction partagée (montant du marché, % précédent, déjà
  facturé -> % pré-rempli) ; rien d'autre (ni `_line_dicts`, ni `_progress_line_dicts`, ni les refus, ni les lignes
  Remise). Nouveau fichier de tests `backend/tests/test_progress_line_discount_prefill.py` (les fichiers de T0 ne
  sont pas touchés, CA1.2).
- Règle (spec, L6), pour une ligne de montant du marché M > 0, % précédent p, déjà facturé F :
  arrondi(M x p / 100) >= F -> p (inchangé) ; sinon M >= F -> plus petit pourcentage au centième q tel que
  arrondi(M x q / 100, ROUND_HALF_UP) >= F ; sinon p (le refus existant s'applique, message à p).
  M <= 0 : p, inchangé. Attention : le plus petit q n'est pas toujours le plafond au centième de 100 x F / M
  (C10 : M 30,00, F 10,00 -> 33,32, pas 33,34).
- Tests à écrire (fichier nouveau, même commit que le code, donc sans dérogation) : état à la création de S2 de C4
  (201 ; L1 60 %, L2 30 %, % précédents 30 et 30, à facturer 0,00 et 0,00, HT 0,00) ; C10 par `from-quote`
  (33,32 %, cumulé 10,00, à facturer 0,00 ; puis 100 % : 20,00 / 4,00 ; somme 30,00 = devis) ; C11 (422, message
  exact « Ligne 3 : ... », aucun document, aucun numéro) ; une fonction pure, si l'architecte en fait une : C4, C5
  (reste à 60), C10, M = 0, ligne ordinaire (p inchangé). Réutiliser `insert_situation`, `create_contract`,
  `create_quote`, `market_for` de `progress_line_discount_support.py` sans les modifier ; si un marché de C10 manque
  au fichier de cas figé, le décrire dans le nouveau fichier de tests (pas dans le JSON de T0).
- Fait quand : verts dans le job `backend` : les deux tests de C4 de T0 et `test_chantier_deja_surfacture_refuse_c5`
  (inchangés), les tests nouveaux, tous les tests existants (`test_progress_cumulative.py` compris) ; seuls restent
  rouges les tests de C3 ; `git diff <SHA rouge> HEAD` sur les fichiers de T0 vide.
- Taille : environ 15 lignes de code. Zone critique : oui, test dans le même commit.
- Dépend de : T1. Retour arrière : `git revert` (C4 redevient bloqué à la création, rien d'enregistré à corriger).

### T2 - Refuser une remise de ligne sur une ligne du marché (L2)
- Périmètre : `backend/app/services/executions.py` seulement : `_IN_MARKET` (et son emploi dans
  `_market_discounts`), `MARKET_LINE_DISCOUNT`, `_refuse_market_line_discount`, son appel dans `_progress_line_dicts`.
- Fait quand : job `backend` entièrement vert et job `frontend` vert sur ce SHA : C3 a et b (422, message exact,
  `state` inchangé, aucun numéro), ligne à la main avec remise acceptée, CA3.3 b, `test_progress_vat.py` vert
  (remises sans ligne source) ; `git diff <SHA rouge> HEAD` sur les fichiers de T0 vide (CA1.2) ;
  `python3 ~/.claude/usine/usine.py verif` réussie (CA8.1). Note : numéros d'exécution rouge et vert, échecs par job,
  liste des rouges devenus verts (CA1.2).
- Tests à écrire : aucun (ceux de T0). Taille : environ 35 lignes.
- Zone critique : **oui** : dérogation, même motif.
- Dépend de : T1b. Retour arrière : `git revert` (le refus disparaît, L1 et L6 restent).

Clôture (analyste, hors tâches, CA8.2) : specs 18, 15, 19b, 00, 02 (liste de la spec), 06 inchangée ; tableau (R4,
RS3, question 1 de `remise-pourcentage-situations`, RL1, RL2) ; fiche section 6. La structure du dépôt ne change
pas : aucun document d'architecture à mettre à jour.

## Risques

- **Principal : montant faux pour une ligne de devis dont `total_ht` enregistré ne vaut pas sa formule** (ligne
  écrite autrement que par `quotes._calc_line` : données anciennes, import). Le montant du marché devient ce que le
  devis imprime, ce que veut L1 ; un chantier commencé est alors rattrapé (C4) ou bloqué (C5). Lu par la requête 1 de
  la spec avant déploiement (attendu : aucune situation). Les tests qui insèrent des lignes de devis en SQL
  (`test_progress_vat.py`, `test_progress_cumulative.py`, `test_display_status.py`, isolation) posent `total_ht` =
  quantité x prix sans remise : verts à T1 attendus ; un rouge serait un arrêt et un retour à l'analyste, pas une
  modification de test.
- **Entre T1 et T2**, `beta` n'a pas le refus L2 : un appel d'API qui enverrait une remise sur une ligne du marché la
  déduirait deux fois. L'écran ne l'envoie jamais (constat 2) ; rien n'est déployable avant T2 (job `backend` rouge).
- **Brouillons existants à remise de ligne sur une ligne du marché** : tout `PATCH` de leurs lignes est refusé
  (requête 4 de la spec ; attendu 0). Sinon Emmanuel décide avant le déploiement.
- **Identifiant de ligne source en majuscules** envoyé par l'API : comparé en minuscules par le refus ; le cumul
  existant (`_previous_by_line`) compare tel quel (faiblesse antérieure, hors périmètre, à relever au tableau si
  le développeur la confirme).
- **Durée** : job `backend` d'environ 10 minutes, trois exécutions au minimum (T0, T1, T2).
