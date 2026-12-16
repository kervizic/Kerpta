# Plan - Remise en pourcentage d'un marché facturé par situations

Spec : `docs/usine/remise-pourcentage-situations/spec.md` (prête à planifier, `6ea3c54`). Code lu sur `beta` à
`6ea3c54` : `services/executions.py` (section « Remise du marché », `create_execution`, `update_execution`,
`duplicate_execution`, `create_from_quote`, `create_from_contract`, `invoice_execution`), `services/invoices.py`
(`compute_document_totals`, `_split_discount`), `services/quotes.py` (`accept_quote`), `schemas/execution.py`,
`tests/progress_discount_support.py`, `tests/test_progress_discount.py` (C12), `tests/test_global_discount_executions.py`
(tests de situation remisée), `frontend/src/lib/money.ts` (exports), `frontend/src/lib/executions.ts` ;
`docs/usine/remise-situations/plan.md` (précédent).

## Approche retenue

Étendre la « remise du marché » existante au pourcentage, sans nouveau mécanisme. `_market_discounts` lit aussi les
devis `discount_type = 'percent'` et passe leur type à `compute_document_totals`, qui donne déjà R_t = arrondi(B_t x p / 100)
par taux (règle P2) ; tout le reste (clé synthétique, cumul, défaut, refus C3 à C11, quantité -1, `by_origin`) est
réutilisé tel quel (règle P3). `create_from_quote` neutralise la remise de document d'une situation pour `percent` comme
pour `fixed` (P4.1) ; `accept_quote` passe par lui, `quotes.py` inchangé. Un seul ajout de règle : le refus P4.3, une
fonction appelée par `create_execution`, `update_execution` et `invoice_execution`. Aucun changement d'écran (constat 5),
aucune migration, aucune dépendance, `pdf.py` inchangé. Environ 50 lignes de code en tout.

## Approches écartées

| Approche | Ce qu'elle change | Ce qu'elle coûte / rend difficile | Verdict |
|---|---|---|---|
| B. Garder la remise de document recopiée sur la situation, calculée sur le cumul (remise du cumul moins remise déjà déduite) | Nouvelle formule dans `_calc_document_totals` pour les situations, à recopier sur la facture | Deux mécanismes pour la même remise (montant en lignes, pourcentage en document) ; `from-contract` doit en plus poser la remise (laquelle, si BPU et avenant diffèrent ?) ; `by_origin` reste refusé (C3) ; la remise s'applique aux lignes hors marché (constat 2 b) ; contraire à D1 | Écartée |
| C. Convertir le pourcentage en montant sur le devis (R = somme des R_t) et réutiliser la voie `fixed` | Une valeur dérivée à stocker ou à recalculer | Ventilation au prorata (`_split_discount` fixed) différente de la ventilation imprimée par le devis (règle P2, C1 : 291,67 / 166,67 / 41,67) : montants faux au centime | Écartée |
| D. Marquer les lignes Remise d'un pourcentage par une colonne ou un autre `source_line_id` | Distinction en base montant / pourcentage | Migration (interdite par CA6.3), et inutile : la règle P3 est identique | Écartée |

## Contrats

### `services/executions.py` (zone critique), section « Remise du marché (situations) »
```python
@dataclass(frozen=True)
class MarketDiscount:
    quote_id: str
    vat_rate: Decimal
    amount: Decimal
    label: str
    key: str               # inchangé : _discount_line_key(quote_id, vat_rate), même clé qu'en montant
    is_percent: bool = False   # nouveau : remise du devis en pourcentage

async def _market_discounts(org_id, contract_id, quote_id, db) -> list[MarketDiscount]:
    # SQL : q.discount_type IN ('fixed', 'percent') AND q.discount_value <> 0 ; q.discount_type lu ;
    # compute_document_totals(lignes, q.discount_type, q.discount_value).rates ; reste inchangé
    # (filtre organization_id, ordre BPU / avenants / devis source, R_t nuls omis, libellés).

DISCOUNT_PERCENT_IN_LINES = (
    "Ce marché porte une remise en pourcentage, déduite par les lignes Remise : "
    "une situation de ce chantier ne peut pas porter aussi une remise globale."
)

async def _refuse_double_discount(
    org_id: uuid.UUID, contract_id: str | None, quote_id: str | None,
    discount_type: str, discount_value: Decimal, db: AsyncSession,
) -> None:
    """Règle P4.3. Ne fait rien si aucun MarketDiscount du marché (_market_discounts) n'est is_percent.
    Sinon 422 DISCOUNT_PERCENT_IN_LINES si (discount_type == 'percent' et discount_value != 0) ou si une
    situation validée ou facturée de l'engagement (mêmes conditions que _previous_by_line : contrat, sinon
    contract_id IS NULL et source_quote_id ; ed.organization_id = :org_id) a discount_type = 'percent'
    et discount_value <> 0. N'écrit rien."""
```
- `discount_type == 'fixed'` n'est pas visé : il garde son refus existant (`DISCOUNT_FIXED_ON_PROGRESS`, P4.4).
- Appels, tous pour `exec_type == 'progress'` seulement, avant toute écriture et tout numéro :
  - `create_execution` : en tête, après `assert_owned`, avec `data.contract_id`, `data.source_quote_id`, la remise de
    `data`. Couvre `POST /executions`, `from-quote`, `from-contract`, `accept_quote`, la duplication (C7 a et c).
  - `update_execution` : après le contrôle du statut, avec `row[2]`, `row[3]` et la remise effective (envoyée, sinon
    enregistrée : `data.discount_type or row[4]`, `row[5] if data.discount_value is None else data.discount_value`),
    que le corps contienne des lignes ou non (C7 b). Un `PATCH` qui remet la remise à 0 passe.
  - `invoice_execution` : après `_refuse_fixed_on_progress`, avec la remise du document (la situation elle-même,
    validée, est comprise dans l'engagement).
- `create_from_quote` : `if data.exec_type == "progress" and discount_type in ("fixed", "percent")` -> `none`, 0.
  Commandes, BL, attachements : recopie inchangée (`test_commande_creee_a_l_acceptation_d_un_devis_remise`).
- Inchangés : `_with_discount_lines`, `_check_discount_lines`, `_discount_default`, `_previous_by_line`,
  `_assert_previous_unchanged`, `get_execution`, `duplicate_execution`, `create_from_contract`, la facturation des
  lignes Remise, `services/invoices.py`, `services/quotes.py`, `services/pdf.py`, `schemas/`, tout le frontend.

### Valeurs partagées
Fichier **nouveau** `frontend/src/lib/progressPercentDiscount.cases.json` (montants en chaînes) : marchés (lignes,
remise en pourcentage) et parcours de E1, E2, C1, C2, C6 (pourcentages envoyés, défaut attendu, lignes, totaux,
ventilation par taux, lignes de facture). Pas d'ajout à `progressDiscount.cases.json` : il est l'entrée des tests de
`remise-situations` (preuve figée, CA7.1) ; le modifier changerait ce qu'ils vérifient.

## Tâches

### T0 - Écrire les tests (commit rouge, tests seuls)
- Périmètre (**aucun commit suivant ne modifie ces fichiers**) :
  - `frontend/src/lib/progressPercentDiscount.cases.json` (nouveau).
  - `backend/tests/progress_percent_support.py` (nouveau, non collecté) : lit le nouveau fichier de cas ; création du
    devis à pourcentage, du contrat, de l'avenant à partir d'un marché du fichier ; importe sans les modifier les outils
    génériques de `progress_discount_support.py` (`situation_org`, `from_contract`, `from_quote`, `set_pcts`,
    `validate`, `invoice`, `stored_lines`, `totals`, `rates`, `invoice_lines`, `state`...).
  - `backend/tests/test_progress_percent_discount.py` (nouveau) : CA1.1 a, b, c, d ; CA2.1 à CA2.4 ; CA3.1 (C1 à
    C10, dont C7 a, b, c avec message exact, rien d'écrit, aucun numéro consommé) ; CA3.2 (`accept_quote` en
    service) ; CA3.3 (devis d'une autre organisation, situation validée d'une autre organisation sur le même
    engagement) ; CA6.1 ; CA6.2.
  - `backend/tests/test_progress_percent_discount_facturx.py` (nouveau) : **garde CA0.1** (facture de S1 de E2 créée
    directement par `POST /invoices` avec ses six lignes, dont trois à quantité -1, validée, XML extrait du PDF de la
    route, `assert_valid`, TVA 5,5 % = 15,67 : ne dépend pas de la correction, donc lisible dès T0) ; CA5.1, CA5.2,
    CA5.3 (base, HTML du gabarit réel, Factur-X).
  - `backend/tests/test_progress_discount.py` : réécriture de `test_devis_sans_remise_en_montant_sans_ligne_remise_c12`
    seule (CA1.2, dérogation D10) : partie « sans remise » identique ; partie « 5 % » : deux lignes, document
    `('none', 0.00)`, totaux 2 850,00 / 570,00 / 3 420,00.
  - `frontend/src/lib/progressPercentDiscount.test.ts` (nouveau) : CA4.1 (`calcProgressLine`, `calcProgressTotals`,
    `progressDiscountDefault` sur E1, E2, C2, C6). `money.test.ts` non modifié.
- Fait quand : poussé, exécution `Verification` terminée, lue test par test :
  - **Garde CA0.1 verte** -> on continue. Rouge -> **arrêt** : aucune tâche suivante, retour à l'analyste et à
    Emmanuel (question 2) ; aucun montant changé sans sa décision.
  - `backend` rouge sur des assertions : CA1.1 a à d, CA1.2 (C12 réécrit), CA2, C1 à C7 et C10, CA3.2, CA5.1 à CA5.3,
    CA6.1. Verts possibles : CA0.1, C8, C9, CA3.3 (aucune ligne lue aujourd'hui), CA6.2.
  - `frontend` vert attendu (`tsc`, vitest, build : seules des fonctions existantes sont appelées ; CA1.3 l'admet).
  - Un rouge pour une autre cause (import, fixture, `INSERT`) se corrige par un nouveau commit de tests seuls ; le SHA
    rouge de référence est le dernier de T0. Note : SHA, numéro d'exécution, échecs par job, liste des tests rouges.
- Taille comptée : le JSON seul, environ 200 lignes.
- Zone critique : non. Dépend de : -. Retour arrière : `git revert` (tests seuls).

### T1 - Créer les lignes Remise des devis à remise en pourcentage
- Périmètre : `backend/app/services/executions.py` seulement : `MarketDiscount.is_percent`, `_market_discounts`
  (requête et type passé à `compute_document_totals`, docstring et intertitre « montant ou pourcentage »),
  `create_from_quote` (neutralisation `percent` pour une situation).
- Fait quand : verts dans le job `backend` : CA1.1 a à d, CA1.2, CA2.1 à CA2.4, CA3.1 (C1 à C6, C8 à C10), CA3.2,
  CA3.3 (premier point), CA5.1 à CA5.3, CA6.1 ; restent rouges seulement les tests du refus C7 (et le second point de
  CA3.3 s'il est rouge) ; `test_progress_discount.py`, `test_progress_discount_facturx.py`, `test_progress_vat.py`,
  `test_progress_cumulative.py`, `test_global_discount_*.py`, `test_facturx_*.py`, `test_executions.py` verts (CA7.1).
  `git diff <SHA rouge> HEAD` sur les fichiers de T0 vide.
- Taille : environ 15 lignes.
- Zone critique : **oui** (`executions.py`) : `Derogation-usine: correction prouvee par les tests de T0 (<SHA rouge>,
  execution <n>), inchanges entre rouge et vert (CA1.3 de la spec remise-pourcentage-situations)`.
- Dépend de : T0 (rouge observé, CA0.1 vert). Retour arrière : `git revert` ; aucune donnée écrite hors brouillons.

### T2 - Refuser une remise de document sur un marché remisé en pourcentage (P4.3)
- Périmètre : `backend/app/services/executions.py` seulement : `DISCOUNT_PERCENT_IN_LINES`,
  `_refuse_double_discount`, ses trois appels (`create_execution`, `update_execution`, `invoice_execution`).
- Fait quand : job `backend` entièrement vert et job `frontend` vert sur ce SHA (premier SHA tout vert) : C7 a, b, c
  (422, message exact, état inchangé, aucun numéro consommé), CA3.3 second point, CA6.2, C8 et P4.4 (situation
  autonome à pourcentage acceptée, `test_situation_remisee_en_pourcentage_enregistre_les_totaux_de_la_regle` vert) ;
  `git diff <SHA rouge> HEAD` sur les fichiers de T0 vide (CA1.3) ; `python3 ~/.claude/usine/usine.py verif` réussie
  (CA8.1). Note : les deux numéros d'exécution (rouge, vert), échecs par job, liste des rouges devenus verts.
- Taille : environ 40 lignes.
- Zone critique : **oui** : dérogation, même motif.
- Dépend de : T1. Retour arrière : `git revert` (le refus disparaît, les lignes Remise restent).

Clôture (analyste, hors tâches) : specs 01 (ligne 231), 15 (ligne 183), 18 (RB3, lignes Remise, refus P4.3), 19b si
le texte limite les lignes Remise au montant ; 06 inchangée ; tableau (RB3, RS2, Q3 de `remise-situations`, RP1, RP2),
fiche section 6. Aucun document d'architecture du dépôt ne décrit la structure touchée (inchangée).

## Décisions du propriétaire

Aucune ne bloque ce plan : pas de migration, pas de dépendance, pas de donnée corrigée, pas de contrat public au-delà de
ceux de la spec. À lui remonter :
- les deux dérogations de barrière prévues (T1, T2 : zone critique sans test dans le même commit, preuve = SHA rouge
  de T0, comme aux sujets `remise-globale`, `remise-situations`...) ;
- la dérogation D10 (réécriture du test C12 dans le commit rouge), déjà acceptée ;
- au déploiement, hors de ce plan : le comptage en lecture seule de la spec (« Avant le déploiement ») et le fait que
  `beta` porte `0032`, non autorisée, donc non déployable par `git pull` tant qu'Emmanuel ne l'a pas autorisée.

## Risques

- **Principal : remise déduite deux fois sur un chantier commencé par `from-quote`** (situation validée à remise de
  document en pourcentage, puis lignes Remise ajoutées aux suivantes). Parade : refus P4.3 (T2), prouvé par C7 c ;
  comptage en lecture seule avant déploiement (attendu 0). Entre T1 et T2, `beta` n'a pas ce refus : ne rien déployer
  avant T2 (la barrière l'impose : T1 laisse le job `backend` rouge).
- **Brouillons existants à remise de document en pourcentage** : tout `PATCH` est refusé tant que la remise n'est pas
  remise à 0 dans le même `PATCH` ; l'écran n'envoie jamais `discount_type` (constat 5), donc un tel brouillon ne se
  modifie plus depuis l'écran. Attendu 0 au comptage ; sinon Emmanuel décide avant le déploiement.
- **Tests existants qui créent une situation `from-quote` sur un devis à pourcentage** : seul C12 trouvé (réécrit) ;
  les situations remisées de `test_global_discount_executions.py` sont autonomes (C8, P4.4), inchangées. Un autre cas
  apparaîtrait rouge à T1 : arrêt et retour à l'analyste, pas de modification de test.
- **Lecture du marché faite deux fois** (`_refuse_double_discount` et `_progress_line_dicts`) : une requête de plus
  par enregistrement de situation, sans effet sur les montants ; accepté pour garder une seule définition du marché.
- **Durée** : job `backend` d'environ 10 minutes par exécution, trois exécutions au minimum (T0, T1, T2).
