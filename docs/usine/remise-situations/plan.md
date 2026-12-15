# Plan - Remise en montant sur un chantier facturé par situations

Spec : `docs/usine/remise-situations/spec.md` (statut prête, `a03ee58`) et `sources.md`. Code lu sur `beta` à
`a03ee58` : `services/executions.py` (entier), `schemas/execution.py`, `models/execution.py`, `services/invoices.py`
(constantes, `compute_document_totals`, `_split_discount`, `_calc_invoice_line`, création d'avoir),
`schemas/invoices.py`, `services/quotes.py` (`accept_quote`) ; `frontend/src/lib/executions.ts`, `money.ts`
(situations, `discountByRate`), `validation.ts` (règles de situation), `documentLines.ts` (`editorLineToPayload`),
`components/blocks/ProgressLineEditor.tsx`, `components/app/executions/ExecutionOverlay.tsx` ;
`tests/test_global_discount_executions.py` (liste), `tests/test_migration_0032.py` (en-tête),
`.github/workflows/verification.yml`, `frontend/tsconfig.json`, `.claude/usine/config.json` ;
`docs/usine/remise-globale/plan.md` (précédent).

## Approche retenue

La ligne Remise est une ligne d'exécution ordinaire de la situation : `source_quote_id` = devis Q,
`total_contract` = -R_t, taux t, et un `source_line_id` **synthétique et stable** calculé par le serveur,
`uuid5(namespace fixe, "<Q>:<t à 2 décimales>")`. Ainsi le cumul existant (`_previous_by_line`, groupé par
`source_line_id`), le contrôle de doublon, `_assert_previous_unchanged`, la duplication et le regroupement
`by_origin` (par `source_quote_id`) fonctionnent tels quels, sans migration. Une seule étape nouvelle,
dans `create_execution` et `update_execution` (donc `from-quote`, `from-contract`, `accept_quote`, duplication) :
compléter les lignes envoyées avec les lignes Remise attendues du marché, avant les contrôles existants et avant
tout numéro. La facture issue transforme une ligne Remise en quantité -1. Côté écran : un drapeau `is_discount`
par ligne, un défaut calculé en `lib/`, le bloc existant rend la ligne en lecture sauf son pourcentage.

## Approches écartées

| Approche | Ce qu'elle change | Ce qu'elle coûte / rend difficile | Verdict |
|---|---|---|---|
| B. Colonne marqueur, migration `0033` (`execution_lines.is_discount` facultative, NULL partout) | Marque lisible en SQL | Il faut quand même une clé de cumul par (devis, taux) : `_previous_by_line` et `_assert_previous_unchanged` réécrits (zone critique) pour grouper autrement que par `source_line_id` ; migration et tests montée/descente/remontée ; `test_migration_0032.py` à adapter (tête supposée en `0032`) ; déploiement conditionné à une 2e migration autorisée par Emmanuel. Plus de code et plus de risque pour la même règle | Écartée (CA6.3 : « s'il faut » ; il ne faut pas) |
| C. Ligne Remise repérée par `source_line_id` NULL + `source_quote_id` non NULL | Pas de clé synthétique | Même réécriture du cumul que B ; ambigu avec une ligne saisie via l'API qui porterait un devis sans ligne source | Écartée |
| D. Remise de document par situation (BG-20) ou conversion en pourcentage | Réutilise la remise globale | Répartie au prorata des bases de chaque facture, pas selon l'avancement choisi par taux (`sources.md` § 2) ; contraire au choix d'Emmanuel (ligne à quantité négative) | Écartée |
| E. Nouveau module `services/progress_discount.py` | Fichier dédié, `executions.py` (1 353 lignes) ne grossit pas | Hors de la liste des zones critiques : le calcul échapperait à la barrière « commit avec test » (même motif qu'au sujet `remise-globale`, approche B) | Écartée ; code dans `executions.py`, regroupé sous un intertitre |

Coût assumé de A : la nature « Remise » d'une ligne se lit par une fonction (`_discount_line_key`), pas par une
colonne. Il est documenté à un seul endroit (docstring + spec 18 à la clôture) et `is_discount` est exposé par l'API.

## Contrats

### Backend - `schemas/execution.py`
```python
class ExecutionLineIn(BaseModel):
    ...                      # inchangé
    is_discount: bool = False  # ligne Remise du marché, renvoyée telle quelle par le client

class ExecutionLineOut(BaseModel):
    ...                      # inchangé
    is_discount: bool = False  # dérivé à la lecture (pas de colonne)
```

### Backend - `schemas/invoices.py`
`InvoiceLineIn.quantity: Decimal` sans `gt=0`, avec un `field_validator` qui refuse 0 (422, message
« La quantité ne peut pas être nulle. », voir écart E4). Toute quantité non nulle, négative comprise.

### Backend - `services/executions.py` (zone critique), section « Remise du marché (situations) »
```python
DISCOUNT_LINE_NAMESPACE = uuid.UUID("<constante fixée par le développeur, jamais modifiée>")

def _discount_line_key(quote_id: str, vat_rate: Decimal) -> str:
    """source_line_id d'une ligne Remise : uuid5(namespace, f"{quote_id}:{rate:.2f}")."""

@dataclass(frozen=True)
class MarketDiscount:
    quote_id: str
    vat_rate: Decimal
    amount: Decimal      # R_t > 0, règle 1 (compute_document_totals du devis, rates[].discount)
    label: str           # « Remise », « Remise TVA 20 % », « Remise DV-2026-0004 TVA 5,5 % »
    key: str             # _discount_line_key(quote_id, vat_rate)

async def _market_discounts(org_id, contract_id, quote_id, db) -> list[MarketDiscount]:
    """Devis du marché à remise fixed non nulle (contrat : BPU + avenants acceptés, ordre q.created_at ;
    sinon le devis source), filtrés par q.organization_id ; R_t nuls omis ; ordre : devis, puis taux décroissant."""

def _with_discount_lines(lines: list[ExecutionLineIn], discounts: list[MarketDiscount],
                         previous: dict[str, tuple[Decimal, Decimal]]) -> list[ExecutionLineIn]:
    """Lignes complétées : chaque ligne is_discount est reconnue par son source_line_id (clé), sinon 422
    « Ligne n : cette remise ne correspond à aucune remise du marché. » (n = rang envoyé + 1) ; libellé,
    total_contract = -R_t, taux, remise de ligne 0, prix 0, source_quote_id imposés par le serveur ;
    current_pct None -> défaut D (règle 3) ; Remise absente ajoutée à la fin avec D."""

def _check_discount_lines(line_dicts: list[dict], discounts: list[MarketDiscount], sent: set[str]) -> None:
    """Après _line_dicts : C5 (marché de Q terminé et % saisi < 100) et C9 (somme des à facturer des lignes
    de Q, Remise comprise, < 0 alors que le marché n'est pas terminé) ; messages exacts de la règle 5."""
```
- Ordre dans `create_execution` / `update_execution` (situation avec contrat ou devis seulement) :
  `previous` -> `_market_discounts` -> `_with_discount_lines` -> `_line_dicts` (refus > 100 et < précédent
  existants, inchangés) -> `_check_discount_lines` -> totaux -> numéro -> écritures. Rang `n` des messages = liste
  envoyée ; à l'enregistrement, les lignes Remise sont placées après toutes les autres (positions suivant la plus
  grande position des autres lignes).
- « Marché de Q terminé » = Q a au moins une ligne dans la situation et toutes sont à 100 (écart E3).
- `get_execution` : `is_discount` = `source_quote_id` non nul et `source_line_id == _discount_line_key(source_quote_id, vat_rate)`.
- `create_from_quote` : remise du devis `fixed` -> document à `none` (les lignes Remise la portent) ; `percent`
  recopiée comme aujourd'hui. `create_from_contract` : inchangé (l'ajout se fait dans `create_execution`).
- `duplicate_execution` : recopie `is_discount`.
- `invoice_execution` : ligne `is_discount` à facturer nulle -> aucune ligne ; sinon quantité -1, prix
  `-line_invoice_amount` (positif), même taux, remise de ligne 0, libellé « <libellé> (x% -> y%) ». La conversion
  `qty if qty > 0 else 1` ne s'applique plus qu'aux lignes ordinaires.
- `_refuse_fixed_on_progress`, `_previous_by_line`, `_assert_previous_unchanged`, `_calc_progress_line`,
  `services/pdf.py`, `services/quotes.py`, `services/contracts.py` : **inchangés**.

### Frontend
- `lib/executions.ts` : `ExecutionLine.is_discount?: boolean` ; `ProgressFormLine` gagne `is_discount: boolean` et
  `pct_edited: boolean` ; `executionToForm` pose `pct_edited = is_discount && current_pct != défaut` ;
  `withDiscountDefaults(previous: ProgressFormLine[], next: ProgressFormLine[]): ProgressFormLine[]` (une Remise
  dont le % change entre `previous` et `next` devient `pct_edited` ; les autres Remises prennent le défaut) ;
  `buildExecutionPayload` envoie `is_discount` et `current_pct: null` pour une Remise non saisie.
- `lib/money.ts` (zone critique) : `progressDiscountDefault(remise: ProgressLineInputWithSource, lines): string`,
  règle 3 en arithmétique exacte (centimes / bigint, comme `calcProgressLine`), G arrondi à 2 décimales.
- `lib/validation.ts` : `progressLineErrors` prend les lignes complètes (`source_quote_id`, `is_discount`,
  `total_contract`, `previously_invoiced`) et ajoute les erreurs C5 et C9 sur la ligne Remise (textes : écart E2).
- `blocks/ProgressLineEditor.tsx` : une ligne `is_discount` affiche désignation, total contrat (`Money`) et TVA
  (`formatRate`) en texte, avec les classes déjà utilisées par la cellule « % précédent » ; pas de bouton de
  suppression ; seul le % cumulé reste un champ.
- `components/app/executions/ExecutionOverlay.tsx` : `onChange` passe par `withDiscountDefaults`.

### Valeurs partagées
`frontend/src/lib/progressDiscount.cases.json` (montants en chaînes) : E1, E2, C1 à C12 (pourcentages envoyés,
défaut attendu, lignes, totaux, ventilation par taux, messages). Lu par pytest
(`Path(__file__).resolve().parents[2] / "frontend/src/lib/progressDiscount.cases.json"`) et par vitest (`?raw`).

Aucune migration, aucune dépendance nouvelle, aucune donnée existante modifiée, `.github/workflows/` intact.

## Tâches

### T0 - Écrire les tests : garde CA0 et commit rouge (tests seuls)
- Périmètre (forme le commit rouge ; **aucun commit suivant ne modifie ces fichiers**) :
  - `backend/tests/test_facturx_vat_rounding.py` (nouveau) : CA0.1 seul (facture 2 x 1 x 10,03 à 20 %, validée,
    XML extrait du PDF réel, `assert_valid`). Fichier à part pour lire son résultat isolément.
  - `backend/tests/progress_discount_support.py` (nouveau, non collecté) : marché, contrat, parcours de situations
    par l'API, lecture des lignes et totaux.
  - `backend/tests/test_progress_discount.py` (nouveau) : CA1.1 a à c, CA2.1 à CA2.4, CA3.1 à CA3.6, CA6.1,
    CA6.2 (situation créée par l'API, validée, puis montant d'une ligne Remise faussé par `UPDATE`), CA7.2.
  - `backend/tests/test_progress_discount_facturx.py` (nouveau) : CA5.1 à CA5.5.
  - `backend/tests/test_global_discount_executions.py` : réécriture des deux seuls tests de CA1.2.
  - `frontend/src/lib/progressDiscount.cases.json` (nouveau).
  - `frontend/src/lib/money.test.ts` (CA4.1, CA4.2), `validation.test.ts` (CA4.3 messages),
    `executions.test.ts` (payload, `withDiscountDefaults`, `executionToForm`), `documentLines.test.ts` (quantité -1).
- Fait quand : poussé, exécution `Verification` terminée et lue test par test :
  - **Garde CA0** : `test_facturx_vat_rounding.py` vert -> on continue. Rouge sur BR-CO-17 ou BR-S-09 -> **arrêt**,
    aucune tâche suivante, retour à l'analyste et question 1 à Emmanuel (CA0.2). Après sa décision, les valeurs
    attendues changent par un nouveau commit de tests seuls, qui devient le SHA rouge de référence.
  - `backend` rouge sur des montants, des codes ou des messages : CA1.1, CA2, CA3 (sauf C12), CA5.2, CA6.1 ;
    verts possibles : CA0, C12, CA7.1, CA5.5 s'il est vert par hasard (voir E1).
  - `frontend` : `tsc` et `build` rouges (exports `progressDiscountDefault`, `withDiscountDefaults`, champs
    `is_discount` / `pct_edited` absents), vitest rouge sur CA4.2, CA4.3 ; CA4.1 probablement vert (E1).
  - Un rouge pour une autre cause (import, fixture, `INSERT`) se corrige ici par un nouveau commit de tests seuls ;
    le SHA rouge de référence est le dernier de T0. Note : SHA, numéro d'exécution, échecs par job, liste (CA1.3).
- Taille comptée : le JSON seul, environ 250 lignes.
- Zone critique : non. Dépend de : - (écarts E2 et E3 tranchés par l'analyste avant d'écrire les tests).
- Retour arrière : `git revert` du commit (tests seuls).

### T1 - Ajouter les lignes Remise aux situations (backend)
- Périmètre : `backend/app/schemas/execution.py` (`is_discount` In et Out), `backend/app/services/executions.py`
  (section « Remise du marché », `create_execution`, `update_execution`, `get_execution`, `create_from_quote`,
  `duplicate_execution`).
- Fait quand : verts dans le job `backend` : CA1.1 a et b, CA2.x jusqu'à la situation (lignes, totaux des
  situations), CA3.1 (refus, défauts), CA3.2, CA3.3, CA3.4, CA3.6, CA6.1, CA6.2 hors facturation, CA1.2 ; restent
  rouges seulement les tests qui facturent une ligne Remise ; `test_progress_vat.py`, `test_progress_cumulative.py`,
  `test_executions.py`, `test_global_discount_*.py` verts. `git diff <SHA rouge> HEAD` sur les fichiers de T0 vide.
  Note : `_market_discounts` filtre par `organization_id` ; aucun numéro consommé sur refus (lu dans le code et C3,
  C4, C5, C9, C11).
- Taille : environ 250 lignes.
- Zone critique : **oui** (`executions.py`) : `Derogation-usine: correction prouvee par les tests de T0 (<SHA rouge>,
  execution <n>), inchanges entre rouge et vert (CA1.3 de la spec remise-situations)`.
- Dépend de : T0 (rouge observé, CA0 vert). Retour arrière : `git revert` ; aucune donnée écrite hors brouillons.

### T2 - Facturer la ligne Remise à quantité -1
- Périmètre : `backend/app/schemas/invoices.py` (`InvoiceLineIn.quantity` non nulle), `backend/app/services/executions.py`
  (`invoice_execution` seulement).
- Fait quand : job `backend` entièrement vert (premier vert backend) : CA1.1 c, CA2.1 à CA2.4, CA3.5, CA5.1 à CA5.5,
  CA6.1, CA7.1, CA7.2 ; `services/pdf.py` non modifié. Si CA5.5 (C10, total négatif) est refusé par le validateur :
  arrêt et retour à l'analyste (question 2), sans contourner. `git diff <SHA rouge> HEAD` sur les fichiers de T0 vide.
- Taille : environ 40 lignes.
- Zone critique : **oui** : dérogation, même motif.
- Dépend de : T1. Retour arrière : `git revert` (la quantité redevient strictement positive).

### T3 - Calculer le défaut et les refus de la Remise à l'écran (logique pure)
- Périmètre : `frontend/src/lib/money.ts` (`progressDiscountDefault`), `frontend/src/lib/executions.ts` (types,
  `executionToForm`, `withDiscountDefaults`, `buildExecutionPayload`), `frontend/src/lib/validation.ts`
  (`progressLineErrors`).
- Fait quand : job `frontend` : `tsc`, vitest et build verts (CA4.1, CA4.2, CA4.3, CA4.5) ; `git diff <SHA rouge> HEAD`
  sur les fichiers de T0 vide ; `ExecutionOverlay.tsx` compile avec la nouvelle signature de `progressLineErrors`
  (ajustement d'appel seulement si `tsc` l'exige, sinon en T4).
- Taille : environ 120 lignes.
- Zone critique : **oui** (`money.ts`) : dérogation, même motif.
- Dépend de : T0. Indépendante de T1 et T2 (peut passer avant ou après). Retour arrière : `git revert`.

### T4 - Afficher les lignes Remise dans l'overlay d'une situation
- Périmètre : `frontend/src/components/blocks/ProgressLineEditor.tsx`,
  `frontend/src/components/app/executions/ExecutionOverlay.tsx`.
- Fait quand : deux jobs verts ; aucune classe de couleur ni valeur en dur ajoutée (relu sur le diff), pas de nouveau
  style ; `pages/kit/preview.test.ts` inchangé et vert (CA4.4) ; `python3 ~/.claude/usine/usine.py verif` réussie
  sur ce SHA (CA8.1) ; note avec les deux numéros d'exécution (rouge, vert) et `git diff <SHA rouge> <SHA final>`
  des fichiers de T0 vide (CA1.3). Écran connecté : non vu (dit tel quel).
- Tests à écrire : aucun (pas de test de bloc dans le dépôt ; la logique est couverte par T0).
- Taille : environ 50 lignes.
- Zone critique : non. Dépend de : T3, et T1 pour un affichage réel. Retour arrière : `git revert`.

Clôture (analyste, hors tâches) : specs 01, 06, 15, 18 (dont la clé synthétique des lignes Remise), 19b, tableau,
fiche ; 02 inchangée (pas de colonne). Aucun document d'architecture du dépôt ne décrit la structure touchée.

## Écarts avec la spec (à faire trancher par l'analyste)

- **E1. Rouges attendus de CA1.3.** `calcProgressLine` et `calcProgressTotals` traitent déjà un `total_contract`
  négatif (constat 11) : CA4.1 sera probablement **vert** avant correction. À l'inverse, le job `frontend` du commit
  rouge aura `tsc` et `build` rouges (les tests importent des fonctions et champs qui n'existent pas encore ; `tsc`
  inclut les tests). « CA6.1 et CA6.3 côté vitest » : CA6.3 n'a pas de partie vitest. À reformuler.
- **E2. Textes des refus C5 et C9 sous le champ.** CA4.3 demande que l'écran les affiche, mais la spec ne fixe que
  les textes du serveur ; les messages d'écran existants (C3, C4) sont formulés autrement
  (« Ne peut pas dépasser 100 % »). Proposition : « Doit être à 100 % : toutes les lignes du marché sont à 100 % » et
  « Dépasse les travaux de cette situation ; baissez le pourcentage ». **Bloque T0** (les tests les contiennent).
- **E3. Devis du marché sans ligne dans la situation.** « Toutes les lignes de Q dans S sont à 100 % » est vrai
  à vide : un avenant à remise dont aucune ligne n'est dans la situation forcerait sa Remise à 100 % et la
  déduirait entièrement. Proposition : « terminé » exige au moins une ligne de Q dans S ; sinon D = P, C5 non
  appliqué. **Bloque T0.**
- **E4. Message de la quantité nulle.** Retirer `gt=0` change le texte du 422 de Pydantic (CA7.2 dit « comme
  aujourd'hui »). Proposition : même code 422, message « La quantité ne peut pas être nulle. ».
- **E5. Reconnaissance d'une ligne Remise envoyée.** Le plan la reconnaît par `is_discount` et son `source_line_id`
  (clé rendue par le serveur), jamais par le taux envoyé (cohérent avec CA3.2). C11 « Remise d'un taux sans remise »
  se teste donc avec une clé inconnue, pas avec un taux changé. Une ligne non marquée qui porterait la clé d'une
  Remise tombe sur le refus existant « cette ligne du marché figure déjà dans la situation ». À écrire dans la règle 2.
- **E6. Place de la ligne Remise.** « Après les lignes du marché » : le plan la place après **toutes** les autres
  lignes (y compris celles ajoutées à la main), quel que soit l'ordre envoyé ; le rang `n` des messages reste celui
  de la liste envoyée. À confirmer dans la règle 2.

## Décisions du propriétaire

Aucune ne bloque ce plan : pas de migration, pas de dépendance, pas de donnée modifiée, pas de contrat public
au-delà de ceux de la spec. À lui remonter :
- les trois dérogations de barrière prévues (T1, T2, T3 : zone critique sans test dans le même commit, preuve =
  SHA rouge de T0, comme aux sujets `remise-globale`, `statuts-derives`, `source-facture`, `facturx-tva-zero`) ;
- les questions 1 à 3 de la spec, inchangées ; la question 1 devient bloquante si la garde CA0 est rouge, la
  question 2 si CA5.5 est refusé par le validateur.

## Risques

- **Principal : le validateur.** CA0 (écart d'un centime BR-CO-17) ou CA5.5 (facture à total négatif) refusés
  arrêtent le sujet. On le saura à l'exécution de T0 pour CA0, de T2 pour CA5.5 ; aucun montant n'est changé sans
  décision d'Emmanuel.
- **Défaut D différent entre écran et serveur** (arrondi de G) : l'écran envoie `null` pour une Remise non saisie,
  le serveur reste seul juge ; l'écart ne ferait qu'afficher un autre pourcentage avant enregistrement. Couvert par
  CA4.2 sur les cas partagés.
- **Clé synthétique** : changer le namespace ou le format du taux casserait le cumul des situations déjà validées.
  Constante écrite une fois, commentée « jamais modifiée » ; CA3.3 et CA6.1 la protègent.
- **`InvoiceLineIn.quantity` négative pour toutes les factures** : une saisie manuelle négative devient possible
  (voulue, D8). Le contrôle d'éditeur de facture ne bloque pas -1 (`editorLineToPayload` le garde) ; l'affichage du
  champ quantité négatif à l'écran n'est pas vérifié.
- **Situations existantes sans lignes Remise** : le prochain brouillon d'un marché déjà avancé recevrait sa Remise
  avec P = 0. Aucune situation sur le serveur de test (constat 12) ; aucune action.
- `executions.py` grossit d'environ 250 lignes (1 600) : section à part, à découper dans un sujet dédié si besoin.
