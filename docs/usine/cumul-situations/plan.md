# Plan - Cumul des situations d'avancement

Spec : `docs/usine/cumul-situations/spec.md` (commit `c719888`, statut prête). Code lu sur `beta` à `c719888` :
`services/executions.py` (entier), `schemas/execution.py` (entier), `api/routes/executions.py` (appels),
`services/contracts.py` (`update_contract_totals`), `services/quotes.py` (`accept_quote`, `invoice_quote`),
`services/invoices.py` (`validate_invoice`, sans le modifier), migration `0030` (contraintes), `tests/conftest.py`
(fixtures), `tests/test_progress_vat.py` (entier), `tests/test_executions.py` (imports et classes) ;
`frontend/src/lib/executions.ts`, `lib/executions.test.ts`, `lib/validation.ts`, `lib/money.ts` (situations),
`components/blocks/ProgressLineEditor.tsx`, `components/blocks/LineEditor.tsx` (mécanisme `errors`, `DiscountCell`),
`components/app/executions/ExecutionOverlay.tsx`, `hooks/useExecutions.ts` (`useSaveExecution`),
`pages/kit/previewDocuments.ts` (situations des aperçus). Plan précédent suivi : `docs/usine/tva-situations/plan.md`.

## Approche retenue

Une seule requête SQL d'agrégat, `_previous_by_line`, donne pour chaque `source_line_id` de l'engagement
(contrat, sinon devis) le `MAX(current_pct)` et la `SUM(line_invoice_amount)` des situations validées ou facturées
de la même organisation, autres que S, éventuellement validées avant une date. Elle est appelée en un seul point,
le calcul des lignes de `create_execution` et `update_execution`, par où passent tous les chemins de création
(POST, from-quote, from-contract, duplicate) et le PATCH ; les mêmes chiffres servent au pré-remplissage
(from-contract, from-quote) et aux gardes 409 de la validation et de la facturation. `_calc_progress_line` est inchangé.
Front : une règle pure de plus dans `validation.ts`, l'erreur passée à `ProgressLineEditor` par le mécanisme `errors`
de `LineEditor`, l'overlay envoie les lignes d'un brouillon. Aucune migration, aucune dépendance.

## Approches écartées (calcul du précédent côté service)

| Approche | Ce qu'elle change | Pourquoi écartée |
|---|---|---|
| B. « Dernière situation » : pour chaque ligne, lire la situation validée la plus récente (`DISTINCT ON (source_line_id) ... ORDER BY validated_at DESC`) et prendre son `current_pct` comme % précédent et son `cumulative_amount` comme déjà facturé | Même nombre de requêtes | Contraire à P2 : une situation ancienne enregistrée fausse (constat 1) ou un montant de marché modifié se propagent ; le facturé total d'une ligne peut alors dépasser son cumul sans qu'aucun refus ne le voie (CA3.4, CA4.12 ne seraient plus démontrables). La somme a la même valeur dans une suite normale et protège en plus |
| C. Le précédent calculé par les appelants (`from-contract`, `from-quote`) et transmis à `create_execution` (champs ajoutés à `ExecutionLineIn` ou paramètre interne) | Garde les requêtes actuelles des deux fonctions | Deux sources de vérité ; `POST /executions`, `PATCH` et `duplicate` restent à 0 (CA2, CA3.3, CA4.7, CA4.9) ; un champ dans `ExecutionLineIn` laisserait le client forger son déjà facturé (contraire à P4) |
| D. Charger toutes les lignes des situations précédentes et agréger en Python | Même résultat | Plus de code et de lignes lues pour ce que `GROUP BY` fait en une requête `text()`, convention du dépôt |
| E. Vue, déclencheur ou contrainte `CHECK` en base | Le calcul vit dans PostgreSQL | Exige une migration (interdit : CA5.1, P6) |
| F. Recalculer automatiquement une situation validée dont le précédent a changé | Pas de 409 | Réécrit une situation figée (interdit : CA5.3) ; d'où des gardes qui refusent sans rien écrire |

Côté écran, écarté : étendre `documentErrors` (règles des documents de vente, lignes `EditorLine`) aux lignes
d'avancement. Une fonction dédiée à côté, même forme de retour (`Record<clé de ligne, message>`), reste plus lisible.

## Contrats

### `backend/app/services/executions.py`

```python
async def _previous_by_line(
    org_id: uuid.UUID,
    contract_id: str | None,
    quote_id: str | None,
    db: AsyncSession,
    *,
    exclude_id: str | None = None,
    validated_before: datetime | None = None,
) -> dict[str, tuple[Decimal, Decimal]] | None:
    """source_line_id -> (% précédent = MAX(current_pct), déjà facturé = SUM(line_invoice_amount))
    des situations précédentes de l'engagement. None si la situation est autonome (ni contrat ni devis)."""
```

Requête unique, `text()` et paramètres nommés, conditions assemblées en Python comme `list_executions` :

```sql
SELECT el.source_line_id::text, MAX(el.current_pct), SUM(el.line_invoice_amount)
FROM execution_lines el
JOIN execution_documents ed ON ed.id = el.execution_document_id
WHERE ed.organization_id = :org_id            -- isolation (CA4.11)
  AND ed.exec_type = 'progress'
  AND ed.status IN ('validated', 'invoiced')  -- brouillons exclus (P3)
  AND el.source_line_id IS NOT NULL
  AND <engagement>        -- contrat : ed.contract_id = :cid
                          -- sinon  : ed.contract_id IS NULL AND ed.source_quote_id = :qid
  [AND ed.id <> :exclude_id]
  [AND ed.validated_at < :validated_before]   -- garde de facturation ; une situation sans validated_at n'est pas comptée
GROUP BY el.source_line_id
```

```python
def _progress_line_dicts(
    lines: list[ExecutionLineIn],
    previous: dict[str, tuple[Decimal, Decimal]] | None,
) -> list[dict]:
    """Lignes d'une situation prêtes à insérer. Pure ; lève HTTPException(422) au premier refus."""
```

Pour chaque ligne `i` (n = i + 1), dans cet ordre :
1. `position` comme aujourd'hui (`line.position or i`).
2. `current_pct > 100` : 422 « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. »
3. Si `previous is not None` et `source_line_id` déjà vu dans la situation : 422 « Ligne n : cette ligne du marché figure déjà dans la situation. »
4. `previous_pct, previously_invoiced` = `previous[source_line_id]` si `previous is not None` et `source_line_id`
   présent dans la table, sinon `(0, 0)` ; les valeurs éventuellement envoyées par le client sont écrasées (P4).
5. `ld.update(_calc_progress_line(ld))` (fonction inchangée).
6. `current_pct < previous_pct` : 422 « Ligne n : le pourcentage cumulé (x %) ne peut pas être inférieur à celui des situations précédentes (y %). »
7. `line_invoice_amount` de signe contraire à `total_contract` (`line_invoice_amount * total_contract < 0`, ou
   `total_contract == 0` et `line_invoice_amount != 0`) : 422 « Ligne n : le montant cumulé (x €) est inférieur au déjà facturé (y €). »

Format de `x` et `y` : pourcentage sans zéros inutiles et virgule décimale (« 30 % », « 66,67 % ») ; montant à
2 décimales, espace des milliers et virgule (« 3 000,00 € »). Deux petites fonctions locales (`_fr_pct`,
`_fr_amount`) ; aucune n'existe dans le backend.

```python
async def _assert_previous_unchanged(
    org_id: uuid.UUID, doc: dict, db: AsyncSession, *, validated_before: datetime | None, message: str
) -> None:
    """409 `message` si une ligne de `doc` (résultat de get_execution) a un previous_pct ou un
    previously_invoiced enregistré différent de celui de _previous_by_line (0 attendu pour une ligne
    sans source_line_id ou une situation autonome). N'écrit rien."""
```

Modifications des fonctions existantes :

- `create_execution` : si `exec_type == "progress"`, `previous = await _previous_by_line(org_id, data.contract_id,
  data.source_quote_id, db)` puis `line_dicts = _progress_line_dicts(data.lines, previous)` ; la ligne
  `ld["previous_pct"] = 0` disparaît. Le calcul des lignes (et donc tout refus) passe **avant** `_next_number` :
  un refus n'écrit rien et ne prend pas de verrou de numérotation.
- Pour tous les types : une ligne dont `current_pct > 100` est refusée par le même 422 (sans le « bornage » Pydantic,
  la contrainte `check_current_pct` répondrait 500 pour une commande ou un BL qui en porterait un).
- `update_execution` : la requête de statut lit aussi `contract_id::text, source_quote_id::text` (filtre
  `organization_id` inchangé). Si `data.lines` est fourni, les lignes sont calculées et contrôlées **avant toute
  écriture** (en-tête compris), avec `exclude_id = exec_id`. 409 des brouillons inchangé. PATCH sans `lines` :
  inchangé (CA2.3).
- `validate_execution` : avant l'`UPDATE`, une lecture `SELECT exec_type, status FROM execution_documents WHERE id
  AND organization_id` ; si `progress` et `draft`, `doc = await get_execution(...)` puis
  `_assert_previous_unchanged(..., validated_before=None, message="Une situation précédente a été validée depuis le
  dernier enregistrement de celle-ci : enregistrez de nouveau ses lignes avant de la valider.")`. Introuvable ou autre
  statut : chemin actuel (409 « statut invalide »). Signature inchangée (appelée par `quotes.invoice_quote`).
- `invoice_execution` : pour une situation `validated`, après le 409 de statut et **avant** toute création de facture :
  `_assert_previous_unchanged(..., validated_before=doc["validated_at"], message="Le déjà facturé de cette situation
  ne correspond pas aux situations précédentes : elle ne peut pas être facturée.")`. Le reste est inchangé, dont
  `update_contract_totals` (CA1.5 découle de montants justes).
- `create_from_contract` et `create_from_quote` : leurs deux requêtes `prev_lines` (sans filtre d'organisation,
  triées par `situation_number`) sont remplacées par `_previous_by_line` (engagement : le contrat ; pour from-quote,
  `quote_data["contract_id"]` sinon `quote_id`). Pré-remplissage : `current_pct` = % précédent de la ligne (0 sinon).
  Le reste (contrôle du brouillon existant, `situation_number`, lignes d'avenant) est inchangé.
- `duplicate_execution` : pour une situation seulement (P8), `ExecutionLineIn` reçoit `source_line_id` et
  `source_quote_id` de la ligne d'origine. Autres types inchangés.

### `backend/app/schemas/execution.py`

`ExecutionLineIn.current_pct` : `Field(None, ge=0)` au lieu de `Field(None, ge=0, le=100)`. La borne haute passe au
service (message français avec numéro de ligne, CA3.2). La borne basse reste à Pydantic (CA3, « < 0 » inchangé).
Aucun champ ajouté. Sorties inchangées.

### Inchangés (cités dans les notes de livraison par `git diff` vide)

`services/invoices.py` (CA5.2), `services/quotes.py`, `services/contracts.py`, `backend/migrations/` (CA5.1),
`api/routes/executions.py`, `backend/tests/test_progress_vat.py` (CA4.10), `tests/test_executions.py`.

### Frontend

- `frontend/src/lib/validation.ts` :
  ```ts
  /** Pourcentage cumule d'une ligne de situation (vide ou illisible = 0, comme la charge utile). */
  export function progressPercentError(current: NumericInput, previous: NumericInput): string | null
  // > 100 : 'Ne peut pas dépasser 100 %' ; < précédent : `Ne peut pas être inférieur au % précédent (${formatRate(y)})`
  export function progressLineErrors(lines: readonly { key: string; current_pct: string; previous_pct: string }[]): Readonly<Record<string, string>>
  ```
  `formatRate` importé de `money.ts` (déjà dépendance du fichier pour un type). Bornes 100 et % précédent acceptées.
- `frontend/src/lib/executions.ts` : `canEditProgressLines` supprimé ; `buildExecutionPayload` envoie `lines` pour
  toute situation (création et brouillon existant), `current_pct: parseFloat(l.current_pct) || 0` sans bornage, jamais
  `previous_pct` ni `previously_invoiced`. Le commentaire sur l'effacement de l'historique disparaît.
- `frontend/src/components/blocks/ProgressLineEditor.tsx` : prop `errors?: Readonly<Record<string, string>>`
  (clé = `ProgressFormLine.key`), le champ « % cumulé » enveloppé dans `Field` (`hideLabel`, `error`) avec
  `aria-invalid`, exactement comme `DiscountCell` de `LineEditor`. Aucune classe nouvelle.
- `frontend/src/components/app/executions/ExecutionOverlay.tsx` : `linesReadOnly = readOnly` ; `Notice`
  « Pourcentages non modifiables ici » et import de `canEditProgressLines` retirés ; pour une situation éditable,
  `progressLineErrors(form.progressLines)` passé à `ProgressLineEditor` ; `blocked` vrai si une ligne a un message.
  409 et 422 du serveur : `httpError` actuel, rien à changer.

## Tâches

### T1 - Écrire les tests rouges du cumul des situations
- Périmètre : `backend/tests/test_progress_cumulative.py` (nouveau, **seul fichier du commit**). Ni `conftest.py`,
  ni `test_progress_vat.py`, ni aucun fichier de `app/`.
- Moyen : comme `test_progress_vat.py` : HTTP sur l'application réelle (`main_client`), `db` pour préparer et relire,
  `auth_header` + `X-Organization-Id`. Aucun import de `app.` : les tests ne dépendent d'aucune fonction interne et
  tournent identiques avant et après T2 (CA7.2). Fixture locale `market` : `platform_config` (`setup_completed`),
  utilisateur, organisation, adhésion `owner`, client, BPU `accepted` (`document_type = 'bpu'`) de trois lignes à
  quantité 1 (10 000,00 à 20 %, 3 333,33 à 10 %, 1 234,57 à 5,5 %), contrat `progress_billing` qui le porte. Helpers
  locaux : créer depuis le contrat, `PATCH` des lignes aux % donnés (corps relu par `GET`, sans `previous_pct` ni
  `previously_invoiced`), valider, facturer (`global`), valider la facture (`POST /invoices/{id}/validate`), relire
  lignes, totaux, factures, `contracts.total_invoiced`. Tableaux attendus de la spec en constantes (chaînes ->
  `Decimal`), jamais de flottant. Copier les quelques helpers utiles de `test_progress_vat.py` plutôt que l'importer
  ou le modifier (CA4.10 l'exige inchangé ; la mise en commun dans `conftest.py` va au tableau).
- Tests, un par critère (noms en français, l'identifiant du critère en commentaire) :
  CA1.1 (lignes de S1, S2, S3), CA1.2 (totaux et ventilation par taux, situation = facture), CA1.3 (somme des
  factures = 14 567,90, par ligne), CA1.4 (S2 et S3 avant `PATCH`), CA1.5 (`total_invoiced`), CA1.6 (facture de S1
  identique) ; CA2.1 à CA2.4 ; CA3.1 à CA3.5 (code, début du message jusqu'au premier nombre, base inchangée :
  lignes, totaux, nombre de documents) ; CA4.1 en deux tests (première situation ; seconde `from-quote` d'un devis
  sans contrat), CA4.2, CA4.3, CA4.4 (avenant `accepted`, `is_avenant`, même contrat), CA4.5 (L3), CA4.6, CA4.7,
  CA4.8, CA4.9, CA4.10 (deux situations autonomes), CA4.11 (seconde organisation et son client insérés, situation
  `validated` avec le même `contract_id` et les mêmes `source_line_id`), CA4.12 (situation insérée `validated`,
  `validated_at` postérieur à S1, précédents à 0 ; 409, aucune facture, base inchangée).
- Résultat attendu sur ce SHA (à vérifier dans le journal du job, test par test) :
  - rouges sur une assertion de montant ou de pourcentage : CA1.1 (S2 L1 à facturer 6 500,00 au lieu de 3 500,00),
    CA1.2, CA1.3, CA1.4, CA1.5, CA2.1, CA2.2, CA4.1 seconde situation, CA4.2 (situation suivante), CA4.4, CA4.5,
    CA4.6, CA4.8, CA4.9, CA4.11 ;
  - rouges sur le code HTTP attendu (200 au lieu de 422 ou 409) : CA3.1, CA3.3, CA3.4, CA3.5, CA4.7, CA4.12 ;
  - rouge sur le message : CA3.2 (422 Pydantic en anglais) ;
  - verts : CA1.6, CA2.3, CA2.4, CA4.1 première situation, CA4.3, CA4.10, et tout le reste de la suite.
  Un rouge pour une autre raison (colonne obligatoire oubliée dans un `INSERT`, 302 vers `/setup`, contrainte
  `CHECK`, validation de facture refusée faute de donnée d'organisation) se corrige **dans T1**, par un nouveau commit
  de tests seul, avant T2 : le SHA rouge de référence est le dernier de T1 (CA7.1).
- Fait quand : commit poussé seul ; exécution `Verification` terminée, job `backend` rouge avec exactement les échecs
  listés, job `frontend` vert ; numéro d'exécution et nombre d'échecs dans la note de livraison (CA7.1, CA7.3).
  `usine.py verif` refusera ce SHA : attendu.
- Tests à écrire : ceux du périmètre (intégration HTTP sur la base jetable).
- Zone critique : non (tests seuls, hors barrière).
- Dépend de : -

### T2 - Calculer le précédent des situations côté serveur
- Périmètre : `backend/app/services/executions.py` (`_previous_by_line`, `_progress_line_dicts`,
  `_assert_previous_unchanged`, `_fr_pct`, `_fr_amount` nouveaux ; `create_execution`, `update_execution`,
  `validate_execution`, `invoice_execution`, `create_from_quote`, `create_from_contract`, `duplicate_execution`),
  `backend/app/schemas/execution.py` (borne `le=100` retirée). **Aucun fichier de test modifié ou ajouté.**
- Taille estimée : environ 200 lignes de code (dont des requêtes `prev_lines` supprimées). Sous 800.
- Fait quand : poussé seul après l'observation du rouge de T1 ; job `backend` vert, `test_progress_vat.py` et
  `test_executions.py` compris ; `git diff <SHA rouge> HEAD -- backend/tests/` vide, cité (CA7.2) ;
  `git diff c719888 HEAD -- backend/app/services/invoices.py backend/app/services/quotes.py backend/app/services/contracts.py backend/migrations/`
  vide, cité (CA5.1, CA5.2) ; note de livraison : chaque requête nouvelle filtre par `organization_id` (CA4.11) ; les
  seules écritures sont celles du document en cours (création, brouillon, validation, facturation) et
  `update_contract_totals` existant (CA5.1, CA5.3). Couvre CA1 à CA5 et CA7.2.
- Tests à écrire : aucun ; la preuve est T1, inchangé.
- Barrière zone critique : **dérogation** dans le message de commit, par exemple
  `Derogation-usine: correction prouvee par les tests de T1 (<SHA rouge>, execution <n>), qui doivent rester inchanges entre rouge et vert (CA7.2 de la spec cumul-situations)`.
  Même motif qu'aux sujets A et C : un test ajouté ici serait soit un doublon de T1, soit un test soustrait à la
  preuve rouge. Journalisée et remontée à Emmanuel.
- Zone critique : **oui** (`executions.py`).
- Dépend de : T1 (rouge observé et noté).

### T3 - Ajouter la règle de saisie du % cumulé et croiser les montants côté front
- Périmètre : `frontend/src/lib/validation.ts` (`progressPercentError`, `progressLineErrors`),
  `lib/validation.test.ts`, `lib/money.test.ts` (nouveau `describe` CA6.3). `money.ts` non modifié. Aucun écran.
- Tests : `progressPercentError` sur 100,01 (message), 100 (rien), précédent 30 et 29,99 (message avec « 30 % »),
  30 (rien), vide avec précédent 0 (rien) et avec précédent 30 (message) ; `progressLineErrors` ne retient que les
  lignes fautives, par clé (CA6.2). `calcProgressLine` et `calcProgressTotals` sur les lignes de S2 et de S3 du CA1
  telles que le serveur les renvoie (`previously_invoiced` compris) : à facturer par ligne et HT / TVA / TTC égaux au
  backend (S2 : 4 611,33 / 811,13 / 5 422,46 ; S3 : 5 228,28 / 845,05 / 6 073,33) (CA6.3). Verts dès l'écriture.
- Fait quand : contrôle `frontend` vert (CA6.2 partie logique, CA6.3).
- Zone critique : non (`money.ts` non touché ; `money.test.ts` est un fichier de test).
- Dépend de : T2 (ordre de la chaîne ; techniquement indépendant).

### T4 - Rendre modifiables les lignes d'une situation brouillon
- Périmètre : `frontend/src/lib/executions.ts` (`canEditProgressLines` supprimé, `buildExecutionPayload`),
  `lib/executions.test.ts`, `components/blocks/ProgressLineEditor.tsx` (prop `errors`),
  `components/app/executions/ExecutionOverlay.tsx`.
- Tests : `test_situation_existante_n_envoie_pas_ses_lignes` remplacé par un test de situation brouillon existante :
  `buildExecutionPayload(form, false)` contient `lines`, sans `previous_pct` ni `previously_invoiced` (CA6.1) ;
  `test_situation_creation_avec_pourcentages_bornes` revu : 120 est envoyé tel quel (plus de bornage), le blocage vient
  de `progressLineErrors` (CA6.2). `pages/kit/preview.test.ts` reste vert sans modification (CA6.5).
- Fait quand : contrôles `frontend` et `backend` verts ; relecture : avertissement absent, lignes en lecture seule pour
  `validated` et `invoiced`, erreurs par `Field` du kit, aucune classe ni valeur en dur (CA6.4, CA6.5) ; aperçu
  `/kit?ecran=...` d'une situation brouillon consulté si possible, parcours connecté dit non vérifié sans déploiement ;
  `python3 ~/.claude/usine/usine.py verif` acceptée sur le commit final (CA6.6, CA8.1).
- Zone critique : non.
- Dépend de : T2 (avant T2, envoyer les lignes d'un brouillon effacerait son précédent) et T3 (`progressLineErrors`).

Tailles estimées hors tests et documentation : T1 0, T2 environ 200, T3 environ 20, T4 environ 30. Chaque tâche
poussée seule, contrôles attendus jusqu'au bout (`gh run watch`) avant la suivante. Rien n'est déployé (CA8.2 :
A et D partent ensemble, sur accord d'Emmanuel).

Clôture (analyste, hors tâches) : specs 18, 15, 19b point 107, 19 §10 et 00 si concernées, fiche (sections 6 et 7),
tableau (ligne « PATCH des lignes », R1). Aucun document d'architecture du dépôt ne décrit la structure touchée.

## Décisions du propriétaire

Aucune ne bloque : pas de migration, aucune donnée existante modifiée, une facture validée n'est jamais recalculée,
`invoices.py` intact. Q1 à Q5 de la spec restent au tableau avec leurs réponses par défaut.

Décisions prises à sa place (réversibles) :
- Précédent par agrégat SQL `MAX` / `SUM` (approche A) plutôt que « dernière situation » (B).
- Borne `current_pct <= 100` déplacée de Pydantic au service, appliquée à tous les types de document.
- Ordre des refus d'une ligne : > 100, doublon, < % précédent, montant cumulé < déjà facturé ; premier refus rendu.
- Messages au format de l'écran (« 66,67 % », « 3 000,00 € »).
- Une situation validée sans `validated_at` n'entre pas dans le précédent d'une situation validée (garde de facturation).
- Une seule tâche de correction backend (T2) avec dérogation, plutôt que deux commits de correction et deux dérogations.

## Écarts avec la spec (à reporter par l'analyste)

1. **`ExecutionLineIn` change** : la spec dit « inchangé (pas de champ de précédent en entrée) ». Aucun champ n'est
   ajouté, mais la borne `le=100` de `current_pct` est retirée pour que le service rende le message français numéroté
   de CA3.2. À dire dans « Contrats touchés » et la spec 18.
2. **Toute ligne > 100 % refusée par le service, quel que soit le type** : effet de bord du point 1 (sinon 500 sur
   la contrainte de base pour une commande ou un BL). Même message.
3. **`validated_at` nul** : la règle « validées avant S » ne dit rien d'une situation validée sans date (impossible par
   l'API, possible pour une ligne insérée à la main). Le plan l'exclut du précédent d'une situation validée.

## Risques

- **Rouge de T1 pour une mauvaise raison** (préparation incomplète, validation de facture qui exige une donnée
  d'organisation, avenant mal inséré) : se lit dans le journal du job contre la liste attendue ; corrigé par un
  nouveau commit de tests seul avant T2.
- **Risque principal : deux validations simultanées sur le même engagement.** Les deux gardes lisent le précédent
  avant que l'autre validation soit enregistrée et passent : deux situations au même précédent, facturation double
  de l'avancement. Fenêtre très courte (un utilisateur par chantier, en pratique), non demandée par la spec, non
  testable sans deux processus. Parade possible : verrou de ligne sur le contrat ou le devis (`SELECT ... FOR UPDATE`)
  dans `validate_execution`. Mis au tableau, pas dans ce sujet.
- **`test_progress_vat.py`** : sa seconde situation `from-contract` aura désormais un précédent (à facturer 0,00) ; ses
  assertions sont relatives au montant enregistré, il reste vert (vérifié par T2, CA4.10).
- **Situations validées avant le sujet avec un précédent faux** : leur facturation répond 409 (voulu, Q2) ; un
  utilisateur qui en a une sur le serveur reste bloqué jusqu'à une décision d'Emmanuel. Les requêtes en lecture seule
  de la spec le diront avant tout déploiement.
- **Brouillons existants faux** : se corrigent au prochain enregistrement (T4 envoie les lignes) ; un brouillon validé
  sans réenregistrement reçoit le 409 de validation, message explicite.
- **Écran** : le front ne connaît pas les situations validées entre l'ouverture et l'enregistrement ; le serveur
  recalcule le précédent au PATCH, l'écran affiche alors des valeurs périmées jusqu'au rechargement (l'overlay se
  ferme après enregistrement, la liste est invalidée).
