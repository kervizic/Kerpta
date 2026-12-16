# Remise en montant sur un chantier facturé par situations
Statut : livrée (non déployée)

Livré sur `beta` de `9edbe7b` à `870124d` (base `82ff84d`), relu, contrôles verts, `usine.py verif` réussie, **non déployé**, aucune migration. Le comportement est décrit au présent dans la spec 18, « Remise en montant du marché dans les situations » ; cette spec garde le détail des règles, des exemples et des décisions. Écarts entre prévu et livré : section « Livraison ».

Demande d'Emmanuel du 2026-12-15, transmise par l'orchestrateur, voie complète, zones critiques « Montants et TVA » et « Facture électronique ». Répond à la question Q3 du sujet `remise-globale` (« remise en montant sur un chantier facturé par situations ») pour les situations ; le refus `by_origin` d'une remise globale de document (D16 de `remise-globale`) n'est pas touché. Avancé sans validation préalable de la spec, à la demande d'Emmanuel : les détails qu'il ne tranche pas sont dans « Décisions prises pour Emmanuel ». Citations de normes : `sources.md` du même dossier.

## Besoin
L'artisan qui accorde une remise en euros sur un marché (devis ou contrat) facturé en plusieurs situations d'avancement a besoin que cette remise soit déduite une fois et une seule, au fil des situations, sans jamais dépasser son montant.
Aujourd'hui, depuis un devis, la situation est refusée ; depuis un contrat (le chemin de l'écran), la remise est perdue sans message et le client est surfacturé.
Chaque facture doit rester juste en TVA, et le Factur-X conforme.

## Constat avant correction, lu dans le code (`beta`, `82ff84d`)

Numéros de ligne de `82ff84d`. Non essayé sur le serveur.

1. **Refus d'aujourd'hui.** `services/executions.py`, `_refuse_fixed_on_progress` (lignes 121 à 124) : 422 « Une remise globale en montant n'est pas acceptée sur une situation : elle serait déduite à chaque situation. » (texte dans `services/invoices.py` lignes 29 à 31) pour toute situation dont la remise de document est en montant non nul. Appelé en tête de `_calc_document_totals` (ligne 132, donc création, modification, duplication) et par `invoice_execution` (ligne 1112).
2. **Depuis un devis** (`create_from_quote`, lignes 779 à 866, route `from-quote` et `accept_quote`) : la remise du devis est recopiée sur la situation (lignes 862 et 863) ; en montant, la création tombe sur le refus 1. Tests qui figent ce refus : `backend/tests/test_global_discount_executions.py`, `test_situation_a_remise_fixe_refusee_depuis_un_devis` (lignes 260 à 270) et `test_acceptation_d_un_devis_a_remise_fixe_en_situation_refusee_et_annulee` (lignes 307 à 331).
3. **Depuis un contrat** (`create_from_contract`, lignes 955 à 1086, seul chemin de l'écran pour une situation rattachée) : lignes du BPU et des avenants acceptés (lignes 996 à 1009), **aucune remise reprise** (lignes 1064 à 1071, relevé RB3). Une remise en montant du BPU n'est donc ni refusée ni déduite : elle est perdue. Même chose pour une remise en pourcentage. **Contradiction avec la demande** (« aujourd'hui c'est refusé », « une remise en pourcentage s'applique déjà à chaque situation ») : vrai seulement par `from-quote`.
4. **Lignes d'une situation** : une par ligne du marché, `source_line_id` = ligne du devis, `total_contract` = quantité x prix **sans la remise de ligne** du devis (lignes 822 et 1031, relevé R4 au tableau), `current_pct` pré-rempli au % des situations précédentes. Situation autonome (ni contrat ni devis) : lignes saisies, sans marché.
5. **Cumul** (`_line_dicts` lignes 202 à 247, `_calc_progress_line` lignes 100 à 118, `_previous_by_line` lignes 157 à 199) : précédent par `source_line_id` = plus grand % et somme des montants facturés des situations validées ou facturées de l'engagement ; cumulé = arrondi(`total_contract` x % / 100), puis à facturer = cumulé - déjà facturé, sans nouvel arrondi. Refus « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. » et « Ligne n : le pourcentage cumulé (x %) ne peut pas être inférieur à celui des situations précédentes (y %). ». Un `total_contract` négatif est accepté (cumulé et déjà facturé de même signe).
6. **Totaux d'une situation** : HT et TVA de chaque ligne par la règle de la facture (quantité 1, prix = à facturer, TVA arrondie par ligne), sommés ; remise globale du document (pourcentage seulement) par la règle commune (`compute_document_totals`, `invoices.py` lignes 101 à 140 : sans remise, TVA du taux = somme des TVA de ligne ; avec remise, arrondi(base nette x taux)).
7. **Facture issue** (`invoice_execution`, lignes 1092 à 1215) : une ligne par ligne de situation, quantité 1, prix unitaire = à facturer (négatif si la ligne l'est), taux de la ligne, libellé « description (x% -> y%) » ; les lignes à 0,00 d'une situation sont gardées. La facture recalcule ses montants (`create_invoice`).
8. **Quantité négative refusée** : `InvoiceLineIn.quantity = Field(..., gt=0)` (`schemas/invoices.py` ligne 19). Une ligne de facture à quantité -1 ne peut être créée ni par `invoice_execution`, ni réenregistrée par l'écran de facture (même cause que RB8 pour les avoirs).
9. **Factur-X** (`services/pdf.py`, `_build_document_xml`) : BT-146 = prix unitaire enregistré (ligne 647), BT-129 = quantité (ligne 650), BT-131 = HT de ligne (ligne 660), BG-23 depuis les totaux par taux (lignes 785 à 798). Une ligne à quantité -1, prix 150,00, HT -150,00 s'écrit telle quelle. Avoir : quantités et montants opposés, prix inchangés (`_credit_note_positive`, lignes 848 à 857).
10. **Contrat** : `update_contract_totals` (`contracts.py` lignes 259 à 275) : budget = somme des HT nets des devis acceptés, facturé = somme des HT des situations facturées.
11. **Écran** : `ProgressLineEditor` (`components/blocks/ProgressLineEditor.tsx`) rend toutes les colonnes d'une ligne modifiables (désignation, total contrat, % cumulé, TVA) avec un bouton de suppression ; `calcProgressLine` (`lib/money.ts` lignes 183 à 193) arrondit un négatif en s'éloignant de zéro, comme le backend.
12. **Données** : lecture du serveur de test du 2026-12-14 : aucun document remisé, aucune situation, aucun contrat. Base du serveur en `0031` ; `0032` sur `beta`, non appliquée.

## Comportement attendu

### Vocabulaire
- **Marché d'une situation** : les devis de son engagement (spec 18) : le BPU et les avenants acceptés de son contrat, **plus** son devis source quand elle en a un et qu'il n'est ni ce BPU ni l'un de ces avenants (cas d'un devis standard rattaché à un contrat, D18) ; sans contrat, son seul devis source. Un même devis n'y figure qu'une fois. Une situation autonome n'a pas de marché, donc pas de remise.
- **Remise du marché** : la remise globale **en montant** non nulle d'un devis du marché. Chaque devis porte la sienne (un avenant peut en avoir une). Une remise en pourcentage n'est pas concernée (hors périmètre).
- **Lignes du devis Q dans la situation** : les lignes de la situation venues de Q (`source_quote_id` = Q), hors lignes Remise.
- **Marché de Q terminé dans la situation S** : Q a **au moins une** ligne dans S et toutes ses lignes dans S sont à 100 %. Un devis du marché dont aucune ligne n'est dans S (par exemple un avenant dont l'utilisateur a retiré les lignes) n'est jamais « terminé » dans S.

### Règle 1. Montant de la remise par taux
Pour un devis Q à remise en montant F : R_t = remise du taux t calculée par la règle 5 de la remise globale (spec 01) **sur le devis Q lui-même** (bases = HT des lignes de Q, remises de ligne comprises ; prorata ; centime restant au taux de plus grande base, à égalité le plus élevé). C'est la ventilation que le devis imprime déjà. La somme des R_t vaut F. Un taux dont R_t vaut 0,00 n'a pas de ligne Remise.

### Règle 2. Lignes Remise d'une situation
Chaque situation qui a un marché porte, pour chaque devis Q à remise en montant et chaque taux t de R_t non nul, une **ligne Remise** :
- libellé « Remise » ; complété par « TVA 20 % » (taux au format de l'écran) si la remise de Q a plusieurs taux, et par le numéro du devis (« Remise DV-2026-0004 », « Remise DV-2026-0004 TVA 20 % ») si plusieurs devis du marché ont une remise ;
- montant du marché (`total_contract`) = -R_t ; taux de TVA = t ; remise de ligne 0 ;
- placée, à l'enregistrement, après **toutes** les autres lignes de la situation (lignes du marché et lignes ajoutées à la main), quel que soit l'ordre de l'envoi ; entre elles, dans l'ordre des devis du marché (BPU, puis avenants par date de création, puis devis source s'il n'est ni l'un ni l'autre ; ou devis seul), puis par taux décroissant ; le rang `n` d'un message de refus reste celui de la liste envoyée (règle 5) ;
- pourcentage cumulé, précédent, cumulé, déjà facturé et à facturer : **règle de cumul des situations, inchangée** (spec 18, règle 9 ; sujet `cumul-situations`) : cumulé = arrondi(-R_t x % / 100), ROUND_HALF_UP en s'éloignant de zéro ; à facturer = cumulé - déjà facturé ; précédent = situations validées ou facturées de l'engagement, ligne Remise du même devis et du même taux.
- Conséquence : le cumul de la remise ne dépasse jamais R_t (pourcentage borné à 100) et, quand la remise atteint 100 %, la somme des lignes Remise facturées d'un taux vaut exactement -R_t, donc la somme sur tous les taux vaut -F, au centime.

Le serveur est la seule source du libellé, du montant, du taux et du précédent d'une ligne Remise ; le client ne choisit que son pourcentage cumulé. Une ligne Remise absente de l'envoi est ajoutée par le serveur avec le pourcentage par défaut ; une ligne envoyée comme Remise qui ne correspond à aucune remise du marché est refusée (règle 5).

**Reconnaissance d'une ligne Remise envoyée.** Chaque ligne Remise porte un identifiant de ligne source propre à son couple (devis, taux), attribué par le serveur et rendu à la lecture avec la marque « Remise » ; le client renvoie les deux tels quels. Une ligne envoyée est une ligne Remise si et seulement si elle porte la marque « Remise » ; le serveur la rattache à une remise du marché **par son identifiant de ligne source seulement**, jamais par le taux, le libellé ou le montant envoyés (qui sont remplacés, CA3.2). Conséquences :
- ligne marquée Remise dont l'identifiant ne correspond à aucune remise du marché (identifiant inconnu, absent, ou d'un devis hors du marché) : refus « cette remise ne correspond à aucune remise du marché » (C11) ;
- ligne marquée Remise dont seul le taux envoyé diffère : acceptée, le taux du serveur est enregistré (CA3.2) ;
- ligne **non marquée** qui porte l'identifiant d'une ligne Remise : traitée comme une ligne ordinaire du marché ; si la ligne Remise correspondante est aussi présente (envoyée ou ajoutée par le serveur), refus existant « Ligne n : cette ligne du marché figure déjà dans la situation. » (`services/executions.py`, règle et message inchangés).

### Règle 3. Pourcentage par défaut d'une ligne Remise
Notations pour la ligne Remise (Q, t) d'une situation S :
- P = son pourcentage précédent (règle 2) ;
- G = avancement des lignes de Q dans S = arrondi(somme des `total_contract` x % cumulé / somme des `total_contract`), à 2 décimales ; G_prec = même calcul avec les % précédents de ces lignes ; G non défini si Q n'a aucune ligne dans S ou si la somme des `total_contract` n'est pas positive ;
- la remise **suit l'avancement** si P = G_prec (en particulier à la première situation, où P = 0 et G_prec = 0).

Pourcentage par défaut D :
1. si le marché de Q est terminé dans S (au moins une ligne de Q dans S, toutes à 100 %, voir Vocabulaire) : D = 100 ;
2. sinon, si la remise suit l'avancement et G est défini : D = max(P, G) ;
3. sinon : D = P (la remise reste où elle était). En particulier, un devis du marché sans aucune ligne dans S garde sa Remise à P (G non défini, marché non terminé).

D s'applique à la création (`from-contract`, `from-quote`, `accept_quote`, duplication) et à chaque envoi des lignes d'un brouillon où la ligne Remise est absente ou n'a pas de pourcentage. L'écran l'affiche et le recalcule en direct quand l'utilisateur change les autres lignes, tant qu'il n'a pas saisi lui-même le pourcentage de la Remise ; une ligne Remise relue d'un brouillon dont le pourcentage est égal à D est traitée comme non saisie.

Lecture pour l'utilisateur : par défaut la remise suit l'avancement du chantier ; s'il la met à 100 % dès la première situation, elle y reste ; s'il la laisse à 0 %, elle reste à 0 % aux situations suivantes jusqu'à ce que le marché soit terminé, où elle passe à 100 %.

### Règle 4. Pourcentage saisi
Un pourcentage saisi sur une ligne Remise suit les refus existants des lignes de situation (au-dessus de 100 %, sous le précédent), plus deux refus propres (règle 5). Aucun autre contrôle : l'utilisateur peut avancer la remise plus vite ou moins vite que le chantier.

### Règle 5. Refus (code 422, rien n'est écrit, aucun numéro consommé)

| Cas | Message (`detail`) |
|---|---|
| % d'une ligne Remise > 100 | « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. » (existant) |
| % d'une ligne Remise < son précédent | « Ligne n : le pourcentage cumulé (x %) ne peut pas être inférieur à celui des situations précédentes (y %). » (existant) |
| Marché du devis Q terminé dans la situation (Vocabulaire : au moins une ligne de Q, toutes à 100 %) et % saisi d'une ligne Remise de Q < 100 | « Ligne n : la remise doit être à 100 % quand toutes les lignes du marché sont à 100 %. » |
| Somme des HT à facturer des lignes du devis Q dans la situation, lignes Remise de Q comprises, négative, alors que le marché de Q n'est pas terminé (y compris quand Q n'a aucune ligne dans la situation) | « Ligne n : la remise déduite dans cette situation dépasse les travaux facturés ; baissez son pourcentage. » (n = première ligne Remise de Q) |
| Ligne marquée Remise dont l'identifiant de ligne source ne correspond à aucune remise du marché (règle 2, reconnaissance) | « Ligne n : cette remise ne correspond à aucune remise du marché. » |

**Mêmes refus à l'écran**, sous le champ % cumulé de la ligne Remise, au format court des messages de ligne existants (`lib/validation.ts`) ; ils bloquent « Enregistrer » et « Valider » :

| Cas | Message sous le champ |
|---|---|
| C4, > 100 | « Ne peut pas dépasser 100 % » (existant) |
| C3, < précédent | « Ne peut pas être inférieur au % précédent (x %) » (existant, format de taux de l'écran) |
| C5, marché terminé et % < 100 | « Doit être à 100 % : toutes les lignes du marché sont à 100 % » |
| C9, remise supérieure aux travaux de la situation | « Dépasse les travaux de cette situation ; baissez le pourcentage » |

Le refus C11 n'a pas de message d'écran (l'écran renvoie les lignes Remise telles que le serveur les a rendues).

`n` = rang de la ligne dans la liste envoyée + 1 (règle existante) ; pour une ligne Remise ajoutée par le serveur, rang dans la liste enregistrée. La situation qui termine le marché peut avoir un total négatif (question 2).

Le refus de la remise **de document** en montant sur une situation (constat 1) reste inchangé, avec son message : `POST /executions` ou `PATCH` d'une situation avec `discount_type = fixed` non nul, duplication ou facturation d'une situation qui en porte une. Seuls changent les chemins qui partent d'un marché : `from-quote` et `accept_quote` (situation) ne recopient plus une remise de devis en montant sur le document, ils créent les lignes Remise, y compris quand le devis est un devis standard rattaché à un contrat (avec ou sans BPU, D18) ; `from-contract` les crée aussi. Une remise de devis en pourcentage reste recopiée par `from-quote` comme aujourd'hui.

### Règle 6. TVA de la situation et de sa facture
Règle de la facture, inchangée : chaque ligne Remise a sa TVA, arrondi(HT de la ligne x taux), négative ; la TVA d'un taux est la somme des TVA de ses lignes. La remise réduit donc la base et la TVA de son taux. Garde : CA0 (passage au validateur de l'écart d'un centime que cette règle produit, avant tout code).

### Règle 7. Facture issue d'une situation
- Ligne Remise à facturer non nulle : une ligne de facture **à quantité -1**, prix unitaire = montant positif (opposé du à facturer), même taux, remise de ligne 0, libellé « <libellé de la ligne Remise> (x% -> y%) » comme les autres lignes. HT de la ligne = -montant, TVA négative.
- Ligne Remise à facturer nulle : aucune ligne de facture (pas de ligne à prix 0,00, voir BR-FR-DEC-03 dans `sources.md`). Les autres lignes à 0,00 restent comme aujourd'hui.
- Mode `by_origin` : chaque ligne Remise va dans la facture de son devis.
- Documents d'exécution autres que les situations : inchangés ; une ligne à quantité négative y est toujours facturée à quantité 1 (RB4, au tableau).
- `InvoiceLineIn.quantity` accepte toute quantité non nulle, négative comprise, pour toutes les factures (sans quoi la facture issue ne pourrait être ni créée, ni réenregistrée, ni validée depuis l'écran). Une quantité nulle reste refusée : code 422 comme aujourd'hui, mais le message change (le texte générique de Pydantic « greater than 0 » disparaît avec la règle « strictement positive ») : l'erreur porte sur le champ `quantity` et son message contient « La quantité ne peut pas être nulle. ».
- PDF et Factur-X : aucun changement de construction (constat 9) ; la ligne apparaît avec quantité -1, prix 150,00, total -150,00 ; BT-129 = -1, BT-146 = 150.00, BT-131 = -150.00 ; la base BG-23 du taux est réduite d'autant. Avoir d'une telle facture : la ligne Remise y est à quantité +1 en base, -1 dans le XML (convention des avoirs, inchangée).

### Règle 8. Ce qui n'est jamais recalculé
Une situation `validated` ou `invoiced`, une facture validée et leurs lignes ne sont jamais recalculées (lecture, PDF, Factur-X, facturation, création d'une situation suivante). Une situation suivante lit leurs montants enregistrés comme précédent.

### À l'écran (overlay d'une situation, Suivi)
1. Les lignes Remise apparaissent à la fin du tableau des lignes de la situation, par le bloc `ProgressLineEditor` existant : désignation, total contrat (négatif), % précédent, % cumulé, TVA, à facturer (négatif). Seul le % cumulé est modifiable ; désignation, total contrat et TVA sont affichés en texte (couleur du texte courant, `text-foreground`) ; pas de bouton de suppression sur une ligne Remise. « Ajouter une ligne » insère la nouvelle ligne avant les lignes Remise ; le bouton de suppression d'une ligne de travaux est désactivé quand il n'en reste qu'une (les lignes Remise ne comptent pas). Le bloc reçoit cette restriction par ligne (marque `is_discount`) ; aucun nouveau style, aucune valeur en dur.
2. Le % cumulé de la Remise affiche le pourcentage par défaut (règle 3), recalculé en direct tant que l'utilisateur ne l'a pas saisi. Les messages de la règle 5 qui portent sur une ligne s'affichent sous son champ (mécanisme existant) et bloquent « Enregistrer » et « Valider ».
3. Les totaux de la situation (bloc de récapitulatif existant) déduisent les lignes Remise. Situation validée ou facturée : lecture seule, inchangé.
4. Facture brouillon issue d'une situation : la ligne Remise s'affiche comme une ligne ordinaire (quantité -1) dans l'éditeur de facture existant et se réenregistre sans refus.

## Exemples de référence (valeurs attendues, montants en euros HT sauf mention)

### E1. Exemple d'Emmanuel, un taux
Marché : un devis accepté, une ligne « Gros œuvre » 1 x 10 000,00 à 20 %, remise globale en montant 500,00 (devis : HT 9 500,00, TVA 1 900,00, TTC 11 400,00). Trois situations, lignes du marché et Remise à 30 %, 70 %, 100 % (la Remise par défaut, règle 3).

| Situation | Gros œuvre à facturer / TVA | Remise à facturer / TVA | HT | TVA | TTC |
|---|---|---|---|---|---|
| S1 (30 %) | 3 000,00 / 600,00 | -150,00 / -30,00 | 2 850,00 | 570,00 | 3 420,00 |
| S2 (70 %) | 4 000,00 / 800,00 | -200,00 / -40,00 | 3 800,00 | 760,00 | 4 560,00 |
| S3 (100 %) | 3 000,00 / 600,00 | -150,00 / -30,00 | 2 850,00 | 570,00 | 3 420,00 |
| Somme des trois factures | 10 000,00 | -500,00 | 9 500,00 | 1 900,00 | 11 400,00 |

Lignes Remise des factures : quantité -1, prix 150,00 / 200,00 / 150,00. Somme = devis, au centime.

### E2. Même chantier à trois taux
Marché : un devis accepté, trois lignes à quantité 1 : L1 5 833,33 à 20 %, L2 3 333,34 à 10 %, L3 833,33 à 5,5 % (10 000,00), remise 500,00. Ventilation du devis (règle 1) : 10 % : round(500 x 3 333,34 / 10 000) = 166,67 ; 5,5 % : round(41,6665) = 41,67 ; 20 % (reliquat) : 500 - 208,34 = 291,66. Devis : HT 9 500,00 ; TVA 1 108,33 + 316,67 + 43,54 = 1 468,54 ; TTC 10 968,54. Lignes Remise : « Remise TVA 20 % » (-291,66), « Remise TVA 10 % » (-166,67), « Remise TVA 5,5 % » (-41,67). Toutes les lignes à 30 %, 70 %, 100 %.

Lignes (cumulé ; à facturer ; TVA de la ligne) :

| | L1 20 % | L2 10 % | L3 5,5 % | Remise 20 % | Remise 10 % | Remise 5,5 % |
|---|---|---|---|---|---|---|
| S1 | 1 750,00 (1 749,999) ; 1 750,00 ; 350,00 | 1 000,00 (1 000,002) ; 1 000,00 ; 100,00 | 250,00 (249,999) ; 250,00 ; 13,75 | -87,50 (-87,498) ; -87,50 ; -17,50 | -50,00 (-50,001) ; -50,00 ; -5,00 | -12,50 (-12,501) ; -12,50 ; -0,69 (-0,6875) |
| S2 | 4 083,33 ; 2 333,33 ; 466,67 | 2 333,34 ; 1 333,34 ; 133,33 | 583,33 ; 333,33 ; 18,33 | -204,16 ; -116,66 ; -23,33 | -116,67 ; -66,67 ; -6,67 | -29,17 ; -16,67 ; -0,92 |
| S3 | 5 833,33 ; 1 750,00 ; 350,00 | 3 333,34 ; 1 000,00 ; 100,00 | 833,33 ; 250,00 ; 13,75 | -291,66 ; -87,50 ; -17,50 | -166,67 ; -50,00 ; -5,00 | -41,67 ; -12,50 ; -0,69 |

Totaux et ventilation par taux (base / TVA), identiques pour la situation et sa facture :

| | 20 % | 10 % | 5,5 % | Remise de la facture | HT | TVA | TTC |
|---|---|---|---|---|---|---|---|
| S1 | 1 662,50 / 332,50 | 950,00 / 95,00 | 237,50 / 13,06 | -150,00 | 2 850,00 | 440,56 | 3 290,56 |
| S2 | 2 216,67 / 443,34 | 1 266,67 / 126,66 | 316,66 / 17,41 | -200,00 | 3 800,00 | 587,41 | 4 387,41 |
| S3 | 1 662,50 / 332,50 | 950,00 / 95,00 | 237,50 / 13,06 | -150,00 | 2 850,00 | 440,56 | 3 290,56 |
| Somme | 5 541,67 / 1 108,34 | 3 166,67 / 316,66 | 791,66 / 43,53 | -500,00 | 9 500,00 | 1 468,53 | 10 968,53 |

- Somme des HT des factures = HT du devis (9 500,00), au centime ; somme des remises = 500,00 ; par taux, somme des lignes Remise = R_t.
- La somme des TVA (1 468,53) diffère d'un centime de celle du devis (1 468,54) : TVA arrondie ligne par ligne sur chaque facture (règle 6, même effet que P9 du sujet `cumul-situations`). Chaque facture a une TVA juste pour son propre HT.
- En S2, chaque taux a une TVA égale à la somme de ses lignes mais différente d'un centime de arrondi(base x taux) : 443,34 contre 443,33 ; 126,66 contre 126,67 ; 17,41 contre 17,42. C'est l'écart que BR-CO-17 pourrait refuser (CA0). **Valeurs de repli** si CA0 conduit à la règle « arrondi(base nette du taux x taux) » : S2 TVA 443,33 + 126,67 + 17,42 = 587,42, TTC 4 387,42 ; S1 et S3 inchangées ; somme TVA 1 468,54 = devis.

### E3. Cas limites (marché de E1 sauf mention ; S1 validée puis facturée avant S2, etc.)

| Cas | Parcours | Attendu |
|---|---|---|
| C1 Remise à 100 % dès S1 | S1 : lignes 30 %, Remise saisie 100 | S1 : Remise -500,00 / -100,00 ; HT 2 500,00, TVA 500,00, TTC 3 000,00. S2 (70 %) : Remise pré-remplie et par défaut à 100 (P = 100, ne suit pas), à facturer 0,00, absente de la facture ; HT 4 000,00, TVA 800,00, TTC 4 800,00. S3 (100 %) : 3 000,00 / 600,00 / 3 600,00. Somme 9 500,00 / 1 900,00 / 11 400,00 |
| C2 Remise gardée pour la fin | S1 : lignes 30 %, Remise saisie 0 ; S2 : lignes 70 %, Remise non envoyée ; S3 : lignes 100 %, Remise non envoyée | S1 : 3 000,00 / 600,00 / 3 600,00, pas de ligne Remise sur la facture. S2 : Remise par défaut 0 (P = 0, G_prec = 30, ne suit pas) ; 4 000,00 / 800,00 / 4 800,00. S3 : Remise forcée à 100 (marché terminé) : -500,00 / -100,00 ; HT 2 500,00, TVA 500,00, TTC 3 000,00. Somme 9 500,00 / 1 900,00 / 11 400,00 |
| C3 Remise sous le précédent | S2 brouillon, lignes 70 %, Remise saisie 20 (précédent 30) | 422 « Ligne 2 : le pourcentage cumulé (20 %) ne peut pas être inférieur à celui des situations précédentes (30 %). » |
| C4 Remise au-dessus de 100 | S2 brouillon, Remise saisie 100,01 | 422 « Ligne 2 : le pourcentage cumulé ne peut pas dépasser 100 %. » |
| C5 Marché terminé, Remise saisie sous 100 | S3 brouillon, lignes 100 %, Remise saisie 90 | 422 « Ligne 2 : la remise doit être à 100 % quand toutes les lignes du marché sont à 100 %. » |
| C6 Demi-centime sur le cumul | Marché : 1 x 1 000,00 à 20 %, remise 10,01. S1 tout à 50 %, S2 tout à 100 % | S1 : Remise cumulé -5,005 arrondi -5,01, TVA -1,00 ; HT 494,99, TVA 99,00, TTC 593,99. S2 : Remise -10,01 - (-5,01) = -5,00, TVA -1,00 ; HT 495,00, TVA 99,00, TTC 594,00. Somme 989,99 / 198,00 / 1 187,99 = devis (989,99, round(197,998) = 198,00, 1 187,99) |
| C7 Brouillon modifié | S1 (30 %) facturée. S2 `from-contract`, puis `PATCH` lignes 70 % sans la Remise ; puis `PATCH` lignes 70 % et Remise 100 ; puis `PATCH` lignes 70 % et Remise sans pourcentage | Après création : Remise 30 (pré-remplie), tout à 0,00. 1er `PATCH` : Remise ajoutée par le serveur à 70 (suit : P = G_prec = 30), -200,00 ; 3 800,00 / 760,00 / 4 560,00. 2e : Remise -350,00 / -70,00 ; HT 3 650,00, TVA 730,00, TTC 4 380,00. 3e : retour à 70, 3 800,00 / 760,00 / 4 560,00. Précédent jamais modifié |
| C8 Remises de ligne présentes | Devis : L1 1 x 6 000,00 à 20 % remise de ligne 50 % (HT 3 000,00) ; L2 1 x 3 000,00 à 10 % (HT 3 000,00) ; remise globale 300,00. S1 tout à 30 % | Ventilation sur les bases du devis (remises de ligne comprises, bases égales, reliquat au taux le plus élevé) : 10 % : 150,00 ; 20 % : 150,00 (et non 200,00 / 100,00 sur les montants hors remise de ligne). Lignes Remise -150,00 à 20 % et -150,00 à 10 % ; en S1 : -45,00 / TVA -9,00 et -45,00 / TVA -4,50. Lignes du marché : règle d'aujourd'hui (R4, hors périmètre), non vérifiées par ce cas |
| C9 Remise plus grosse que les travaux | S1 : lignes 2 %, Remise saisie 100 | 422 « Ligne 2 : la remise déduite dans cette situation dépasse les travaux facturés ; baissez son pourcentage. » |
| C10 Dernière situation négative | S1 : lignes 99 %, Remise saisie 0 ; S2 : lignes 100 % | S1 : 9 900,00 / 1 980,00 / 11 880,00. S2 : Remise forcée à 100 ; ligne 100,00 / 20,00, Remise -500,00 / -100,00 ; HT -400,00, TVA -80,00, TTC -480,00, acceptée (marché terminé, question 2). Somme 9 500,00 / 1 900,00 / 11 400,00 |
| C11 Ligne Remise inconnue | `PATCH` d'une situation dont une ligne est marquée Remise avec un identifiant de ligne source qu'aucune remise du marché ne porte (identifiant inventé, ou identifiant d'une ligne Remise d'un autre marché) | 422 « Ligne n : cette remise ne correspond à aucune remise du marché. ». Une ligne Remise reconnue dont seul le taux envoyé est changé n'est pas ce cas : elle relève de CA3.2 |
| C12 Devis sans remise ou remise en pourcentage | Marchés de `cumul-situations` et de `remise-globale` CA4.2 | Aucune ligne Remise ; montants identiques à aujourd'hui |
| C13 Devis à remise sans ligne dans la situation | Contrat : BPU = devis de E1 ; avenant accepté, une ligne 2 000,00 à 20 %, remise en montant 100,00. S1 `from-contract`, puis `PATCH` avec la seule ligne du BPU à 100 % (ligne de l'avenant retirée), sans Remise ; puis `PATCH` avec, dans cet ordre, la ligne du BPU à 100 %, la Remise du BPU (100) et la Remise de l'avenant saisie 100 | 1er `PATCH` : Remise du BPU forcée à 100 (-500,00 / -100,00) ; Remise de l'avenant ajoutée par le serveur à 0 (aucune ligne de l'avenant : marché non terminé, D = P = 0), à facturer 0,00 ; HT 9 500,00, TVA 1 900,00, TTC 11 400,00. 2e `PATCH` : 422 « Ligne 3 : la remise déduite dans cette situation dépasse les travaux facturés ; baissez son pourcentage. », rien d'écrit |

## Critères d'acceptation

Tests backend sur la base jetable (fixtures `main_client` et `db`), montants envoyés en chaînes, relus en `Decimal`. Les valeurs attendues de E1, E2 et E3 (montants, % par défaut, messages) sont écrites une seule fois dans un fichier `frontend/src/lib/*.cases.json` lu par pytest et par vitest (règle de `.claude/rules/testing.md`).

### CA0. Garde du validateur (avant tout code de correction)
- [x] **CA0.1** Le premier commit de tests contient un test qui crée par l'API une facture de deux lignes 1 x 10,03 à 20 % (TVA de ligne 2,01 + 2,01 = 4,02 ; arrondi(20,06 x 20 %) = 4,01), la valide, extrait le XML du PDF réel et le passe au validateur (`assert_valid` de `backend/tests/facturx_support.py`). Il exerce le code d'aujourd'hui (aucune ligne négative) et reproduit l'écart d'un centime de E2 S2.
- [x] **CA0.2** Vert : la règle 6 est confirmée, le sujet continue. Rouge sur BR-CO-17 (ou BR-S-09) : arrêt avant toute correction, retour à l'analyste (mode 2) et à Emmanuel par la question 1 ; aucun montant n'est changé sans sa décision. **Résultat** : vert dès l'exécution rouge 49654576762 ; question 1 non déclenchée.

### CA1. Preuve du défaut (critère 1 d'Emmanuel)
- [x] **CA1.1** Un commit qui ne contient que des tests (backend et vitest) est poussé sur `beta` avant toute correction ; son exécution `Verification` est rouge. Il reproduit l'état d'aujourd'hui et le scénario attendu dans les mêmes tests : (a) `POST /executions/from-quote/{id}` d'une situation sur le devis de E1 : aujourd'hui 422 (message de la situation), attendu 200 avec la ligne Remise ; (b) `POST /executions/from-contract/{id}` sur un contrat dont le BPU est le devis de E1 : aujourd'hui 200 sans ligne Remise, attendu la ligne Remise ; (c) le parcours complet de E1.
- [x] **CA1.2** Les deux tests qui figent le refus remplacé (`test_situation_a_remise_fixe_refusee_depuis_un_devis`, `test_acceptation_d_un_devis_a_remise_fixe_en_situation_refusee_et_annulee`) sont réécrits **dans ce même commit** selon la règle nouvelle (création acceptée avec lignes Remise ; acceptation du devis réussie, devis accepté, situation créée avec sa ligne Remise, y compris pour un devis standard à remise en montant rattaché à un contrat sans BPU, D18 : contrat `fixed_price`, remise de 20,00 à un taux, ligne Remise de `total_contract` -20,00), sans autre test retiré ni affaibli. Les autres refus de `test_global_discount_executions.py` (remise de document en montant : création, duplication, modification, facturation ; `by_origin`) restent inchangés et verts.
- [x] **CA1.3** Après correction, l'exécution du SHA final est verte et `git diff <SHA rouge> <SHA final>` restreint aux fichiers de ce commit est vide. La note de livraison donne les deux numéros d'exécution, le nombre d'échecs de la rouge par job et la liste des tests rouges. Le SHA rouge de référence est le dernier commit de tests seuls (un rouge pour une autre cause qu'une assertion, comme un import ou une fixture cassés, se corrige par un nouveau commit de tests seuls avant toute correction).
  - **Exigé (critère 1 d'Emmanuel)** : dans le job `backend`, les tests de CA1.1 a, b et c sont rouges **sur une assertion** qui montre l'état d'aujourd'hui (a : code 422 et message de la situation au lieu de 200 ; b : aucune ligne Remise ; c : montants de E1 faux ou création refusée), et les deux tests réécrits de CA1.2 sont rouges ; tous verts au SHA final sans modification.
  - **Rouges attendus aussi**, `backend` : CA2, CA3 (sauf C12), CA5.2 à CA5.4. `frontend` : l'étape `tsc` (et donc le build) est rouge parce que les tests importent des fonctions et des champs qui n'existent pas encore ; c'est la seule cause d'échec `tsc` admise (erreurs qui ne citent que ces noms absents). Dans l'étape vitest, CA4.2 et CA4.3 rouges.
  - **Peuvent être verts avant** (pas un défaut de la preuve) : CA0, C12, CA4.1 (le calcul d'une ligne de situation à montant négatif existe déjà, constat 11), CA5.1, CA5.5, CA6.1, CA6.2, CA7.
  - **Résultat** : SHA rouge `9edbe7b`, exécution 49654576762 (backend 36 échecs, frontend rouge) ; SHA final `870124d`, exécution 49664456097 verte (backend 618 passés, 14 désactivés anciens ; frontend `tsc`, vitest 26 fichiers / 405 cas, build). Fichiers de T0 inchangés entre les deux d'après les notes de livraison et les revues acceptées ; `git diff` non relancé par l'analyste.

### CA2. Exemples d'Emmanuel (critère 2)
- [x] **CA2.1** Parcours E1 par l'écran-type (contrat dont le BPU est le devis, `from-contract`, `PATCH` des lignes du marché sans envoyer la Remise, validation, `POST /executions/{id}/invoice` en `global`, validation de la facture avant la situation suivante) : lignes enregistrées, totaux de chaque situation et de chaque facture, et somme des trois factures exactement ceux de E1 ; lignes Remise des factures à quantité -1 et prix 150,00 / 200,00 / 150,00.
- [x] **CA2.2** Même parcours sur E2 (trois taux) : chaque valeur des deux tableaux de E2 (lignes, ventilation par taux des situations et des factures, totaux, somme), au centime.
- [x] **CA2.3** E1 par `from-quote` (devis sans contrat) donne les mêmes montants que CA2.1.
- [x] **CA2.4** `contracts.total_invoiced` vaut 2 850,00, 6 650,00, 9 500,00 après chaque facturation de E1 ; 9 500,00 = `total_budget`.

### CA3. Cas limites (critère 3)
- [x] **CA3.1** Chaque cas C1 à C13 donne exactement l'attendu du tableau E3 ; pour un refus : code 422, message exact, aucun document, aucune ligne ni aucun total modifié, aucun numéro consommé.
- [x] **CA3.2** Un `PATCH` dont la ligne Remise porte un autre libellé, un autre `total_contract`, un autre taux, un `previous_pct` ou un `previously_invoiced` enregistre quand même les valeurs du serveur (règle 2).
- [x] **CA3.3** Duplication de la dernière situation de E1 (S2 validée) : la copie garde ses lignes Remise avec le précédent recalculé (à facturer 0,00 à tous les % recopiés).
- [x] **CA3.4** `accept_quote(..., exec_type="progress")` sur le devis de E1 (service, comme `remise-globale` CA4.5) : devis accepté, situation créée avec sa ligne Remise.
- [x] **CA3.5** Contrat dont le BPU porte la remise de E1 et un avenant accepté sans remise (une ligne 2 000,00 à 20 %), situation à 50 % facturée en `by_origin` : deux factures ; la ligne Remise (-250,00) est dans celle du BPU (HT 4 750,00), aucune dans celle de l'avenant (HT 1 000,00).
- [x] **CA3.6** Isolation : la remise d'un devis d'une autre organisation n'est jamais lue ; une ligne Remise d'une situation d'une autre organisation, insérée avec le même engagement, ne compte pas dans le précédent.

### CA4. Écran (critère 4, vitest et lecture)
- [x] **CA4.1** Vitest sur le fichier de cas partagé : `calcProgressLine` et `calcProgressTotals` appliqués aux lignes de E1, E2 (S1 à S3) et C6 telles que le serveur les renvoie donnent les mêmes à facturer, totaux et ventilation par taux que le backend.
- [x] **CA4.2** Vitest : une fonction pure de `src/lib/` donne le pourcentage par défaut de la règle 3 pour les cas de E1, C1, C2, C7 (et les cas du fichier partagé), égal à celui que le backend enregistre.
- [x] **CA4.3** Vitest : la règle de saisie de la ligne Remise rend, pour C3, C4, C5 et C9, les messages d'écran exacts de la règle 5 (tableau « Mêmes refus à l'écran ») et bloque l'envoi ; aucun de ces messages pour un devis sans ligne dans la situation dont la Remise reste à son précédent (C13, 1er envoi) ; `buildExecutionPayload` d'une situation renvoie ses lignes Remise avec leur pourcentage ; `editorLineToPayload` d'une ligne de facture à quantité -1 garde -1.
- [x] **CA4.4** `ProgressLineEditor` : sur une ligne Remise, seul le % cumulé est un champ de saisie, pas de bouton de suppression ; aucune classe de couleur ni valeur en dur ajoutée ; `pages/kit/preview.test.ts` vert. Vérifié par lecture du code et un test vitest si le bloc en a ; non vu à l'écran connecté (dit tel quel). **Résultat** : relu à la clôture (`ProgressLineEditor.tsx`) ; aucun test de bloc ; écran connecté non essayé.
- [x] **CA4.5** Contrôle `frontend` vert (vitest, `tsc`, build).

### CA5. PDF et Factur-X (critères 4 et 6)
- [x] **CA5.1** Les trois factures de E1 et les trois de E2, validées : XML extrait du PDF réel rendu par la route HTTP, passé au validateur (`assert_valid`) : valides.
- [x] **CA5.2** Dans ces XML, recalculés depuis le XML lui-même : ligne Remise BT-129 = -1, BT-146 = montant positif, BT-131 = -montant, BT-151 = `S`, BT-152 = taux ; BT-106 = somme des BT-131 = HT de la facture ; BT-109 = BT-106 ; par taux BT-116 = somme des BT-131 du taux ; BT-110 = `total_vat` ; BT-112 = `total_ttc` ; aucune BG-20.
- [x] **CA5.3** PDF (HTML du vrai gabarit par la route, comme `test_global_discount_pdf.py`) de S2 de E2 : ligne « Remise TVA 20 % (30.00% -> 70.00%) » (format existant des lignes de situation) à quantité -1, prix 116,66, total -116,66 ; total HT, TVA par taux, TTC égaux à la base. Écran, base, PDF et Factur-X : mêmes montants au centime (croisement sur S2 de E2 avec le fichier de cas partagé).
- [x] **CA5.4** Avoir de la facture S1 de E2 : opposé exact en base ; XML valide au validateur, ligne Remise à BT-129 = -1 et BT-146 positif.
- [x] **CA5.5** Facture S2 de C10 (total négatif) : XML passé au validateur ; s'il la refuse, arrêt et retour à l'analyste (question 2), sans contourner.

### CA6. Documents figés, données existantes (critère 5)
- [x] **CA6.1** S1 de E2 validée et facturée, sa facture validée : après la création, la modification et la facturation de S2 et S3, leurs lignes, totaux, statut et numéro sont identiques à ceux relus juste après leur validation.
- [x] **CA6.2** Une situation validée insérée telle quelle avec une ligne Remise à un montant faux n'est ni recalculée à la lecture, ni à la facturation (le garde existant du précédent s'applique comme à toute ligne).
- [x] **CA6.3** Aucune donnée existante modifiée. S'il faut marquer les lignes Remise en base : une seule migration `0033`, après `0032`, qui **ajoute** des colonnes facultatives (NULL pour toute ligne existante), sans valeur écrite sur une ligne existante, avec `downgrade` qui ne retire que ces colonnes, testée dans les contrôles GitHub (montée, descente, remontée, comme `test_migration_0032.py`), **non appliquée** au serveur. Toute autre modification de structure : arrêt et question à Emmanuel. **Résultat** : aucune migration ; la ligne Remise est reconnue par sa clé synthétique (`source_line_id`), sans colonne.

### CA7. Non-régression
- [x] **CA7.1** `test_progress_vat.py`, `test_progress_cumulative.py`, `test_executions.py`, `test_global_discount_documents.py`, `test_global_discount_pdf.py`, `test_facturx_*.py` inchangés et verts ; `test_global_discount_executions.py` inchangé sauf CA1.2.
- [x] **CA7.2** Une facture saisie à la main avec une ligne à quantité -1 et prix positif s'enregistre (200) ; quantité 0 : 422, erreur sur `quantity` dont le message contient « La quantité ne peut pas être nulle. » (règle 7).

### CA8. Fin (critère 6)
- [x] **CA8.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta` ; `usine.py verif` réussie. Rien n'est déployé (aucun accès au serveur).
- [x] **CA8.2** Specs à jour à la clôture : 01, 06, 15, 18, 19b, tableau, fiche (et 02 si une colonne est ajoutée). **Résultat** : 00, 01, 06, 15, 18, 19b, tableau, fiche section 6 ; 02 inchangée (aucune colonne).

## Hors périmètre
- **Remise de devis en pourcentage** : inchangée (recopiée par `from-quote`, perdue par `from-contract` : RB3, question 3).
- **Remise de ligne du marché ignorée** dans `total_contract` (R4) : inchangée ; avec des remises de ligne, la somme des factures d'un marché terminé ne vaut donc pas le HT du devis (C8 ne vérifie que la Remise).
- **Remise de document en montant sur une situation** et remise sur `by_origin` à plusieurs factures (D16 de `remise-globale`) : refus inchangés.
- **TVA par taux des documents sans remise** (Q4 du tableau) : inchangée, sauf décision d'Emmanuel après CA0.
- **Ligne ordinaire de situation à montant négatif** : sa ligne de facture garde quantité 1 et un prix négatif (BR-27 non respectée) ; relevé RS1.
- **Situation autonome** : pas de marché, pas de Remise.
- **Facture brouillon issue d'une situation** modifiée à la main (la ligne Remise peut y être supprimée) : inchangé (Q5 de `cumul-situations`).
- **Avoir puis situation corrigée**, règles BR-FR, PDF/A : inchangés.

## Contrats touchés
- `POST /executions/from-quote/{id}` et `accept_quote` (situation) sur un devis à remise en montant : 200 au lieu de 422 ; le document n'a pas de remise de document, il porte des lignes Remise. `from-contract` : lignes Remise ajoutées pour le BPU et les avenants à remise en montant. Situation issue d'un devis standard rattaché à un contrat : son devis source fait partie du marché (D18).
- Lignes de situation (`ExecutionLineOut`, `ExecutionLineIn`) : une marque dit qu'une ligne est une Remise ; son devis est `source_quote_id` et son identifiant de ligne source est propre au couple (devis, taux), attribué par le serveur et stable d'une situation à l'autre (règle 2, reconnaissance) ; les deux sont renvoyés tels quels par le client. Lignes Remise : `total_contract` négatif.
- Nouveaux refus 422 (règle 5, trois messages nouveaux) ; deux messages d'écran nouveaux (C5, C9).
- `InvoiceLineIn.quantity` : toute valeur non nulle (avant : strictement positive) ; message du refus de la quantité nulle changé (règle 7). Effet de bord : un avoir brouillon peut être réenregistré avec ses lignes (RB8, non vérifié à l'écran).
- Facture issue d'une situation : lignes à quantité -1 ; ligne Remise nulle omise.
- `contracts.total_invoiced` : somme de HT nets des remises.
- Base : aucune modification (pas de migration). La ligne Remise a pour `source_line_id` `uuid5(DISCOUNT_LINE_NAMESPACE, "<devis>:<taux à 2 décimales>")`, espace de noms fixe à ne jamais modifier ; `is_discount` est dérivé à la lecture. Le déploiement du sujet suppose celui de `0032`, déjà sur `beta` et non autorisée (tableau).

## Zones critiques concernées
Montants et TVA : `services/executions.py` (lignes Remise, défaut, refus, facture issue), `services/quotes.py` si `accept_quote` change, `frontend/src/lib/money.ts` si touché. Facture électronique : `services/pdf.py`, a priori inchangé (constat 9), vérifié par CA5. Hors barrière mais à relire : `schemas/invoices.py`, `schemas/execution.py`, migration éventuelle. Chaque commit qui touche une zone critique contient un test, sauf dérogation motivée par CA1.3 comme aux sujets précédents.

## Specs de référence concernées (clôture)
- `docs/Agent/01 - Vision & Modules.md`, « Remise globale » : situations, Q3 tranchée.
- `docs/Agent/06 - Facturation Électronique.md` : lignes à quantité négative, résultat de CA0.
- `docs/Agent/15 - Contrats & Situations.md` : remise d'un BPU ou d'un avenant dans les situations.
- `docs/Agent/18 - Documents d'Execution.md` : section « Remise globale d'un document d'exécution », règle 9, facturation, refus, colonnes de `execution_lines`.
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : lignes de situation à l'écran.
- `docs/Agent/02 - Base de Données.md` si une colonne est ajoutée ; `docs/usine/TABLEAU.md` (Q3 de remise-globale close pour les situations, relevés) ; fiche, sections 6 et 7.

## Décisions prises pour Emmanuel
- **D1. Un devis du marché, une remise** : chaque devis du marché (BPU, avenant, devis seul) à remise en montant donne ses propres lignes Remise, ventilées par taux comme le devis les imprime (règle 1). Raison : une remise d'avenant ne doit pas être perdue ; la ventilation reste celle que le client a acceptée.
- **D2. Une ligne Remise par taux, chacune avec son pourcentage**, le même par défaut. Raison : réutilise la ligne de situation telle qu'elle est ; un seul pourcentage partagé entre plusieurs lignes demanderait un nouveau type de saisie. Retiré de la demande : la saisie d'un seul % pour plusieurs taux (sur un chantier à trois taux, mettre la remise à 100 % demande trois saisies).
- **D3. Défaut « suit l'avancement »** = avancement des lignes du devis pondéré par leur montant (règle 3), à 2 décimales ; le choix d'arrêter la remise ou de la passer à 100 % se garde d'une situation à l'autre sans rien enregistrer de plus (déduit du précédent). Raison : « 0 % jusqu'à la dernière » sans ressaisir à chaque situation, sans colonne nouvelle pour ce choix.
- **D4. Marché terminé = remise à 100 %**, imposée (défaut) ou refusée si saisie plus bas (C5). Raison : la plus prudente ; un chantier ne peut pas se terminer sans que la remise promise soit entièrement déduite.
- **D5. Remise plus grosse que les travaux d'une situation** : refusée (C9), sauf à la situation qui termine le marché (C10). Raison : évite une facture négative choisie par erreur, sans bloquer la fin d'un chantier dont la remise a été gardée pour la fin.
- **D6. TVA arrondie ligne par ligne** (règle de la facture, inchangée), protégée par CA0 ; repli calculé à l'avance (E2) si le validateur la refuse. Raison : aucun montant d'aucune autre facture ne change sans décision d'Emmanuel.
- **D7. Ligne Remise nulle absente de la facture** : évite une ligne à prix 0,00 (règle française BR-FR-DEC-03) ; la situation l'affiche toujours.
- **D8. Quantité négative acceptée sur toute ligne de facture**, quantité nulle refusée. Raison : sans cela la facture issue ne peut pas être enregistrée ni validée depuis l'écran ; corrige au passage le refus RB8 des avoirs côté serveur.
- **D9. Le serveur calcule tout de la ligne Remise** sauf son pourcentage, et la rajoute si elle manque : une remise ne peut pas disparaître d'une situation.
- **D10. Les deux tests qui figent l'ancien refus sont réécrits dans le commit rouge** (CA1.2) : la décision qu'ils protégeaient (D5 de `remise-globale`) est remplacée par celle-ci.
- **D11. Stockage** : ligne d'exécution ordinaire, marquée ; si une colonne est nécessaire, migration additive facultative `0033` non appliquée (CA6.3). Le choix exact (colonne ou non) est celui de l'architecte.
- **D12. Preuve rouge précisée** (écart E1 du plan) : le critère 1 d'Emmanuel porte sur les tests backend de CA1.1 et CA1.2, rouges sur une assertion avant, verts après, inchangés ; `tsc` rouge au commit rouge admis s'il ne cite que les noms pas encore écrits ; CA4.1 peut être vert avant. Raison : ne pas exiger un rouge qui n'existe pas (le calcul d'écran gère déjà un montant négatif) sans affaiblir la preuve demandée.
- **D13. Messages d'écran de C5 et C9** (écart E2) : « Doit être à 100 % : toutes les lignes du marché sont à 100 % » et « Dépasse les travaux de cette situation ; baissez le pourcentage », au format court des messages de ligne existants. Raison : même ton que « Ne peut pas dépasser 100 % » ; le serveur garde ses messages complets.
- **D14. Devis du marché sans ligne dans la situation** (écart E3) : jamais « terminé » ; sa Remise reste à son précédent, n'est pas forcée à 100 %, et ne peut pas être avancée (refus C9, la remise dépasserait des travaux nuls). Raison : la plus prudente ; sinon un avenant retiré d'une situation verrait toute sa remise déduite sur des travaux d'un autre devis (cas C13).
- **D15. Quantité nulle** (écart E4) : toujours 422, message « La quantité ne peut pas être nulle. » au lieu du texte générique. Raison : retirer « strictement positive » change le texte de toute façon ; autant en donner un lisible.
- **D16. Ligne Remise reconnue par son identifiant de ligne source et sa marque** (écart E5), jamais par le taux ou le libellé envoyés ; une ligne non marquée qui porte cet identifiant tombe sur le refus de doublon existant. Raison : cohérent avec D9 et CA3.2 (le client ne peut rien imposer d'autre que le pourcentage).
- **D17. Lignes Remise placées après toutes les autres lignes** (écart E6), y compris les lignes ajoutées à la main ; rang des messages = liste envoyée. Raison : la remise se lit en bas du tableau, comme sur le devis.
- **D18. Devis standard rattaché à un contrat** (relevé du relecteur de T0) : le marché d'une situation comprend aussi son devis source quand celui-ci n'est ni le BPU ni un avenant du contrat, sans doublon sinon (Vocabulaire). Raison : la plus prudente ; sans cela, une situation créée depuis un tel devis (`from-quote` ou `accept_quote`) perdrait sa remise en montant sans message, le défaut même que corrige ce sujet.

## Questions

### Bloquantes
Aucune.

### Non bloquantes (réponse par défaut appliquée)
1. **Si le contrôle officiel refuse un écart d'un centime sur la TVA d'un taux.** Exemple : sur la situation 2 du chantier à trois taux, Kerpta calcule la TVA à 20 % ligne par ligne : 466,67 - 23,33 = 443,34 €, alors que la norme attend 20 % de la base de 2 216,67 €, soit 443,33 €. Si le contrôle refuse cet écart, faut-il calculer la TVA de chaque taux sur la base du taux (443,33 €), pour toutes les factures, ou seulement pour celles qui portent une Remise ? **Réponse par défaut** : on ne change rien tant que le test (CA0) n'a pas parlé ; s'il refuse, on s'arrête et on vous pose la question avant de toucher un montant. **Close** : le contrôle accepte l'écart (CA0 vert) ; rien n'a changé.
2. **Dernière situation négative.** Exemple : chantier de 10 000 €, remise de 500 € gardée pour la fin, dernière situation de 100 € de travaux : la facture vaut 100 - 500 = -400 € HT. **Réponse par défaut** : acceptée pour la seule situation qui termine le chantier (c'est un crédit pour le client) ; refusée sur une situation intermédiaire. Point juridique non vérifié dans les textes (voir `sources.md`) ; à confirmer avec votre expert-comptable. Le contrôle officiel accepte cette facture (CA5.5 vert).
3. **Remise en pourcentage d'un contrat.** Aujourd'hui, une remise en pourcentage du BPU d'un contrat n'est pas appliquée aux situations créées depuis le contrat (elle l'est depuis un devis seul). Exemple : BPU de 10 000 € avec 5 % de remise, situation à 30 % : facturée 3 000 € au lieu de 2 850 €. **Réponse par défaut** : sujet séparé juste après celui-ci, au tableau. **Suite** : demandé par Emmanuel le 2026-12-16, spec `docs/usine/remise-pourcentage-situations/spec.md` (prête, non construite).

## Relevés hors périmètre (pour le tableau)
- **RS1. Ligne ordinaire de situation à montant négatif** : facturée à quantité 1 et prix négatif, contraire à BR-27 ; pourrait suivre la forme de la ligne Remise.
- **RS2. RB3 confirmé et aggravé en apparence** : `from-contract` perd toute remise de BPU (pourcentage comme montant) ; ce sujet corrige le montant, pas le pourcentage (question 3).
- **RS3. R4** : avec des remises de ligne, le marché d'une situation est surévalué ; la somme des factures dépasse alors le devis.

## Livraison

- **Commits** (base `82ff84d`) : `9edbe7b` T0 (tests seuls, SHA rouge, exécution 49654576762 : backend 36 échecs, frontend rouge) ; `be25d32` T1 (lignes Remise, backend) ; `7962c45` T2 (facture à quantité -1, `InvoiceLineIn.quantity` non nulle ; backend vert, 618 passés) ; `af69b00` T3 (défaut et refus à l'écran, logique pure) ; `870124d` T4 (overlay ; exécution 49664456097 verte, `usine.py verif` réussie). Chacun relu et accepté. Dérogations de barrière dans T1, T2, T3 (zones critiques sans test dans le même commit, preuve : SHA rouge `9edbe7b`).
- **Approche** (plan) : aucune colonne ; la ligne Remise est une ligne de situation ordinaire dont `source_line_id` est une clé synthétique par (devis, taux), ce qui réutilise tel quel le cumul, le contrôle de doublon, la duplication et le regroupement `by_origin`. `is_discount` est exposé par l'API (entrée et sortie) et dérivé à la lecture.
- **Écarts entre prévu et livré** (absorbés dans les règles ci-dessus) :
  - T2 : la conversion « quantité négative facturée à 1 » est gardée pour les documents d'exécution autres que les situations (règle 7 ; RB4 au tableau).
  - T4 : « Ajouter une ligne » insère avant les lignes Remise ; suppression désactivée sur la dernière ligne de travaux ; désignation, total et TVA d'une Remise en `text-foreground` (le plan prévoyait les classes de la cellule « % précédent », `text-muted-foreground`) (« À l'écran », point 1).
- **Non vérifié** : écran en session connectée (overlay, recalcul du défaut, messages, facture brouillon réenregistrée avec sa ligne à -1) ; serveur (non déployé) ; réenregistrement d'un avoir brouillon à l'écran (RB8).
- **Comportements non demandés trouvés dans le code** : aucun hors les écarts ci-dessus. Relevés hors périmètre portés au tableau : `create_from_contract` sans filtre `quotes.organization_id` (R6) ; `create_from_execution` vers une situation qui recopie une ligne Remise comme ligne ordinaire ; RS1 ; libellés de taux bruts « 20.00% » dans les PDF de situation ; champs inutilisés de `progressDiscount.cases.json` et doublon `progressForm` / `screenLines` dans les tests.

## Journal
- 2026-12-15 : création (usine-analyste, mode 1), d'après la demande d'Emmanuel du 2026-12-15 (idée, forme de la facture électronique et « ok go » sur la proposition) transmise par l'orchestrateur, et le code de `beta` à `82ff84d`. Exemples E1 et E2 calculés au centime ; cas C1 à C12. Contradiction relevée : depuis un contrat, la remise n'est pas refusée mais perdue. Garde CA0 sur BR-CO-17. Décisions D1 à D11 ; trois questions non bloquantes. Statut « prête ».
- 2026-12-15 : correction (usine-analyste, mode 2) d'après les écarts E1 à E6 du plan de l'architecte (`plan.md`, non commité), tranchés par l'analyste au plus prudent sur délégation de l'orchestrateur (Emmanuel ne tranche pas ces détails). E1 : CA1.3 réécrit (rouges exigés, attendus, pouvant être verts ; `tsc` rouge admis ; « CA6.3 côté vitest » retiré). E2 : messages d'écran de C5 et C9 fixés (règle 5), CA4.3 précisé. E3 : « marché de Q terminé » exige au moins une ligne de Q (Vocabulaire, règles 3 et 5), cas C13 ajouté, CA3.1 étendu à C13. E4 : message de la quantité nulle (règle 7, CA7.2). E5 : reconnaissance d'une ligne Remise par sa marque et son identifiant de ligne source (règle 2), C11 précisé. E6 : place des lignes Remise (règle 2). Décisions D12 à D17. Critères touchés : CA1.3, CA3.1, CA4.3, CA7.2 ; C11 et C13 dans E3. Statut inchangé « prête ».
- 2026-12-15 : correction (usine-analyste, mode 2) d'après le relevé du relecteur de T0, option (a) retenue par l'orchestrateur comme la plus prudente : le marché d'une situation comprend aussi son devis source quand il n'est ni le BPU ni un avenant du contrat (Vocabulaire, ordre des lignes Remise en règle 2, règle 5 dernier paragraphe, contrats touchés). Décision D18, à confirmer par Emmanuel. Critère touché : CA1.2 (cas du devis standard rattaché à un contrat sans BPU explicité). Statut inchangé « prête ».
- 2026-12-15 : clôture (usine-analyste, mode 3), code lu sur `beta` à `870124d` (section « Remise du marché » et facturation de `services/executions.py`, `schemas/invoices.py`, `lib/executions.ts`, `ProgressLineEditor.tsx`) et compte rendu de l'orchestrateur (exécutions, revues). Critères CA0 à CA8 cochés ; CA0 et CA5.5 verts, questions 1 et 2 non déclenchées. Écarts de T2 et T4 absorbés (règle 7, « À l'écran » point 1), base sans migration (« Contrats touchés »), section « Livraison » ajoutée. Specs de référence mises à jour : 00, 01, 06, 15, 18, 19b ; tableau ; fiche section 6. Statut « livrée (non déployée) ».
- 2026-12-16 : question 3 et relevé RS2 reliés au sujet `remise-pourcentage-situations` (usine-analyste, mode 1 de ce sujet), sur demande d'Emmanuel du même jour. Aucun critère de cette spec ne change.
