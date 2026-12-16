# Contrats & Situations d'avancement

> **IMPORTANT — Refonte architecture :** Les situations d'avancement, les commandes et les attachements sont désormais unifiés dans le concept de **documents d'exécution**. Voir `18 - Documents d'Execution.md` pour la nouvelle architecture complète. Ce document reste valable pour la partie **contrats** (enveloppe, avenants, budget) mais les sections sur les situations sont remplacées par la spec 18.

## Vue d'ensemble

Le module Contrats de Kerpta repose sur le concept d'**enveloppe légère** : un contrat regroupe des devis et des avenants sans avoir de lignes propres. Sa valeur totale est calculée dynamiquement depuis les documents rattachés.

Les contrats sont accessibles depuis le menu Vente → Contrats. Les documents d'exécution (commandes, BL, attachements, situations) sont dans Vente → Suivi.

---

## Schéma BDD

Voir `Agent/02 - Base de Données.md` pour la table `contracts`, et `Agent/18 - Documents d'Execution.md` pour les tables `execution_documents`, `execution_lines`, `execution_links` (remplacent les anciennes `situations`, `situation_lines`, `orders`, `order_lines`).

**Relations clés :**

```
contracts
  ├── quotes (contract_id FK)              — devis, BPU, avenants
  ├── execution_documents (contract_id FK) — commandes, BL, attachements, situations
  │     └── execution_lines                — lignes (quantites OU % avancement)
  │     └── execution_links                — liens entre docs d'execution pairs
  └── invoices (contract_id FK)            — factures generees
```

---

## Types de contrats (`contract_type`)

| Type | Description | Facturation |
|---|---|---|
| `purchase_order` | Bon de commande client reçu (BC) | Directe depuis le BC |
| `fixed_price` | Contrat à prix fixe (devis accepté) | Directe via devis → facture |
| `progress_billing` | Contrat à l'avancement (BTP, chantiers) | Via situations d'avancement |
| `recurring` | Contrat récurrent / abonnement | Facturation périodique |
| `employment` | Contrat de travail (module RH) | Via fiches de paie |
| `nda` | Accord de confidentialité | Aucune (contrat sans facturation) |
| `other` | Contrat libre | Variable |

---

## Statuts des contrats

```
draft → active → completed
              └→ terminated
              └→ cancelled
```

| Statut | Signification |
|---|---|
| `draft` | Contrat en cours de rédaction, non envoyé |
| `active` | Contrat signé ou en cours d'exécution |
| `completed` | Toutes les situations soldées / prestations livrées |
| `terminated` | Résilié avant terme |
| `cancelled` | Annulé sans exécution |

---

## Devis rattachés à un contrat

Un contrat peut avoir plusieurs devis attachés (`quotes.contract_id`). Les types de devis dans ce contexte :

| `document_type` | `is_avenant` | Usage |
|---|---|---|
| `bpu` | false | Bordereau de Prix Unitaires — référentiel de prix du contrat. Stocké aussi dans `contracts.bpu_quote_id` |
| `devis` | false | Devis standard lié au contrat (contrats à prix fixe) |
| `devis` | true | **Avenant** (`avenant_number` auto-incrémenté par contrat) |

> Le type `attachement` a été retiré des devis. Les attachements sont désormais des documents d'exécution (`exec_type = work_report`). Voir `18 - Documents d'Execution.md`.

**Règles de numérotation :** tous restent `DV-YYYY-NNNN` — l'intitulé affiché change selon `document_type` et `is_avenant`.

**Calcul du budget total du contrat :**
```sql
contracts.total_budget = SUM(quotes.total_ht)
  WHERE contract_id = :id
    AND organization_id = :org_id
    AND status = 'accepted'
```
Recalculé à l'acceptation d'un devis lié (`_update_contract_budget`, `services/quotes.py`) et à la facturation
d'une situation du contrat (`update_contract_totals`, `services/contracts.py`). La colonne réellement sommée est
`quotes.subtotal_ht`, c'est-à-dire le HT **après** remise globale du devis (spec 01, « Remise globale ») ; de même
`contracts.total_invoiced` somme les HT nets des documents d'exécution `invoiced` du contrat. Les deux sommes ne
portent que sur les devis et documents de l'organisation, et seul le contrat de l'organisation est mis à jour : un
devis ou une situation d'une autre organisation qui porterait en base ce `contract_id` ne compte pas et ne le modifie
pas.

---

## Situations d'avancement

### Principe

Une situation représente l'état d'avancement d'un chantier à un instant T. Elle est toujours **cumulative depuis le début du contrat** : on saisit le pourcentage total réalisé à date, pas le delta de la période. Les situations sont des documents d'exécution de type `progress` ; leurs règles de calcul font foi dans `18 - Documents d'Execution.md` (règle 4 « Cumul des situations », règle 9 « Totaux »).

Le montant à facturer sur la période est calculé par le serveur, ligne du marché par ligne du marché, au centime :

```
cumulé              = arrondi(montant_ligne_marché × %_cumulé / 100)        (ROUND_HALF_UP, 2 décimales)
déjà_facturé        = somme des montants facturés sur cette ligne par les situations précédentes
                      (validées ou facturées, même contrat, sinon même devis)
montant_période     = cumulé - déjà_facturé                                    (sans nouvel arrondi)
```

On arrondit le cumul une seule fois, puis on retranche ce qui a déjà été facturé : la somme des montants facturés d'une ligne est exactement le cumulé de la dernière situation, jamais plus que le montant de la ligne. La formule « (% actuel - % précédent) × montant » n'est pas employée : elle peut facturer un centime de trop (ligne de 1 234,57 € à 50 % puis 100 % : 617,29 + 617,29 = 1 234,58 €, contre 617,29 + 617,28 = 1 234,57 € avec la règle ci-dessus).

### Workflow complet

```
1. Le BPU est accepté -> contrat créé avec contract_type = 'progress_billing'
   └─ contracts.bpu_quote_id = id du BPU

2. Nouvelle situation (bouton « Nouvelle situation » du contrat, POST /executions/from-contract/{id})
   └─ document d'exécution progress (SA-YYYY-NNNN), situation_number auto-incrémenté par contrat
      (situations de l'organisation seule)
   └─ une ligne par ligne du BPU et des avenants acceptés de l'organisation (source_line_id = ligne du marché) ;
      un BPU d'une autre organisation vaut « pas de BPU » (422), ses avenants sont ignorés
   └─ % cumulé pré-rempli au % précédent de chaque ligne (à facturer = 0 tant qu'on ne l'augmente pas),
      sauf une ligne déjà facturée au-delà de son cumul : plus petit % qui couvre le déjà facturé (spec 18)
   └─ en fin de situation, lignes Remise des devis du marché à remise en montant ou en pourcentage (voir plus bas)

3. Saisie de l'avancement (situation brouillon, modifiable autant de fois que voulu)
   └─ % précédent : lecture seule, calculé par le serveur
   └─ % cumulé : saisi ; refusé au-dessus de 100 % ou sous le % précédent (message sous le champ)
   └─ à facturer = cumulé - déjà facturé (règle ci-dessus), recalculé par le serveur à chaque enregistrement

4. Validation de la situation (draft -> validated, figée)
   └─ refusée (409) si une autre situation du contrat a été validée depuis le dernier enregistrement

5. Facturation (bouton « Facturer », POST /executions/{id}/invoice)
   └─ facture brouillon (PF-YYYY-NNNN, FA-YYYY-NNNN à sa validation), une ligne par ligne de situation
   └─ situation -> invoiced ; contracts.total_invoiced recalculé
```

Le paiement n'a pas d'effet sur le statut de la situation (statuts : `draft`, `validated`, `invoiced`).

### Données

Les anciennes tables `situations` et `situation_lines` ont été supprimées (migration 0030). Une situation est une ligne de `execution_documents` (`exec_type = 'progress'`) et ses lignes sont dans `execution_lines` (`total_contract`, `previous_pct`, `current_pct`, `cumulative_amount`, `previously_invoiced`, `line_invoice_amount`) : voir la spec 18.

### Exemple chiffré

BPU avec 2 lignes :
- Ligne A : Terrassement 10 000 €
- Ligne B : Maçonnerie 25 000 €

**Situation 1 (fin janvier) :**

| Ligne | % cumulé | Déjà facturé | À facturer |
|---|---|---|---|
| Terrassement | 80% | 0€ | 8 000€ |
| Maçonnerie | 40% | 0€ | 10 000€ |
| **Total situation 1** | | **0€** | **18 000€** |

**Situation 2 (fin février) :**

| Ligne | % cumulé | Déjà facturé | À facturer |
|---|---|---|---|
| Terrassement | 100% | 8 000€ | 2 000€ |
| Maçonnerie | 80% | 10 000€ | 10 000€ |
| **Total situation 2** | | **18 000€** | **12 000€** |

**Situation 3 (fin mars) :**

| Ligne | % cumulé | Déjà facturé | À facturer |
|---|---|---|---|
| Terrassement | 100% | 10 000€ | 0€ |
| Maçonnerie | 100% | 20 000€ | 5 000€ |
| **Total situation 3** | | **30 000€** | **5 000€** |

Total général facturé : 18 000 + 12 000 + 5 000 = **35 000€** = Total BPU ✓

Le « déjà facturé » est la somme de ce que les situations précédentes ont réellement facturé sur la ligne. Exemple au centime avec trois taux de TVA (montants du test `backend/tests/test_progress_cumulative.py`) : marché de 14 567,90 € HT (10 000,00 à 20 %, 3 333,33 à 10 %, 1 234,57 à 5,5 %), situations à 30 / 33,33 / 50 %, 65 / 66,67 / 50 %, puis 100 % : factures de 4 728,29, 4 611,33 et 5 228,28 € HT, soit 14 567,90 € HT au total (16 969,13 € TTC).

### Remise en montant du BPU ou d'un avenant

Une remise globale, en montant ou en pourcentage, accordée sur le BPU, sur un avenant accepté ou sur le devis source de la situation est déduite au fil des situations par des **lignes Remise** que le serveur ajoute en fin de situation : une par devis et par taux, montant du marché négatif égal à la ventilation de la remise imprimée par le devis. Elles suivent la règle de cumul ci-dessus ; leur somme facturée sur un marché terminé vaut exactement la remise. Seul leur % cumulé se saisit. Par défaut il suit l'avancement des lignes du devis (moyenne pondérée par les montants) tant que l'utilisateur ne l'en a pas écarté ; s'il l'a laissé à 0 % ou mis à 100 %, il y reste ; il passe à 100 % (imposé) quand toutes les lignes du devis présentes dans la situation sont à 100 %. Une remise qui dépasserait les travaux de la situation sur ce devis est refusée, sauf sur la situation qui termine le marché du devis, qui peut alors avoir un total négatif. La facture porte chaque ligne Remise non nulle à quantité -1, prix positif. Règle complète, refus et messages : spec 18, « Remise du marché dans les situations ».

Exemple (test `backend/tests/test_progress_discount.py`, valeurs de `frontend/src/lib/progressDiscount.cases.json`) : BPU d'une ligne de 10 000,00 € à 20 %, remise de 500,00 € ; situations à 30 %, 70 %, 100 % : factures de 2 850,00, 3 800,00 et 2 850,00 € HT (lignes Remise -150,00, -200,00, -150,00), soit 9 500,00 € HT et 11 400,00 € TTC, égaux au BPU ; `contracts.total_invoiced` = 2 850,00, 6 650,00 puis 9 500,00.

Une remise du BPU de 5 % donne le même résultat (ligne Remise -500,00, calculée sur la base de chaque taux du BPU) ; une situation de ce chantier ne peut pas porter en plus une remise globale de document (refus 422, spec 18).

---

## Avenants

Un avenant modifie le périmètre ou les prix d'un contrat existant. Techniquement c'est un devis (`quotes`) avec :
- `contract_id` = contrat parent
- `is_avenant = true`
- `avenant_number` = auto-incrémenté par contrat (1, 2, 3…), sur les seuls avenants de l'organisation
- `POST /quotes` refuse un `contract_id` d'une autre organisation comme un inexistant (404 « Contrat introuvable ») : une organisation ne peut pas rattacher un avenant au contrat d'une autre

**Affichage dans l'interface :** "Avenant n°1", "Avenant n°2" — numéroté séparément des devis ordinaires.

**Impact sur le budget du contrat :** un avenant `accepted` s'ajoute à `contracts.total_budget`.

**Impact sur les situations :** si un avenant ajoute des lignes au BPU, les prochaines situations créées depuis le contrat incluent automatiquement les lignes des avenants acceptés, avec un % précédent et un déjà facturé à 0 ; les lignes déjà présentes gardent leur précédent.

---

## API Endpoints

| Méthode | URL | Description |
|---|---|---|
| `GET` | `/api/v1/contracts` | Liste des contrats (filtrés par org) |
| `POST` | `/api/v1/contracts` | Créer un contrat |
| `GET` | `/api/v1/contracts/{id}` | Détail contrat avec devis, situations |
| `PATCH` | `/api/v1/contracts/{id}` | Mettre à jour un contrat |
| `DELETE` | `/api/v1/contracts/{id}` | Supprimer (soft delete) |
| `GET` | `/api/v1/contracts/{id}/budget` | Récapitulatif budget : BPU + avenants + facturé + restant |

Les routes `/contracts/{id}/situations` et `/situations/*` n'existent plus (migration 0030) : une situation se crée par `POST /api/v1/executions/from-contract/{id}` et se modifie, se valide et se facture par les routes `/api/v1/executions` (spec 18).

### Isolation entre organisations

Règles I1 à I3 de la spec 05 (« Ce qu'un membre peut atteindre d'une autre organisation par un identifiant ») ; détail des documents d'exécution : spec 18, « Isolation entre organisations ».

- `POST /contracts` : `client_id` puis `bpu_quote_id` contrôlés avant le numéro `CT` ; un identifiant d'une autre organisation reçoit la réponse d'un inexistant, 404 « Client introuvable » ou « Devis introuvable », aucun contrat créé, aucun numéro consommé.
- `PATCH /contracts/{id}` : après le 422 « Aucun champ à mettre à jour », `bpu_quote_id` contrôlé de même (404 « Devis introuvable », contrat inchangé) ; `null` reste accepté (BPU retiré).
- `POST /quotes/{id}/convert-to-contract` : le rattachement du devis au contrat ne touche que le devis de l'organisation.
- `from-contract` : contrat lu dans l'organisation ; BPU, avenants, brouillon existant et `situation_number` lus dans l'organisation seule ; client du contrat d'une autre organisation : 404 « Client introuvable », rien d'écrit.
- Non couverts (tableau de l'usine) : `supplier_id` non contrôlé ; `GET /contracts` et `GET /contracts/{id}` joignent le client et comptent devis, documents et factures sans condition d'organisation (liens déjà en base) ; `DELETE /contracts/{id}` compte les factures sans filtre, donc un contrat d'une autre organisation qui a des factures répond 409, un inexistant 404.
- Tests : `backend/tests/test_isolation_executions.py`, `backend/tests/test_isolation_rules.py`.

---

## Règles métier

1. **Situation non modifiable après validation** : une fois `validated` ou `invoiced`, ses lignes sont figées (modification et suppression : 409). Une situation brouillon se corrige librement, sans perdre ni fausser le précédent. Un avoir sur la facture d'une situation annule la facture mais laisse la situation `invoiced`, toujours comptée comme facturée ; recréer une situation corrigée après avoir n'existe pas encore.

2. **Pourcentage cumulé entre le % précédent et 100 %** : au-dessus de 100 % ou sous le % précédent, la saisie est refusée (message sous le champ à l'écran, 422 par l'API). Une ligne déjà à 100 % reste saisissable mais ne peut que rester à 100 %.

3. **Situations séquentielles** : prévu, une nouvelle situation ne serait créée que si la précédente est `invoiced`. Non appliqué : seul un second brouillon est refusé par « Nouvelle situation » (409). Une situation validée non facturée compte déjà dans le précédent des suivantes, ce qui empêche toute double facturation (spec 18, règle 4).

4. **Acomptes sans BPU** (prévu, **non implémenté**) : pour les contrats `fixed_price`, les situations fonctionneraient comme des acomptes, le pourcentage cumulé (`execution_lines.current_pct`) s'appliquant au total du devis plutôt qu'à un BPU ligne par ligne, avec une seule ligne du marché (`source_line_id`) globale. Aujourd'hui, `services/executions.py` ne distingue pas le type de contrat : une situation se crée ligne par ligne depuis le BPU et ses avenants (`from-contract`), quel que soit le contrat (relevé au tableau de l'usine).

5. **Renouvellement automatique** : pour `contract_type = recurring`, si `auto_renew = true`, une alerte est envoyée `renewal_notice_days` jours avant `end_date`. Pas de renouvellement automatique sans action humaine.

6. **Signature des contrats** : les types `employment`, `nda`, `other` peuvent être envoyés pour signature via DocuSeal. Les contrats `progress_billing` et `fixed_price` utilisent la signature du devis/BPU — pas une signature séparée du contrat enveloppe.

---

## Gestion des erreurs

| Cas | Comportement |
|---|---|
| % cumulé > 100 % | Erreur 422 : « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. » |
| % cumulé < % précédent | Erreur 422 : « Ligne n : le pourcentage cumulé (x %) ne peut pas être inférieur à celui des situations précédentes (y %). » |
| Montant cumulé < déjà facturé (montant de la ligne baissé) | Erreur 422 : « Ligne n : le montant cumulé (x €) est inférieur au déjà facturé (y €). » |
| Même ligne du marché deux fois dans une situation | Erreur 422 : « Ligne n : cette ligne du marché figure déjà dans la situation. » |
| Validation d'un brouillon après validation d'une autre situation du contrat | Erreur 409 : « Une situation précédente a été validée depuis le dernier enregistrement de celle-ci : enregistrez de nouveau ses lignes avant de la valider. » |
| Facturation d'une situation au déjà facturé faux (enregistrée avant la règle du cumul) | Erreur 409 : « Le déjà facturé de cette situation ne correspond pas aux situations précédentes : elle ne peut pas être facturée. » |
| « Nouvelle situation » alors qu'une autre est en `draft` | Erreur 409 : « Une situation en brouillon existe deja pour ce contrat » |
| « Nouvelle situation » sur un contrat sans BPU, ou dont le BPU est d'une autre organisation | Erreur 422 : « Le contrat n'a pas de BPU rattache » |
| `client_id` ou `bpu_quote_id` d'une autre organisation (ou inexistant) à la création d'un contrat ; `bpu_quote_id` à sa modification (`ContractUpdate` n'a pas de `client_id`) | Erreur 404 : « Client introuvable » ou « Devis introuvable », rien d'écrit |
| Avenant lié à un contrat `completed` | Avertissement non-bloquant : "Ce contrat est terminé — êtes-vous sûr ?" |
| Suppression d'un contrat avec situations facturées | Interdit (409) — proposer résiliation (`terminated`) à la place |
| BPU modifié après création de situations | Avertissement : "Ce BPU a des situations en cours. Les modifications n'affectent pas les situations passées." |
