# Plan - Remise globale déduite des totaux

Spec : `docs/usine/remise-globale/spec.md` (commit `d8a46e6`, statut prête). Code lu sur `beta` à `d8a46e6` :
`services/quotes.py`, `services/invoices.py`, `services/executions.py` (entiers), `services/pdf.py` (calculs, XML,
contexte, `generate_invoice_pdf`, `generate_quote_pdf`), `templates/pdf/base.html` (totaux), `schemas/quotes.py`,
`schemas/invoices.py`, `schemas/execution.py`, `core/database.py` (`get_db`), routes `quotes`, `invoices`,
`executions` (chemins), `services/storage.py` (`upload_document`), `tasks/recurring_invoices.py` et
`services/document_import.py` (appelants, remise `none`), `tests/conftest.py`, `tests/test_progress_vat.py` ;
`frontend/src/lib/money.ts`, `money.test.ts`, `validation.ts`, `validation.test.ts`, `lib/executions.ts`,
`blocks/Totals.tsx`, `documents/DocumentSummarySection.tsx`, `ExecutionOverlay.tsx`, `QuoteOverlay.tsx`,
`InvoiceOverlay.tsx` (totaux et erreurs), `pages/kit/previewApi.ts`, `frontend/Dockerfile`, `tsconfig.json`,
`src/vite-env.d.ts` ; `.github/workflows/verification.yml`, `backend/requirements.txt`.
Les 21 cas du tableau CA3 et le cas de situation de CA4.2 ont été recalculés en `Decimal` par la règle de la spec :
toutes les valeurs « Attendu » sont exactes.

## Approche retenue

Une seule fonction pure de calcul, `compute_document_totals`, et une seule fonction de contrôle,
`check_global_discount`, dans `services/invoices.py` ; devis, factures, avoirs, documents d'exécution et PDF/Factur-X
les appellent, toujours sur les montants de ligne déjà calculés (règle 1 inchangée). Les totaux sont recalculés à
chaque écriture d'un brouillon qui change ses lignes ou sa remise, jamais ailleurs. Côté écran, `calcTotals` applique
la même règle en centimes, sans changer sa signature ni la forme de `DocumentTotals`. Une seule source de valeurs
attendues (`frontend/src/lib/globalDiscount.cases.json`) est lue par vitest et par pytest.

## Approches écartées

| Approche | Ce qu'elle change | Pourquoi écartée |
|---|---|---|
| B. Nouveau module `services/document_totals.py` | Fichier dédié, plus lisible | Hors de la liste des zones critiques de `.claude/usine/config.json`, que seul Emmanuel peut modifier : le calcul légal échapperait à la barrière « commit avec test ». `invoices.py` est en zone critique et n'importe ni `quotes` ni `executions` (aucun cycle) |
| C. Recalculer les totaux à chaque lecture (`GET`, PDF) sans les enregistrer | Pas de recalcul à l'écriture | Contraire à la règle 7 (la base enregistre HT, TVA, TTC après remise) et à CA5 (une facture validée garde ses montants) |
| D. Contrôles de bornes en Pydantic (`Field(ge=0, le=100, decimal_places=2)`) | Moins de code service | Messages en anglais, dans une liste ; la borne « montant <= HT des lignes » a besoin des lignes (enregistrées pour un `PATCH` sans lignes) : il faut le service de toute façon. Seul le motif de `discount_type` des documents d'exécution passe par Pydantic (message de Pydantic accepté par CA1.6) |
| E. Avoir recalculé depuis ses lignes négatives | Une écriture de plus de la règle | L'avoir doit être l'opposé exact de ce qui a été facturé : on garde l'opposé des totaux enregistrés (égal au recalcul par symétrie de ROUND_HALF_UP, vérifié par CA2.1) |
| F. Ajouter `subtotalBeforeDiscount` à `DocumentTotals` (front) | Un champ explicite | Casserait `test_document_sans_ligne` (`toEqual` sur l'objet entier) et les tests T1 ne pourraient pas l'utiliser sans erreur de `tsc` ; B = `subtotalHT + discountAmount`, déjà utilisé par `Totals.tsx` |
| G. Vérifier le PDF sur le fichier rendu seulement | Preuve la plus directe | Dépend du rendu WeasyPrint, des polices et de l'extraction de texte du runner (texte en majuscules par CSS, espaces insécables) : fragile. Retenu en un seul test de fumée (cas B18), le reste est vérifié sur le HTML rendu par le vrai gabarit, capturé sur le vrai chemin HTTP |

## Contrats

### Backend - `backend/app/services/invoices.py` (nouveau, zone critique)

```python
DISCOUNT_NEGATIVE = "La remise globale ne peut pas être négative."
DISCOUNT_DECIMALS = "La remise globale a au plus 2 décimales."
DISCOUNT_PERCENT_RANGE = "La remise globale en pourcentage doit être comprise entre 0 et 100."
DISCOUNT_ABOVE_LINES = "La remise globale ne peut pas dépasser le total HT des lignes."
DISCOUNT_FIXED_ON_PROGRESS = (
    "Une remise globale en montant n'est pas acceptée sur une situation : elle serait déduite à chaque situation."
)
DISCOUNT_NOT_SPLITTABLE = "Une remise globale ne peut pas être répartie sur plusieurs factures."

@dataclass(frozen=True)
class RateTotals:
    rate: Decimal          # t
    gross_base: Decimal    # B_t, somme des HT de ligne du taux
    discount: Decimal      # R_t (0 sans remise)
    base: Decimal          # N_t = B_t - R_t
    vat: Decimal           # T_t avec remise ; V_t (somme des TVA de ligne) sans remise

@dataclass(frozen=True)
class DocumentTotals:
    gross_ht: Decimal      # B
    discount: Decimal      # somme des R_t
    subtotal_ht: Decimal
    total_vat: Decimal
    total_ttc: Decimal
    has_discount: bool     # règle 4 ou 5 appliquée (type percent/fixed et valeur non nulle)
    rates: tuple[RateTotals, ...]   # taux décroissants, tous les taux présents (0 % compris)

def compute_document_totals(
    lines: Iterable[tuple[Decimal, Decimal, Decimal]],   # (vat_rate, total_ht, total_vat) de chaque ligne
    discount_type: str,
    discount_value: Decimal,
) -> DocumentTotals: ...
"""Règles 2 à 6 de la spec, pure, n'échoue jamais. Regroupement par Decimal (20 == 20.00).
Remise fixe : taux de reliquat = plus grand |B_t|, à égalité le taux le plus élevé ; B < 0 : calcul sur -B
puis inversion ; B == 0 : la remise va entière au taux de reliquat (aucune division ; cas refusé par
check_global_discount, possible seulement pour une donnée ancienne lue par le PDF)."""

def check_global_discount(discount_type: str, discount_value: Decimal, gross_ht: Decimal) -> None: ...
"""HTTPException(422, <message>) au premier refus, dans cet ordre : négative, plus de 2 décimales significatives
(10.500 accepté), pourcentage > 100, montant > |gross_ht|. Type `none` : aucun contrôle."""
```

Le corps d'erreur est celui de FastAPI : `{"detail": "<message>"}`.

Comportement des services (aucune signature publique ne change) :
- **Devis** (`quotes.py`) et **factures** (`invoices.py`) : `create_*` calcule les lignes, puis
  `check_global_discount` puis `compute_document_totals`, **avant** `generate_number` et toute écriture.
  `update_*` : si `lines` est envoyé ou si `discount_type` / `discount_value` figurent dans la requête, la remise
  effective (envoyée, sinon enregistrée) et les lignes effectives (envoyées, sinon `SELECT vat_rate, total_ht,
  total_vat` des lignes enregistrées) sont contrôlées et calculées **avant toute écriture**, puis les trois totaux
  sont écrits ; sinon aucun total n'est touché. Une facture validée refuse déjà remise et lignes (409) : jamais
  recalculée (CA5).
- `duplicate_quote` : totaux calculés depuis les lignes copiées et la remise copiée (CA1.5).
- `create_credit_note` : recopie `discount_type` et `discount_value` (positive) de la facture ; totaux = opposé
  des totaux enregistrés (inchangé). Rien d'autre ne change (RB2).
- `validate_invoice`, `send_invoice`, `mark_paid`, `_update_contract_budget`, `update_contract_totals` : inchangés.

### Backend - `backend/app/services/executions.py` et `schemas/execution.py`

- `ExecutionCreate.discount_type = Field("none", pattern=r"^(percent|fixed|none)$")`, même motif (avec `None`) pour
  `ExecutionUpdate.discount_type`.
- `_calc_document_totals(lines, exec_type, discount_type, discount_value) -> dict` (mêmes clés qu'aujourd'hui) : montants
  de ligne (`_progress_invoice_amounts` pour une situation, `total_ht` / `total_vat` sinon) passés à
  `compute_document_totals`. Sans remise : sommes identiques à aujourd'hui (`test_progress_vat.py`,
  `test_progress_cumulative.py`, `test_executions.py` inchangés).
- `create_execution` : `check_global_discount` sur B du document, puis refus `DISCOUNT_FIXED_ON_PROGRESS` si
  `exec_type == "progress"`, type `fixed` et valeur non nulle, avant `_next_number` (aucun numéro SA consommé).
  `duplicate_execution`, `create_from_quote` (route `from-quote` et `accept_quote`) passent par là. Dans
  `accept_quote`, l'`UPDATE` du statut et `_update_contract_budget` précèdent l'appel : le refus remonte sans
  `commit`, et c'est l'annulation de la transaction (`get_db` pour une route) qui rend au devis son statut, son
  `accepted_at` et au contrat son budget (D17). Aucun changement de `quotes.py` pour cela.
- `update_execution` : même règle de recalcul que les devis (lignes ou remise changées, lignes enregistrées relues
  sinon), mêmes refus, avant toute écriture.
- `invoice_execution` : après le 409 de statut et avant toute création, dans cet ordre : d'abord la situation à
  remise fixe non nulle (`DISCOUNT_FIXED_ON_PROGRESS`, rendu même si le second cas se présente aussi), puis remise non
  nulle (pourcentage ou montant) avec un regroupement `by_origin` qui donne plus d'un groupe ayant une ligne
  facturable (`DISCOUNT_NOT_SPLITTABLE`). Aucune écriture avant ces refus : le document reste `validated`. Rien d'autre ne change (la remise est recopiée sur la facture,
  qui la calcule par la même règle).

### Backend - `backend/app/services/pdf.py` et `templates/pdf/base.html`

Points d'entrée **figés par T1** (les tests les remplacent par des doubles, ils ne doivent ni changer de nom ni être
appelés autrement que par le global du module) :
- `_render_pdf(template_name: str, context: dict) -> bytes`, appelé par `generate_invoice_pdf` et `generate_quote_pdf` ;
- `_embed_facturx(pdf_bytes: bytes, xml_bytes: bytes, *, level: str = "en16931") -> bytes`, idem ;
- `_jinja_env` (environnement du gabarit) ;
- gabarit : chaque ligne du bloc des totaux est un `<tr>` de classe contenant `totals-row`, dans la
  `table.totals-table`, avec une cellule `td.totals-label` et une cellule `td.totals-value`.

Lignes du bloc des totaux (texte des cellules, espaces insécables lus comme des espaces) :

| Document | Lignes, dans cet ordre |
|---|---|
| Remisé | `Total HT avant remise` / B ; `Remise globale (10 %)` ou `Remise globale` / -remise ; `Total HT` / `subtotal_ht` enregistré ; pour chaque taux **positif**, décroissant : `TVA 20 % sur 66,67 €` / T_t ; `Total TTC` / `total_ttc` enregistré |
| Sans remise | inchangé : `Total HT` ; `TVA 20.00%` (taux tel qu'enregistré) pour chaque taux positif, TVA nulle comprise (règle 8) ; `Total TTC` |

Montants au format de `_fmt_currency` (« 1 080,00 € », négatif « -19,33 € ») ; taux et pourcentage en français sans
zéros inutiles (« 20 », « 5,5 », « 12,5 »). Avoir remisé : la ligne de remise porte l'opposé (« 19,33 € »).
Le taux 0 % reste absent de la ventilation du PDF et de la BG-23 (RB1). Aucune ligne de reste à payer n'est
imprimée (D14) : le reste à payer n'est vérifié que dans le Factur-X (BT-115 = TTC - déjà payé).

Interne, libre pour T5 : `_compute_vat_breakdown(lines, discount_type, discount_value)` (filtre : taux > 0, au lieu
de TVA non nulle), libellés précalculés dans le contexte, `_build_document_xml(..., *, type_code, totals:
DocumentTotals)`.

Factur-X (XPath CII, préfixes `rsm`, `ram`, `udt` de `_NS`) :
- `ram:ApplicableHeaderTradeSettlement` : `ram:ApplicableTradeTax` (BG-23), puis une `ram:SpecifiedTradeAllowanceCharge`
  par taux de remise non nulle (BG-20), puis `ram:SpecifiedTradePaymentTerms`, puis la somme ; ordre du schéma CII.
- BG-20 : `ram:ChargeIndicator/udt:Indicator` = `false`, `ram:ActualAmount` = R_t (BT-92), `ram:Reason` =
  `Remise globale` (BT-97), `ram:CategoryTradeTax` (`ram:TypeCode` VAT, `ram:CategoryCode` = celle des lignes du taux,
  `ram:RateApplicablePercent` = t) ; ni `ram:CalculationPercent` ni `ram:BasisAmount`.
- BG-23 : `ram:BasisAmount` = N_t, `ram:CalculatedAmount` = T_t, un par taux positif.
- Somme : `ram:LineTotalAmount` = B, `ram:AllowanceTotalAmount` = remise (seulement si remise), `ram:TaxBasisTotalAmount`
  = HT net, `ram:TaxTotalAmount`, `ram:GrandTotalAmount`, `ram:DuePayableAmount`, dans cet ordre.
- `generate_quote_pdf` passe la remise du devis au XML.

### Valeurs attendues partagées - `frontend/src/lib/globalDiscount.cases.json` (créé par T1, figé)

Dans `frontend/` parce que le build Docker du frontend relance vitest et ne copie que `frontend/`. Lu par vitest avec
`import raw from './globalDiscount.cases.json?raw'` puis `JSON.parse` (type `*?raw` déclaré par `vite/client`, déjà
référencé : aucun changement de `tsconfig.json`) ; lu par pytest depuis
`Path(__file__).resolve().parents[2] / "frontend/src/lib/globalDiscount.cases.json"`.

```json
{
  "cases": [
    {
      "id": "B2",
      "lines": [
        {"quantity": "1", "unit_price": "100.00", "vat_rate": "20", "discount_percent": "0"},
        {"quantity": "1", "unit_price": "50.00", "vat_rate": "5.5", "discount_percent": "0"}
      ],
      "discount_type": "fixed",
      "discount_value": "50.00",
      "expected": {
        "gross_ht": "150.00", "discount": "50.00", "subtotal_ht": "100.00", "total_vat": "15.16", "total_ttc": "115.16",
        "rates": [
          {"rate": "20", "base": "66.67", "vat": "13.33", "discount": "33.33"},
          {"rate": "5.5", "base": "33.33", "vat": "1.83", "discount": "16.67"}
        ]
      }
    },
    {"id": "B15", "credit_note_of": "B1", "lines": ["...quantité -1..."], "discount_type": "percent", "discount_value": "10", "expected": {"...": "..."}},
    {"id": "B11", "lines": [], "discount_type": "fixed", "discount_value": "10.00", "error": "La remise globale ne peut pas dépasser le total HT des lignes."}
  ]
}
```

Cas : B0 à B10, B11, B12, B12b, B13, B14, B15, B16, B17a (0 %), B17b (0.00 €), B18, B19, B20, R1 (`fixed`, `-1`,
message « négative »), R2 (`percent`, `10.005`, message « 2 décimales »). `rates` : taux décroissants, clé `rate` écrite
comme `String(parseFloat(taux))` (« 5.5 »), clé `discount` **absente** quand la remise ne s'applique pas (règles 3 :
B13, B17a, B17b, et B10 sans ligne). Montants en chaînes, jamais en nombres.

### Frontend

- `lib/money.ts` : `calcTotals(lines, discountType, discountValue): DocumentTotals` (signature et forme inchangées)
  applique la règle en centimes ; `VatBreakdown = { base: number; vat: number; discount?: number }` : `base` et `vat`
  après remise, `discount` = R_t, présent seulement si la remise s'applique (les tests existants sans remise restent
  justes). `calcProgressTotals(lines, discountType: GlobalDiscountType = 'none', discountValue = '')`.
- `lib/validation.ts` : `globalDiscountError(type: GlobalDiscountType, value: string, linesHT: number): string | null`
  (`linesHT` = HT des lignes avant remise, signé ; mêmes messages et même ordre que le serveur ; vide accepté,
  lu comme 0 ; saisie illisible, en pourcentage comme en montant : « La remise globale doit être un nombre. »,
  contrôlé en premier ; le serveur ne la voit jamais, Pydantic refusant un `Decimal` illisible).
  `documentErrors(input)` reçoit `linesHT?: number` (absent = 0, donc toute remise en montant non nulle refusée).
- `QuoteOverlay.tsx`, `InvoiceOverlay.tsx` : totaux calculés une fois, `linesHT = subtotalHT + discountAmount` passé à
  `documentErrors`. `Totals.tsx` : inchangé (il affiche déjà B, remise, TVA par taux sur sa base).
- `lib/executions.ts` : `executionTotals(form: ExecutionForm | null, detail: ExecutionDetail | undefined, readOnly:
  boolean): { totals: DocumentTotals; discount: { type: GlobalDiscountType; value: string } }` : situation =
  `calcProgressTotals` avec la remise du document ; lecture seule = HT, TVA, TTC enregistrés, et `discountAmount`
  et `vatByRate` recalculés par `calcTotals` depuis les lignes et la remise enregistrées (règle 7 : la ventilation
  après remise n'est pas en base ; plus de `vatByRate: {}` comme aujourd'hui) ; sinon `calcTotals` avec la remise du
  document ; création = `none`. Le Suivi n'affiche pas la ventilation (`showVatBreakdown` reste faux, comme
  aujourd'hui) : il affiche B, la remise, le HT, la TVA et le TTC. `ExecutionOverlay.tsx` l'utilise et passe
  `discount` à `DocumentSummarySection`.

## Tâches

Ordre : la preuve, l'écran (le job `frontend` redevient vert), le calcul backend, les documents d'exécution, le PDF
(le job `backend` redevient vert), le Suivi. Chaque tâche est poussée seule, contrôles attendus jusqu'au bout
(`gh run watch`) avant la suivante. Rien n'est déployé par ce sujet (CA9.1).

### T1 - Écrire les tests rouges de la remise globale
- Périmètre (seuls fichiers du commit, aucun fichier de `app/`, `src/` hors tests, ni `conftest.py`) :
  - `frontend/src/lib/globalDiscount.cases.json` (nouveau, contrat ci-dessus) ;
  - `frontend/src/lib/money.test.ts` : `test_remise_globale_fixe_ne_reduit_que_le_ht` remplacé par
    `test_remise_globale_fixe_reduit_la_tva_cas_b2` (100.00 / 15.16 / 115.16 et ventilation) ; dans
    `test_totaux_plusieurs_taux_et_remises`, les valeurs à 12,5 % remplacées par B14 (166.65 / 17.88 / 184.53) ;
    nouveau `describe` « remise globale, cas partagés avec le backend (CA3.2) » (`it.each` sur les cas sans `error` :
    `subtotalHT`, `discountAmount`, `totalVAT`, `totalTTC`, `subtotalHT + discountAmount` = `gross_ht`, `vatByRate`
    par `toEqual` avec les valeurs passées par `toAmount`, somme des `vat` par taux = `totalVAT`) ; tests nommés
    `test_exemple_emmanuel_b0`, `test_croisement_ecran_b18`, `test_croisement_ecran_b14` (CA6.5, partie écran) ;
  - `frontend/src/lib/validation.test.ts` : `describe('globalDiscountError (Z2)')` réécrit par
    `const discountRule = globalDiscountError as (type: GlobalDiscountType, value: string, linesHT: number) => string | null`
    (la fonction actuelle a deux paramètres : la conversion compile avant et après T2, le rouge vient des assertions,
    pas de `tsc`) : cas à `error` du JSON avec `linesHT` = `calcTotals(lignes, 'none', '').subtotalHT` ; saisie
    illisible (« abc », « 1,2,3 ») en pourcentage et en montant : « La remise globale doit être un nombre. » ; acceptés :
    100 %, montant = |B| (facture et avoir), « 10,50 », « 10.500 », vide, type `none` ; `test_remise_globale_fixe_negative`
    de `documentErrors` attend le nouveau message ; la constante `FIXED` disparaît ;
  - `backend/tests/global_discount_support.py` (nouveau, non collecté) : lecture du JSON en `Decimal`, fixture
    `discount_org` (comme `org` de `test_progress_vat.py` : installation terminée, propriétaire, client, deux devis
    minimaux pour `source_quote_id`), aides HTTP (`auth_header` + `X-Organization-Id`), relecture en base, **oracle
    de la règle écrit dans le test** (aucun import de `app.services`) pour les ventilations recalculées de CA2.1 et
    CA4.4, format français des montants et des taux, `capture_pdf(monkeypatch)` (remplace `app.services.pdf._render_pdf`
    par une fonction qui rend le HTML avec `_jinja_env` et garde le contexte, et `_embed_facturx` par une fonction qui
    garde le XML), lecture des lignes du bloc des totaux (`lxml.html`) et des montants du XML (`lxml.etree`) ;
  - `backend/tests/test_global_discount_documents.py` (nouveau, `main_client` + `db`) : CA1.1 (devis, `parametrize`
    sur les cas à `expected` sans `credit_note_of`), CA1.2 (factures, idem), CA1.3, CA1.4, CA1.5, CA1.6 (devis et
    factures, `POST` et `PATCH` : R1, B12b, R2, B11, B12 ; code, `detail` exact, ligne et nombre de documents inchangés),
    CA2.1 (B1, B2, B18 -> B15, B16, B20), CA2.2 (`PATCH` sans lignes renvoyant la remise inchangée, puis `PATCH` de `notes`, D13), CA5.1, CA5.2 ;
  - `backend/tests/test_global_discount_executions.py` (nouveau) : CA1.6 des documents d'exécution (mêmes refus,
    `discount_type = "foo"`), CA4.1 (`order`, `delivery`, `work_report`), CA4.2 (situation autonome, lignes du cas
    « Plusieurs taux » du sujet A à 100 %, remise 10 % : 1732.35 / 214.46 / 1946.81, remise 192.48), CA4.3, CA4.4,
    CA4.5, message de la situation exact dans chaque test : création `POST /executions`, création
    `POST /executions/from-quote/{id}` (`exec_type = progress`) depuis un devis à remise fixe, duplication d'une
    situation insérée, `PATCH` ; 422, nombre de documents et dernier numéro SA inchangés ; facturation d'une
    situation `validated` insérée à remise fixe et à lignes de deux `source_quote_id` en `by_origin` : message de la
    situation (priorité), aucune facture, statut `validated` ; acceptation par appel direct du service
    `accept_quote(org_id, quote_id, db, exec_type="progress")` sur la session `db` (devis `sent` à remise fixe, lié
    à un contrat inséré avec un budget non nul) : `HTTPException` 422 et message, puis `await db.rollback()` (ce que
    fait `get_db`), puis relecture : statut `sent`, `accepted_at` nul, `contracts.total_budget` inchangé, aucun
    document d'exécution ; CA4.6 en trois tests : remise 10 % puis remise 20.00 € sur un document à lignes de deux
    `source_quote_id` en `by_origin` : 422, message « Une remise globale ne peut pas être répartie sur plusieurs
    factures. », aucune facture, document `validated` ; un seul `source_quote_id` : égal au mode `global` ; CA4.7
    (`POST /quotes/{id}/accept`) ;
  - `backend/tests/test_global_discount_pdf.py` (nouveau) : CA6.1 et CA6.2 (facture validée, avoir brouillon, devis,
    pour B0, B2, B14, B18 ; B6 et B7 : taux positifs à 0,00 ; B1 et B8 : totaux et BG-20 seulement ; ordre des
    éléments du schéma), CA6.3 (B13, B17a, B17b inchangés ; lignes de B9 sans remise : taux 20 à 0,00), CA6.5 (B18 et
    B14 : base, PDF et XML comparés entre eux et au JSON), un test de fumée sans double sur la facture B18
    (`GET /invoices/{id}/pdf` réel, XML extrait par `facturx.get_xml_from_pdf(..., check_xsd=False)`, texte par
    `fitz` ; montants cherchés sans tenir compte de la casse).
- Résultat attendu sur ce SHA, à lire test par test dans les journaux :
  - `frontend` rouge, sur des assertions : cas à remise et à ligne (B0 à B9, B14 à B16, B18 à B20 ; B3 et B9 par la
    ventilation), B11, B12, B12b, R1, R2, les deux remplacements, CA6.5 écran, saisie illisible. Verts : B10, B13, B17a, B17b. `tsc` et
    `build` verts.
  - `backend` rouge, sur des montants, des codes 422, des messages ou des valeurs PDF/XML : CA1.1 et CA1.2 (B0 à B8,
    B14, B18, B19), CA1.3, CA1.4, CA1.5, CA1.6, CA2.1, CA4.1 à CA4.7, CA5.1 (`amount_paid` 172.75 au lieu de 115.16),
    CA6.1, CA6.2, CA6.5, CA6.3 pour B9 sans remise, test de fumée. Verts : B9, B10, B13, B17 (CA1.1, CA1.2), CA2.2,
    CA5.2, CA6.3 (B13, B17), et toute la suite existante.
  - Un rouge pour une autre raison (import, fixture, colonne oubliée dans un `INSERT`, 302 vers `/setup`, rendu ou
    polices du runner) se corrige **dans T1** par un nouveau commit de tests seuls, avant T2 ; le SHA rouge de référence
    est le dernier de T1. Si le test de fumée échoue faute de rendu possible sur le runner, il est retiré dans ce
    commit et le PDF réel est déclaré non vérifié dans la note (D15) ; le PDF reste vérifié sur le HTML du vrai gabarit.
- Fait quand : exécution `Verification` terminée, deux jobs rouges avec exactement ces échecs ; numéro d'exécution,
  nombre d'échecs par job et liste dans la note de livraison (CA8.1). `usine.py verif` refusera ce SHA : attendu.
- Taille : environ 330 lignes comptées (le JSON ; le reste est sous `backend/tests/` ou en `*.test.ts`).
- Zone critique : non. Dépend de : -

### T2 - Appliquer la règle de remise à l'écran
- Périmètre : `frontend/src/lib/money.ts` (`calcTotals`, `VatBreakdown`, `calcProgressTotals`, commentaire d'en-tête
  « écart signalé » retiré), `frontend/src/lib/validation.ts` (`globalDiscountError`, `documentErrors`),
  `components/app/quotes/QuoteOverlay.tsx`, `components/app/invoices/InvoiceOverlay.tsx`.
- Fait quand : job `frontend` vert ; `git diff <SHA rouge> HEAD -- frontend/src/lib/*.test.ts frontend/src/lib/globalDiscount.cases.json`
  vide, cité. Couvre CA3.2, CA7.1, CA7.2 et la partie écran de CA6.5.
- Tests à écrire : aucun, la preuve est T1.
- Taille : environ 120 lignes.
- Zone critique : **oui** (`money.ts`) : dérogation `Derogation-usine: correction prouvee par les tests vitest de T1
  (<SHA rouge>, execution <n>), inchanges entre rouge et vert (CA8.2 de la spec remise-globale)`.
- Dépend de : T1 (rouge observé et noté).

### T3 - Déduire la remise des totaux des devis, factures et avoirs
- Périmètre : `backend/app/services/invoices.py` (constantes, `RateTotals`, `DocumentTotals`,
  `compute_document_totals`, `check_global_discount`, `create_invoice`, `update_invoice`, `create_credit_note`),
  `backend/app/services/quotes.py` (`create_quote`, `update_quote`, `duplicate_quote`).
- Fait quand : dans le job `backend`, verts : tout `test_global_discount_documents.py` ; restent rouges seulement les
  tests des documents d'exécution et du PDF ; suite existante verte. `git diff <SHA rouge> HEAD -- backend/tests/`
  vide. Note de livraison : chaque requête nouvelle filtre par `organization_id` ou par l'identifiant d'un document
  déjà lu avec ce filtre ; aucun montant écrit hors du brouillon en cours (CA5.3). Couvre CA1 (devis, factures),
  CA2, CA3.1, CA5.
- Taille : environ 250 lignes.
- Zone critique : **oui** : dérogation, même motif, avec le SHA rouge.
- Dépend de : T1.

### T4 - Déduire la remise des documents d'exécution et refuser les remises à répartir
- Périmètre : `backend/app/schemas/execution.py` (motif de `discount_type`), `backend/app/services/executions.py`
  (`_calc_document_totals`, `create_execution`, `update_execution`, `invoice_execution`).
- Fait quand : `test_global_discount_executions.py` vert, `test_progress_vat.py`, `test_progress_cumulative.py`,
  `test_executions.py` verts et inchangés (CA1.7) ; `git diff <SHA rouge> HEAD -- backend/tests/` vide. Couvre CA1.6
  (exécution), CA4.
- Taille : environ 120 lignes.
- Zone critique : **oui** : dérogation, même motif.
- Dépend de : T3 (`compute_document_totals`, `create_invoice` à la règle).

### T5 - Imprimer et déclarer la remise dans le PDF et le Factur-X
- Périmètre : `backend/app/services/pdf.py` (`_compute_vat_breakdown`, `_build_common_context`,
  `_build_document_xml`, `generate_invoice_pdf`, `generate_quote_pdf`), `backend/templates/pdf/base.html` (bloc des
  totaux seulement). Points d'entrée figés par T1 conservés.
- Fait quand : job `backend` entièrement vert, job `frontend` vert : c'est le SHA vert de CA8.2 si T6 ne change rien
  au backend ; `git diff <SHA rouge> HEAD` sur les fichiers de T1 vide. Couvre CA6.1, CA6.2, CA6.3, CA6.5. CA6.4 dit
  non vérifié dans la note.
- Taille : environ 160 lignes.
- Zone critique : **oui** (`pdf.py`) : dérogation, même motif.
- Dépend de : T3.

### T6 - Afficher la remise et les totaux d'un document d'exécution dans le Suivi
- Périmètre : `frontend/src/lib/executions.ts` (`executionTotals`), `frontend/src/lib/executions.test.ts` (nouveaux
  tests seulement), `components/app/executions/ExecutionOverlay.tsx`.
- Tests à écrire (vitest, `executions.test.ts`) : brouillon `order` remisé de B1 : totaux de la règle et `discount`
  du document ; lecture seule : HT, TVA, TTC enregistrés, remise recalculée, B = HT + remise ; situation remisée de
  10 % : `calcProgressTotals` avec remise égal au cas CA4.2 (1732.35 / 214.46 / 1946.81) ; création : `none`.
- Fait quand : deux jobs verts ; `pages/kit/preview.test.ts` inchangé et vert ; `git diff <SHA rouge> HEAD` sur les
  fichiers de T1 vide (CA8.2) ; `python3 ~/.claude/usine/usine.py verif` acceptée sur ce SHA (CA9.1). Couvre CA7.3,
  CA7.4.
- Taille : environ 50 lignes.
- Zone critique : non.
- Dépend de : T2 (`calcProgressTotals` avec remise), T4 (totaux enregistrés à la règle).

Clôture (analyste, hors tâches) : specs de référence de la liste de la spec, fiche (sections 6 et 7), tableau.
Y ajouter, dans `.claude/rules/testing.md`, la convention nouvelle : un fichier de valeurs attendues sous
`frontend/src/lib/*.cases.json`, lu par vitest (`?raw`) et par pytest. Aucun document d'architecture du dépôt ne
décrit la structure touchée.

## Décisions du propriétaire

Aucune ne bloque. La règle de calcul est tranchée (Q1) ; aucune migration, aucune donnée existante modifiée, aucune
dépendance nouvelle (`lxml`, `PyMuPDF`, `factur-x` sont déjà dans `requirements.txt`). Q3, Q4, Q5 restent au tableau
avec leurs réponses par défaut. Les quatre dérogations de T2 à T5 lui seront remontées (même motif qu'aux sujets A,
C, D, E).

## Décisions prises pour Emmanuel

- Calcul et contrôle backend dans `invoices.py` (zone critique existante) plutôt qu'un nouveau module hors barrière.
- Recalcul des totaux seulement à l'écriture d'un brouillon dont les lignes ou la remise changent.
- Contrôles dans l'ordre : négative, 2 décimales, pourcentage, montant ; « 10.500 » accepté (2 décimales
  significatives) ; type `none` : valeur ignorée, aucun contrôle.
- Saisie illisible de la remise à l'écran (« abc ») : message propre, « La remise globale doit être un nombre. »,
  plutôt que celui d'aujourd'hui (« ne peut pas être négative » pour un montant, qui serait faux). Texte nouveau, à
  ajouter par l'analyste à la règle 2 et à la spec 03 à la clôture ; côté serveur, le refus reste celui de Pydantic.
- Avoir : opposé des totaux enregistrés de la facture, remise recopiée.
- `invoice_execution` contrôle la situation à remise fixe avant le `by_origin` (message de la situation prioritaire,
  règle 6).
- PDF : libellé de TVA « TVA 20 % sur 66,67 € » pour un document remisé ; libellé d'aujourd'hui (« TVA 20.00% »)
  gardé sans remise pour ne changer aucun PDF sans remise.
- Écran : `DocumentTotals` inchangé, `discount` du taux présent seulement quand la remise s'applique ; borne du
  montant passée par `linesHT` (absent = 0, donc refus plutôt que trou).
- Tests T1 : la conversion de `globalDiscountError` vers sa signature future plutôt qu'un échec de `tsc` ; le PDF
  vérifié sur le HTML du vrai gabarit, plus un test de fumée sur le PDF réel.
- Ordre : l'écran avant le backend (le job `frontend` redevient vert dès T2).
- T6 écrit ses tests dans `executions.test.ts`, que T1 ne touche pas (CA8.2).

## Écarts avec la spec

Aucun. Les cinq écarts de la première version du plan sont absorbés par la spec (D13 à D17, CA2.2, CA4.5, CA4.6,
CA6.1, CA8.2). Reste un texte nouveau à y ajouter à la clôture : le message de saisie illisible (décisions ci-dessus).

## Risques

- **Risque principal : les tests rouges dépendent de noms internes de `pdf.py`** (`_render_pdf`, `_embed_facturx`,
  `_jinja_env`) et des classes du gabarit. T5 doit les garder ; sinon un test reste rouge ou, pire, ne capture plus
  rien. Parade : les tests échouent explicitement si rien n'est capturé ; le relecteur de T5 vérifie les appels.
- **Rouge de T1 pour une mauvaise raison** (rendu WeasyPrint ou polices du runner, lecture de config d'une
  organisation minimale par le PDF, validation de facture) : visible dans le journal, corrigé par un commit de tests
  seuls avant T2. WeasyPrint s'importe déjà sur le runner (l'application de `main_client` importe `pdf.py`), le rendu
  n'y a jamais été essayé.
- **SHA intermédiaires rouges** : `backend` reste rouge de T1 à T5, `frontend` de T1 à T2 ; `verif` refuse ces SHA,
  rien n'est déployé avant T6.
- **`create_invoice` valide puis committe** : dans `invoice_execution`, les refus doivent précéder toute création
  (sinon une première facture `by_origin` resterait enregistrée) ; testé par CA4.5 et CA4.6 (aucune facture).
- **Documents d'exécution sans remise** : leurs totaux doivent rester les sommes exactes d'aujourd'hui ;
  `test_progress_vat.py`, `test_progress_cumulative.py`, `test_executions.py` inchangés le diront.
- **Montant envoyé en flottant par l'écran** (`parseFloat(form.discountValue)` dans les charges utiles) : Pydantic le
  relit par sa représentation la plus courte ; une saisie à 3 décimales est arrêtée par l'écran avant. Non changé.
- **Avant déploiement** (hors sujet) : relecture en lecture seule de la spec (« Documents déjà enregistrés ») ; une
  facture validée remisée enregistrée avant la correction aurait un PDF dont la ventilation contredit ses totaux.
