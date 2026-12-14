# Remise globale déduite des totaux
Statut : livrée (non déployée)

Livré sur `beta` à `6638d4c` (base `eece610`), relu, contrôles verts (exécution 49408929355), `usine.py verif` réussie ; non déployé. Règles de référence reportées dans `docs/Agent/01 - Vision & Modules.md` (« Remise globale »), `06` (Factur-X), `18` (documents d'exécution), `03` (saisie), `02`, `15`, `19`, `19a`, `19b`, `19e`, `00`. La section « Constat avant correction » décrit le code d'avant le sujet.

Sujet B de la demande d'Emmanuel du 2026-12-12, reprise le 2026-12-14, voie complète, zones critiques « Montants et TVA » et « Facture électronique ». Décision d'Emmanuel du 2026-12-11 : le total enregistré déduit la remise globale ; le backend, le PDF et le Factur-X s'alignent sur l'écran. Règle de calcul tranchée par Emmanuel le 2026-12-13 (Q1 ci-dessous) : « Il faut respecter les regles de compta en france. » puis « Remise sur ht avant calcul de la tva !! ». La spec avance sans validation préalable, à la demande d'Emmanuel.

## Besoin
L'entreprise qui accorde à son client une remise sur l'ensemble d'un devis, d'une facture ou d'un avoir (en pourcentage ou en montant) a besoin que le HT, la TVA par taux et le TTC de ce document soient les mêmes à l'écran, en base, dans le PDF remis au client et dans le Factur-X, au centime, et conformes aux règles françaises.
Aujourd'hui l'écran déduit la remise, la base et le Factur-X l'ignorent, et le PDF l'affiche sans la retirer du TTC : le client reçoit un document contradictoire, et le montant légal n'est pas celui que l'utilisateur a vu.

## Constat avant correction, lu dans le code (`beta`, `aa9d628`)

Les numéros de ligne sont ceux de `aa9d628`. Les sujets C, D et E ont depuis touché `quotes.py`, `invoices.py` et `executions.py` : l'architecte les relit sur le `HEAD` de `beta` (`af8f118` au 2026-12-14). `pdf.py` relu le 2026-12-14 : inchangé sur les points cités.

### Backend
- **Devis** (`services/quotes.py`) : `create_quote` (lignes 199 à 205) et `update_quote` (lignes 379 à 422) enregistrent `subtotal_ht`, `total_vat`, `total_ttc` = sommes des lignes (`_calc_line`, lignes 19 à 30), sans la remise. `update_quote` ne recalcule les totaux que si des lignes sont envoyées : changer seulement `discount_type` ou `discount_value` ne change aucun total. `duplicate_quote` (lignes 567 à 584) recopie les totaux du devis source sans les recalculer.
- **Factures** (`services/invoices.py`) : même règle dans `create_invoice` (lignes 168 à 174) et `update_invoice` (lignes 390 à 440) ; même absence de recalcul sur changement de remise seule. Une facture validée n'accepte plus que `notes`, `payment_method`, `bank_details` (ligne 357), et `validate_invoice`, `send_invoice` ne recalculent rien.
- **Avoirs** (`create_credit_note`, lignes 633 à 746) : l'avoir recopie au signe près les totaux enregistrés de la facture, recopie ses lignes en négatif, et pose `discount_type = 'none'`, `discount_value = 0`.
- **Documents d'exécution** (`services/executions.py`) : `_calc_document_totals` (lignes 115 à 133) ignore la remise pour les quatre types. `update_execution` (lignes 410 à 518) ne recalcule que si des lignes sont envoyées (R5 du sujet A). La remise est recopiée du devis par `create_from_quote` (lignes 724 et 725, y compris pour une situation) et par `duplicate_execution` (lignes 588 et 589) ; elle est perdue par `create_from_execution` (lignes 800 à 808) et jamais posée par `create_from_contract`. `ExecutionCreate.discount_type` et `ExecutionUpdate.discount_type` (`schemas/execution.py` lignes 44 et 56) acceptent n'importe quelle chaîne (devis et factures sont limités à `none|percent|fixed`).
- **Facture issue d'un document d'exécution** (`invoice_execution`, lignes 971 à 1076) : la remise du document est recopiée sur **chaque** facture créée (lignes 1043 et 1044). En mode `by_origin`, une remise en montant fixe serait donc accordée une fois par facture ; pour une situation, une remise fixe recopiée du devis serait accordée à chaque situation. Aujourd'hui sans effet (la remise n'est déduite nulle part) ; après la correction, ce serait une remise multipliée.
- **Contrat** : `_update_contract_budget` (`quotes.py` lignes 723 à 735) somme les `subtotal_ht` des devis acceptés ; `update_contract_totals` somme ceux des situations facturées. Les deux suivront la correction.
- **Bornes de saisie** : aucune côté serveur sur `discount_value`. La colonne est `NUMERIC(15,2)` (migrations 0001 et 0030) : une valeur à plus de 2 décimales est arrondie par PostgreSQL à l'enregistrement, alors que l'écran calcule avec la valeur saisie.

### PDF et Factur-X (`services/pdf.py`, `templates/pdf/base.html`)
- Le PDF et le XML sont **régénérés à chaque demande** depuis les données enregistrées (`generate_invoice_pdf`, `generate_quote_pdf`), y compris pour une facture validée.
- PDF (`_build_common_context`, lignes 858 à 871 ; gabarit lignes 275 à 282) : « Total HT » = `subtotal_ht` enregistré, puis une ligne « Remise » de montant arrondi(`subtotal_ht` x % / 100) ou montant fixe, puis une ligne « TVA t% » par taux (montant seul, sans la base du taux), calculée sur les lignes, puis « Total TTC » = `total_ttc` enregistré. La remise est affichée mais retirée de rien : HT - remise + TVA différent du TTC imprimé.
- Ventilation par taux (`_compute_vat_breakdown`, lignes 390 à 408, commune au PDF et au XML) : base et TVA sommées par taux depuis les lignes ; **tout taux dont la TVA totale est nulle est omis** (ligne 407), qu'il s'agisse du taux 0 % ou d'un taux positif sur une base trop petite ou nulle.
- Factur-X (`_build_document_xml`, lignes 545 à 782) : aucune remise de pied (pas de BG-20, pas de BT-107) ; `LineTotalAmount` (BT-106) et `TaxBasisTotalAmount` (BT-109) valent tous deux `subtotal_ht` ; ventilation par taux (BG-23) = sommes des lignes ; catégorie `S` partout (lignes 638 et 762). Le XML d'un document remisé décrit donc le document sans remise.
- Le PDF et le XML d'un **devis** suivent la même construction (type 310).

### Écran (`frontend/src/lib/money.ts`, `calcTotals`, lignes 223 à 265)
- **Remise en pourcentage p** : remise = arrondi(HT total x p / 100) calculée sur le HT de tout le document ; TVA = arrondi(TVA totale x (1 - p / 100)) calculée sur la TVA de tout le document ; TTC = HT net + TVA nette.
- **Remise en montant fixe F** : HT net = HT - F ; **la TVA n'est pas réduite** (test `test_remise_globale_fixe_ne_reduit_que_le_ht`).
- **Ventilation par taux** (`vatByRate`, affichée par `blocks/Totals.tsx` sur les factures, avec la base du taux) : bases et TVA **avant** remise ; la somme des TVA par taux affichées diffère alors du « Total TVA » affiché sous elles.
- `ExecutionOverlay.tsx` (lignes 134 à 139) calcule les totaux d'un document d'exécution modifiable **sans** sa remise (`'none'`) et affiche les totaux enregistrés en lecture ; aucun écran ne saisit la remise d'un document d'exécution. Les écrans de devis et de facture recalculent les totaux depuis les lignes même en lecture seule.

## Comportement attendu

### Règle de calcul (décision d'Emmanuel du 2026-12-13, unique pour l'écran, le backend, le PDF et le Factur-X)

La remise globale réduit la base hors taxe de chaque taux ; la TVA de chaque taux est calculée ensuite sur sa base remisée. En `Decimal` côté backend, en centimes entiers côté écran ; « arrondi » = ROUND_HALF_UP à 2 décimales (le demi-centime s'éloigne de zéro, y compris pour un montant négatif).

1. Lignes : inchangées. HT ligne = arrondi(quantité x prix x (1 - remise de ligne / 100)) ; TVA ligne = arrondi(HT ligne x taux / 100). Les lignes enregistrent toujours ces valeurs, avant remise globale.
2. Pour chaque taux t présent dans les lignes : B_t = somme des HT ligne du taux, V_t = somme des TVA ligne du taux. B = somme des B_t.
3. **Sans remise** (`none`, ou valeur 0 en pourcentage comme en montant) : HT = B, TVA = somme des V_t, TTC = HT + TVA. Rien ne change par rapport à aujourd'hui.
4. **Remise en pourcentage p** (0 < p <= 100) : remise du taux R_t = arrondi(B_t x p / 100).
5. **Remise en montant fixe F** (0 < F <= |B|) : R_t = arrondi(F x B_t / B) pour chaque taux sauf le **taux de reliquat**, qui reçoit F - somme des autres R_t (la somme des R_t vaut exactement F). Taux de reliquat : celui dont B_t est le plus grand en valeur absolue ; à égalité, le taux le plus élevé. Si B < 0 (avoir), le calcul se fait sur le document de signe opposé puis tous les montants sont inversés.
6. Avec remise (cas 4 ou 5) : base nette du taux N_t = B_t - R_t ; TVA du taux T_t = arrondi(N_t x t / 100) ; HT = somme des N_t ; remise = somme des R_t ; TVA = somme des T_t ; TTC = HT + TVA.
7. Ce sont ces HT, TVA et TTC que la base enregistre (`subtotal_ht`, `total_vat`, `total_ttc`), que l'écran affiche, que le PDF imprime et que le Factur-X déclare, ventilation par taux comprise. La ventilation après remise n'est pas enregistrée : elle se recalcule par la même règle depuis les lignes et la remise enregistrées (aucune colonne nouvelle).
8. **Ventilation affichée et déclarée** (PDF, Factur-X, écran) : chaque taux positif présent dans les lignes y figure, même si sa TVA vaut 0,00 (base nette nulle ou trop petite). Le taux 0 % garde le traitement d'aujourd'hui dans le PDF et le Factur-X (relevé RB1, hors sujet, voir « Conformité »).

Exemple de référence d'Emmanuel : 1 000,00 € HT à 20 %, remise globale de 100,00 € : base 900,00 €, TVA 180,00 €, TTC 1 080,00 € (cas B0).

### Ce que voit l'utilisateur
1. **Devis, facture, avoir modifiables** : il saisit les lignes et la remise ; le bloc des totaux affiche « Total HT avant remise » (B), « Remise globale » (-remise), « Total HT » (HT net), la TVA de chaque taux **sur sa base nette** avec cette base (factures et avoirs, comme aujourd'hui), « Total TVA », « Total TTC ». Il enregistre : la base reçoit exactement ces montants.
2. **Saisie refusée** : une remise négative, un pourcentage au-delà de 100, une valeur à plus de 2 décimales ou une remise en montant supérieure au total HT des lignes sont signalés sous le champ et désactivent l'enregistrement. Le serveur les refuse aussi, avec le code HTTP 422, rien n'est enregistré, et le corps de la réponse contient le message français correspondant :
   - montant supérieur au total HT des lignes (y compris document sans ligne) : « La remise globale ne peut pas dépasser le total HT des lignes. »
   - pourcentage au-delà de 100 : « La remise globale en pourcentage doit être comprise entre 0 et 100. »
   - valeur négative : « La remise globale ne peut pas être négative. »
   - plus de 2 décimales non nulles (10.005 refusé, 10.500 accepté) : « La remise globale a au plus 2 décimales. »
   Les mêmes textes s'affichent sous le champ à l'écran. À l'écran seulement, une saisie illisible (« abc », « 1,2,3 »), en pourcentage comme en montant, est contrôlée en premier : « La remise globale doit être un nombre. » (côté serveur, Pydantic refuse un `Decimal` illisible avec son propre message). Contrôles dans cet ordre, seul le premier refus est rendu : négative, décimales, pourcentage, montant. Avec `discount_type = none`, la valeur n'a aucun effet et n'est pas contrôlée ; elle l'est dès qu'une modification rend la remise effective (type `percent` ou `fixed`).
3. **PDF et Factur-X** : mêmes montants que l'écran. PDF d'un document remisé : « Total HT avant remise », « Remise globale (p %) » ou « Remise globale », « Total HT », une ligne de TVA par taux qui porte la base nette du taux et sa TVA (par exemple « TVA 20 % sur 66,67 € : 13,33 € »), « Total TTC ». Le reste à payer n'est pas imprimé sur le PDF, avec ou sans remise, comme aujourd'hui (D14) ; il est déclaré dans le Factur-X (BT-115). Factur-X : lignes inchangées ; une remise de pied (BG-20) par taux dont la remise R_t n'est pas nulle ; BT-106 = B ; BT-107 = remise ; BT-109 = HT net ; par taux BT-116 = N_t et BT-117 = T_t ; BT-110 = TVA ; BT-112 = TTC (détail en « Conformité » et CA6.2).
4. **Avoir** : créé depuis une facture, il en est l'opposé exact : HT, TVA, TTC, remise, et chaque base et TVA par taux, à l'écran, en base, dans le PDF et dans le Factur-X. Il reprend la remise globale de la facture (`discount_type` et `discount_value` recopiés, valeur positive ; la règle 5 inverse les signes).
5. **Document d'exécution** (commande, bon de livraison, attachement, situation) : ses totaux enregistrés déduisent sa remise par la même règle ; l'écran du Suivi affiche la remise et les mêmes totaux (sans permettre de la saisir, comme aujourd'hui). « Facturer » en mode `global` crée une facture dont les totaux, au total et par taux, sont ceux du document.
6. **Remise fixe sur une situation, remise sur une facturation `by_origin` à plusieurs factures** : refusées (422) tant qu'Emmanuel n'a pas fixé la règle de répartition (Q3), avec deux messages (D16) :
   - situation dont la remise est en montant non nul (création, y compris depuis un devis, duplication, modification, facturation) : « Une remise globale en montant n'est pas acceptée sur une situation : elle serait déduite à chaque situation. » Une remise en pourcentage reste acceptée sur une situation.
   - facturation `by_origin` d'un document dont la remise (en pourcentage ou en montant) est non nulle et dont les lignes donneraient plusieurs factures : « Une remise globale ne peut pas être répartie sur plusieurs factures. »
   Si les deux cas se présentent, le message de la situation est rendu. Le refus de la situation passe aussi **avant** les bornes de la règle 2 : une remise en montant sur une situation reçoit toujours le message de la situation, même si elle est négative (et non « ne peut pas être négative ») ou supérieure au HT d'une situation à 0 % (et non « dépasser le total HT »). Aucune remise n'est jamais multipliée. Un refus n'enregistre rien : pas de document, pas de facture, pas de numéro consommé, et un devis dont l'acceptation demandait la création d'une telle situation reste non accepté (CA4.5).
7. **Facture validée** : jamais recalculée. Ses totaux enregistrés restent ceux de sa validation ; ni sa lecture, ni son PDF, ni son Factur-X, ni « Envoyer », ni « Marquer payée », ni la modification de ses notes n'écrivent un montant. L'écran et le PDF l'affichent par la même règle, qui redonne ses montants enregistrés puisqu'elle a été enregistrée par cette règle. Aucun document existant ne porte de remise globale (lecture du 2026-12-14, voir « Documents déjà enregistrés ») : il n'y a pas de document ancien dont les totaux enregistrés différeraient de la règle.

## Conformité de la règle

### Droit français
- **Base d'imposition** (CGI, art. 267 II 2°) : les rabais, remises, ristournes et autres réductions de prix consentis directement au client ne sont pas compris dans la base. La règle 6 calcule la TVA sur la base nette de la remise : conforme. L'ancienne formule de l'écran en montant fixe (TVA non réduite) ne l'était pas.
- **Mentions de la facture** (CGI, annexe II, art. 242 nonies A) : la facture mentionne les rabais, remises, ristournes acquis et chiffrables lors de l'opération et directement liés à elle, et, **par taux d'imposition, le total hors taxe et la taxe correspondante**. Le PDF d'un document remisé imprime donc la remise chiffrée et, pour chaque taux, la base nette et la TVA (règle 3 de « Ce que voit l'utilisateur ») : après une remise globale sur plusieurs taux, la base de chaque taux ne se déduit plus des lignes, elle doit être écrite.
- **Répartition d'une remise globale entre plusieurs taux** : le texte n'impose pas de méthode ; la répartition au prorata des bases est la pratique admise. Non vérifié dans la doctrine administrative (BOFiP) au cours de ce travail.
- **Arrondi** : aucun texte n'impose l'arrondi par ligne ou par taux ; l'arrondi par taux de la règle 6 est admis.
- **Escompte** : la remise globale est une réduction acquise à la facturation. Un escompte pour paiement anticipé, conditionnel, ne réduit pas la base à la facturation et ne doit pas être saisi comme remise globale (aucun changement de comportement ; à rappeler dans l'aide si elle en parle).

### EN 16931 (Factur-X, profil EN 16931)
- **BG-20 remise au niveau du document** : une par taux dont R_t n'est pas nul ; BT-92 = R_t (BR-31) ; BT-95 code de catégorie de TVA, le même que celui des lignes de ce taux (BR-32) ; BT-96 = t ; BT-97 motif « Remise globale » (BR-33). BT-93 (base) et BT-94 (pourcentage), facultatifs, ne sont pas renseignés (décision D11).
- **BR-CO-11** : BT-107 = somme des BT-92 = remise. **BR-CO-10** : BT-106 = somme des BT-131 = B. **BR-CO-13** : BT-109 = BT-106 - BT-107 + BT-108 (aucune charge, BT-108 absent) = HT net.
- **BR-S-08** : pour chaque taux de catégorie `S`, BT-116 = somme des BT-131 du taux - somme des BT-92 du taux = N_t. **BR-CO-17** : BT-117 = arrondi(BT-116 x BT-119 / 100) = T_t. **BR-CO-14** : BT-110 = somme des BT-117. **BR-CO-15** : BT-112 = BT-109 + BT-110. **BR-S-06** : BT-96 d'une BG-20 de catégorie `S` est strictement positif.
- **BR-S-02 et suivantes** : une BG-20 de catégorie `S` exige une BG-23 de catégorie `S` ; d'où la règle 8 (un taux positif reste dans la ventilation même avec une TVA à 0,00, cas B4, B6, B7, B9).

### Divergences entre droit français et EN 16931
Aucune trouvée sur la remise globale : les deux exigent une base nette des remises et un total HT et une TVA par taux ; EN 16931 précise seulement la forme (une BG-20 par taux, TVA du taux = base du taux x taux arrondie), que le droit français n'interdit pas. Le seul écart connu entre EN 16931 et le calcul de Kerpta concerne les documents **sans** remise (TVA du taux = somme des TVA de ligne arrondies, Q4) : ce n'est pas une divergence avec le droit français, qui admet les deux, et ce sujet ne le change pas. Non vérifié : passage d'un XML produit dans un validateur EN 16931 officiel (CA6.4).

### Relevés RB1 (TVA à 0 %) et RB2 (avoirs négatifs) : la correction se fait sans les toucher
- **RB1** : aujourd'hui une ligne à 0 % porte la catégorie `S` (interdite à taux nul, BR-S-05) et le taux 0 % est absent de la ventilation BG-23. Avec une remise sur un document qui a une ligne à 0 %, la BG-20 du taux 0 % porte la même catégorie que ses lignes, donc `S` avec un taux 0 (même défaut, BR-S-06), et la base nette à 0 % reste absente de la BG-23. Les totaux BT-106, BT-107, BT-109, BT-110, BT-112 restent justes et égaux à l'écran, à la base et au PDF. Le Factur-X d'un document avec une ligne à 0 % reste donc non conforme, pour la cause RB1 qui existe déjà sans remise ; la remise ne crée pas de nouvelle cause. Le corriger demande de choisir la catégorie d'un taux nul (`Z`, `E`, `AE`, `K`, `G`, `O`) et le motif d'exonération : c'est RB1, sujet séparé.
  Ce que la correction touche, et qui n'est pas RB1 : le filtre de la ventilation (`_compute_vat_breakdown`, ligne 407) pour les **taux positifs** (règle 8). Sans ce changement, une remise de 100 % ou une base remisée trop petite ferait disparaître un taux positif de la ventilation alors qu'il porte une BG-20 : Factur-X invalide par la remise elle-même. Le taux 0 % reste omis comme aujourd'hui.
- **RB2** : un avoir est aujourd'hui un type 381 à quantités et montants négatifs. Ses BG-20 suivent la même convention (BT-92 négatif, opposé de la facture) ; les règles BR-CO-10, 11, 13, 14, 15, 17 et BR-S-08 restent vraies avec des montants négatifs. Rien de RB2 n'est touché ; si RB2 est corrigé plus tard (montants positifs), les BG-20 changeront de signe avec le reste.
- Conséquence pour les critères : le test qui croise les quatre (CA6.5) et la vérification complète de la ventilation BG-23 (CA6.2) portent sur des documents sans ligne à 0 % (B0, B2, B14, B18, B19 et leurs avoirs). Pour les documents avec une ligne à 0 % (B1, B8), seuls les totaux et les BG-20 sont vérifiés dans le XML.

## Critères d'acceptation

Chaque montant est comparé en `Decimal` (backend) ou en centimes (vitest), jamais en flottant.

### CA1. Montants enregistrés (backend, sur la base jetable)
- [x] **CA1.1** Quand on crée par `POST /quotes` un devis avec les lignes et la remise de chaque cas B0 à B10, B13, B14, B17 à B19 du tableau CA3, alors `quotes` enregistre les HT, TVA, TTC de la colonne « Attendu », et `GET /quotes/{id}` les renvoie.
- [x] **CA1.2** Même chose pour une facture par `POST /invoices` (table `invoices`, `GET /invoices/{id}`).
- [x] **CA1.3** Quand on modifie par `PATCH` un devis brouillon ou une facture brouillon **sans envoyer de lignes**, en changeant seulement `discount_type` ou `discount_value`, alors ses totaux enregistrés sont recalculés par la règle (cas B1 : facture créée sans remise à 193.33 / 26.08 / 219.41, puis `PATCH {"discount_type": "percent", "discount_value": "10"}` : 174.00 / 23.48 / 197.48).
- [x] **CA1.4** Quand on modifie par `PATCH` les lignes d'un devis ou d'une facture brouillon qui porte une remise, les totaux suivent la règle avec la remise enregistrée.
- [x] **CA1.5** `POST /quotes/{id}/duplicate` d'un devis remisé donne un devis dont les totaux sont ceux de la règle (et non ceux recopiés du devis source).
- [x] **CA1.6** Refus par `POST` et `PATCH` des devis, factures et documents d'exécution : code 422, aucune ligne écrite ni modifiée, corps de réponse contenant le message de la règle 2 de « Ce que voit l'utilisateur » : `discount_value` négatif ; pourcentage supérieur à 100 (100.01) ; plus de 2 décimales non nulles (10.005 ; 10.500 est accepté) ; remise fixe supérieure à la valeur absolue du HT des lignes (cas B11 et B12) ; `discount_type` hors de `none`, `percent`, `fixed` pour un document d'exécution (422, message de validation de Pydantic).
- [x] **CA1.7** Les documents sans remise gardent exactement leurs totaux actuels (cas B13 et B17) : `backend/tests/test_progress_vat.py`, `test_progress_cumulative.py` et `test_executions.py` sont inchangés par le sujet et verts.

### CA2. Avoirs
- [x] **CA2.1** L'avoir d'une facture des cas B1, B2 et B18 (facture validée puis `POST /invoices/{id}/credit-note`) a pour HT, TVA, TTC l'opposé exact de ceux de la facture (cas B15, B16, B20), reprend sa remise globale (`discount_type` et `discount_value` identiques), et sa ventilation par taux recalculée par la règle est l'opposé exact de celle de la facture.
- [x] **CA2.2** Un avoir brouillon remisé de CA2.1 (cas B15, B16, B20), modifié par un `PATCH` sans lignes qui renvoie `discount_type` et `discount_value` inchangés (les totaux sont alors recalculés par la règle depuis ses lignes enregistrées), puis par un `PATCH` de `notes` seul, garde exactement ses totaux (`subtotal_ht`, `total_vat`, `total_ttc`), sa remise et ses lignes. Renvoyer les lignes d'un avoir n'est pas vérifié : le serveur refuse aujourd'hui toute ligne de quantité négative (422, `InvoiceLineIn.quantity` > 0), avant comme après ce sujet (relevé RB8, hors périmètre, D13).

### CA3. Cas limites (backend et vitest sur les mêmes valeurs)

Lignes notées « quantité x prix @ taux » (remise de ligne 0 sauf mention). Ventilation : « taux : base nette / TVA (remise du taux) ». « Base aujourd'hui » et « Écran aujourd'hui » donnent les valeurs actuelles HT / TVA / TTC, pour lire le rouge attendu.

| Cas | Lignes | Remise | Attendu HT / TVA / TTC (remise) | Ventilation attendue | Base aujourd'hui | Écran aujourd'hui |
|---|---|---|---|---|---|---|
| B0 Exemple d'Emmanuel | 1 x 1000.00 @ 20 | 100.00 € | 900.00 / 180.00 / 1080.00 (100.00) | 20 : 900.00 / 180.00 (100.00, reliquat) | 1000.00 / 200.00 / 1200.00 | 900.00 / 200.00 / 1100.00 |
| B1 Plusieurs taux dont 0 %, % | 1 x 100.00 @ 20 ; 1 x 50.00 @ 5,5 ; 1 x 33.33 @ 10 ; 1 x 10.00 @ 0 | 10 % | 174.00 / 23.48 / 197.48 (19.33) | 20 : 90.00 / 18.00 (10.00) ; 10 : 30.00 / 3.00 (3.33) ; 5,5 : 45.00 / 2.48 (5.00) ; 0 : 9.00 / 0.00 (1.00) | 193.33 / 26.08 / 219.41 | 174.00 / 23.47 / 197.47 |
| B2 Deux taux, fixe | 1 x 100.00 @ 20 ; 1 x 50.00 @ 5,5 | 50.00 € | 100.00 / 15.16 / 115.16 (50.00) | 20 : 66.67 / 13.33 (33.33, reliquat) ; 5,5 : 33.33 / 1.83 (16.67) | 150.00 / 22.75 / 172.75 | 100.00 / 22.75 / 122.75 |
| B3 Demi-centime sur la remise | 1 x 0.05 @ 20 | 10 % | 0.04 / 0.01 / 0.05 (0.01) | 20 : 0.04 / 0.01 (0.01) | 0.05 / 0.01 / 0.06 | 0.04 / 0.01 / 0.05 |
| B4 Demi-centime sur deux taux | 1 x 0.05 @ 20 ; 1 x 0.05 @ 10 | 10 % | 0.08 / 0.01 / 0.09 (0.02) | 20 : 0.04 / 0.01 (0.01) ; 10 : 0.04 / 0.00 (0.01) | 0.10 / 0.02 / 0.12 | 0.09 / 0.02 / 0.11 |
| B5 Fixe, demi-centime et égalité de bases | 1 x 1.00 @ 20 ; 1 x 1.00 @ 10 | 0.01 € | 1.99 / 0.30 / 2.29 (0.01) | 20 : 1.00 / 0.20 (0.00, reliquat) ; 10 : 0.99 / 0.10 (0.01) | 2.00 / 0.30 / 2.30 | 1.99 / 0.30 / 2.29 |
| B6 Remise de 100 % | 1 x 100.00 @ 20 ; 1 x 50.00 @ 5,5 | 100 % | 0.00 / 0.00 / 0.00 (150.00) | 20 : 0.00 / 0.00 (100.00) ; 5,5 : 0.00 / 0.00 (50.00) | 150.00 / 22.75 / 172.75 | 0.00 / 0.00 / 0.00 |
| B7 Fixe égal au HT | mêmes lignes que B6 | 150.00 € | 0.00 / 0.00 / 0.00 (150.00) | 20 : 0.00 / 0.00 (100.00, reliquat) ; 5,5 : 0.00 / 0.00 (50.00) | 150.00 / 22.75 / 172.75 | 0.00 / 22.75 / 22.75 |
| B8 TVA à 0 % | 1 x 1000.00 @ 0 | 10 % | 900.00 / 0.00 / 900.00 (100.00) | 0 : 900.00 / 0.00 (100.00) | 1000.00 / 0.00 / 1000.00 | 900.00 / 0.00 / 900.00 |
| B9 Montant nul | 1 x 0.00 @ 20 | 10 % | 0.00 / 0.00 / 0.00 (0.00) | 20 : 0.00 / 0.00 (0.00) | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 |
| B10 Sans ligne, % | aucune | 10 % | 0.00 / 0.00 / 0.00 (0.00) | aucune | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 |
| B11 Sans ligne, fixe | aucune | 10.00 € | refus 422 « La remise globale ne peut pas dépasser le total HT des lignes. » (écran : même message, enregistrement désactivé) | - | enregistré 0.00 / 0.00 / 0.00 | -10.00 / 0.00 / -10.00 |
| B12 Fixe supérieur au HT | 1 x 100.00 @ 20 | 100.01 € | refus 422, même message | - | enregistré 100.00 / 20.00 / 120.00 | -0.01 / 20.00 / 19.99 |
| B12b Pourcentage supérieur à 100 | 1 x 100.00 @ 20 | 100.01 % | refus 422 « La remise globale en pourcentage doit être comprise entre 0 et 100. » | - | enregistré 100.00 / 20.00 / 120.00 | non relu |
| B13 Sans remise (non-régression) | mêmes lignes que B6 | aucune | 150.00 / 22.75 / 172.75 (0.00) | 20 : 100.00 / 20.00 ; 5,5 : 50.00 / 2.75 | identique | identique |
| B14 Remises de ligne et globale, trois taux | 3 x 19.99 @ 20 remise 10 ; 1.5 x 33.33 @ 10 remise 5 ; 1 x 89.00 @ 5,5 | 12,5 % | 166.65 / 17.88 / 184.53 (23.82) | 20 : 47.22 / 9.44 (6.75) ; 10 : 41.56 / 4.16 (5.94) ; 5,5 : 77.87 / 4.28 (11.13) | 190.47 / 20.44 / 210.91 | 166.66 / 17.89 / 184.55 |
| B15 Avoir de B1 | lignes de B1 en quantité -1 | 10 % | -174.00 / -23.48 / -197.48 (-19.33) | opposé de B1 | - | - |
| B16 Avoir de B2 | lignes de B2 en quantité -1 | 50.00 € | -100.00 / -15.16 / -115.16 (-50.00) | opposé de B2 | - | - |
| B17 Remise nulle | mêmes lignes que B6 | 0 % puis 0.00 € | 150.00 / 22.75 / 172.75 (0.00) | comme B13 | identique | identique |
| B18 Trois taux, fixe | 1 x 100.00 @ 20 ; 1 x 50.00 @ 10 ; 1 x 30.00 @ 5,5 | 20.00 € | 160.00 / 23.69 / 183.69 (20.00) | 20 : 88.89 / 17.78 (11.11, reliquat) ; 10 : 44.44 / 4.44 (5.56) ; 5,5 : 26.67 / 1.47 (3.33) | 180.00 / 26.65 / 206.65 | 160.00 / 26.65 / 186.65 |
| B19 Trois taux, %, demi-centime sur la TVA | mêmes lignes que B18 | 10 % | 162.00 / 23.99 / 185.99 (18.00) | 20 : 90.00 / 18.00 (10.00) ; 10 : 45.00 / 4.50 (5.00) ; 5,5 : 27.00 / 1.49 (3.00) | 180.00 / 26.65 / 206.65 | 162.00 / 23.99 / 185.99 (ventilation avant remise) |
| B20 Avoir de B18 | lignes de B18 en quantité -1 | 20.00 € | -160.00 / -23.69 / -183.69 (-20.00) | opposé de B18 | - | - |

- [x] **CA3.1** Le backend calcule et enregistre chaque cas du tableau (devis et facture par CA1.1 et CA1.2 ; refus B11, B12, B12b par CA1.6 ; avoirs B15, B16, B20 par CA2.1).
- [x] **CA3.2** Un test vitest de `lib/money.ts` calcule chaque cas B0 à B20 (B11, B12, B12b : la règle de saisie rend le message de la colonne « Attendu ») et obtient exactement HT, TVA, TTC, remise et ventilation de la colonne « Attendu ».

### CA4. Documents d'exécution et facture issue
- [x] **CA4.1** Un document d'exécution `order` (ou `delivery`, `work_report`) créé par `POST /executions` avec les lignes et la remise de B1 enregistre 174.00 / 23.48 / 197.48 ; ses lignes gardent leurs HT et TVA avant remise.
- [x] **CA4.2** Une situation (`progress`) créée avec une remise de 10 % sur les lignes du cas « Plusieurs taux » du sujet A (`docs/usine/tva-situations/spec.md`, CA3) enregistre les totaux de la règle appliquée aux montants à facturer de ses lignes.
- [x] **CA4.3** `PATCH /executions/{id}` d'un brouillon qui ne change que `discount_type` ou `discount_value` recalcule ses totaux (R5 du sujet A).
- [x] **CA4.4** Le document de CA4.1, validé puis facturé en mode `global`, donne une facture dont `subtotal_ht`, `total_vat`, `total_ttc` et la ventilation par taux recalculée sont égaux à ceux du document.
- [x] **CA4.5** Situation à remise en montant non nulle, message de la situation (règle 6 de « Ce que voit l'utilisateur ») dans chaque cas :
  - créer (`POST /executions`), créer depuis un devis à remise fixe (`POST /executions/from-quote/{id}` avec `exec_type = progress`), dupliquer ou modifier (`PATCH`) une situation : 422, aucun document créé ni modifié, aucun numéro SA consommé ;
  - facturer une situation validée qui porte une remise fixe non nulle (donnée insérée telle quelle par le test) : 422, aucune facture, la situation reste `validated` ;
  - accepter un devis à remise fixe non nulle en demandant la création d'une situation (`accept_quote` avec `exec_type = progress`) : 422, aucun document d'exécution créé, et après l'annulation de la transaction que fait `get_db` pour toute route, le devis garde son statut d'avant et son `accepted_at`, et le budget du contrat lié est inchangé. La route `POST /quotes/{id}/accept` crée toujours une commande et ne permet pas de demander une situation : ce cas n'est atteignable aujourd'hui que par un appel du service, et il est vérifié ainsi sur la base jetable, transaction annulée comme le ferait `get_db`.
  - Une situation remisée en pourcentage reste acceptée (CA4.2).
  - Ce refus précède les contrôles de bornes de CA1.6 : une situation à remise en montant négative reçoit le message de la situation.
- [x] **CA4.6** Facturer en mode `by_origin` un document remisé (en pourcentage et, dans un second test, en montant) dont les lignes donneraient plusieurs factures répond 422 avec le message « Une remise globale ne peut pas être répartie sur plusieurs factures. » et ne crée aucune facture ; le document reste `validated`. Si elles n'en donnent qu'une, le résultat est celui du mode `global`.
- [x] **CA4.7** Un devis remisé de 10 % accepté avec création d'une commande (`accept_quote`) donne une commande dont les totaux suivent la règle, égaux à ceux du devis.

### CA5. Factures validées jamais recalculées, aucune donnée corrigée
- [x] **CA5.1** Une facture de B2 validée : `PATCH` de `notes`, `GET /invoices/{id}`, génération du PDF et du Factur-X, « Envoyer » et « Marquer payée » ne changent aucun de ses montants enregistrés (`subtotal_ht`, `total_vat`, `total_ttc`, `discount_type`, `discount_value`) ni ceux de ses lignes ; `amount_paid` posé par « Marquer payée » vaut 115.16.
- [x] **CA5.2** Une facture validée insérée telle quelle par le test avec des totaux qui ne suivent pas la règle (remise 10 %, totaux 193.33 / 26.08 / 219.41 du cas B1) garde exactement ses montants enregistrés en base après `PATCH` de `notes`, `GET`, génération du PDF et du Factur-X : aucun chemin n'écrit un montant sur une facture validée.
- [x] **CA5.3** Aucune requête du sujet n'écrit dans `quotes`, `invoices`, `invoice_lines`, `quote_lines`, `execution_documents` ou `execution_lines` hors de la création ou de la modification du document en cours (brouillon) ; `validate_invoice`, `send_invoice`, `mark_paid`, `validate_execution` et `invoice_execution` ne recalculent aucun total existant.
- [x] **CA5.4** Aucun fichier sous `backend/migrations/`, aucune modification de données existantes. Fondement : lecture seule du serveur de test le 2026-12-14 (tableau, « Fait », lecture d) : aucun devis, facture ou avoir avec remise globale non nulle ; aucun document d'exécution ni contrat.

### CA6. PDF, Factur-X, et croisement des quatre
Vérifiés par test backend (D15) :
- PDF : sur le HTML que produit le vrai gabarit (`templates/pdf/base.html`) avec le contexte construit par le code de production, obtenu par le vrai chemin HTTP de génération du PDF ; seul le passage du HTML au fichier PDF est remplacé par une capture. Plus un test sur le fichier PDF réel de la facture B18 (montants lus dans le texte du PDF, XML extrait du PDF). Si le runner GitHub ne sait pas rendre le PDF, ce test est retiré dans le commit des tests (CA8.1), et la note de livraison dit « PDF réel non vérifié » avec la cause lue dans le journal.
- Factur-X : sur le XML produit.
- [x] **CA6.1** PDF d'une facture, d'un avoir et d'un devis des cas B0, B2, B14 et B18, lignes du bloc des totaux : « Total HT avant remise » = B, « Remise globale » = remise, « Total HT » = `subtotal_ht` enregistré, pour chaque taux une ligne de TVA qui porte N_t et T_t, « Total TTC » = `total_ttc` enregistré. HT avant remise - remise + somme des TVA = TTC imprimé, au centime. Pour B6 et B7, chaque taux positif figure avec 0,00. Aucune ligne de reste à payer n'est ajoutée (D14).
- [x] **CA6.2** Factur-X des mêmes documents, totaux recalculés depuis le XML lui-même : BT-106 = somme des BT-131 = B ; une BG-20 par taux de remise non nulle, BT-92 = R_t, BT-95 = catégorie des lignes du taux, BT-96 = t, BT-97 = « Remise globale », BT-93 et BT-94 absents ; BT-107 = somme des BT-92 ; BT-109 = BT-106 - BT-107 = `subtotal_ht` ; une BG-23 par taux positif des lignes, BT-116 = N_t = somme des BT-131 du taux - somme des BT-92 du taux, BT-117 = T_t = arrondi(BT-116 x BT-119 / 100) ; somme des BT-116 = BT-109 ; BT-110 = somme des BT-117 = `total_vat` ; BT-112 = BT-109 + BT-110 = `total_ttc` ; BT-115 = BT-112 - `amount_paid`. Pour B1 et B8 (ligne à 0 %), seuls BT-106, les BG-20, BT-107, BT-109, BT-110, BT-112 et BT-115 sont vérifiés (RB1).
- [x] **CA6.3** Documents sans remise (B13, B17) : PDF et XML aux mêmes valeurs qu'avant la correction (pas de ligne « Total HT avant remise », pas de base sur les lignes de TVA du PDF, pas de BG-20, BT-109 = BT-106). Seule différence voulue : un taux positif à TVA totale nulle (lignes de B9 sans remise) apparaît désormais dans la ventilation avec 0,00 (règle 8).
- [ ] **CA6.4** (non vérifié, au tableau) Non vérifiable dans les contrôles GitHub, dit comme tel dans la note de livraison : passage d'un XML produit dans un validateur EN 16931 officiel. Si l'orchestrateur peut le faire, il joint le résultat.
- [x] **CA6.5** **Croisement des quatre** : sur la facture du cas B18 (trois taux, 20 %, 10 %, 5,5 %, remise fixe) et sur celle du cas B14 (trois taux, pourcentage, remises de ligne), un même jeu de valeurs attendues, écrit une seule fois dans le dépôt, est vérifié par vitest (`calcTotals` et `vatByRate` : l'écran) et par un test backend qui, sur la facture enregistrée, compare la base (`subtotal_ht`, `total_vat`, `total_ttc`), le PDF (total HT avant remise, remise, HT, TVA par taux avec sa base, TTC) et le Factur-X (BT-106, BT-107, BT-109, BG-20, BG-23, BT-110, BT-112) entre eux et à ces valeurs, au centime.

### CA7. Écran
- [x] **CA7.1** `calcTotals` applique la règle ; `vatByRate` donne pour chaque taux la base nette, la TVA nette et la remise du taux ; le bloc `Totals` affiche la TVA de chaque taux sur sa base nette ; la somme des TVA par taux affichées égale le « Total TVA » affiché.
- [x] **CA7.2** Règles de saisie de la remise globale dans `lib/validation.ts`, testées par vitest, message sous le champ, enregistrement désactivé, avec les textes de la règle 2 de « Ce que voit l'utilisateur », saisie illisible comprise.
- [x] **CA7.3** L'écran d'un document d'exécution affiche sa remise (lecture seule) et des totaux égaux aux enregistrés, modifiable ou non.
- [x] **CA7.4** Contrôle `frontend` vert sur le SHA final (vitest, `tsc`, build).

### CA8. Preuve du défaut (tests rouges puis verts, sans modification)
- [x] **CA8.1** Un commit qui ne contient que des tests est poussé sur `beta` avant toute correction : tests backend sur la base jetable (fixtures `db` ou `main_client`) et tests vitest. Ils reproduisent les quatre défauts : totaux enregistrés sans la remise (CA1), TVA non réduite par une remise en montant fixe (B0, B2, B7, B18 côté écran), PDF qui affiche la remise sans la retirer du TTC (CA6.1), écran et backend en désaccord (CA3.2 et CA6.5). Les assertions de l'ancienne règle dans les tests vitest existants (`test_remise_globale_fixe_ne_reduit_que_le_ht`, valeurs à 12,5 % de `test_totaux_plusieurs_taux_et_remises`) sont remplacées dans ce même commit par les cas B2 et B14, pas affaiblies. L'exécution `Verification` de ce SHA est rouge sur les deux jobs, et les seuls échecs sont ceux du sujet, sur des assertions de montants, de codes 422, de messages ou de valeurs PDF et XML (pas d'erreur d'import ou de fixture).
  Rouges attendus côté backend : B0 à B8, B11, B12, B12b, B14 à B16, B18 à B20 (devis et facture), CA1.3, CA1.5, CA1.6, CA2.1, CA4.1 à CA4.7, CA6.1, CA6.2, CA6.5. Côté vitest : tout cas à remise non nulle et à ligne non nulle (au moins par la ventilation), B11, B12, CA6.5. Peuvent être verts avant : B9, B10, B13, B17, CA1.7, CA2.2, CA5.1 à CA5.4, CA6.3.
- [x] **CA8.2** Après correction, l'exécution du SHA final est verte sur les deux jobs et `git diff <SHA rouge> <SHA final>` restreint aux fichiers du commit rouge (tests backend et vitest, fichier des valeurs attendues de CA6.5) est vide. Les tests de l'écran du Suivi (CA7.3), comportement nouveau et non un défaut à prouver, peuvent être écrits avec leur code dans un autre fichier de test, que le commit rouge ne touche pas. La note de livraison donne les deux numéros d'exécution GitHub (rouge et verte), le nombre d'échecs de la rouge par job, et la liste des tests rouges.

### CA9. Fin
- [x] **CA9.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta` ; rien n'est déployé par ce sujet (aucun accès au serveur).
- [x] **CA9.2** Specs de référence à jour à la clôture (liste plus bas), tableau compris.

## Hors périmètre
- **Correction des documents existants** : aucun n'est concerné (lecture du 2026-12-14) ; aucune migration.
- **RB1 (TVA à 0 % dans le Factur-X) et RB2 (avoirs négatifs dans le Factur-X)** : non touchés (voir « Conformité »). Le Factur-X d'un document avec une ligne à 0 % reste non conforme, remise ou pas, jusqu'au sujet RB1.
- **Règle de répartition d'une remise fixe entre situations ou entre factures `by_origin`** : refusée par ce sujet (CA4.5, CA4.6), règle à fixer par Emmanuel (Q3).
- **TVA par taux des documents sans remise** (somme des TVA de ligne, Q4) : inchangée.
- **Base par taux sur le PDF d'un document sans remise** : la mention « total HT par taux » de l'art. 242 nonies A n'y est pas imprimée aujourd'hui (relevé RB7) ; ce sujet ne l'ajoute qu'aux documents remisés (D10) pour ne pas changer les PDF sans remise.
- **Remise perdue en chemin** : `create_from_execution` (bon de livraison depuis une commande...) et `create_from_contract` ne reprennent pas la remise du devis ou de la commande (RB3).
- Remise de ligne (bornes, calcul) : inchangée.
- **Reste à payer imprimé sur le PDF** (RB9) : absent aujourd'hui de tout PDF ; l'ajouter changerait aussi les PDF sans remise (contraire à CA6.3). Il reste déclaré dans le Factur-X (BT-115).
- **Avoir brouillon réenregistré avec ses lignes** (RB8) : refusé aujourd'hui par le serveur (quantité négative), défaut existant non touché.

## Contrats touchés
- `quotes`, `invoices`, `execution_documents` : `subtotal_ht`, `total_vat`, `total_ttc` d'un document remisé = montants **après** remise globale. Mêmes colonnes, même schéma, mêmes champs d'API. Les lignes gardent leurs montants avant remise.
- Nouvelles réponses 422 avec message français : bornes de `discount_value`, `discount_type` des documents d'exécution, remise fixe d'une situation (y compris créée depuis un devis ou à l'acceptation d'un devis), remise sur `by_origin` à plusieurs factures (deux messages distincts, règle 6).
- Avoir : reprend `discount_type` et `discount_value` de la facture (avant : toujours `none`, 0).
- `contracts.total_budget` et `contracts.total_invoiced` : sommes de HT nets. `invoices.amount_paid` posé par « Marquer payée » : TTC net.
- PDF d'un document remisé : lignes « Total HT avant remise », « Remise globale », TVA nette par taux avec sa base nette. Ventilation du PDF et du XML : un taux positif à TVA nulle n'est plus omis.
- Factur-X : BG-20 par taux, BT-107 présent, BT-109 différent de BT-106 pour un document remisé.
- Front : `DocumentTotals.vatByRate` décrit des montants après remise (avant : avant remise) ; utilisé par `Totals`, les écrans de devis, factures, documents d'exécution et les aperçus `/kit`.

## Zones critiques concernées
Montants et TVA : `services/quotes.py`, `invoices.py`, `executions.py`, `frontend/src/lib/money.ts` (et `documentLines.ts` si touché). Facture électronique : `services/pdf.py`. Lecture seule : `contracts.py` (sommes de HT). Chaque commit qui en touche une contient un test, sauf dérogation motivée par CA8.2 comme aux sujets A, C, D et E.

## Specs de référence concernées (clôture)
- `docs/Agent/02 - Base de Données.md` : sens de `subtotal_ht`, `total_vat`, `total_ttc` de `quotes`, `invoices` (et `execution_documents`) ; bornes de `discount_value`.
- `docs/Agent/06 - Facturation Électronique.md` : gabarit XML (BG-20, BT-107, BT-109, ventilation), mention de RB1 et RB2 restés ouverts.
- `docs/Agent/19 - Refonte UI.md` §8 (formule de TVA unique) et §9 (écart « remise globale » clos).
- `docs/Agent/19a` point 76 (récapitulatif du devis) et `19b` point 49 (récapitulatif de la facture) : règle de remise et ventilation après remise ; points 74 et 47 (saisie de la remise, messages).
- `docs/Agent/18 - Documents d'Execution.md` : totaux, section « Facturation d'un document d'exécution », refus de CA4.5 et CA4.6.
- `docs/Agent/03 - Interface Utilisateur.md` : règles de saisie de la remise globale.
- `docs/Agent/19e` point 8 (clos), `15 - Contrats & Situations.md` (budget en HT net), `00 - Contexte Implémenté.md` si elle décrit les totaux.
- Fiche du projet (sections 6 et 7), `docs/usine/TABLEAU.md`.

## Documents déjà enregistrés
Lecture seule du serveur de test le 2026-12-14 (transaction READ ONLY, par l'exploitant, résultat au tableau, « Fait ») : une seule organisation ; 0 devis, facture ou avoir avec une remise globale non nulle ; 0 document d'exécution ; 0 contrat. Aucun document existant n'a donc des totaux qui contredisent la règle : rien à corriger, aucune migration, et aucun affichage particulier pour des documents « d'avant la correction ».

Précaution avant le déploiement (qui n'est pas dans ce sujet) : le serveur de test reste utilisable d'ici là. Avant de déployer ce sujet, l'exploitant relit en lecture seule :

```sql
SELECT 'devis' AS doc, status::text, COUNT(*) FROM quotes
 WHERE discount_type::text <> 'none' AND discount_value <> 0 GROUP BY 1, 2
UNION ALL
SELECT CASE WHEN is_credit_note THEN 'avoir' ELSE 'facture' END, status::text, COUNT(*) FROM invoices
 WHERE discount_type::text <> 'none' AND discount_value <> 0 GROUP BY 1, 2
UNION ALL
SELECT 'execution_' || exec_type, status::text, COUNT(*) FROM execution_documents
 WHERE discount_type::text <> 'none' AND discount_value <> 0 GROUP BY 1, 2;
```

Vide : déployer. Non vide : ne pas déployer, revenir à l'analyste (une facture validée remisée enregistrée avant la correction aurait des totaux sans remise, que l'écran recalculé contredirait).

## Décisions prises pour Emmanuel
- **D1. Un seul sujet, découpé en tâches** : d'abord un commit de tests seuls, backend et vitest (CA8.1), puis les corrections : règle de calcul backend unique (devis, factures, avoirs), documents d'exécution et facture issue, PDF et Factur-X, écran. Le découpage exact et l'ordre des tâches sont ceux du plan de l'architecte. Rien n'est déployé par ce sujet.
- **D2. Documents sans remise** : inchangés, sauf un taux positif à TVA nulle qui reste dans la ventilation (règle 8, cas rare : ligne à 0,00 ou de quelques centimes).
- **D3. Taux de reliquat d'une remise fixe** : le taux de plus grande base, à égalité le plus élevé. Raison : règle déterministe, reste d'arrondi porté par la plus grosse base, où il pèse le moins.
- **D4. Bornes et messages** : remise fixe au plus égale au HT des lignes, pourcentage de 0 à 100, 2 décimales au plus, jamais négative ; refus 422 par le serveur et message sous le champ à l'écran, mêmes textes français.
- **D5. Remise fixe sur une situation et remise sur `by_origin` à plusieurs factures : refusées** plutôt que répétées ou réparties selon une règle inventée (Q3).
- **D6. Avoir** = opposé exact de la facture, remise comprise.
- **D7. Pas de traitement des documents anciens** : la lecture du 2026-12-14 n'en trouve aucun ; une relecture avant déploiement le confirme. Retiré par rapport à la première version de la spec : la mention « remise non déduite » à l'écran et les quatre autres requêtes de lecture.
- **D8. Aucune colonne nouvelle** : la ventilation après remise se recalcule par la même règle (règle 7).
- **D9. Tests** : `test_progress_vat.py`, `test_progress_cumulative.py` et `test_executions.py` ne sont pas modifiés ; les assertions vitest de l'ancienne règle sont remplacées dans le commit rouge (CA8.1). Les parcours de test passent par `POST /executions/{id}/invoice` et `accept_quote`, pas par `invoice_quote` (R2 du sujet A).
- **D10. Base par taux sur le PDF d'un document remisé** : chaque ligne de TVA porte la base nette du taux. Raison : art. 242 nonies A (total HT et taxe par taux) ; après une remise globale la base d'un taux ne se lit plus dans les lignes. Limité aux documents remisés pour ne changer aucun PDF sans remise (RB7 au tableau).
- **D11. BG-20 minimale** : montant, catégorie, taux, motif « Remise globale » ; base (BT-93) et pourcentage (BT-94) non renseignés, facultatifs, pour ne pas ajouter de contrôle de cohérence.
- **D12. Taux 0 % et avoirs dans le Factur-X** : la BG-20 d'un taux reprend la catégorie de ses lignes ; les avoirs gardent leurs signes négatifs ; RB1 et RB2 ne sont pas touchés (voir « Conformité »).
- **D13. CA2.2 vérifié sans renvoyer les lignes de l'avoir** : le serveur refuse toute ligne de quantité négative avant comme après le sujet ; corriger ce refus toucherait la validation des lignes de toutes les factures, hors périmètre (RB8 au tableau). La stabilité des totaux d'un avoir est vérifiée par le chemin qui les recalcule depuis ses lignes enregistrées.
- **D14. Pas de reste à payer imprimé sur le PDF** : la première version de la règle 3 le citait, mais aucun PDF ne l'imprime aujourd'hui ; l'imprimer sur les seuls documents remisés serait incohérent, sur tous changerait les PDF sans remise (CA6.3). Il reste vérifié dans le Factur-X (BT-115 = TTC - déjà payé, CA6.2). Sujet séparé si Emmanuel le veut (RB9).
- **D15. Preuve du PDF** : HTML rendu par le vrai gabarit sur le vrai chemin de génération (stable, indépendant des polices du runner), plus un test sur le PDF réel de B18 ; si le runner ne sait pas rendre le PDF, ce test est retiré et le PDF réel est déclaré non vérifié, jamais présenté comme vérifié.
- **D16. Deux messages de refus au lieu d'un** : l'ancien texte unique disait « en montant » même pour une remise en pourcentage refusée en `by_origin`. Situation : message qui nomme la remise en montant (seule refusée sur une situation) ; `by_origin` : message sans « en montant » (pourcentage et montant refusés). Le refus du pourcentage en `by_origin` est gardé : c'est le plus prudent tant que Q3 n'est pas tranchée.
- **D17. Situation à remise fixe à l'acceptation d'un devis** : refusée comme toute création de situation à remise fixe, et l'acceptation du devis est annulée avec elle (aucun devis accepté sans le document demandé). Aujourd'hui ce chemin n'est pas exposé par l'API (la route d'acceptation crée toujours une commande).

## Questions

### Bloquantes
Aucune.

### Tranchées
- **Q1. Règle de calcul d'une remise globale (montant légal)** : tranchée par Emmanuel le 2026-12-13 : « Il faut respecter les regles de compta en france. » puis « Remise sur ht avant calcul de la tva !! ». Règle retenue : celle de « Comportement attendu » (remise répartie par taux, au prorata pour un montant fixe avec reliquat sur la plus grosse base ; TVA de chaque taux = arrondi(base nette x taux)). Conséquence visible : sur un document à plusieurs taux, le TTC affiché peut bouger d'un centime par rapport à l'écran actuel (B1, B4, B14), et une remise en montant fixe réduit maintenant la TVA (B0 : TTC 1 080,00 au lieu de 1 100,00 à l'écran actuel).
- **Q2. Documents existants remisés** : close par la lecture du 2026-12-14 (aucun), sous réserve de la relecture avant déploiement.

### Non bloquantes (réponse par défaut retenue, au tableau)
- **Q3. Remise en montant sur un chantier facturé par situations, ou sur une facturation qui produit plusieurs factures** : exemple, un marché de 10 000 € HT avec une remise de 500 € facturé en trois situations. Faut-il déduire 500 € de la première facture, répartir au prorata de chaque situation, ou convertir la remise en pourcentage du marché (5 %) ? Réponse par défaut : refusé (D5) jusqu'à décision.
- **Q4. TVA par taux des documents sans remise** : garder la somme des TVA de ligne, ou passer à arrondi(base du taux x taux) comme BR-CO-17 ? Réponse par défaut : garder (aucun montant existant ne bouge) ; vérifier au validateur EN 16931 officiel si l'écart d'un centime est toléré, puis décider.
- **Q5. Factur-X des documents avec une ligne à TVA 0 %** (RB1) : refusé par un contrôle officiel, avec ou sans remise. Le corriger juste après ce sujet ? Réponse par défaut : oui, sujet suivant, voie complète (il faut choisir pour chaque usage du taux 0 % la catégorie et le motif d'exonération imprimé sur la facture).

## Relevés hors périmètre (pour le tableau)
- **RB1. Factur-X et TVA à 0 %** : toute ligne porte la catégorie `S` (`pdf.py` lignes 638 et 762), interdite à taux nul (BR-S-05) ; le taux 0 % est omis de la ventilation BG-23 (ligne 407). Le Factur-X d'une facture avec une ligne à 0 % est probablement invalide aujourd'hui. Zone « facture électronique ». Lu dans le code, non passé au validateur.
- **RB2. Avoir en Factur-X** : type 381 avec des quantités et des montants négatifs ; la convention EN 16931 d'un avoir 381 est en montants positifs. À vérifier au validateur, zone « facture électronique ».
- **RB3. Remise perdue** par `create_from_execution` et `create_from_contract`.
- **RB4. `invoice_execution`** : une ligne à quantité négative est facturée avec la quantité 1 (`quantity=qty if qty > 0 else Decimal("1")`) ; le mode `by_lot` est accepté par le schéma mais traité comme `global`.
- **RB5. Code mort** : `_create_invoice_from_quote` (`quotes.py`) n'est appelé nulle part.
- **RB6. `ExecutionCreate.discount_type`** sans motif de validation (corrigé par CA1.6, pour mémoire).
- **RB7. PDF sans base par taux** : un document sans remise à plusieurs taux n'imprime pas le total HT de chaque taux (art. 242 nonies A) ; le taux 0 % n'apparaît dans aucune ventilation du PDF (lié à RB1).
- **RB8. Avoir brouillon non enregistrable avec ses lignes** : `InvoiceLineIn.quantity` exige une quantité strictement positive (`schemas/invoices.py`) ; les lignes d'un avoir sont en quantité négative, donc un `PATCH` qui les renvoie répond 422. L'écran de facture qui enregistre un avoir brouillon avec ses lignes serait refusé. Relevé par l'architecte le 2026-12-14, schéma relu par l'analyste, non essayé à l'écran. Lié à RB2 (convention de signe des avoirs).
- **RB9. Reste à payer absent du PDF** : `_build_common_context` calcule `remaining`, le gabarit ne l'imprime pas ; il est déclaré dans le Factur-X (BT-115). Pas une mention obligatoire de la facture à notre connaissance ; à imprimer ou non selon Emmanuel.
- **RB10. `accept_quote(exec_type=...)`** : paramètre du service que la route `POST /quotes/{id}/accept` ne transmet jamais (toujours une commande) ; une situation depuis un devis passe par `POST /executions/from-quote/{id}`, sans accepter le devis. À garder ou retirer selon l'usage voulu.

## Écarts entre prévu et livré

Relevés à la clôture, par lecture du code à `6638d4c` (`services/invoices.py`, `quotes.py`, `executions.py`, `pdf.py`, `templates/pdf/base.html`, `lib/money.ts`, `lib/validation.ts`, `lib/executions.ts`, tests de PDF) et d'après les revues transmises par l'orchestrateur. L'analyste n'a pas pu lancer `git diff eece610 6638d4c` lui-même (aucun accès au shell) : la lecture porte sur l'état final des fichiers, pas sur le diff ligne à ligne.

1. **Ordre des refus d'une situation (T4, accepté par le relecteur)** : le refus d'une situation à remise en montant passe avant les contrôles de bornes (`_refuse_fixed_on_progress` appelé en tête de `_calc_document_totals`, puis `check_global_discount`). Sans cet ordre, une remise en montant sur une situation à 0 % aurait reçu « dépasse le total HT ». Conséquence : une remise en montant négative sur une situation reçoit le message de la situation. Absorbé dans la règle 6 et CA4.5.
2. **Saisie illisible** : message nouveau « La remise globale doit être un nombre. », à l'écran seulement (décision du plan) ; absorbé dans la règle 2 et CA7.2, reporté dans la spec 03.
3. **Catégorie de TVA des BG-20** : écrite `S` en dur dans `_build_document_xml`, et non reprise des lignes du taux comme le dit CA6.2 (BT-95). Équivalent aujourd'hui, toute ligne étant `S` (RB1) ; à corriger avec RB1, sinon les BG-20 garderaient `S` quand les lignes changeront de catégorie.
4. **PDF d'un document sans ligne remisé en pourcentage** (cas B10) : les lignes « Total HT avant remise » et « Remise globale (10 %) » sont imprimées à zéro (« -0 ») ; la spec ne le traitait pas. Au tableau.
5. **Fait autrement, sans effet visible** : contrôle des bornes après le calcul (et non avant) dans les services, les deux avant toute écriture ; `_compute_vat_breakdown` prend les totaux calculés au lieu des lignes (interne, libre selon le plan) ; calcul et contrôle d'un brouillon modifié regroupés dans `updated_document_totals` (`invoices.py`), commun aux devis et aux factures.
6. **Prévu et fait comme prévu, à noter** : le test sur le PDF réel de B18 (D15) est resté, le runner sait rendre le PDF ; BT-109, BT-110, BT-112 et BT-115 reprennent les totaux enregistrés, la ventilation BG-23 et les BG-20 sont recalculées depuis les lignes et la remise enregistrées.
7. **Non fait** : CA6.4 (validateur EN 16931 officiel), non vérifiable dans les contrôles GitHub, au tableau.

Comportements non demandés ou défauts trouvés dans le code (non ajoutés comme voulus, au tableau) : `PATCH /executions/{id}` avec `discount_value: null` explicite écrit NULL alors que les totaux sont calculés avec la valeur enregistrée (antérieur) ; une remise de plus de 28 chiffres donne 500 au lieu de 422 ; une saisie « 10,50 » est acceptée par la règle de l'écran mais envoyée comme 10 (antérieur) ; `duplicate_quote` copie les lignes par un `INSERT ... SELECT` sans filtre `organization_id` (devis déjà lu avec le filtre).

## Journal
- 2026-12-12 : création (usine-analyste), d'après la demande d'Emmanuel du 2026-12-12 (sujet B) transmise par l'orchestrateur, sa décision du 2026-12-11, le relevé R5 du sujet A et le code de `beta` à `aa9d628`. Décisions D1 à D9. Statut « en attente du propriétaire » à cause de Q1.
- 2026-12-14 : Q1 tranchée par Emmanuel (2026-12-13, réponse par défaut retenue), demande reprise le 2026-12-14 transmise par l'orchestrateur ; statut « prête ». Ajouts : exemple de référence B0 (1 000 / 100 / 20 %), cas B12b, B17 à B20 (remise nulle, trois taux en montant et en pourcentage, avoir à trois taux), section « Conformité » (CGI, art. 242 nonies A, EN 16931, RB1 et RB2), règle 8 (taux positif à TVA nulle gardé dans la ventilation), messages et code des refus, base par taux sur le PDF remisé (D10), BG-20 minimale (D11, D12), critère de croisement des quatre (CA6.5), commit rouge avec tests vitest (CA8). CA5 réécrit d'après la lecture du serveur du 2026-12-14 (aucun document remisé) : retrait de l'affichage des documents anciens et des requêtes de Q2, ajout d'une relecture avant déploiement. Q5 ajoutée (RB1). Décidé par l'analyste, sur la demande d'Emmanuel d'avancer sans validation préalable.
- 2026-12-14 : écarts 1 à 5 du plan de l'architecte (`plan.md`, « Écarts avec la spec ») absorbés, transmis par l'orchestrateur ; décidé par l'analyste, au plus prudent, Emmanuel ne tranchant pas ces détails. CA2.2 réécrit sans renvoi des lignes de l'avoir (D13, RB8) ; reste à payer retiré du PDF (règle 3, CA6.1, D14, RB9) ; preuve du PDF sur le HTML du vrai gabarit plus un test sur le PDF réel de B18, retiré et déclaré non vérifié si le runner ne sait pas rendre (introduction de CA6, D15) ; deux messages de refus au lieu d'un (règle 6, CA4.5, CA4.6, D16) ; situation à remise fixe créée depuis un devis (`from-quote`) ou à l'acceptation d'un devis : refusée, devis non accepté (CA4.5, D17, RB10). Précisions alignées sur le plan : 2 décimales non nulles (10.500 accepté), ordre des contrôles, valeur non contrôlée avec `discount_type = none` (règle 2, CA1.6). D1 ne fixe plus l'ordre des tâches (celui du plan) ; CA8.2 limité aux fichiers du commit rouge, tests du Suivi (CA7.3) possibles ailleurs.
- 2026-12-14 : clôture (usine-analyste, mode 3, demandée par l'orchestrateur). Livré sur `beta` (base `eece610`) : `06e210a`, `5297797`, `eda1116`, `7b9c3de` (T1, tests seuls ; SHA rouge de référence `7b9c3de`, exécution 49400231961 : frontend 28 échecs vitest, backend 112 échecs), `5a782fe` (T2 écran), `ea670fa` (T3 devis, factures, avoirs), `018af97` (T4 documents d'exécution), `84cf3a9` (T5 PDF et Factur-X ; premier vert, exécution 49407655245 : backend 472 passés, frontend 372), `6638d4c` (T6 Suivi ; exécution 49408929355 verte, vitest 376, `usine.py verif` réussie). Chaque tâche relue et acceptée ; fichiers de tests de T1 inchangés entre `7b9c3de` et `6638d4c` (selon l'orchestrateur). Écart de T4 accepté par le relecteur absorbé (règle 6, CA4.5) ; message de saisie illisible ajouté (règle 2, CA7.2). Critères cochés sauf CA6.4. Section « Écarts entre prévu et livré » ajoutée. Statut « livrée (non déployée) » : déploiement sur autorisation d'Emmanuel, après la relecture en lecture seule de « Documents déjà enregistrés » (D7).
