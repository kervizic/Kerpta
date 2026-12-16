# Remise en pourcentage d'un marché facturé par situations
Statut : livrée sur `beta` à `2e9b41b`, non déployée

Demande d'Emmanuel du 2026-12-16 (« SUJET 2 »), transmise par l'orchestrateur, voie complète, zones critiques « Montants et TVA » et « Facture électronique ». Répond à la question 3 de `remise-situations` et aux relevés RB3 / RS2 du tableau pour la remise en pourcentage d'un devis du marché. Avancé sans validation préalable de la spec, à la demande d'Emmanuel : les détails qu'il ne tranche pas sont dans « Décisions prises pour vous ». Prolonge `docs/usine/remise-situations/spec.md` (règles 1 à 8, décisions D1 à D18), dont tout ce qui n'est pas écrit ici reste vrai.

## Besoin
L'artisan qui accorde une remise en pourcentage sur un marché (BPU ou avenant d'un contrat, devis seul) facturé en situations d'avancement a besoin que chaque situation facture l'avancement remisé, et qu'à la fin du chantier la somme des factures égale le marché remisé, au centime.
Aujourd'hui, depuis un contrat (le chemin de l'écran), la remise est perdue sans message : le client est surfacturé (BPU de 10 000,00 € HT à 5 %, situation à 30 % : 3 000,00 € au lieu de 2 850,00 €). Depuis un devis seul, elle est recalculée à chaque situation et peut dériver d'un centime par situation.
Règle d'Emmanuel du 2026-12-13 : la remise réduit la base hors taxe de chaque taux, la TVA est calculée ensuite sur la base remisée.

## Constat avant correction, lu dans le code (`beta`, `54b8822`)

Numéros de ligne de `54b8822`. Non essayé sur le serveur.

1. **Depuis un contrat** (`services/executions.py`, `create_from_contract`, lignes 1218 à 1352) : aucune remise de document posée (lignes 1330 à 1337) ; les lignes Remise ne viennent que de `_market_discounts` (lignes 355 à 401), qui ne lit que les devis `discount_type = 'fixed'` (ligne 371). Une remise en pourcentage du BPU ou d'un avenant est donc perdue. **Confirme l'exemple d'Emmanuel.**
2. **Depuis un devis** (`create_from_quote`, lignes 1032 à 1128, route `from-quote` et `accept_quote`) : la remise en pourcentage du devis est recopiée sur la situation comme remise de document (lignes 1110 à 1125). Les totaux de chaque situation la recalculent sur ses propres montants à facturer (`_calc_document_totals`, lignes 187 à 201 ; `compute_document_totals`, `services/invoices.py` lignes 101 à 140 : R_t = arrondi(base du taux x %) par taux, TVA du taux = arrondi(base remisée x taux)) ; la facture issue la recopie aussi (lignes 1453 et 1454). Conséquences : (a) l'arrondi est refait à chaque situation, la somme des factures peut s'écarter du devis d'un centime par situation (exemple C2 : 990,98 € au lieu de 990,99 €) ; (b) la remise s'applique aussi aux lignes ajoutées à la main, hors marché ; (c) une facturation `by_origin` à plusieurs factures est refusée (`DISCOUNT_NOT_SPLITTABLE`, ligne 1440).
3. **Test qui fige l'état (b) de 2** : `backend/tests/test_progress_discount.py`, `test_devis_sans_remise_en_montant_sans_ligne_remise_c12` (lignes 213 à 226) attend, pour une situation `from-quote` sur un devis à 5 %, une seule ligne et la remise `percent 5.00` sur le document.
4. **Mécanisme livré par `remise-situations`** (lignes 341 à 504) : pour chaque devis du marché à remise en montant et chaque taux t, une ligne Remise de `total_contract` = -R_t (R_t = ventilation du devis par `compute_document_totals` sur les HT de ses lignes, remises de ligne comprises), cumul des situations, pourcentage par défaut, refus C5, C9, C11, facture à quantité -1. `compute_document_totals` sait déjà donner R_t pour un pourcentage.
5. **Écran** : `buildExecutionPayload` (`frontend/src/lib/executions.ts` lignes 309 à 339) n'envoie jamais `discount_type` ni `discount_value` ; seule l'API (création directe, `from-quote`, duplication) pose une remise de document sur une situation. Les lignes Remise sont affichées et leur pourcentage par défaut recalculé par `progressDiscountDefault`, sans regarder le type de remise du devis.
6. **Remises de ligne du marché** (relevé R4) : `total_contract` d'une ligne de situation = quantité x prix, **sans** la remise de ligne du devis (lignes 1078 et 1297), et la ligne de situation a une remise de ligne 0. Inchangé ici (voir « Remise en pourcentage et remises de ligne »).
7. **Données** : lecture du serveur de test du 2026-12-14 (spec `remise-situations`, constat 12) : aucune situation, aucun contrat. Non relu depuis.

## Comportement attendu

### Principe
Une remise **en pourcentage** d'un devis du marché est traitée exactement comme une remise en montant l'est depuis `remise-situations` : lignes Remise de la situation, une par taux, déduites une fois et une seule au fil des situations. Seul change le montant R_t de chaque taux.

### Règle P1. Remise du marché
La « remise du marché » (Vocabulaire de `remise-situations`) devient : la remise globale **non nulle** d'un devis du marché, **en montant ou en pourcentage**. Le marché reste celui de `remise-situations` (BPU, avenants acceptés, devis source s'il n'est ni l'un ni l'autre, D18 ; devis seul sans contrat ; rien pour une situation autonome). Un devis n'a qu'un type de remise : un même devis ne donne jamais deux séries de lignes Remise.

### Règle P2. Montant par taux
Pour un devis Q à remise de p % : R_t = arrondi(B_t x p / 100), ROUND_HALF_UP, où B_t est la base du taux t du devis (somme des HT de ses lignes, remises de ligne comprises) : la règle 4 de la remise globale (spec 01), c'est-à-dire la ventilation que le devis imprime déjà. La somme des R_t est la remise imprimée sur le devis ; HT du devis = somme des B_t - somme des R_t. Un taux dont R_t vaut 0,00 n'a pas de ligne Remise.

### Règle P3. Tout le reste est celui de la remise en montant
Lignes Remise (libellé « Remise », complété par le taux et le numéro du devis dans les mêmes cas ; place ; identifiant de ligne source par couple devis et taux), reconnaissance, cumul, pourcentage par défaut (règle 3, avancement pondéré des lignes du devis), pourcentage saisi, refus C3, C4, C5, C9, C11 et leurs messages d'écran, TVA ligne par ligne (règle 6), facture à quantité -1 et ligne Remise nulle omise (règle 7), `by_origin`, documents jamais recalculés (règle 8) : règles 2 à 8 de `remise-situations`, inchangées. Conséquence : quand la remise d'un taux atteint 100 %, la somme des lignes Remise facturées de ce taux vaut exactement -R_t ; à la fin du chantier, la somme des HT des factures vaut le HT du devis, au centime (sauf remises de ligne, voir plus bas).

### Règle P4. La remise n'est déduite qu'une fois
1. `from-quote` et `accept_quote` (situation) ne recopient plus une remise de devis **en pourcentage** sur le document : la situation est créée sans remise de document et porte les lignes Remise (comme pour une remise en montant depuis `remise-situations`). Pour les autres types de document d'exécution (commande, BL, attachement), la recopie est inchangée.
2. `from-contract` crée les lignes Remise des devis du marché à remise en pourcentage.
3. **Refus nouveau** (422, rien n'est écrit, aucun numéro consommé) : une situation dont le marché porte une remise en pourcentage ne peut pas porter de remise de document non nulle, et ne peut pas être créée, modifiée, dupliquée ni facturée si une situation validée ou facturée de son engagement porte une remise de document en pourcentage non nulle (chantier commencé avant ce sujet par `from-quote`). Message : « Ce marché porte une remise en pourcentage, déduite par les lignes Remise : une situation de ce chantier ne peut pas porter aussi une remise globale. » Ce cas n'est pas atteignable depuis l'écran (constat 5) ; il protège l'API et les brouillons créés avant le déploiement.
4. Inchangés : situation autonome (sans marché) à remise de document en pourcentage, acceptée comme aujourd'hui ; situation dont le marché ne porte qu'une remise en montant et qui reçoit par l'API une remise de document en pourcentage, acceptée comme aujourd'hui (remise de plus, pas la même remise deux fois) ; remise de document en montant sur une situation, refusée comme aujourd'hui.

### Remise en pourcentage et remises de ligne (question d'Emmanuel)
- La remise en pourcentage est calculée sur les bases du devis **après** remises de ligne (règle P2) : elle n'est jamais appliquée deux fois, ni sur la remise de ligne.
- Mais les lignes du marché d'une situation ignorent aujourd'hui leur remise de ligne (constat 6, relevé R4) : sur un marché qui a des remises de ligne, la somme des factures dépasse le HT du devis du montant de ces remises de ligne, avec ou sans remise globale (exemple C5). Ce sujet ne le corrige pas : question 1, tranchée par défaut (D8), sujet séparé juste après.
- Contrainte (D8) : ce sujet ne s'appuie pas sur l'absence des remises de ligne. Aucun montant qu'il calcule (R_t, lignes Remise, cumul) n'est tiré des montants des lignes du marché d'une situation : R_t vient du devis seul (règle P2), déjà juste, et restera juste quand R4 sera corrigé. Le pourcentage par défaut et les refus de la règle 3 de `remise-situations` restent tels qu'ils sont, sans dépendance nouvelle. Aucun test de ce sujet n'affirme un montant faux à cause de R4 (C5).

### À l'écran
Rien de nouveau : les lignes Remise d'un devis à remise en pourcentage s'affichent et se saisissent comme celles d'une remise en montant (`ProgressLineEditor`, overlay d'une situation du Suivi). Une situation créée depuis un devis à pourcentage n'affiche plus de remise de document dans son récapitulatif ; elle affiche ses lignes Remise.

### PDF et Factur-X
Aucun changement de construction : les factures issues portent la ligne Remise à quantité -1 comme celles de `remise-situations`. Elles n'ont plus de remise de document (BG-20) quand elles viennent d'un devis à pourcentage.

## Exemples de référence (euros HT sauf mention)

Parcours : situation créée (`from-contract` sauf mention), lignes du marché envoyées au pourcentage indiqué, ligne Remise non envoyée (défaut, règle 3), validation, facture `global`, facture validée avant la situation suivante.

### E1. Exemple d'Emmanuel, un taux
Devis accepté (BPU du contrat) : une ligne 1 x 10 000,00 à 20 %, remise 5 % (devis : HT 9 500,00, TVA 1 900,00, TTC 11 400,00). Ligne Remise : « Remise », `total_contract` -500,00, 20 %.

| Situation | Ligne à facturer / TVA | Remise à facturer / TVA | HT | TVA | TTC |
|---|---|---|---|---|---|
| S1 (30 %) | 3 000,00 / 600,00 | -150,00 / -30,00 | 2 850,00 | 570,00 | 3 420,00 |
| S2 (70 %) | 4 000,00 / 800,00 | -200,00 / -40,00 | 3 800,00 | 760,00 | 4 560,00 |
| S3 (100 %) | 3 000,00 / 600,00 | -150,00 / -30,00 | 2 850,00 | 570,00 | 3 420,00 |
| Somme | 10 000,00 | -500,00 | 9 500,00 | 1 900,00 | 11 400,00 |

Lignes Remise des factures : quantité -1, prix 150,00 / 200,00 / 150,00. Somme = devis, au centime.

### E2. Même chantier à trois taux
Devis accepté : L1 1 x 6 000,00 à 20 %, L2 1 x 3 000,00 à 10 %, L3 1 x 1 000,00 à 5,5 %, remise 5 %. R_t (règle P2) : 300,00 / 150,00 / 50,00. Devis : bases 5 700,00 / 2 850,00 / 950,00, HT 9 500,00 ; TVA 1 140,00 + 285,00 + 52,25 = 1 477,25 ; TTC 10 977,25. Lignes Remise « Remise TVA 20 % » (-300,00), « Remise TVA 10 % » (-150,00), « Remise TVA 5,5 % » (-50,00). Toutes les lignes à 30 %, 70 %, 100 %.

Lignes (à facturer ; TVA de la ligne) :

| | L1 20 % | L2 10 % | L3 5,5 % | Remise 20 % | Remise 10 % | Remise 5,5 % |
|---|---|---|---|---|---|---|
| S1 | 1 800,00 ; 360,00 | 900,00 ; 90,00 | 300,00 ; 16,50 | -90,00 ; -18,00 | -45,00 ; -4,50 | -15,00 ; -0,83 (-0,825) |
| S2 | 2 400,00 ; 480,00 | 1 200,00 ; 120,00 | 400,00 ; 22,00 | -120,00 ; -24,00 | -60,00 ; -6,00 | -20,00 ; -1,10 |
| S3 | 1 800,00 ; 360,00 | 900,00 ; 90,00 | 300,00 ; 16,50 | -90,00 ; -18,00 | -45,00 ; -4,50 | -15,00 ; -0,83 |

Totaux et ventilation par taux (base / TVA), identiques pour la situation et sa facture :

| | 20 % | 10 % | 5,5 % | HT | TVA | TTC |
|---|---|---|---|---|---|---|
| S1 | 1 710,00 / 342,00 | 855,00 / 85,50 | 285,00 / 15,67 | 2 850,00 | 443,17 | 3 293,17 |
| S2 | 2 280,00 / 456,00 | 1 140,00 / 114,00 | 380,00 / 20,90 | 3 800,00 | 590,90 | 4 390,90 |
| S3 | 1 710,00 / 342,00 | 855,00 / 85,50 | 285,00 / 15,67 | 2 850,00 | 443,17 | 3 293,17 |
| Somme | 5 700,00 / 1 140,00 | 2 850,00 / 285,00 | 950,00 / 52,24 | 9 500,00 | 1 477,24 | 10 977,24 |

- Somme des HT = HT du devis (9 500,00), au centime ; par taux, somme des lignes Remise = R_t.
- La TVA à 5,5 % de S1 et S3 vaut 15,67 (16,50 - 0,83, TVA arrondie ligne par ligne, règle 6 de `remise-situations`) et non arrondi(285,00 x 5,5 %) = 15,68 ; la somme des TVA (1 477,24) diffère d'un centime de celle du devis (1 477,25). Même effet que E2 de `remise-situations`, accepté par le validateur (CA0 de ce sujet) ; question 2.

### E3. Cas limites

| Cas | Parcours | Attendu |
|---|---|---|
| C1 Arrondi par taux du devis | Devis : L1 5 833,33 à 20 %, L2 3 333,34 à 10 %, L3 833,33 à 5,5 %, remise 5 %. R_t = 291,67 / 166,67 / 41,67 (somme 500,01) ; devis HT 9 499,99, TVA 1 468,54, TTC 10 968,53. Situations à 30 %, 70 %, 100 % | Somme des HT des trois factures = 9 499,99 ; par taux, somme des lignes Remise facturées = -291,67 / -166,67 / -41,67. Une seule situation à 100 % : HT 9 499,99, TVA 1 108,34 + 316,66 + 43,54 = 1 468,54, TTC 10 968,53 |
| C2 Demi-centime sur le cumul | Devis seul (`from-quote`) : 1 x 1 001,00 à 20 %, remise 1 % (R = 10,01 ; devis HT 990,99, TVA 198,20, TTC 1 189,19). S1 50 %, S2 100 % | S1 : Remise cumulé -5,005 arrondi -5,01, TVA -1,00 ; HT 495,49, TVA 99,10, TTC 594,59. S2 : Remise -10,01 - (-5,01) = -5,00, TVA -1,00 ; HT 495,50, TVA 99,10, TTC 594,60. Somme 990,99 / 198,20 / 1 189,19 = devis. (Aujourd'hui : 495,49 deux fois, somme 990,98) |
| C3 Contrat, avenant sans remise, `by_origin` | BPU de E1 (5 %) ; avenant accepté sans remise, une ligne 2 000,00 à 20 %. S1 tout à 50 %, facturée en `by_origin` | Deux factures : BPU HT 4 750,00 (ligne Remise -250,00) ; avenant HT 1 000,00, sans ligne Remise. (Aujourd'hui depuis un devis seul : `by_origin` refusé ; depuis le contrat : 5 000,00, remise perdue) |
| C4 Pourcentage et montant dans le même marché | BPU de E1 (5 %) ; avenant accepté, une ligne 2 000,00 à 20 %, remise en montant 100,00. S1 tout à 30 % ; puis S2 tout à 100 % | Lignes « Remise <numéro du BPU> » (-500,00) et « Remise <numéro de l'avenant> » (-100,00). S1 : 3 000,00 + 600,00 - 150,00 - 30,00 = HT 3 420,00, TVA 684,00, TTC 4 104,00. S2 : 7 000,00 + 1 400,00 - 350,00 - 70,00 = HT 7 980,00. Somme 11 400,00 = 9 500,00 + 1 900,00 (HT des deux devis) |
| C5 Pourcentage et remises de ligne | Devis : L1 1 x 6 000,00 à 20 % remise de ligne 50 % (HT 3 000,00), L2 1 x 3 000,00 à 10 % ; remise 5 % : R_20 = 150,00, R_10 = 150,00 ; devis HT 5 700,00. Une situation à 100 % | Lignes Remise -150,00 (20 %) et -150,00 (10 %) : remise calculée une fois, sur les bases après remise de ligne. Le test n'affirme que les lignes Remise (montants, taux, cumul) : ni le montant des lignes du marché, ni le HT de la situation ou de la facture, faux tant que R4 n'est pas corrigé (aujourd'hui 8 700,00 au lieu de 5 700,00) ; il reste vrai après la correction de R4 |
| C6 Chantier commencé avant le déploiement | Contrat de E1 ; S1 (30 %) validée et facturée **sans** ligne Remise (insérée telle quelle, comme avant ce sujet : 3 000,00 / 600,00 / 3 600,00). S2 tout à 70 %, Remise non envoyée ; S3 tout à 100 % | S2 : Remise ajoutée par défaut à 0 (précédent 0, avancement précédent 30 : ne suit pas, règle 3) ; HT 4 000,00. S3 : Remise forcée à 100 : -500,00 ; HT 2 500,00, TVA 500,00, TTC 3 000,00. Somme 9 500,00 / 1 900,00 / 11 400,00 = devis. L'utilisateur peut aussi saisir la Remise à 70 % en S2 (-350,00, HT 3 650,00) |
| C7 Double remise refusée | (a) `POST /executions` d'une situation dont `source_quote_id` est le devis de C2, avec `discount_type = percent`, 1 ; (b) `PATCH` de cette situation brouillon insérée telle quelle avec cette remise de document ; (c) devis de C2 : S1 insérée validée avec remise de document `percent` 1, puis `from-quote` | 422 « Ce marché porte une remise en pourcentage, déduite par les lignes Remise : une situation de ce chantier ne peut pas porter aussi une remise globale. » ; rien d'écrit, aucun numéro consommé |
| C8 Situation autonome remisée | `POST /executions` d'une situation sans contrat ni devis, remise de document 10 % | Inchangé : acceptée, totaux de la règle commune (`test_situation_remisee_en_pourcentage_enregistre_les_totaux_de_la_regle`) |
| C9 Remise à 0 % ou absente | Devis à remise `percent` 0, et devis sans remise | Aucune ligne Remise ; montants identiques à aujourd'hui |
| C10 Refus de `remise-situations` | E1 en pourcentage : C3 (Remise sous le précédent), C4 (au-dessus de 100), C5 (marché terminé, Remise à 90), C9 (lignes à 2 %, Remise à 100) | Mêmes codes et messages que les cas C3, C4, C5, C9 de `remise-situations` |

## Critères d'acceptation

Tests backend sur la base jetable (fixtures `main_client` et `db`), montants en chaînes, relus en `Decimal`. Valeurs attendues de E1, E2, C1, C2 écrites une seule fois dans un fichier `frontend/src/lib/*.cases.json` lu par pytest et par vitest (`.claude/rules/testing.md`) ; le choix d'un fichier nouveau ou de `progressDiscount.cases.json` revient à l'architecte.

### CA0. Garde du validateur
- [x] **CA0.1** Les factures validées de E2 (S1 porte l'écart d'un centime à 5,5 %) passent le validateur (`assert_valid`, XML extrait du PDF réel rendu par la route). Si le validateur les refuse : arrêt avant toute correction, retour à l'analyste et à Emmanuel (question 2) ; aucun montant n'est changé sans sa décision.

### CA1. Preuve du défaut (critère d'Emmanuel : rouge avant, vert après, sans modification)
- [x] **CA1.1** Un commit qui ne contient que des tests est poussé sur `beta` avant toute correction ; son exécution `Verification` est rouge **sur des assertions** qui montrent l'état d'aujourd'hui : (a) E1 S1 par `from-contract` : HT 3 000,00 et aucune ligne Remise au lieu de 2 850,00 ; (b) E1 S1 par `from-quote` : remise de document `percent` et aucune ligne Remise au lieu d'une ligne Remise -150,00 et d'aucune remise de document ; (c) C2 par `from-quote` : somme 990,98 au lieu de 990,99 ; (d) E2 par `from-contract`.
- [x] **CA1.2** `test_devis_sans_remise_en_montant_sans_ligne_remise_c12` (constat 3) est réécrit **dans ce même commit** : la partie « devis sans remise » est gardée telle quelle, la partie « devis à 5 % » attend la règle nouvelle (deux lignes, aucune remise de document, totaux 2 850,00 / 570,00 / 3 420,00). **Dérogation** au « sans modification » de la preuve rouge, acceptée par Emmanuel (D10) : ce test fige l'ancien comportement et ne peut pas rester vert. Aucun autre test retiré ni affaibli.
- [x] **CA1.3** Après correction, l'exécution du SHA final est verte et les fichiers du commit rouge sont identiques entre les deux SHA (`git diff <SHA rouge> <SHA final>` restreint à ces fichiers vide). La note de livraison donne les deux numéros d'exécution, le nombre d'échecs par job et la liste des tests rouges. Peuvent être verts avant : CA0, C8, C9, les tests vitest (l'écran ne change pas, constat 5), CA6.

### CA2. Exemples d'Emmanuel
- [x] **CA2.1** E1 par le parcours de l'écran (`from-contract`, `PATCH` des lignes du marché sans la Remise, validation, facture `global`, facture validée) : lignes enregistrées, totaux de chaque situation et de chaque facture, somme des trois factures exactement ceux de E1 (2 850,00 puis 9 500,00 HT au total) ; lignes Remise des factures à quantité -1, prix 150,00 / 200,00 / 150,00.
- [x] **CA2.2** E2 par le même parcours : chaque valeur des deux tableaux de E2, au centime.
- [x] **CA2.3** E1 par `from-quote` (devis sans contrat) : mêmes montants que CA2.1, aucune remise de document sur les situations ni sur les factures.
- [x] **CA2.4** `contracts.total_invoiced` vaut 2 850,00, 6 650,00, 9 500,00 après chaque facturation de E1 ; 9 500,00 = `total_budget`.

### CA3. Cas limites
- [x] **CA3.1** C1 à C10 donnent exactement l'attendu de E3 ; pour un refus : code 422, message exact, aucun document, aucune ligne ni aucun total modifié, aucun numéro consommé.
- [x] **CA3.2** `accept_quote(..., exec_type="progress")` sur le devis de E1 en pourcentage (service) : devis accepté, situation sans remise de document, avec sa ligne Remise.
- [x] **CA3.3** Isolation : la remise en pourcentage d'un devis d'une autre organisation n'est jamais lue (aucune ligne Remise pour lui, même engagement inséré) ; une situation validée d'une autre organisation à remise de document en pourcentage ne déclenche pas le refus C7.

### CA4. Écran
- [x] **CA4.1** Vitest sur le fichier de cas partagé : `calcProgressLine` et `calcProgressTotals` appliqués aux lignes de E1, E2 et C2 telles que le serveur les renvoie donnent les mêmes à facturer, totaux et ventilation par taux que le backend ; `progressDiscountDefault` donne le pourcentage par défaut enregistré par le backend pour S2 de E1 et de C6.
- [x] **CA4.2** Contrôle `frontend` vert (`tsc`, vitest, build). Aucun composant modifié sauf besoin démontré par l'architecte.

### CA5. PDF et Factur-X
- [x] **CA5.1** Les trois factures de E1 et les trois de E2, validées : XML extrait du PDF réel rendu par la route HTTP, valides au validateur (`assert_valid`).
- [x] **CA5.2** Dans ces XML, recalculé depuis le XML : lignes Remise BT-129 = -1, BT-146 positif, BT-131 = -montant ; BT-106 = somme des BT-131 = HT de la facture en base ; par taux BT-116 = somme des BT-131 du taux et BT-117 = TVA du taux en base ; BT-110 = `total_vat`, BT-112 = `total_ttc` ; aucune BG-20.
- [x] **CA5.3** S1 de E2 : écran (vitest, CA4.1), base, HTML du PDF (gabarit réel par la route) et Factur-X donnent le même HT, la même TVA par taux (dont 15,67 à 5,5 %) et le même TTC, au centime.

### CA6. Documents figés, données existantes
- [x] **CA6.1** S1 de E2 validée et facturée, sa facture validée : après la création, la modification et la facturation de S2 et S3, leurs lignes, totaux, statut et numéro sont identiques à ceux relus juste après leur validation.
- [x] **CA6.2** Une situation validée insérée avec une remise de document en pourcentage et sa facture validée (C6 et C7 c) ne sont ni recalculées ni modifiées, par aucune lecture, aucun PDF, aucune tentative refusée.
- [x] **CA6.3** Aucune donnée existante modifiée (aucune situation, facture ni devis corrigé, aucun script de reprise), aucune migration. Si l'architecte estime une modification de structure nécessaire : arrêt et question à Emmanuel.

### CA7. Non-régression
- [x] **CA7.1** `test_progress_discount.py` (sauf CA1.2), `test_progress_discount_facturx.py`, `test_progress_vat.py`, `test_progress_cumulative.py`, `test_global_discount_*.py`, `test_facturx_*.py`, `test_executions.py` inchangés et verts ; la recopie d'une remise en pourcentage vers une commande (`test_commande_creee_a_l_acceptation_d_un_devis_remise`) inchangée.

### CA8. Fin
- [x] **CA8.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta` ; `usine.py verif` réussie. Rien n'est déployé.
- [x] **CA8.2** Specs à jour à la clôture (liste plus bas), tableau, fiche section 6.

## Livraison (clôture du 2026-12-16)

- **Commits** : T0 tests seuls `e7d3dfe` et `4b999ea` (zéros des cas écrits sans signe) ; T1 `3b922cd` (lignes Remise des devis à remise en pourcentage) ; T2 `2e9b41b` (refus P4.3). Base `6ea3c54`. Code : seul `backend/app/services/executions.py` modifié (`_market_discounts` lit `discount_type IN ('fixed', 'percent')`, `_refuse_double_discount`, message `DISCOUNT_PERCENT_IN_LINES`). Aucune migration, aucun composant d'écran, aucune donnée modifiée.
- **Preuve rouge puis verte (CA1)** : SHA rouge figé `4b999ea`, exécution `Verification` 49713936609, 26 tests rouges ; SHA final `2e9b41b`, exécution 49717967618 verte (backend 798 passés, frontend 413). `usine.py verif` réussie. T0, T1, T2 acceptées par le relecteur.
- **Dérogations** : D10 (réécriture de `test_devis_sans_remise_en_montant_sans_ligne_remise_c12` dans le commit rouge, admise par Emmanuel) ; lignes `Derogation-usine` sur T1 et T2 (zone critique sans test dans le commit, preuve par le SHA rouge).
- **Écarts et remarques du relecteur** :
  1. Le refus P4.3 à la **facturation** (`invoice_execution`) et à la **duplication** n'est prouvé que par lecture du code : aucun test ne l'exerce (C7 couvre création, `PATCH` et `from-quote`).
  2. `update_execution` : si le corps porte un client d'une autre société et une remise de document en pourcentage sur un marché remisé en pourcentage, la réponse est 422 (P4.3) avant le 404 du contrôle de propriété. Aucune donnée de l'autre société n'est lue ni révélée (pas de fuite) ; ordre des refus seulement.
  3. Conséquence de P4.3 voulue mais à surveiller : une situation déjà validée qui porte **elle-même** une remise de document en pourcentage sur un marché remisé en pourcentage ne pourra plus être facturée (422). Comptage en lecture seule avant le déploiement (section suivante), attendu 0.
- **Non fait** : déploiement (attend l'autorisation d'Emmanuel et le comptage ci-dessous).

## Avant le déploiement (lecture seule, pour l'exploitant)
Requête en transaction `READ ONLY`, comptages seuls : situations (tout statut) à remise de document en pourcentage non nulle rattachées à un contrat ou à un devis ; situations brouillon d'un engagement dont un devis du marché a une remise en pourcentage. **Attendu** : 0 et 0 (aucune situation au 2026-12-14). Sinon : Emmanuel décide avant le déploiement (les premières tombent sur le refus C7 ; les secondes recevront leurs lignes Remise au prochain enregistrement, ce qui est voulu).

## Hors périmètre
- **Remise de ligne du marché ignorée** dans `total_contract` (R4) : sujet séparé, juste après (D8).
- **TVA par taux arrondie ligne par ligne** plutôt que sur la base du taux (Q4 de `remise-globale`) : gardée (D9).
- **Avancement de la Remise taux par taux** : la Remise suit l'avancement pondéré de **tout** le devis (règle 3 de `remise-situations`), pas celui de son taux ; si les lignes à 20 % avancent et celles à 10 % non, la Remise à 10 % est quand même déduite dans la situation. Total du chantier juste ; relevé RP1.
- **Ligne Remise d'un taux dont la base du devis est négative** (devis avec une ligne de déduction) : R_t négatif, ligne de facture à prix négatif (BR-27), même défaut latent qu'en montant ; relevé RP2.
- `create_from_execution` vers une situation, situation autonome, remise de document en montant, `by_origin` d'une remise de document : inchangés.
- **Libellé** : « Remise » sans le pourcentage (D4).

## Contrats touchés
- `POST /executions/from-quote/{id}` et `accept_quote` (situation) sur un devis à remise en pourcentage : situation sans remise de document, avec lignes Remise. `from-contract` : lignes Remise aussi pour les devis du marché à remise en pourcentage.
- Factures issues de ces situations : plus de remise de document, lignes Remise à quantité -1 ; `by_origin` possible (une ligne Remise par facture de son devis).
- Nouveau refus 422 (règle P4.3), un message nouveau, sans message d'écran (inatteignable par l'écran).
- Base : aucune modification attendue ; même identifiant de ligne source par couple (devis, taux) qu'en montant.

## Zones critiques concernées
Montants et TVA : `services/executions.py` (`_market_discounts`, `create_from_quote`, refus P4.3), éventuellement `services/quotes.py` (`accept_quote`). Facture électronique : `services/pdf.py`, a priori inchangé, vérifié par CA5. Chaque commit qui touche une zone critique contient un test, sauf dérogation motivée par la preuve rouge CA1 comme aux sujets précédents.

## Specs de référence concernées (clôture)
- `docs/Agent/01 - Vision & Modules.md`, « Remise globale » (ligne 231 : « Une remise de devis en pourcentage reste recopiée sur la situation par `from-quote` » devient faux).
- `docs/Agent/15 - Contrats & Situations.md`, « Remise en montant du BPU ou d'un avenant » (ligne 183 : « Une remise du BPU en pourcentage n'est pas reprise » devient faux).
- `docs/Agent/18 - Documents d'Execution.md`, « Remise globale d'un document d'execution » (lignes 239 à 243, RB3) et section des lignes Remise ; refus P4.3.
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : lignes Remise de situation, si le texte les limite aux remises en montant.
- `docs/Agent/06 - Facturation Électronique.md` : seulement si le Factur-X change (attendu : non).
- `docs/usine/TABLEAU.md` (RB3, RS2, Q3 de `remise-situations`), fiche section 6.

## Décisions prises pour vous
- **D1. Même mécanisme que la remise en montant** (lignes Remise) plutôt que recopier le pourcentage sur chaque situation. Raison : c'est le seul qui garantit la somme des factures égale au devis au centime (C2), qui ne remise pas les lignes ajoutées à la main et qui permet `by_origin` ; il réutilise le code livré. Conséquence : une situation depuis un devis seul ne porte plus de remise de document.
- **D2. Ventilation du devis** : R_t = remise que le devis imprime pour chaque taux (règle P2), calculée une fois sur le devis, jamais sur la situation. Raison : le client a accepté ces montants.
- **D3. Mêmes règles de pourcentage par défaut, de saisie et de refus qu'en montant** (D3 à D5, D9 de `remise-situations`) : l'utilisateur peut avancer la remise plus vite ou plus lentement que le chantier, elle est forcée à 100 % quand le marché est terminé. Raison : cohérence demandée par Emmanuel ; un seul comportement à l'écran.
- **D4. Libellé « Remise »** sans le pourcentage. Raison : sur la facture, « Remise 5 % (30% -> 70%) » mêlerait deux pourcentages ; le pourcentage de la remise reste lisible sur le devis.
- **D5. Double remise refusée** (règle P4.3), y compris pour un chantier commencé par `from-quote` avant ce sujet. Raison : la plus prudente ; sans ce refus, la remise déjà déduite sur les premières factures le serait une seconde fois. Lecture seule avant déploiement pour s'assurer qu'aucun chantier n'est concerné.
- **D6. Chantier commencé depuis un contrat** (remise perdue sur les factures déjà émises) : rien n'est corrigé sur les factures émises ; la remise est rattrapée par les lignes Remise des situations suivantes, au plus tard à la dernière (C6). Raison : aucune facture validée ne se modifie ; le total du chantier redevient juste.
- **D7. TVA ligne par ligne**, comme la remise en montant (règle 6 et D6 de `remise-situations`), protégée par CA0. Raison : aucun montant d'aucune autre facture ne change ; la remise réduit bien la base HT de chaque taux avant la TVA, à l'arrondi d'un centime près (question 2).
- **D8. Remises de ligne ignorées par les situations (question 1, R4)** : réponse par défaut transmise le 2026-12-16 par l'orchestrateur, Emmanuel n'ayant pas répondu. Traitées dans un sujet séparé, juste après. Ce sujet ne les corrige pas et ne s'appuie pas sur leur absence d'une façon qui fausserait un montant de plus (contrainte de « Remise en pourcentage et remises de ligne », C5).
- **D9. Centime de TVA par taux (question 2, Q4)** : réponse par défaut transmise le 2026-12-16 par l'orchestrateur. TVA calculée ligne par ligne, acceptée par le validateur (CA0), HT exact.
- **D10. Réécriture d'un test existant** (CA1.2) : `test_devis_sans_remise_en_montant_sans_ligne_remise_c12` fige l'ancien comportement ; sa réécriture dans le commit rouge est une dérogation acceptée par Emmanuel.

## Questions

### Bloquantes
Aucune.

### Non bloquantes (tranchées par défaut le 2026-12-16, D8 et D9)
1. **Remises de ligne oubliées dans les situations.** **Tranchée par défaut (D8)** : sujet séparé, juste après ; ce sujet ne s'appuie pas sur leur absence. Aujourd'hui, une remise accordée sur une ligne du devis n'est pas reprise dans les situations. Exemple : une ligne de 6 000 € remisée de 50 % (3 000 €) et une ligne de 3 000 € ; le devis vaut 6 000 € HT avant remise globale, mais les situations facturent 9 000 € à la fin du chantier. Ce défaut existe avec ou sans remise globale ; la remise en pourcentage, elle, est bien calculée sur 6 000 €. **Réponse par défaut** : non corrigé dans ce sujet (cela change les montants de toutes les situations avec remises de ligne) ; sujet séparé, à lancer juste après, en priorité.
2. **Un centime de TVA par taux.** **Tranchée par défaut (D9)** : TVA ligne par ligne gardée. Sur la situation 1 du chantier à trois taux, Kerpta calcule la TVA à 5,5 % ligne par ligne : 16,50 - 0,83 = 15,67 €, alors que 5,5 % de la base remisée de 285 € donnent 15,68 €. **Réponse par défaut** : on garde le calcul ligne par ligne, comme pour la remise en montant et toutes les factures (le contrôle officiel l'accepte) ; la HT, elle, est exacte. Si vous voulez la TVA calculée sur la base de chaque taux, ce sera un sujet séparé pour toutes les factures (question Q4 de la remise globale, déjà en attente).

## Relevés hors périmètre (pour le tableau)
- **RP1. Remise qui suit l'avancement de tout le devis, pas de son taux** (pourcentage comme montant) : dans une situation où seules les lignes d'un taux avancent, la Remise des autres taux est déduite quand même (base négative possible sur un taux). Total du chantier juste.
- **RP2. Ligne Remise positive** pour un taux dont la base du devis est négative : facture à prix unitaire négatif (BR-27), en montant comme en pourcentage ; non essayé.

## Journal
- 2026-12-16 : création (usine-analyste, mode 1), d'après la demande d'Emmanuel du 2026-12-16 (« SUJET 2 ») transmise par l'orchestrateur, et le code de `beta` à `54b8822`. Exemple d'Emmanuel confirmé dans le code (constat 1) ; dérive d'un centime de `from-quote` relevée (constat 2, C2). Exemples E1, E2, C1 à C10 calculés au centime. Décisions D1 à D7 ; deux questions non bloquantes. Remplace la question 3 de `remise-situations` et les relevés RB3 / RS2 pour la remise en pourcentage. Statut « prête ».
- 2026-12-16 : questions 1 et 2 tranchées par défaut (D8, D9), réponses transmises par l'orchestrateur, Emmanuel n'ayant pas répondu ; dérogation de CA1.2 notée (D10, acceptée par Emmanuel). Ajustements (usine-analyste, mode 2) : C5 n'affirme plus que les lignes Remise (plus de HT faux à 8 700,00 figé) ; contrainte de non-dépendance à R4 écrite ; CA6.3 sans migration possible (demande d'Emmanuel). Section renommée « Décisions prises pour vous ». Statut « prête à planifier ».
- 2026-12-16 : clôture (usine-analyste, mode 3) sur `2e9b41b` : critères cochés, section Livraison (preuves, dérogations, trois remarques du relecteur), specs 01, 15, 18 et tableau mis à jour. Statut « livrée sur `beta`, non déployée ».
