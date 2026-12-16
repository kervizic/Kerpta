# Remises de ligne dans les situations d'avancement
Statut : livrée (sur `beta` à `857fa1c`, relue, contrôles verts, **non déployée** ; lecture seule de « Données existantes » à lancer avant tout déploiement, sur autorisation d'Emmanuel)

Demande d'Emmanuel du 2026-12-16 (« SUJET 1 », montant faux, prioritaire), transmise mot pour mot par l'orchestrateur, voie complète, zones critiques « Montants et TVA » et « Facture électronique ». Répond au relevé R4 du tableau (= RS3 de `remise-situations`, question 1 et D8 de `remise-pourcentage-situations`). Avancé sans validation préalable de la spec, à la demande d'Emmanuel : les détails qu'il ne tranche pas sont dans « Décisions prises pour vous ». Prolonge `docs/usine/cumul-situations/spec.md` (règle du cumul), `docs/usine/remise-situations/spec.md` et `docs/usine/remise-pourcentage-situations/spec.md` (lignes Remise), dont tout ce qui n'est pas écrit ici reste vrai.

## Besoin
L'artisan qui a accordé une remise sur une ligne de son devis (ou de son BPU, ou d'un avenant) et facture le chantier en situations d'avancement a besoin que chaque situation facture cette ligne à son prix remisé.
Aujourd'hui la remise de ligne est oubliée : un devis de 6 000,00 € HT (une ligne de 6 000,00 € remisée de 50 %, une ligne de 3 000,00 €) est facturé 9 000,00 € HT à la fin du chantier.
À 100 %, la somme des factures doit égaler le total HT du marché, au centime, toutes remises comprises, aucune appliquée deux fois ni oubliée ; règle d'Emmanuel : « Remise sur ht avant calcul de la tva !! ».

## Constat avant correction, lu dans le code (`beta`, `27f2a50`)

Numéros de ligne de `27f2a50`. Non essayé sur le serveur.

1. **Montant du marché d'une ligne.** `create_from_quote` (`services/executions.py`, lignes 1100 à 1118 ; route `from-quote` et `accept_quote`) et `create_from_contract` (lignes 1320 à 1339) posent `total_contract` = arrondi(quantité x prix unitaire), **sans** la remise de ligne du devis, et une remise de ligne 0 sur la ligne de situation. **Confirme l'exemple d'Emmanuel.**
2. **Une ligne de situation sait porter une remise de ligne** (règle 9 de la spec 18) : HT = arrondi(à facturer x (1 - remise / 100)), refait à chaque situation. Ce mécanisme ne sert aujourd'hui qu'aux situations saisies par l'API ; l'écran envoie toujours `discount_percent: 0` (`frontend/src/lib/executions.ts`, `buildExecutionPayload`, ligne 320) et affiche `total_contract` tel que le serveur le rend (`ProgressLineEditor`, `calcProgressLine`).
3. **Lignes Remise** (remise globale en montant ou en pourcentage) : R_t est calculé sur les HT enregistrés des lignes du devis (`_market_discounts`, lignes 352 à 361, `ql.total_ht`), donc **après** remises de ligne. Elles ne dépendent pas du défaut. Leur pourcentage par défaut (`_discount_default`, lignes 423 à 441) et le refus « la remise déduite dépasse les travaux » (`_check_discount_lines`, lignes 486 à 502) lisent, eux, les `total_contract` et les HT des lignes du marché de la situation, aujourd'hui surévalués.
4. **HT d'une ligne de devis** : `quote_lines.total_ht` = arrondi(quantité x prix x (1 - remise / 100)), ROUND_HALF_UP (`services/quotes.py`, `_calc_line`, lignes 22 à 33 ; recopié tel quel par la duplication ; import IA : remise 0, `document_import.py` ligne 54). Les totaux du devis sont la somme de ces HT, moins la remise globale (`compute_document_totals`).
5. **Facture issue** (`invoice_execution`, lignes 1427 à 1462) : quantité 1, prix = à facturer, remise de ligne = celle de la ligne de situation (0 depuis `from-quote` et `from-contract`).
6. **Factur-X** (`services/pdf.py`, lignes 645 à 660) : BT-146 (prix net) = prix unitaire enregistré, BT-129 = quantité, BT-131 = HT de ligne ; aucun prix brut (BT-148), aucun rabais sur prix (BT-147), aucune remise de ligne (BG-27).
7. **Contrat** : `total_budget` = somme des HT nets des devis acceptés (remises comprises) ; `total_invoiced` = somme des HT des situations facturées. Avec des remises de ligne, `total_invoiced` dépasse aujourd'hui `total_budget` en fin de chantier.
8. **Données** : lecture du serveur de test du 2026-12-14 (spec `remise-situations`, constat 12) : aucune situation, aucun contrat. Non relu depuis.

## Comportement attendu

### Règle L1. Montant du marché d'une ligne
Le montant du marché (`total_contract`) d'une ligne de situation créée depuis une ligne de devis (BPU, avenant accepté, devis source ; par `from-contract`, `from-quote` ou `accept_quote`) est **le HT de cette ligne de devis tel que le devis l'a enregistré et l'imprime** : arrondi(quantité x prix x (1 - remise de ligne / 100)), ROUND_HALF_UP, une seule fois, sur le devis. Ce n'est jamais recalculé sur la situation. Sans remise de ligne, il est égal à celui d'aujourd'hui.

### Règle L2. Une seule représentation de la remise de ligne
La remise de ligne n'existe qu'une fois : **dans le montant du marché**. La ligne de situation garde une remise de ligne **0** (`discount_percent`), comme aujourd'hui, et sa ligne de facture aussi. Conséquence : chaque situation facture la ligne par la règle du cumul déjà livrée, inchangée (cumulé = arrondi(montant du marché x % / 100), à facturer = cumulé - déjà facturé), et à 100 % la somme facturée de la ligne vaut exactement son HT sur le devis.

**Refus nouveau** (422, rien n'est écrit, aucun numéro consommé) : une ligne du marché (Vocabulaire de `remise-situations` : ligne dont l'identifiant de ligne source est une ligne d'un devis du marché de la situation, hors ligne Remise) envoyée avec une remise de ligne non nulle, à la création (`POST /executions`, duplication) ou à la modification d'un brouillon (`PATCH`). Message : « Ligne n : la remise de cette ligne du marché est déjà comprise dans son montant ; elle ne peut pas porter de remise de ligne. » (`n` = rang envoyé, règle existante). Inatteignable depuis l'écran (constat 2), sans message d'écran. Inchangé : une ligne de situation qui n'est pas une ligne du marché (situation autonome, ligne ajoutée à la main) garde la règle 9 de la spec 18 (HT = arrondi(à facturer x (1 - remise / 100))).

### Règle L3. Remise globale du devis
Inchangée : lignes Remise de `remise-situations` et `remise-pourcentage-situations`, R_t calculé sur les bases du devis **après** remises de ligne (constat 3). Avec L1, les lignes du marché portent les mêmes bases : à la fin du chantier, somme des lignes du marché d'un taux = B_t, somme des lignes Remise du taux = -R_t, HT facturé = HT du devis. Aucune remise n'est comptée deux fois : la remise de ligne réduit la base, la remise globale est calculée sur cette base réduite, une seule fois, sur le devis.

Le pourcentage par défaut de la Remise (règle 3 de `remise-situations`, avancement pondéré par `total_contract`) et le refus « la remise déduite dépasse les travaux » s'appliquent désormais aux montants remisés des lignes : la Remise suit l'avancement de ce qui est réellement facturé (cas C6). Formules inchangées.

### Règle L4. TVA
Inchangée : TVA de chaque ligne = arrondi(HT remisé à facturer x taux), TVA du taux = somme de ses lignes (règle 6 de `remise-situations`, D9 de `remise-pourcentage-situations`). La remise de ligne réduit donc le HT avant la TVA. La somme des TVA des factures d'un chantier peut différer d'un centime par taux de celle du devis (V6) ; le HT, lui, est exact.

### Règle L5. Ce qui n'est jamais recalculé
Règle 8 de `remise-situations`, inchangée : une situation `validated` ou `invoiced`, une facture validée et leurs lignes ne sont jamais recalculées (lecture, PDF, Factur-X, facturation, situation suivante) ; une situation suivante lit leurs montants enregistrés comme précédent. Un brouillon enregistré avant le correctif garde son montant du marché enregistré, y compris quand l'écran le renvoie (constat 2) : il n'est pas corrigé (question 2).

### Règle L6. Pré-remplissage d'une ligne déjà facturée au-delà de son cumul
Règle de pré-remplissage existante (spec 18, « Contrat -> Situation ») : `from-contract` et `from-quote` créent la situation avec chaque ligne du marché au pourcentage de la situation précédente (« % précédent »). Dans un chantier ordinaire, ce pourcentage donne exactement le déjà facturé : la situation pré-remplie ne facture rien. Ce n'est plus vrai pour une ligne d'un chantier facturé avant la correction : son montant du marché a baissé (L1), le cumul au % précédent est inférieur au déjà facturé, et le refus existant « montant cumulé inférieur au déjà facturé » bloquerait toute situation, quel que soit l'avancement (constat du développeur après T1, cas C4).

Désormais, au pré-remplissage par `from-contract` ou `from-quote` (donc aussi `accept_quote`), pour chaque ligne du marché dont le montant du marché est **positif** :
- si arrondi(montant du marché x % précédent / 100) >= déjà facturé : inchangé, la ligne est pré-remplie au % précédent ;
- sinon, si le montant du marché >= déjà facturé (100 % couvre le déjà facturé) : la ligne est pré-remplie au **plus petit pourcentage au centième** dont le cumulé, arrondi comme aujourd'hui (ROUND_HALF_UP à 2 décimales), est supérieur ou égal au déjà facturé. Ce pourcentage est supérieur au % précédent et au plus 100 ; l'à facturer pré-rempli de la ligne est positif ou nul, et vaut 0,00 dans les exemples (C4, C10) ;
- sinon (déjà facturé supérieur au montant du marché, chantier surfacturé) : inchangé, la ligne est pré-remplie au % précédent, et le refus existant s'applique avec son message actuel, calculé à ce % précédent (C5).

Le % précédent de la ligne (`previous_pct`), son déjà facturé et la règle du cumul (cumulé arrondi, puis différence) ne changent pas ; aucun montant déjà facturé n'est touché. Le pourcentage pré-rempli n'est qu'une valeur de départ : un `PATCH` ou un `POST /executions` reste soumis aux refus existants, inchangés (un pourcentage dont le cumul est inférieur au déjà facturé reste refusé). Lignes Remise, lignes à montant du marché nul ou négatif, `POST /executions`, `PATCH`, duplication : inchangés. Avec une remise globale sur le devis, la ligne Remise garde son pourcentage par défaut actuel (règle 3 de `remise-situations`), calculé sur les pourcentages pré-remplis ; la création peut alors être refusée par le refus existant « la remise déduite dans cette situation dépasse les travaux facturés » (C11, limite connue, question 2).

### À l'écran
Rien de nouveau. Le « total contrat » d'une ligne affiche le montant remisé rendu par le serveur ; à facturer, totaux et pourcentage par défaut de la Remise sont calculés par les fonctions existantes (`calcProgressLine`, `calcProgressTotals`, `progressDiscountDefault`) sur ces valeurs.

### Facture, PDF et Factur-X
Aucun changement de construction. La ligne de facture d'une ligne du marché remisée a quantité 1, prix unitaire = à facturer remisé, remise de ligne 0, libellé inchangé « désignation (x% -> y%) ». Dans le Factur-X : BT-129 = 1, BT-146 = BT-131 = à facturer remisé (positif pour une ligne positive, BR-27 respectée), ni BT-147, ni BT-148, ni BG-27 ; la remise de ligne n'apparaît pas comme un montant séparé (question 1). Les règles de cohérence existantes (BT-106 = somme des BT-131, BT-116 par taux, BT-110, BT-112) restent vérifiées par le validateur.

## Exemples de référence (euros HT sauf mention)

Parcours : contrat dont le BPU est le devis (`from-contract`, le chemin de l'écran), sauf mention ; lignes du marché envoyées au pourcentage indiqué, ligne Remise non envoyée (défaut) ; validation ; facture `global` ; facture validée avant la situation suivante. Montants « à facturer / TVA de la ligne ».

Deux marchés :
- **M1, un taux** (exemple d'Emmanuel) : L1 « Charpente » 1 x 6 000,00 à 20 %, remise de ligne 50 % (HT 3 000,00) ; L2 « Couverture » 1 x 3 000,00 à 20 % (HT 3 000,00). Bases : 20 % : 6 000,00.
- **M3, trois taux** : L1 « Charpente » 1 x 6 000,00 à 20 %, remise de ligne 50 % (3 000,00) ; L2 « Couverture » 1 x 3 000,00 à 10 % (3 000,00) ; L3 « Isolation » 1 x 1 000,00 à 5,5 %, remise de ligne 10 % (900,00). Bases : 3 000,00 / 3 000,00 / 900,00 ; somme 6 900,00.

### V1. M1 sans remise globale (exemple d'Emmanuel tel quel)
Devis : HT 6 000,00, TVA 1 200,00, TTC 7 200,00. Montants du marché : 3 000,00 et 3 000,00.

| Situation | L1 | L2 | HT | TVA | TTC |
|---|---|---|---|---|---|
| S1 (30 %) | 900,00 / 180,00 | 900,00 / 180,00 | 1 800,00 | 360,00 | 2 160,00 |
| S2 (70 %) | 1 200,00 / 240,00 | 1 200,00 / 240,00 | 2 400,00 | 480,00 | 2 880,00 |
| S3 (100 %) | 900,00 / 180,00 | 900,00 / 180,00 | 1 800,00 | 360,00 | 2 160,00 |
| Somme | 3 000,00 | 3 000,00 | **6 000,00** | 1 200,00 | 7 200,00 |

Aujourd'hui : montants du marché 6 000,00 et 3 000,00 ; S1 HT 2 700,00, TVA 540,00, TTC 3 240,00 ; somme 9 000,00 / 1 800,00 / 10 800,00.

### V2. M1 avec remise globale de 5 %
R_20 = arrondi(6 000,00 x 5 %) = 300,00. Devis : HT 5 700,00, TVA 1 140,00, TTC 6 840,00. Ligne Remise « Remise », -300,00, 20 %.

| Situation | L1 | L2 | Remise | HT | TVA | TTC |
|---|---|---|---|---|---|---|
| S1 (30 %) | 900,00 / 180,00 | 900,00 / 180,00 | -90,00 / -18,00 | 1 710,00 | 342,00 | 2 052,00 |
| S2 (70 %) | 1 200,00 / 240,00 | 1 200,00 / 240,00 | -120,00 / -24,00 | 2 280,00 | 456,00 | 2 736,00 |
| S3 (100 %) | 900,00 / 180,00 | 900,00 / 180,00 | -90,00 / -18,00 | 1 710,00 | 342,00 | 2 052,00 |
| Somme | 3 000,00 | 3 000,00 | -300,00 | **5 700,00** | 1 140,00 | 6 840,00 |

Aujourd'hui : S1 HT 2 610,00 ; somme 8 700,00 (C5 de `remise-pourcentage-situations`). `contracts.total_invoiced` après chaque facture : 1 710,00, 3 990,00, 5 700,00 = `total_budget`.

### V3. M1 avec remise globale en montant de 250,00
R_20 = 250,00. Devis : HT 5 750,00, TVA 1 150,00, TTC 6 900,00. Ligne Remise -250,00, 20 %.

| Situation | L1 | L2 | Remise | HT | TVA | TTC |
|---|---|---|---|---|---|---|
| S1 (30 %) | 900,00 / 180,00 | 900,00 / 180,00 | -75,00 / -15,00 | 1 725,00 | 345,00 | 2 070,00 |
| S2 (70 %) | 1 200,00 / 240,00 | 1 200,00 / 240,00 | -100,00 / -20,00 | 2 300,00 | 460,00 | 2 760,00 |
| S3 (100 %) | 900,00 / 180,00 | 900,00 / 180,00 | -75,00 / -15,00 | 1 725,00 | 345,00 | 2 070,00 |
| Somme | 3 000,00 | 3 000,00 | -250,00 | **5 750,00** | 1 150,00 | 6 900,00 |

### V4. M3 sans remise globale
Devis : HT 6 900,00 ; TVA 600,00 + 300,00 + 49,50 = 949,50 ; TTC 7 849,50.

| Situation | L1 20 % | L2 10 % | L3 5,5 % | HT | TVA | TTC |
|---|---|---|---|---|---|---|
| S1 (30 %) | 900,00 / 180,00 | 900,00 / 90,00 | 270,00 / 14,85 | 2 070,00 | 284,85 | 2 354,85 |
| S2 (70 %) | 1 200,00 / 240,00 | 1 200,00 / 120,00 | 360,00 / 19,80 | 2 760,00 | 379,80 | 3 139,80 |
| S3 (100 %) | 900,00 / 180,00 | 900,00 / 90,00 | 270,00 / 14,85 | 2 070,00 | 284,85 | 2 354,85 |
| Somme | 3 000,00 / 600,00 | 3 000,00 / 300,00 | 900,00 / 49,50 | **6 900,00** | 949,50 | 7 849,50 |

Ventilation par taux (base / TVA) de chaque situation et de sa facture = colonnes L1, L2, L3. Aujourd'hui : somme 10 000,00 HT.

### V5. M3 avec remise globale de 5 %
R_t = arrondi(B_t x 5 %) : 150,00 / 150,00 / 45,00 (somme 345,00). Devis : bases nettes 2 850,00 / 2 850,00 / 855,00, HT 6 555,00 ; TVA 570,00 + 285,00 + 47,03 (arrondi de 47,025) = 902,03 ; TTC 7 457,03. Lignes Remise « Remise TVA 20 % » (-150,00), « Remise TVA 10 % » (-150,00), « Remise TVA 5,5 % » (-45,00).

Lignes Remise (à facturer / TVA) : S1 et S3 : -45,00 / -9,00 ; -45,00 / -4,50 ; -13,50 / -0,74 (-0,7425). S2 : -60,00 / -12,00 ; -60,00 / -6,00 ; -18,00 / -0,99. Lignes du marché : celles de V4.

| Situation | 20 % | 10 % | 5,5 % | HT | TVA | TTC |
|---|---|---|---|---|---|---|
| S1 (30 %) | 855,00 / 171,00 | 855,00 / 85,50 | 256,50 / 14,11 | 1 966,50 | 270,61 | 2 237,11 |
| S2 (70 %) | 1 140,00 / 228,00 | 1 140,00 / 114,00 | 342,00 / 18,81 | 2 622,00 | 360,81 | 2 982,81 |
| S3 (100 %) | 855,00 / 171,00 | 855,00 / 85,50 | 256,50 / 14,11 | 1 966,50 | 270,61 | 2 237,11 |
| Somme | 2 850,00 / 570,00 | 2 850,00 / 285,00 | 855,00 / 47,03 | **6 555,00** | 902,03 | 7 457,03 |

Somme des factures = devis au centime, HT, TVA par taux et TTC.

### V6. M3 avec remise globale en montant de 500,00
Ventilation du devis (règle 5 de la spec 01, sur les bases après remises de ligne ; reliquat au taux de plus grande base, à égalité le plus élevé : 20 %) : 10 % : arrondi(500 x 3 000 / 6 900) = 217,39 ; 5,5 % : arrondi(500 x 900 / 6 900) = 65,22 ; 20 % : 500,00 - 282,61 = 217,39. Devis : bases nettes 2 782,61 / 2 782,61 / 834,78, HT 6 400,00 ; TVA 556,52 + 278,26 + 45,91 = 880,69 ; TTC 7 280,69.

Lignes Remise (cumulé ; à facturer ; TVA) :

| | Remise TVA 20 % (-217,39) | Remise TVA 10 % (-217,39) | Remise TVA 5,5 % (-65,22) |
|---|---|---|---|
| S1 | -65,22 (-65,217) ; -65,22 ; -13,04 | -65,22 ; -65,22 ; -6,52 | -19,57 (-19,566) ; -19,57 ; -1,08 (-1,07635) |
| S2 | -152,17 (-152,173) ; -86,95 ; -17,39 | -152,17 ; -86,95 ; -8,70 (-8,695) | -45,65 (-45,654) ; -26,08 ; -1,43 |
| S3 | -217,39 ; -65,22 ; -13,04 | -217,39 ; -65,22 ; -6,52 | -65,22 ; -19,57 ; -1,08 |

Lignes du marché : celles de V4.

| Situation | 20 % | 10 % | 5,5 % | HT | TVA | TTC |
|---|---|---|---|---|---|---|
| S1 (30 %) | 834,78 / 166,96 | 834,78 / 83,48 | 250,43 / 13,77 | 1 919,99 | 264,21 | 2 184,20 |
| S2 (70 %) | 1 113,05 / 222,61 | 1 113,05 / 111,30 | 333,92 / 18,37 | 2 560,02 | 352,28 | 2 912,30 |
| S3 (100 %) | 834,78 / 166,96 | 834,78 / 83,48 | 250,43 / 13,77 | 1 919,99 | 264,21 | 2 184,20 |
| Somme | 2 782,61 / 556,53 | 2 782,61 / 278,26 | 834,78 / 45,91 | **6 400,00** | 880,70 | 7 280,70 |

- Somme des HT = HT du devis (6 400,00), au centime ; par taux, bases égales à celles du devis.
- TVA à 20 % : 556,53 contre 556,52 sur le devis ; somme des TVA 880,70 contre 880,69 : un centime, effet connu de la TVA arrondie ligne par ligne (règle L4, D9 de `remise-pourcentage-situations`). En S2, la TVA à 10 % vaut 111,30 (somme des lignes) et non arrondi(1 113,05 x 10 %) = 111,31 : écart déjà accepté par le validateur (CA0 de `remise-situations`).

### E. Cas limites

| Cas | Parcours | Attendu |
|---|---|---|
| C1 Remise de ligne arrondie | Devis seul (`from-quote`) : 3 x 33,33 à 20 %, remise de ligne 12,5 % (HT du devis : arrondi(87,49125) = 87,49 ; TVA 17,50 ; TTC 104,99). S1 50 %, S2 100 % | Montant du marché 87,49. S1 : cumulé arrondi(43,745) = 43,75, TVA 8,75, TTC 52,50. S2 : 87,49 - 43,75 = 43,74, TVA 8,75 (8,748), TTC 52,49. Somme 87,49 / 17,50 / 104,99 = devis (aujourd'hui : 99,99 HT) |
| C2 Remise de ligne de 100 % | Contrat : L1 1 x 500,00 à 20 % remise de ligne 100 % (HT 0,00), L2 1 x 1 000,00 à 20 %. Une situation à 100 % | L1 : montant du marché 0,00, à facturer 0,00, gardée sur la situation et sur la facture (règle existante des lignes à 0,00). HT 1 000,00, TVA 200,00, TTC 1 200,00 (aujourd'hui 1 500,00 HT) |
| C3 Remise de ligne envoyée sur une ligne du marché | (a) `PATCH` d'une situation brouillon de V1 dont la ligne L1 (identifiant de ligne source de L1 du devis) porte `discount_percent` 50 ; (b) `POST /executions` d'une situation de même engagement avec cette ligne | 422 « Ligne 1 : la remise de cette ligne du marché est déjà comprise dans son montant ; elle ne peut pas porter de remise de ligne. » ; rien d'écrit, aucun numéro consommé. Une ligne ajoutée à la main (sans identifiant de ligne source) avec une remise de ligne reste acceptée (règle 9 de la spec 18) |
| C4 Chantier commencé avant le correctif | M1 sans remise globale. S1 insérée validée puis facturée comme aujourd'hui (montants du marché 6 000,00 et 3 000,00, 30 % : 1 800,00 + 900,00 = 2 700,00 / 540,00 / 3 240,00). S2 par `from-contract`, puis tout à 70 % ; S3 tout à 100 % | S2 à la création (règle L6) : 201 ; L1 pré-remplie à 60 % (30 % donnerait 900,00 < 1 800,00 ; 60 % donne 1 800,00), % précédent 30, cumulé 1 800,00, déjà facturé 1 800,00, à facturer 0,00 ; L2 pré-remplie à 30 % (900,00 = déjà facturé), à facturer 0,00 ; HT 0,00. S2 à 70 % : L1 % précédent 30, cumulé 2 100,00 - 1 800,00 = 300,00 ; L2 2 100,00 - 900,00 = 1 200,00 ; HT 1 500,00, TVA 300,00, TTC 1 800,00. S3 (pré-remplie à 70 % et 70 %, 2 100,00 = déjà facturé sur chaque ligne) : 900,00 + 900,00 = 1 800,00 / 360,00 / 2 160,00. Somme 6 000,00 / 1 200,00 / 7 200,00 = devis. S1 et sa facture inchangées |
| C5 Chantier déjà surfacturé | M1 ; S1 insérée validée puis facturée comme aujourd'hui à 60 % (L1 3 600,00, L2 1 800,00). `from-contract` | L1 : 100 % donne 3 000,00 < 3 600,00, la ligne reste au % précédent (60 %, cumulé 1 800,00, règle L6). 422 « Ligne 1 : le montant cumulé (1 800,00 €) est inférieur au déjà facturé (3 600,00 €). » (refus existant de `cumul-situations`) ; aucun document, aucun numéro consommé. Le chantier ne peut plus avoir de situation tant que la surfacturation n'est pas réglée (question 2) |
| C6 Pourcentage par défaut de la Remise | Marché de V2 ; S1 : L1 à 100 %, L2 à 0 %, Remise non envoyée | Défaut de la Remise = avancement pondéré par les montants remisés : (3 000 x 100 + 3 000 x 0) / 6 000 = 50,00 (aujourd'hui 66,67, pondéré par 6 000 et 3 000). Remise -150,00 / -30,00 ; L1 3 000,00 / 600,00 ; L2 0,00 ; HT 2 850,00, TVA 570,00, TTC 3 420,00 |
| C7 Avenant remisé, `by_origin` | Contrat : BPU = M1 ; avenant accepté, une ligne 1 x 2 000,00 à 20 % remise de ligne 25 % (HT 1 500,00). S1 tout à 50 %, facturée `by_origin` | Deux factures : BPU HT 3 000,00, TVA 600,00 ; avenant HT 750,00, TVA 150,00 |
| C8 Brouillon enregistré avant le correctif | M1 ; situation brouillon insérée avec les montants du marché d'aujourd'hui (6 000,00, 3 000,00) ; `GET`, puis `PATCH` des lignes telles que relues (comme l'écran) | Montants du marché enregistrés inchangés (6 000,00) : rien n'est corrigé (règle L5, question 2) |
| C9 Sans remise de ligne | Marchés de `cumul-situations`, `remise-situations` E1 et E2, `remise-pourcentage-situations` E1 et E2 | Montants identiques à aujourd'hui (tests existants verts, inchangés) |
| C10 Plus petit pourcentage au centième, `from-quote` | Devis seul : une ligne 1 x 45,00 à 20 %, remise de ligne 33,33 % (HT du devis : arrondi(30,0015) = 30,00). S1 insérée validée puis facturée comme aujourd'hui (montant du marché 45,00, 22,22 % : cumulé arrondi(9,999) = 10,00, TVA 2,00). S2 par `from-quote`, puis à 100 % | S2 à la création : 201 ; ligne pré-remplie à 33,32 % (arrondi(30,00 x 33,32 %) = arrondi(9,996) = 10,00 >= 10,00 ; 33,31 % donne 9,99), % précédent 22,22, cumulé 10,00, à facturer 0,00. S2 à 100 % : 30,00 - 10,00 = 20,00, TVA 4,00. Somme 30,00 HT = devis |
| C11 Chantier commencé avant le correctif, avec remise globale (limite connue) | Marché de V2 (M1, remise globale 5 %, Remise -300,00). S1 insérée validée puis facturée comme aujourd'hui à 30 % (L1 1 800,00 sur 6 000,00, L2 900,00, Remise 30 % : -90,00). `from-contract` | L1 pré-remplie à 60 %, L2 à 30 % (règle L6), à facturer 0,00 ; défaut de la Remise (inchangé) = (3 000 x 60 + 3 000 x 30) / 6 000 = 45,00 %, cumulé -135,00, à facturer -45,00 : 422 « Ligne 3 : la remise déduite dans cette situation dépasse les travaux facturés ; baissez son pourcentage. » (refus existant) ; aucun document, aucun numéro consommé. Sans la règle L6 (code de T1, `ea06d33`), même chantier : 422 « Ligne 1 : le montant cumulé (900,00 €) est inférieur au déjà facturé (1 800,00 €). » Le chantier reste bloqué (question 2) |

## Critères d'acceptation

Tests backend sur la base jetable (fixtures `main_client` et `db`), montants envoyés en chaînes, relus en `Decimal`. Valeurs attendues de V1 à V6 et C1, C6 écrites une seule fois dans un **nouveau** fichier `frontend/src/lib/*.cases.json` lu par pytest et par vitest (`.claude/rules/testing.md`) ; `progressDiscount.cases.json` et `progressPercentDiscount.cases.json` ne sont pas modifiés (preuves figées des sujets précédents).

### CA1. Preuve du défaut (rouge avant, vert après, sans modification)
- [x] **CA1.1** Un commit qui ne contient que des tests est poussé sur `beta` avant toute correction ; son exécution `Verification` est rouge **sur des assertions** qui montrent l'état d'aujourd'hui, au moins : (a) V1 S1 : HT 2 700,00 au lieu de 1 800,00 ; (b) somme des trois factures de V1 : 9 000,00 au lieu de 6 000,00 ; (c) V2 : 8 700,00 au lieu de 5 700,00 ; (d) V4, V5, V6 ; (e) C3 : 201 au lieu de 422.
- [x] **CA1.2** Après correction, l'exécution du SHA final est verte et les fichiers du commit rouge sont identiques entre les deux SHA (`git diff <SHA rouge> <SHA final>` restreint à ces fichiers vide). La note de livraison donne les deux numéros d'exécution, le nombre d'échecs par job et la liste des tests rouges. Peuvent être verts avant : C8, C9, les tests vitest (l'écran ne change pas), CA6.
- [x] **CA1.3** Aucun test existant n'est retiré ni affaibli. Lecture faite par l'analyste : aucun test des sujets précédents n'affirme un montant de ligne du marché sans sa remise de ligne (voir « Tests des sujets précédents ») ; si le développeur en trouve un, il est réécrit **dans le commit rouge**, signalé comme dérogation dans la note de livraison et au compte rendu d'Emmanuel.

### CA2. Exemples d'Emmanuel
- [x] **CA2.1** V1 à V6 par le parcours de l'écran (`from-contract`, `PATCH` des lignes du marché sans la Remise, validation, facture `global`, facture validée) : montants du marché enregistrés, lignes (à facturer, TVA), totaux et ventilation par taux de chaque situation et de chaque facture, et somme des trois factures, exactement ceux des tableaux, au centime. La somme des HT des trois factures égale le HT du devis dans les six variantes.
- [x] **CA2.2** V2 et V5 par `from-quote` (devis sans contrat) : mêmes montants que CA2.1.
- [x] **CA2.3** `contracts.total_invoiced` vaut 1 710,00, 3 990,00, 5 700,00 après chaque facturation de V2 ; 5 700,00 = `total_budget`.
- [x] **CA2.4** Sur chaque ligne de situation venue du devis : `discount_percent` = 0 ; sur chaque ligne de facture issue : remise de ligne 0, quantité 1 (lignes Remise : quantité -1, inchangé).

### CA3. Cas limites
- [x] **CA3.1** C1 à C11 donnent exactement l'attendu de E ; pour un refus : code 422, message exact, aucun document, aucune ligne ni aucun total modifié, aucun numéro consommé. C1 à C9 sont prouvés par les tests du commit rouge (inchangés, CA1.2) ; l'état à la création de S2 de C4 (pourcentages pré-remplis, à facturer 0,00, HT 0,00), C10 et C11 (règle L6, ajoutée le 2026-12-16 après T1) le sont par des tests **nouveaux**, dans un fichier nouveau, hors des fichiers du commit rouge.
- [x] **CA3.2** `accept_quote(..., exec_type="progress")` sur le devis de V2 (service) : situation dont les montants du marché sont 3 000,00 et 3 000,00, avec sa ligne Remise -300,00.
- [x] **CA3.3** Isolation : aucune requête nouvelle sans filtre de société ; une ligne de devis d'une autre organisation ne donne jamais de montant du marché (même vérification que CA3.6 de `remise-situations`, sur un devis à remise de ligne).

### CA4. Écran
- [x] **CA4.1** Vitest sur le fichier de cas partagé : `calcProgressLine` et `calcProgressTotals` appliqués aux lignes de V1 à V6 et C1 telles que le serveur les renvoie donnent les mêmes à facturer, totaux et ventilation par taux que le backend ; `progressDiscountDefault` donne 50,00 pour C6, comme le backend.
- [x] **CA4.2** Contrôle `frontend` vert (`tsc`, vitest, build). Aucun composant ni fonction d'écran modifié, sauf besoin démontré par l'architecte.

### CA5. PDF et Factur-X
- [x] **CA5.1** Les factures validées de V1 à V6 : XML extrait du PDF réel rendu par la route HTTP, valides au validateur (`assert_valid`). Si le validateur en refuse une : arrêt avant de continuer, retour à l'analyste et à Emmanuel ; aucun montant n'est changé sans sa décision.
- [x] **CA5.2** Dans ces XML, recalculé depuis le XML : pour une ligne du marché remisée, BT-129 = 1, BT-146 = BT-131 = à facturer remisé, aucun BT-147, BT-148 ni BG-27 ; BT-106 = somme des BT-131 = HT de la facture en base ; par taux, BT-116 = somme des BT-131 du taux et BT-117 = TVA du taux en base ; BT-110 = `total_vat`, BT-112 = `total_ttc`.
- [x] **CA5.3** S2 de V6 : écran (vitest, CA4.1), base, HTML du PDF (gabarit réel par la route) et Factur-X donnent le même HT (2 560,02), la même TVA par taux (222,61 / 111,30 / 18,37) et le même TTC (2 912,30), au centime.

### CA6. Documents figés, données existantes
- [x] **CA6.1** S1 de V6 validée et facturée, sa facture validée : après la création, la modification et la facturation de S2 et S3, leurs lignes, totaux, statut et numéro sont identiques à ceux relus juste après leur validation.
- [x] **CA6.2** C4 et C8 : la situation insérée avec les montants d'aujourd'hui (validée et facturée, ou brouillon) et sa facture validée ne sont ni recalculées ni modifiées, par aucune lecture, aucun PDF, aucune création de situation suivante, aucune tentative refusée.
- [x] **CA6.3** Aucune donnée existante corrigée (aucune situation, facture, devis ni contrat modifié par un script ou une migration), **aucune migration**. Si l'architecte estime une modification de structure nécessaire : arrêt et question à Emmanuel (seule admise après son accord : migration qui ajoute des colonnes facultatives, réversible, testée, non appliquée au serveur).

### CA7. Non-régression
- [x] **CA7.1** `test_progress_discount.py`, `test_progress_discount_facturx.py`, `test_progress_percent_discount.py`, `test_progress_vat.py`, `test_progress_cumulative.py`, `test_global_discount_*.py`, `test_facturx_*.py`, `test_executions.py` inchangés et verts (seule exception admise : le commentaire de la ligne 180 de `test_progress_percent_discount.py`, devenu faux, peut être corrigé sans toucher à une assertion).

### CA8. Fin
- [x] **CA8.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta` ; `usine.py verif` réussie. Rien n'est déployé (aucun accès au serveur).
- [x] **CA8.2** Specs de référence à jour à la clôture (liste plus bas), tableau, fiche section 6.

## Tests des sujets précédents (point c de la demande)

Lus dans `backend/tests/` et `frontend/src/lib/` à `27f2a50` :
- `test_progress_discount.py::test_remise_ventilee_sur_les_bases_du_devis_remises_de_ligne_comprises_c8` et `test_progress_percent_discount.py::test_remise_calculee_sur_les_bases_apres_remises_de_ligne_c5` : seuls marchés à remise de ligne des tests existants ; ils n'affirment que les lignes Remise (montant, taux, pourcentage), dont le pourcentage par défaut reste le même (toutes les lignes au même %). **Restent vrais, non réécrits.** Le commentaire de la ligne 180 du second (« les lignes du marché ignorent leur remise de ligne (R4) ») devient faux (CA7.1).
- `test_progress_vat.py` : remises de ligne envoyées sur des lignes **sans** identifiant de ligne source (situations saisies par l'API) : règle 9 inchangée, non concernées par le refus C3.
- `test_progress_cumulative.py`, `test_global_discount_executions.py` (cas `B0`), `isolation_support.py`, cas partagés `progressDiscount.cases.json` et `progressPercentDiscount.cases.json` (hors C8 et C5 ci-dessus) : lignes de devis sans remise de ligne, montants inchangés.
- **Aucune réécriture prévue** ; aucune dérogation attendue.

## Données existantes (critère d'Emmanuel)

**Pourraient être faux** : toute situation (brouillon, validée ou facturée) dont une ligne vient d'une ligne de devis à remise de ligne non nulle ; les factures issues de ces situations ; `contracts.total_invoiced` des contrats concernés. Ce qui arrive après le déploiement, sans aucune correction :
- situation validée ou facturée, facture validée : inchangées (règle L5) ; la situation suivante est pré-remplie sans rien facturer sur une ligne déjà facturée au-delà de son cumul (règle L6), puis les situations suivantes facturent sur le montant remisé et rattrapent l'écart : la somme du chantier redevient juste à la dernière (C4, C10) ;
- même chantier, mais devis à remise globale : la création de la situation suivante est refusée par le refus existant sur la ligne Remise (C11, limite connue) ;
- ligne déjà facturée au-delà de son montant remisé : plus aucune situation possible sur le chantier (C5) ;
- brouillon : garde son montant d'aujourd'hui tant qu'il n'est pas supprimé et recréé (C8).

**Requête en lecture seule, à lancer plus tard sur le serveur** par l'orchestrateur ou l'exploitant, sur autorisation d'Emmanuel (l'usine n'a aucun accès) ; comptages seuls, aucun nom, aucun numéro :

```sql
BEGIN TRANSACTION READ ONLY;

-- 1. Situations dont une ligne du marché ignore la remise de ligne de son devis, par statut
SELECT ed.status,
       COUNT(DISTINCT ed.id) AS situations,
       COUNT(*)              AS lignes
FROM execution_documents ed
JOIN execution_lines el ON el.execution_document_id = ed.id
JOIN quote_lines ql     ON ql.id = el.source_line_id
JOIN quotes q           ON q.id = ql.quote_id AND q.organization_id = ed.organization_id
WHERE ed.exec_type = 'progress'
  AND ql.discount_percent <> 0
  AND el.total_contract <> ql.total_ht
GROUP BY ed.status
ORDER BY ed.status;

-- 2. Factures issues de ces situations, par statut de facture
SELECT inv.status, COUNT(DISTINCT inv.id) AS factures
FROM invoices inv
JOIN execution_documents ed ON ed.id = inv.execution_document_id
                           AND ed.organization_id = inv.organization_id
WHERE ed.exec_type = 'progress'
  AND EXISTS (
    SELECT 1
    FROM execution_lines el
    JOIN quote_lines ql ON ql.id = el.source_line_id
    JOIN quotes q       ON q.id = ql.quote_id AND q.organization_id = ed.organization_id
    WHERE el.execution_document_id = ed.id
      AND ql.discount_percent <> 0
      AND el.total_contract <> ql.total_ht)
GROUP BY inv.status
ORDER BY inv.status;

-- 3. Lignes du marché déjà facturées au-delà de leur HT remisé (chantiers bloqués, C5)
SELECT COUNT(*) AS lignes_surfacturees
FROM (
  SELECT ed.organization_id, el.source_line_id
  FROM execution_documents ed
  JOIN execution_lines el ON el.execution_document_id = ed.id
  JOIN quote_lines ql     ON ql.id = el.source_line_id
  JOIN quotes q           ON q.id = ql.quote_id AND q.organization_id = ed.organization_id
  WHERE ed.exec_type = 'progress'
    AND ed.status IN ('validated', 'invoiced')
    AND ql.discount_percent <> 0
  GROUP BY ed.organization_id, el.source_line_id
  HAVING ABS(SUM(el.line_invoice_amount)) > ABS(MAX(ql.total_ht))
) AS t;

-- 4. Lignes du marché qui portent une remise de ligne sur la situation (refus C3 au prochain enregistrement)
SELECT ed.status, COUNT(*) AS lignes
FROM execution_documents ed
JOIN execution_lines el ON el.execution_document_id = ed.id
JOIN quote_lines ql     ON ql.id = el.source_line_id
JOIN quotes q           ON q.id = ql.quote_id AND q.organization_id = ed.organization_id
WHERE ed.exec_type = 'progress'
  AND COALESCE(el.discount_percent, 0) <> 0
GROUP BY ed.status
ORDER BY ed.status;

ROLLBACK;
```

Lecture : la requête 1 compte les situations concernées (elle compte aussi une ligne dont l'utilisateur a changé le « total contrat » à la main sur un devis à remise de ligne) ; la 2, les factures ; la 3, les lignes qui bloqueront leur chantier ; la 4, les brouillons qui tomberont sur le refus C3. **Attendu** : aucune ligne rendue par 1, 2 et 4, et 0 en 3 (aucune situation au 2026-12-14). Sinon : question 2.

## Hors périmètre
- **Mention de la remise de ligne sur la facture de situation** (libellé, colonne, BG-27) : non ajoutée (question 1).
- **RP1, RP2, RS1** (Remise qui suit l'avancement de tout le devis ; Remise d'un taux à base négative ; ligne ordinaire à montant négatif facturée à prix négatif) : inchangés, au tableau.
- **Brouillons enregistrés avant le correctif** et **duplication d'une situation enregistrée avant** : recopient le montant du marché d'aujourd'hui (règle L5) ; aucune correction automatique (question 2).
- **`create_from_execution` vers une situation**, situation autonome, remise de document : inchangés.
- **TVA par taux arrondie ligne par ligne** (Q4 de `remise-globale`, D9 de `remise-pourcentage-situations`) : gardée.
- **`unit_price` d'une ligne de situation** : prix unitaire brut du devis recopié à la création, inutilisé dans les montants, remis à 0 par l'écran à l'enregistrement ; inchangé (relevé).

## Contrats touchés
- `POST /executions/from-contract/{id}`, `POST /executions/from-quote/{id}`, `accept_quote` (situation) : `total_contract` d'une ligne venue d'une ligne de devis = HT enregistré de cette ligne de devis (remise de ligne déduite) au lieu de quantité x prix. Lignes sans remise de ligne : inchangé.
- `POST /executions/from-contract/{id}`, `POST /executions/from-quote/{id}` (situation) : pourcentage pré-rempli d'une ligne dont le cumul au % précédent est inférieur au déjà facturé = plus petit pourcentage qui le couvre (règle L6) ; inchangé dans tous les autres cas, en particulier pour tout chantier ordinaire (cumul au % précédent = déjà facturé).
- `POST /executions`, `PATCH /executions/{id}`, duplication d'une situation : refus 422 nouveau (règle L2, C3), un message nouveau, sans message d'écran.
- Factures issues : montants des lignes du marché remisés ; forme inchangée.
- `contracts.total_invoiced` : égal à `total_budget` en fin de chantier, remises de ligne comprises.
- Base : aucune modification, aucune migration.

## Zones critiques concernées
Montants et TVA : `services/executions.py` (`create_from_quote`, `create_from_contract`, pré-remplissage L6, refus L2), éventuellement `services/quotes.py` (`accept_quote`, a priori inchangé). Facture électronique : `services/pdf.py`, a priori inchangé, vérifié par CA5. Chaque commit qui touche une zone critique contient un test, sauf dérogation motivée par la preuve rouge CA1, comme aux sujets précédents.

## Specs de référence concernées (clôture)
- `docs/Agent/18 - Documents d'Execution.md` : colonne `total_contract` (ligne 88, « Montant total du marche pour cette ligne » : préciser HT de la ligne de devis, remise de ligne déduite) ; section « Remise en montant du marché dans les situations », point « Limites » (ligne 332, « la remise de ligne du marche n'est pas comptee dans `total_contract` » devient faux) ; règles 4 et 9 (une ligne du marché porte une remise de ligne 0, refus L2) ; création depuis un devis ou un contrat ; tableau « Pre-remplissage "Creer depuis..." », ligne « Contrat -> Situation » (ligne 387 : « % cumule pre-rempli = % precedent » devient faux pour une ligne déjà facturée au-delà de son cumul, règle L6), et même règle pour « Devis -> Situation ».
- `docs/Agent/15 - Contrats & Situations.md` : montant d'une ligne de situation ; pré-remplissage du % cumulé (workflow, étape 2, règle L6).
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : « total contrat » d'une ligne de situation, si le texte le décrit comme quantité x prix.
- `docs/Agent/00 - Contexte Implémenté.md` : état réel des situations.
- `docs/Agent/02 - Base de Données.md` : description de `total_contract` (retard déjà relevé sur les anciennes tables).
- `docs/Agent/06 - Facturation Électronique.md` : seulement si le Factur-X change (attendu : non).
- `docs/usine/TABLEAU.md` (R4, RS3, question 1 de `remise-pourcentage-situations`), fiche section 6.

## Décisions prises pour vous
- **D1. La remise de ligne est dans le montant du marché de la ligne, et nulle part ailleurs** (règles L1 et L2), plutôt que recopiée comme remise de ligne de la situation. Raisons : (a) c'est la seule forme qui respecte la règle du cumul déjà livrée (arrondi une fois sur le cumul, puis différence) : recopier la remise sur la situation l'arrondirait à chaque situation, et la somme peut alors dépasser le devis (ligne de 3,03 € remisée de 50 %, soit 1,52 € sur le devis, facturée par tiers : 0,51 + 0,51 + 0,51 = 1,53 €) ; (b) l'écran envoie toujours une remise de ligne 0 et l'effacerait à chaque enregistrement (constat 2) ; (c) le Factur-X reste cohérent sans changement (prix net = montant de la ligne). Le montant est celui que le devis imprime pour la ligne : le client l'a accepté.
- **D2. Refus d'une remise de ligne sur une ligne du marché** (règle L2, C3) : protège l'API contre une remise appliquée deux fois. Inatteignable depuis l'écran. Les lignes ajoutées à la main gardent leur remise de ligne.
- **D3. Pourcentage par défaut de la Remise pondéré par les montants remisés** (règle L3, C6) : conséquence directe de D1, sans changer la formule ; la remise globale suit ce qui est réellement facturé.
- **D4. TVA ligne par ligne gardée** (règle L4) : comme pour toutes les factures et les sujets précédents ; le HT est exact, la TVA du chantier peut différer d'un centime par taux de celle du devis (V6), écart accepté par le validateur.
- **D5. Aucune donnée corrigée** : situations, factures, brouillons et contrats enregistrés restent tels quels ; un chantier commencé se rattrape aux situations suivantes (C4) ; un chantier déjà surfacturé est bloqué par le refus existant (C5) ; lecture seule avant le déploiement pour savoir si le cas existe (attendu : non).
- **D6. Pas de migration** : la règle n'a besoin d'aucune colonne nouvelle.
- **D7. Exemples à trois taux** : l'exemple d'Emmanuel n'a que deux lignes ; la variante à trois taux ajoute une ligne « Isolation » de 1 000,00 € à 5,5 % remisée de 10 %, et place « Couverture » à 10 %, pour exercer deux remises de ligne à deux taux différents. Remise en montant choisie : 250,00 € (un taux), 500,00 € (trois taux, pour exercer la ventilation au prorata).
- **D8. Aucun test des sujets précédents réécrit** (lecture faite, point c) ; seul le commentaire devenu faux de `test_progress_percent_discount.py` (ligne 180) peut être corrigé.
- **D9. Pré-remplissage au plus petit pourcentage qui couvre le déjà facturé** (règle L6, 2026-12-16, après T1). Constat du développeur : avec L1, `from-contract` pré-remplit au % précédent une ligne dont le cumul tombe sous le déjà facturé, et le refus existant bloque toute situation d'un chantier commencé avant la correction (C4 inatteignable), alors que C5 attend ce même refus. Retenu : relever le seul pourcentage pré-rempli de cette ligne, au plus petit pourcentage au centième qui couvre le déjà facturé, si 100 % le couvre ; sinon rien ne change et le refus existant s'applique (C5). Raisons : (a) la situation pré-remplie garde la propriété d'aujourd'hui, elle ne facture rien sur la ligne (à facturer 0,00 dans C4 et C10) : rien n'est facturé sans que l'utilisateur saisisse un avancement ; (b) aucun montant déjà facturé, aucun % précédent, aucune règle de cumul ni aucun refus ne change ; (c) rien ne change pour un chantier ordinaire (cumul au % précédent = déjà facturé) : tests existants inchangés ; (d) C4 et C5, tels qu'écrits dans les tests de T0, passent sans modification. Écartées : ne pas appliquer le refus au pré-remplissage (enregistrerait un brouillon à facturer négatif, et C5 attend le refus) ; pré-remplir à 100 % (facturerait tout le reste par défaut, 1 200,00 € sur L1 dans C4, et changerait le message de C5) ; corriger la situation enregistrée (interdit, règle L5). Non retenu : faire suivre aussi la ligne Remise (C11) ; cas attendu inexistant (aucune situation au 2026-12-14), il coûterait une règle de plus sur le défaut de la Remise ; laissé en limite connue (question 2, RL3).

## Questions

### Bloquantes
Aucune.

### Non bloquantes (réponse par défaut appliquée)
1. **La remise de ligne n'apparaît pas sur la facture de situation.** Exemple : la ligne « Charpente » de 6 000 € remisée de 50 % est facturée « Charpente (0% -> 30%) : 900,00 € » ; la facture ne dit pas qu'une remise de 50 % est comprise (le devis, lui, l'affiche). Les textes demandent de mentionner sur la facture les remises acquises (art. 242 nonies A de l'annexe II au CGI) ; une facture de situation qui renvoie au marché accepté est courante dans le bâtiment, mais ce point n'a pas été vérifié dans les textes. **Réponse par défaut** : pas de mention dans ce sujet (les montants sont justes et le Factur-X est conforme) ; à confirmer avec votre expert-comptable ; si une mention est voulue, sujet séparé (elle change le libellé ou la forme des lignes de toutes les factures de situation).
2. **Chantiers commencés avant la correction.** Si un chantier a déjà été facturé sans tenir compte d'une remise de ligne : les factures émises restent telles quelles, les situations suivantes rattrapent l'écart (exemple : 2 700 € facturés à 30 % au lieu de 1 800 €, puis 1 500 € et 1 800 € : total 6 000 €). Pour y arriver, la situation suivante s'ouvre avec la ligne « Charpente » à 60 % au lieu de 30 % (60 % de 3 000 € = les 1 800 € déjà facturés), donc 0 € à facturer tant que vous ne saisissez pas l'avancement réel. Limite : si ce devis a aussi une remise globale, Kerpta refuse d'ouvrir la situation suivante (message « la remise déduite dans cette situation dépasse les travaux facturés ») ; ce chantier serait alors à traiter à la main avec les autres cas. Si une ligne a déjà été facturée au-delà de son prix remisé (exemple : 3 600 € déjà facturés sur une ligne remisée à 3 000 €), Kerpta refuse toute nouvelle situation sur ce chantier avec un message clair ; un brouillon déjà créé garde l'ancien montant. **Réponse par défaut** : rien n'est corrigé ; la lecture seule ci-dessus, lancée avant le déploiement, dit si ces cas existent (attendu : aucun, il n'y avait aucune situation sur le serveur au 2026-12-14) ; s'il en existe, vous décidez chantier par chantier dans un sujet séparé (une facture validée ne se modifie pas : avoir puis nouvelle facture ; un brouillon se supprime et se recrée).

## Relevés hors périmètre (pour le tableau)
- **RL1. Factur-X d'une facture ordinaire à remise de ligne** (lu dans `services/pdf.py` lignes 645 à 660, non passé au validateur) : BT-146 (prix net) reçoit le prix unitaire **brut**, sans BT-147 ni BT-148 ; BT-131 est le HT remisé : BT-131 n'est pas égal à BT-129 x BT-146. Ne concerne pas les factures de situation après ce sujet (remise de ligne 0). Zone « facture électronique ».
- **RL2. `unit_price` d'une ligne de situation** : prix unitaire brut du devis recopié par `from-quote` et `from-contract`, inutilisé, remis à 0 par l'écran ; donnée incohérente sans effet sur les montants.
- **RL3. Chantier commencé avant la correction, à remise de ligne et remise globale** (C11) : création de la situation suivante refusée par le refus existant de la ligne Remise, le défaut de la Remise suivant les pourcentages relevés par L6. Cas attendu inexistant (requête 1 avant déploiement). Piste si un cas apparaît : calculer le défaut de la Remise d'une situation pré-remplie sur les pourcentages précédents des lignes.

## Livraison (clôture du 2026-12-16)

**Commits** (base `27f2a50`, branche `beta`) : `1201613` et `5196814` (T0, tests seuls ; SHA rouge de référence `5196814`, exécution 49728088714, 27 échecs), `ea06d33` (T1, règle L1), `dc4bac2` (spec et plan, règle L6), `6d437d0` (T1b, règle L6), `857fa1c` (T2, règle L2). Exécution du SHA final 49735036951, verte : backend 843 passés, 14 désactivés (inchangés), 0 échec ; vitest 429 tests ; `usine.py verif` réussie. **Non déployé** ; aucune migration ; aucune donnée modifiée.

**Code livré** : `backend/app/services/executions.py` seul (lu à `857fa1c`) : `create_from_quote` et `create_from_contract` (branche `progress`) posent `total_contract` = `quote_lines.total_ht` (L1) et le pourcentage pré-rempli par `_prefill_pct` (L6) ; `_refuse_market_line_discount` et le message `MARKET_LINE_DISCOUNT`, appelés en tête de `_progress_line_dicts` (L2) ; condition `_IN_MARKET` partagée avec `_market_discounts` (SQL équivalent). `pdf.py`, `quotes.py`, `invoices.py`, schémas et écran inchangés.

**Tests livrés** : `backend/tests/test_progress_line_discount.py`, `test_progress_line_discount_facturx.py`, module d'aide non collecté `progress_line_discount_support.py`, valeurs partagées `frontend/src/lib/progressLineDiscount.cases.json`, vitest `progressLineDiscount.test.ts` (T0, preuve figée, identiques entre `5196814` et `857fa1c` d'après l'orchestrateur) ; `test_progress_line_discount_prefill.py` (T1b : fonction `_prefill_pct` sur huit cas, S2 de C4 à la création, C10 par `from-quote`, C11) ; commentaire de la ligne 180 de `test_progress_percent_discount.py` corrigé, aucune assertion touchée.

**Écarts entre prévu et livré**
- **Ajouté en cours de route : règle L6 et tâche T1b** (mode 2 du 2026-12-16, D9). Prévu au départ : L1 et L2 seulement ; C4 était inatteignable par `from-contract` après T1 (refus existant au pré-remplissage). Livré : une fonction pure `_prefill_pct`, un fichier de tests nouveau hors des fichiers de T0. Les attendus de C4 et C5 écrits à T0 n'ont pas changé.
- **T0 en deux commits** (`1201613`, puis `5196814` pour la TVA par taux de CA5.2) : le SHA rouge de référence est le second, conformément au plan.
- **Dérogations de barrière** (zone critique sans test dans le même commit) : `ea06d33` (T1) et `857fa1c` (T2), motivées par le SHA rouge `5196814`, comme prévu par le plan. T1b porte ses tests, sans dérogation.
- **Aucun test des sujets précédents réécrit** (CA1.3, D8) : seul le commentaire autorisé par CA7.1.
- **Ordre des refus** : le refus L2 passe avant tous les autres refus de ligne d'une situation (décision réversible de l'architecte, plan) ; la spec ne fixait pas cet ordre.
- **Comparaison des identifiants** : le refus L2 compare `source_line_id` en minuscules ; le cumul existant (`_previous_by_line` lu par `_line_dicts`) le compare tel qu'envoyé. Faiblesse antérieure, laissée hors périmètre (tableau).
- **Formule de L6** : le plus petit pourcentage au centième est calculé en une fois, plafond au centième de (déjà facturé - 0,005) x 100 / montant du marché, équivalent à la règle écrite pour un déjà facturé à deux décimales (vérifié à la lecture et par C10 : 33,32).

**Non vérifié**
- Duplication et acceptation d'un devis (`accept_quote`) sous le refus L2 : couverts par lecture du code (`duplicate_execution` et `create_from_quote` passent par `create_execution`, donc par `_progress_line_dicts`), sans test propre.
- Cas « déjà facturé = montant du marché » de L6 (`_prefill_pct` rend 100) : lu, non testé.
- Écran connecté : non essayé (aucun composant modifié ; « total contrat » affiché tel que le serveur le rend).
- La clôture a lu le code et les tests à `857fa1c` fonction par fonction, sans accès à `git diff` : la liste des fichiers modifiés vient du plan, des notes de livraison et de l'orchestrateur.

**Comportement non demandé trouvé dans le code** : aucun.

## Journal
- 2026-12-16 : création (usine-analyste, mode 1), d'après la demande d'Emmanuel du 2026-12-16 (« SUJET 1 ») transmise mot pour mot par l'orchestrateur, et le code de `beta` à `27f2a50`. Exemple d'Emmanuel confirmé dans le code (constat 1). Variantes V1 à V6 et cas C1 à C9 calculés au centime. Représentation unique de la remise de ligne choisie (D1). Tests des sujets précédents lus : aucune réécriture. Requête de comptage en lecture seule écrite. Décisions D1 à D8 ; deux questions non bloquantes. Statut « prête ».
- 2026-12-16 : règle L6 ajoutée (usine-analyste, mode 2), sur constat du développeur après T1 (`ea06d33`, exécution 49729565180 : C4 rouge, `from-contract` refusé en 422 au pré-remplissage) et consigne de l'orchestrateur (résoudre C4 contre C5 sans toucher aux tests de T0 ni au déjà facturé). Décision D9 (analyste). Critères touchés : C4 (état à la création précisé, montants finaux inchangés), C5 (chemin précisé, attendu inchangé), C10 et C11 nouveaux, CA3.1 (C1 à C11, tests nouveaux hors commit rouge), contrats `from-contract` / `from-quote`, « Données existantes », question 2, relevé RL3. Vérifié à la lecture contre `test_chantier_commence_avant_la_correction_c4`, `test_situation_d_avant_la_correction_et_sa_facture_figees_c4`, `test_chantier_deja_surfacture_refuse_c5`, `test_brouillon_enregistre_avant_la_correction_garde_son_montant_c8` et `test_progress_cumulative.py` (refus par `PATCH`, non concerné). Statut inchangé « prête ».
- 2026-12-16 : clôture (usine-analyste, mode 3), sur le code et les tests de `beta` à `857fa1c` (exécution 49735036951 verte, `usine.py verif` réussie). Critères cochés ; section « Livraison » (écarts, non vérifié) ; statut « livrée », non déployée. Specs de référence mises à jour : 18 (colonne `total_contract`, règles 4 et 9, section « Remise de ligne d'une ligne du marché », limites de la remise du marché, pré-remplissage), 00 ; 19b, 02 et 06 relues, inchangées (15 : voir l'entrée suivante). Fiche section 6, `.claude/rules/testing.md` (preuve figée), tableau.
- 2026-12-16 : correction de la clôture (usine-analyste, mode 3), après refus du relecteur sur `0013ab3`. Spec 15, workflow, étape 2 : le pré-remplissage au % précédent excepte désormais une ligne déjà facturée au-delà de son cumul (renvoi à la spec 18) ; les lignes Remise citent la remise en montant ou en pourcentage. Spec 18, pré-remplissage (règle L6) : une ligne de montant du marché nul ou négatif part au % précédent. Aucun critère d'acceptation ni aucune règle du sujet modifiés.
