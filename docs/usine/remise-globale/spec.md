# Remise globale déduite des totaux
Statut : en attente du propriétaire (question bloquante Q1 : règle de calcul, montant légal)

Sujet B de la demande d'Emmanuel du 2026-12-12, voie complète, zones critiques « Montants et TVA » et « Facture électronique ». Décision d'Emmanuel du 2026-12-11 : le total enregistré déduit la remise globale ; le backend, le PDF et le Factur-X s'alignent sur l'écran. La spec est écrite pour avancer sans validation préalable (cadre de la demande) ; Q1 change un montant légal et reste donc ouverte, avec sa réponse par défaut.

## Besoin
L'entreprise qui accorde à son client une remise sur l'ensemble d'un devis, d'une facture ou d'un avoir (en pourcentage ou en montant) a besoin que le HT, la TVA par taux et le TTC de ce document soient les mêmes à l'écran, en base, dans le PDF remis au client et dans le Factur-X, au centime.
Aujourd'hui l'écran déduit la remise, la base et le Factur-X l'ignorent, et le PDF l'affiche sans la retirer du TTC : le client reçoit un document contradictoire, et le montant légal n'est pas celui que l'utilisateur a vu.

## Constat avant correction, lu dans le code (`beta`, `aa9d628`)

### Backend
- **Devis** (`services/quotes.py`) : `create_quote` (lignes 199 à 205) et `update_quote` (lignes 379 à 422) enregistrent `subtotal_ht`, `total_vat`, `total_ttc` = sommes des lignes (`_calc_line`, lignes 19 à 30), sans la remise. `update_quote` ne recalcule les totaux que si des lignes sont envoyées : changer seulement `discount_type` ou `discount_value` ne change aucun total. `duplicate_quote` (lignes 567 à 584) recopie les totaux du devis source sans les recalculer.
- **Factures** (`services/invoices.py`) : même règle dans `create_invoice` (lignes 168 à 174) et `update_invoice` (lignes 390 à 440) ; même absence de recalcul sur changement de remise seule. Une facture validée n'accepte plus que `notes`, `payment_method`, `bank_details` (ligne 357), et `validate_invoice`, `send_invoice` ne recalculent rien.
- **Avoirs** (`create_credit_note`, lignes 633 à 746) : l'avoir recopie au signe près les totaux enregistrés de la facture, recopie ses lignes en négatif, et pose `discount_type = 'none'`, `discount_value = 0`. Il est donc l'opposé exact de la facture telle qu'enregistrée aujourd'hui.
- **Documents d'exécution** (`services/executions.py`) : `_calc_document_totals` (lignes 115 à 133) ignore la remise pour les quatre types. `update_execution` (lignes 410 à 518) ne recalcule que si des lignes sont envoyées (R5 du sujet A). La remise est recopiée du devis par `create_from_quote` (lignes 724 et 725, y compris pour une situation) et par `duplicate_execution` (lignes 588 et 589) ; elle est perdue par `create_from_execution` (lignes 800 à 808) et jamais posée par `create_from_contract`. `ExecutionCreate.discount_type` et `ExecutionUpdate.discount_type` (`schemas/execution.py` lignes 44 et 56) acceptent n'importe quelle chaîne (devis et factures sont limités à `none|percent|fixed`).
- **Facture issue d'un document d'exécution** (`invoice_execution`, lignes 971 à 1076) : la remise du document est recopiée sur **chaque** facture créée (lignes 1043 et 1044). En mode `by_origin`, une remise en montant fixe serait donc accordée une fois par facture ; pour une situation, une remise fixe recopiée du devis serait accordée à chaque situation. Aujourd'hui sans effet (la remise n'est déduite nulle part) ; après la correction, ce serait une remise multipliée.
- **Contrat** : `_update_contract_budget` (`quotes.py` lignes 723 à 735) somme les `subtotal_ht` des devis acceptés ; `update_contract_totals` somme ceux des situations facturées. Les deux suivront la correction.
- **Bornes de saisie** : aucune côté serveur sur `discount_value` (relevé déjà au tableau). La colonne est `NUMERIC(15,2)` (migrations 0001 et 0030) : une valeur à plus de 2 décimales est arrondie par PostgreSQL à l'enregistrement, alors que l'écran calcule avec la valeur saisie.

### PDF et Factur-X (`services/pdf.py`, `templates/pdf/base.html`)
- Le PDF et le XML sont **régénérés à chaque demande** depuis les données enregistrées (`generate_invoice_pdf`, `generate_quote_pdf`), y compris pour une facture validée.
- PDF (`_build_common_context`, lignes 858 à 871 ; gabarit lignes 275 à 282) : « Total HT » = `subtotal_ht` enregistré, puis une ligne « Remise » de montant arrondi(`subtotal_ht` x % / 100) ou montant fixe, puis la TVA par taux calculée sur les lignes (`_compute_vat_breakdown`, lignes 390 à 408), puis « Total TTC » = `total_ttc` enregistré. La remise est affichée mais retirée de rien : HT - remise + TVA différent du TTC imprimé.
- Factur-X (`_build_document_xml`, lignes 545 à 782) : aucune remise de pied (pas de BG-20, pas de BT-107) ; `LineTotalAmount` (BT-106) et `TaxBasisTotalAmount` (BT-109) valent tous deux `subtotal_ht` ; ventilation par taux (BG-23) = sommes des lignes. Le XML d'un document remisé décrit donc le document sans remise (cohérent avec la base, pas avec l'écran).
- Le PDF et le XML d'un **devis** suivent la même construction (type 310).

### Écran (`frontend/src/lib/money.ts`, `calcTotals`, lignes 223 à 265)
- **Remise en pourcentage p** : remise = arrondi(HT total x p / 100) calculée sur le HT de tout le document ; TVA = arrondi(TVA totale x (1 - p / 100)) calculée sur la TVA de tout le document ; TTC = HT net + TVA nette.
- **Remise en montant fixe F** : HT net = HT - F ; **la TVA n'est pas réduite** (test `test_remise_globale_fixe_ne_reduit_que_le_ht`).
- **Ventilation par taux** (`vatByRate`, affichée par `blocks/Totals.tsx` sur les factures) : bases et TVA **avant** remise ; la somme des TVA par taux affichées diffère alors du « Total TVA » affiché sous elles.
- Aucun arrondi ni reste n'est affecté à un taux : la formule n'est pas ventilée par taux.
- `ExecutionOverlay.tsx` (lignes 134 à 139) calcule les totaux d'un document d'exécution modifiable **sans** sa remise (`'none'`) et affiche les totaux enregistrés en lecture ; aucun écran ne saisit la remise d'un document d'exécution. Les écrans de devis et de facture recalculent les totaux depuis les lignes même en lecture seule (facture validée comprise) : pour une facture validée remisée, l'écran montre aujourd'hui un TTC net alors que la base, la liste et le PDF montrent le TTC sans remise.

### Pourquoi la formule de l'écran ne peut pas faire foi telle quelle
1. **Remise fixe sans réduction de TVA** : une remise accordée au client sur la facture réduit la base imposable (CGI, art. 267 II 2° : rabais et remises exclus de la base). Garder la TVA d'avant remise fait facturer une TVA trop élevée : montant légal faux.
2. **Pas de ventilation par taux** : EN 16931 exige qu'une remise de pied de document (BG-20, montant BT-92) porte une catégorie et un taux de TVA (BT-95, BT-96, règles BR-32 et suivantes), qu'elle réduise la base de ce taux (BT-116 = somme des lignes du taux - remises du taux + charges du taux) et que la TVA du taux soit cette base x taux arrondie (BR-CO-17). Une remise sur un document à plusieurs taux doit donc être répartie entre les taux. L'écran calcule une remise et une TVA globales : sur un document à plusieurs taux, aucune répartition ne redonne toujours ses montants (exemples : cas B1, B4 et B14 du tableau CA3, écarts d'un centime).
3. Ces deux points changent un montant légal : c'est la question bloquante Q1. La décision d'Emmanuel (« tout s'aligne sur l'écran ») est respectée dans son principe (la remise est déduite partout, l'écran est la référence de présentation), mais la formule de l'écran doit d'abord devenir ventilée par taux et légale ; l'écran change donc dans ce sujet (critère 3 de la demande).

## Comportement attendu

### Règle de calcul (réponse par défaut de Q1, unique pour l'écran, le backend, le PDF et le Factur-X)

En `Decimal` côté backend, en centimes entiers côté écran ; « arrondi » = ROUND_HALF_UP à 2 décimales (le demi-centime s'éloigne de zéro).

1. Lignes : inchangées. HT ligne = arrondi(quantité x prix x (1 - remise de ligne / 100)) ; TVA ligne = arrondi(HT ligne x taux / 100). Les lignes enregistrent toujours ces valeurs, avant remise globale.
2. Pour chaque taux t présent dans les lignes : B_t = somme des HT ligne du taux, V_t = somme des TVA ligne du taux. B = somme des B_t.
3. **Sans remise** (`none`, ou valeur 0) : HT = B, TVA = somme des V_t, TTC = HT + TVA. Rien ne change par rapport à aujourd'hui.
4. **Remise en pourcentage p** (0 < p <= 100) : remise du taux R_t = arrondi(B_t x p / 100).
5. **Remise en montant fixe F** (0 < F <= |B|) : R_t = arrondi(F x B_t / B) pour chaque taux sauf le **taux de reliquat**, qui reçoit F - somme des autres R_t (la somme des R_t vaut exactement F). Taux de reliquat : celui dont B_t est le plus grand en valeur absolue ; à égalité, le taux le plus élevé. Si B < 0 (avoir), le calcul se fait sur le document de signe opposé puis tous les montants sont inversés.
6. Avec remise (cas 4 ou 5) : base nette du taux N_t = B_t - R_t ; TVA du taux T_t = arrondi(N_t x t / 100) ; HT = somme des N_t ; remise = somme des R_t ; TVA = somme des T_t ; TTC = HT + TVA.
7. Ce sont ces HT, TVA et TTC que la base enregistre (`subtotal_ht`, `total_vat`, `total_ttc`), que l'écran affiche, que le PDF imprime et que le Factur-X déclare, ventilation par taux comprise. La ventilation après remise n'est pas enregistrée : elle se recalcule par la même règle depuis les lignes et la remise enregistrées (aucune colonne nouvelle).

### Ce que voit l'utilisateur
1. **Devis, facture, avoir modifiables** : il saisit les lignes et la remise ; le bloc des totaux affiche « Total HT avant remise » (B), « Remise globale » (-remise), « Total HT » (HT net), la TVA de chaque taux **sur sa base nette** (factures et avoirs, comme aujourd'hui), « Total TVA », « Total TTC ». Il enregistre : la base reçoit exactement ces montants.
2. Une remise fixe supérieure au HT des lignes, une remise négative, un pourcentage au-delà de 100 ou une valeur à plus de 2 décimales sont signalés sous le champ et désactivent l'enregistrement ; le serveur les refuse aussi (422).
3. **PDF et Factur-X d'un document enregistré après la correction** : mêmes montants que l'écran. PDF : « Total HT avant remise », « Remise globale (p %) » ou « Remise globale », « Total HT », une ligne « TVA t % » par taux (TVA nette du taux), « Total TTC », reste à payer. Factur-X : lignes inchangées ; une remise de pied (BG-20) par taux dont la remise R_t n'est pas nulle (montant R_t, catégorie et taux de ce taux, motif « Remise globale ») ; BT-106 = B ; BT-107 = remise ; BT-109 = HT net ; par taux BT-116 = N_t et BT-117 = T_t ; BT-110 = TVA ; BT-112 = TTC.
4. **Avoir** : créé depuis une facture, il en est l'opposé exact : HT, TVA, TTC, remise, et chaque base et TVA par taux, à l'écran, en base, dans le PDF et dans le Factur-X. Il reprend la remise globale de la facture.
5. **Document d'exécution** (commande, bon de livraison, attachement, situation) : ses totaux enregistrés déduisent sa remise par la même règle ; l'écran du Suivi affiche la remise et les mêmes totaux (sans permettre de la saisir, comme aujourd'hui). « Facturer » en mode `global` crée une facture dont les totaux, au total et par taux, sont ceux du document.
6. **Remise fixe sur une situation, remise sur une facturation `by_origin` à plusieurs factures** : refusées (422, message explicite) tant qu'Emmanuel n'a pas fixé la règle de répartition (Q3). Aucune remise n'est jamais multipliée.
7. **Document enregistré avant la correction** (remise non nulle, totaux enregistrés égaux à la somme des lignes) : rien n'est recalculé ni réécrit. S'il n'est plus modifiable (facture ou avoir non brouillon, devis accepté, refusé ou expiré, document d'exécution non brouillon), l'écran affiche ses totaux enregistrés et la ventilation de ses lignes, c'est-à-dire les montants de son PDF, avec la mention « Remise globale non déduite des totaux de ce document (enregistré avant la correction du calcul) ». Son PDF et son Factur-X restent ceux d'aujourd'hui. S'il est brouillon, il est recalculé par la nouvelle règle au prochain enregistrement fait par l'utilisateur, comme tout brouillon.

## Critères d'acceptation

Chaque montant est comparé en `Decimal` (backend) ou en centimes (vitest), jamais en flottant. « Document nouveau » = créé ou modifié après la correction.

### CA1. Montants enregistrés (backend, sur la base jetable)
- [ ] **CA1.1** Quand on crée par `POST /quotes` un devis avec les lignes et la remise de chaque cas B1 à B10 et B13, B14 du tableau CA3, alors `quotes` enregistre les HT, TVA, TTC de la colonne « Attendu », et `GET /quotes/{id}` les renvoie.
- [ ] **CA1.2** Même chose pour une facture par `POST /invoices` (table `invoices`, `GET /invoices/{id}`).
- [ ] **CA1.3** Quand on modifie par `PATCH` un devis brouillon ou une facture brouillon **sans envoyer de lignes**, en changeant seulement `discount_type` ou `discount_value`, alors ses totaux enregistrés sont recalculés par la règle (cas B1 : facture créée sans remise à 193.33 / 26.08 / 219.41, puis `PATCH {"discount_type": "percent", "discount_value": "10"}` : 174.00 / 23.48 / 197.48).
- [ ] **CA1.4** Quand on modifie par `PATCH` les lignes d'un devis ou d'une facture brouillon qui porte une remise, les totaux suivent la règle avec la remise enregistrée.
- [ ] **CA1.5** `POST /quotes/{id}/duplicate` d'un devis remisé donne un devis dont les totaux sont ceux de la règle (et non ceux recopiés du devis source).
- [ ] **CA1.6** Refus (422, aucun enregistrement) par `POST` et `PATCH` des devis, factures et documents d'exécution : `discount_value` négatif ; pourcentage supérieur à 100 ; plus de 2 décimales ; remise fixe supérieure à la valeur absolue du HT des lignes (cas B11 et B12) ; `discount_type` hors de `none`, `percent`, `fixed` pour un document d'exécution.
- [ ] **CA1.7** Les documents sans remise gardent exactement leurs totaux actuels (cas B13) : `backend/tests/test_progress_vat.py` et `backend/tests/test_executions.py` sont inchangés par le sujet et verts.

### CA2. Avoirs
- [ ] **CA2.1** L'avoir d'une facture nouvelle des cas B1 et B2 (facture validée puis `POST /invoices/{id}/credit-note`) a pour HT, TVA, TTC l'opposé exact de ceux de la facture (cas B15 et B16), reprend sa remise globale, et sa ventilation par taux recalculée par la règle est l'opposé exact de celle de la facture.
- [ ] **CA2.2** Un avoir brouillon remisé, réenregistré sans changement par `PATCH` (lignes renvoyées telles quelles), garde exactement ses totaux (la règle appliquée aux lignes négatives redonne l'opposé de la facture).

### CA3. Cas limites (backend et vitest sur les mêmes valeurs)

Lignes notées « quantité x prix @ taux » (remise de ligne 0). Ventilation : « taux : base nette / TVA (remise du taux) ». « Base aujourd'hui » et « Écran aujourd'hui » donnent les valeurs actuelles HT / TVA / TTC, pour lire le rouge attendu.

| Cas | Lignes | Remise | Attendu HT / TVA / TTC (remise) | Ventilation attendue | Base aujourd'hui | Écran aujourd'hui |
|---|---|---|---|---|---|---|
| B1 Plusieurs taux, % | 1 x 100.00 @ 20 ; 1 x 50.00 @ 5,5 ; 1 x 33.33 @ 10 ; 1 x 10.00 @ 0 | 10 % | 174.00 / 23.48 / 197.48 (19.33) | 20 : 90.00 / 18.00 (10.00) ; 10 : 30.00 / 3.00 (3.33) ; 5,5 : 45.00 / 2.48 (5.00) ; 0 : 9.00 / 0.00 (1.00) | 193.33 / 26.08 / 219.41 | 174.00 / 23.47 / 197.47 |
| B2 Plusieurs taux, fixe | 1 x 100.00 @ 20 ; 1 x 50.00 @ 5,5 | 50.00 € | 100.00 / 15.16 / 115.16 (50.00) | 20 : 66.67 / 13.33 (33.33, reliquat) ; 5,5 : 33.33 / 1.83 (16.67) | 150.00 / 22.75 / 172.75 | 100.00 / 22.75 / 122.75 |
| B3 Demi-centime sur la remise | 1 x 0.05 @ 20 | 10 % | 0.04 / 0.01 / 0.05 (0.01) | 20 : 0.04 / 0.01 (0.01) | 0.05 / 0.01 / 0.06 | 0.04 / 0.01 / 0.05 |
| B4 Demi-centime sur deux taux | 1 x 0.05 @ 20 ; 1 x 0.05 @ 10 | 10 % | 0.08 / 0.01 / 0.09 (0.02) | 20 : 0.04 / 0.01 (0.01) ; 10 : 0.04 / 0.00 (0.01) | 0.10 / 0.02 / 0.12 | 0.09 / 0.02 / 0.11 |
| B5 Fixe, demi-centime et égalité de bases | 1 x 1.00 @ 20 ; 1 x 1.00 @ 10 | 0.01 € | 1.99 / 0.30 / 2.29 (0.01) | 20 : 1.00 / 0.20 (0.00, reliquat) ; 10 : 0.99 / 0.10 (0.01) | 2.00 / 0.30 / 2.30 | 1.99 / 0.30 / 2.29 |
| B6 Remise de 100 % | 1 x 100.00 @ 20 ; 1 x 50.00 @ 5,5 | 100 % | 0.00 / 0.00 / 0.00 (150.00) | 20 : 0.00 / 0.00 (100.00) ; 5,5 : 0.00 / 0.00 (50.00) | 150.00 / 22.75 / 172.75 | 0.00 / 0.00 / 0.00 |
| B7 Fixe égal au HT | mêmes lignes que B6 | 150.00 € | 0.00 / 0.00 / 0.00 (150.00) | 20 : 0.00 / 0.00 (100.00, reliquat) ; 5,5 : 0.00 / 0.00 (50.00) | 150.00 / 22.75 / 172.75 | 0.00 / 22.75 / 22.75 |
| B8 TVA à 0 % | 1 x 1000.00 @ 0 | 10 % | 900.00 / 0.00 / 900.00 (100.00) | 0 : 900.00 / 0.00 (100.00) | 1000.00 / 0.00 / 1000.00 | 900.00 / 0.00 / 900.00 |
| B9 Montant nul | 1 x 0.00 @ 20 | 10 % | 0.00 / 0.00 / 0.00 (0.00) | 20 : 0.00 / 0.00 (0.00) | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 |
| B10 Sans ligne, % | aucune | 10 % | 0.00 / 0.00 / 0.00 (0.00) | aucune | 0.00 / 0.00 / 0.00 | 0.00 / 0.00 / 0.00 |
| B11 Sans ligne, fixe | aucune | 10.00 € | refus 422 (écran : message, enregistrement désactivé) | - | enregistré 0.00 / 0.00 / 0.00 | -10.00 / 0.00 / -10.00 |
| B12 Fixe supérieur au HT | 1 x 100.00 @ 20 | 100.01 € | refus 422 (idem) | - | enregistré 100.00 / 20.00 / 120.00 | -0.01 / 20.00 / 19.99 |
| B13 Sans remise (non-régression) | mêmes lignes que B6 | aucune | 150.00 / 22.75 / 172.75 (0.00) | 20 : 100.00 / 20.00 ; 5,5 : 50.00 / 2.75 | identique | identique |
| B14 Remises de ligne et globale | 3 x 19.99 @ 20 remise 10 ; 1.5 x 33.33 @ 10 remise 5 ; 1 x 89.00 @ 5,5 | 12,5 % | 166.65 / 17.88 / 184.53 (23.82) | 20 : 47.22 / 9.44 (6.75) ; 10 : 41.56 / 4.16 (5.94) ; 5,5 : 77.87 / 4.28 (11.13) | 190.47 / 20.44 / 210.91 | 166.66 / 17.89 / 184.55 |
| B15 Avoir de B1 | lignes de B1 en quantité -1 | 10 % | -174.00 / -23.48 / -197.48 (-19.33) | opposé de B1 | - | - |
| B16 Avoir de B2 | lignes de B2 en quantité -1 | 50.00 € | -100.00 / -15.16 / -115.16 (-50.00) | opposé de B2 | - | - |

- [ ] **CA3.1** Le backend calcule et enregistre chaque cas du tableau (devis et facture, CA1.1 et CA1.2 ; avoirs B15 et B16 par CA2.1).
- [ ] **CA3.2** Un test vitest de `lib/money.ts` calcule chaque cas B1 à B16 (B11 et B12 : la règle de saisie rend un message) et obtient exactement HT, TVA, TTC, remise et ventilation de la colonne « Attendu ». Le test `test_remise_globale_fixe_ne_reduit_que_le_ht` et les valeurs à 12,5 % de `test_totaux_plusieurs_taux_et_remises` décrivent l'ancienne règle : ils sont **remplacés** par les cas B2 et B14 dans le même commit que `money.ts`, pas affaiblis.

### CA4. Documents d'exécution et facture issue
- [ ] **CA4.1** Un document d'exécution `order` (ou `delivery`, `work_report`) créé par `POST /executions` avec les lignes et la remise de B1 enregistre 174.00 / 23.48 / 197.48 ; ses lignes gardent leurs HT et TVA avant remise.
- [ ] **CA4.2** Une situation (`progress`) créée avec une remise de 10 % sur les lignes du cas « Plusieurs taux » du sujet A (`docs/usine/tva-situations/spec.md`, CA3) enregistre les totaux de la règle appliquée aux montants à facturer de ses lignes.
- [ ] **CA4.3** `PATCH /executions/{id}` d'un brouillon qui ne change que `discount_type` ou `discount_value` recalcule ses totaux (R5 du sujet A).
- [ ] **CA4.4** Le document de CA4.1, validé puis facturé en mode `global`, donne une facture dont `subtotal_ht`, `total_vat`, `total_ttc` et la ventilation par taux recalculée sont égaux à ceux du document.
- [ ] **CA4.5** Créer, dupliquer ou modifier une situation avec une remise fixe non nulle répond 422 ; facturer une situation validée qui porte une remise fixe non nulle (donnée insérée telle quelle par le test) répond 422 et ne crée aucune facture ; la situation reste `validated`.
- [ ] **CA4.6** Facturer en mode `by_origin` un document remisé dont les lignes donneraient plusieurs factures répond 422 et ne crée aucune facture ; si elles n'en donnent qu'une, le résultat est celui du mode `global`.
- [ ] **CA4.7** Un devis remisé de 10 % accepté avec création d'une commande (`accept_quote`) donne une commande dont les totaux suivent la règle, égaux à ceux du devis.

### CA5. Documents déjà enregistrés et factures validées (aucune donnée corrigée)
Un « document ancien » est inséré tel quel par le test : remise non nulle, totaux égaux à la somme des lignes (cas B1 : 193.33 / 26.08 / 219.41, remise 10 %).
- [ ] **CA5.1** Une facture ancienne validée : `PATCH` de `notes`, `GET /invoices/{id}`, la génération du PDF et du Factur-X ne changent aucun de ses montants enregistrés, ni ceux de ses lignes ; le PDF et le XML portent les mêmes montants qu'avant la correction (Total HT 193.33, ligne « Remise 10% » de 19.33, TVA par taux des lignes, Total TTC 219.41 ; XML sans BG-20, BT-109 = 193.33, BT-112 = 219.41).
- [ ] **CA5.2** L'avoir d'une facture ancienne est, comme aujourd'hui, l'opposé exact de ses totaux enregistrés, sans remise (-193.33 / -26.08 / -219.41, `discount_type = 'none'`).
- [ ] **CA5.3** Aucune requête du sujet n'écrit dans `quotes`, `invoices`, `invoice_lines`, `quote_lines`, `execution_documents` ou `execution_lines` hors de la création ou de la modification du document en cours (brouillon) ; `validate_invoice`, `send_invoice`, `mark_paid`, `validate_execution` et `invoice_execution` ne recalculent aucun total existant. Aucun fichier sous `backend/migrations/`.
- [ ] **CA5.4** À l'écran, une facture ancienne validée (aperçu `/kit` ou test de la logique pure qui choisit les totaux à afficher) montre ses totaux enregistrés, la ventilation de ses lignes et la mention de la règle 7 du comportement attendu ; une facture nouvelle validée montre les totaux de la règle, égaux aux enregistrés, sans mention.

### CA6. PDF et Factur-X des documents nouveaux
Vérifiés par test backend sur le contexte du gabarit et sur le XML produit (texte du PDF au choix de l'architecte), pour une facture, un avoir et un devis des cas B1, B2 et B14.
- [ ] **CA6.1** PDF : « Total HT avant remise » = B, « Remise globale » = remise, « Total HT » = `subtotal_ht` enregistré, une ligne « TVA t % » par taux égale à T_t, « Total TTC » = `total_ttc` enregistré, reste à payer = `total_ttc` - `amount_paid`. Le calcul HT avant remise - remise + somme des TVA = TTC tombe juste au centime.
- [ ] **CA6.2** Factur-X : BT-106 = somme des BT-131 des lignes = B ; une BG-20 par taux de remise non nulle, BT-92 = R_t, taux BT-96 = t ; BT-107 = somme des BT-92 = remise ; BT-109 = BT-106 - BT-107 = `subtotal_ht` ; une BG-23 par taux des lignes, BT-116 = N_t, BT-117 = T_t = arrondi(BT-116 x BT-119 / 100) ; somme des BT-116 = BT-109 ; BT-110 = somme des BT-117 = `total_vat` ; BT-112 = BT-109 + BT-110 = `total_ttc` ; BT-115 = BT-112 - `amount_paid`.
- [ ] **CA6.3** Documents sans remise : PDF et XML inchangés (même contexte, mêmes valeurs XML qu'avant la correction pour le cas B13).
- [ ] **CA6.4** Non vérifiable dans les contrôles GitHub, dit comme tel dans la note de livraison : passage d'un XML produit dans un validateur EN 16931 officiel. Si l'orchestrateur peut le faire, il joint le résultat.

### CA7. Écran
- [ ] **CA7.1** `calcTotals` applique la règle ; `vatByRate` donne pour chaque taux la base nette, la TVA nette et la remise du taux ; le bloc `Totals` affiche la TVA de chaque taux sur sa base nette.
- [ ] **CA7.2** Règles de saisie de la remise globale dans `lib/validation.ts`, testées par vitest, message sous le champ, enregistrement désactivé : pourcentage de 0 à 100 ; montant positif ou nul ; au plus 2 décimales ; montant fixe au plus égal à la valeur absolue du HT des lignes (« La remise ne peut pas dépasser le total HT des lignes »).
- [ ] **CA7.3** L'écran d'un document d'exécution affiche sa remise (lecture seule) et des totaux égaux aux enregistrés, modifiable ou non.
- [ ] **CA7.4** Contrôle `frontend` vert sur le SHA final (vitest, `tsc`, build).

### CA8. Preuve du défaut
- [ ] **CA8.1** Un commit qui ne contient que des tests backend (fixtures `db` ou `main_client`, base jetable) est poussé sur `beta` avant toute correction ; son exécution `Verification` est rouge, et les seuls échecs sont ceux du sujet, sur des assertions de montants, de codes 422 ou de valeurs PDF et XML. Rouges attendus : B1 à B8, B11, B12, B14 à B16 (devis et facture), CA1.3, CA1.5, CA2.1, CA4.1 à CA4.7, CA6.1, CA6.2. Peuvent être verts avant : B9, B10, B13, CA1.7, CA2.2, CA5.1 à CA5.3, CA6.3.
- [ ] **CA8.2** Après correction, l'exécution du SHA final est verte et `git diff <SHA rouge> <SHA final> -- <fichiers de test backend du sujet>` est vide. La note de livraison donne les deux numéros d'exécution et le nombre d'échecs de la rouge.

### CA9. Fin
- [ ] **CA9.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta` ; rien n'est déployé par ce sujet.
- [ ] **CA9.2** Specs de référence à jour à la clôture (liste plus bas), tableau compris.

## Hors périmètre
- **Correction des documents existants** : aucune donnée corrigée, aucune migration (critère 4 de la demande) ; question Q2 au tableau.
- **Règle de répartition d'une remise fixe entre situations ou entre factures `by_origin`** : refusée par ce sujet (CA4.5, CA4.6), règle à fixer par Emmanuel (Q3).
- **R5, documents sans remise** : la TVA par taux reste la somme des TVA de ligne (règle 3), qui peut s'écarter d'un centime de arrondi(base du taux x taux) exigé par BR-CO-17. Changer cela change la TVA de documents sans remise : hors sujet, au tableau (Q4).
- **Remise perdue en chemin** : `create_from_execution` (bon de livraison depuis une commande...) et `create_from_contract` ne reprennent pas la remise du devis ou de la commande ; la facture qui en sort n'a donc pas la remise convenue. Règle métier à décider, au tableau.
- Les autres défauts Factur-X relevés (ci-dessous) qui ne tiennent pas à la remise.
- Remise de ligne (bornes, calcul) : inchangée.

## Contrats touchés
- `quotes`, `invoices`, `execution_documents` : `subtotal_ht`, `total_vat`, `total_ttc` d'un document nouveau remisé = montants **après** remise globale. Mêmes colonnes, même schéma, mêmes champs d'API. Les lignes gardent leurs montants avant remise.
- Nouvelles réponses 422 : bornes de `discount_value`, `discount_type` des documents d'exécution, remise fixe d'une situation, remise sur `by_origin` à plusieurs factures.
- Avoir : reprend `discount_type` et `discount_value` de la facture (avant : toujours `none`, 0), sauf facture ancienne (CA5.2).
- `contracts.total_budget` et `contracts.total_invoiced` : sommes de HT nets pour les devis et situations nouveaux remisés. `invoices.amount_paid` posé par « Marquer payée » : TTC net.
- PDF : récapitulatif des totaux d'un document remisé (lignes « Total HT avant remise », « Remise globale », TVA nette par taux).
- Factur-X : BG-20 par taux, BT-107 présent, BT-109 différent de BT-106 pour un document remisé.
- Front : `DocumentTotals.vatByRate` décrit des montants après remise (avant : avant remise) ; utilisé par `Totals`, les écrans de devis, factures, documents d'exécution et les aperçus `/kit`.

## Zones critiques concernées
Montants et TVA : `services/quotes.py`, `invoices.py`, `executions.py`, `frontend/src/lib/money.ts` (et `documentLines.ts` si touché). Facture électronique : `services/pdf.py`. Lecture seule : `contracts.py` (sommes de HT). Chaque commit qui en touche une contient un test, sauf dérogation motivée par CA8.2 comme au sujet A.

## Specs de référence concernées (clôture)
Il n'existe pas de spec de référence propre aux devis ni aux factures : leurs règles de calcul vivent dans 02 et 19.
- `docs/Agent/02 - Base de Données.md` : sens de `subtotal_ht`, `total_vat`, `total_ttc` de `quotes`, `invoices` (et `execution_documents` en 18) ; bornes de `discount_value`.
- `docs/Agent/19 - Refonte UI.md` §8 (formule de TVA unique) et §9 (écart « remise globale » clos).
- `docs/Agent/18 - Documents d'Execution.md` : totaux, section « Facturation d'un document d'exécution » (ligne 243), refus de CA4.5 et CA4.6.
- `docs/Agent/06 - Facturation Électronique.md` : gabarit XML (BG-20, BT-107, BT-109).
- `docs/Agent/03 - Interface Utilisateur.md` : règles de saisie de la remise globale (ligne 181).
- `docs/Agent/19e` point 8 (clos), `19a` point 74 et `19b` point 47 (inchangés sauf mention de la règle), `15 - Contrats & Situations.md` (budget en HT net), `00 - Contexte Implémenté.md` si elle décrit les totaux.
- Fiche du projet (sections 6 et 7), `docs/usine/TABLEAU.md`.

## Documents déjà enregistrés (critère 4)

**Faux aujourd'hui, à coup sûr**, au regard de la décision du 2026-12-11 : tout devis, facture ou document d'exécution dont `discount_type <> 'none'` et `discount_value <> 0`. Ses totaux enregistrés valent la somme des lignes ; son écran (devis, facture) montre un autre TTC ; son PDF imprime une remise qu'il ne retire pas.

**Factures validées qui peuvent être fausses** (non brouillon, non avoir, remise non nulle) : le document légal remis au client est le PDF, qui affiche « Total HT », « Remise », la TVA sans remise et le TTC sans remise. Deux risques : la remise convenue n'a pas été accordée (client surfacturé de la remise et de sa TVA), ou le client a payé le montant net vu ailleurs alors que « Marquer payée » a enregistré `amount_paid` = TTC sans remise. Leur Factur-X, lui, est cohérent avec la base (sans remise). Les avoirs existants sont l'opposé des totaux enregistrés de leur facture : cohérents avec elle. Une remise fixe recopiée sur plusieurs factures n'a pas pu fausser davantage (jamais déduite).

**Brouillons anciens remisés** : recalculés à leur prochain enregistrement par l'utilisateur (l'écran renvoie toujours les lignes) ; un brouillon validé sans être réenregistré garderait ses totaux sans remise.

**Situations validées portant une remise fixe** : ne pourront plus être facturées (CA4.5) tant que Q3 n'est pas tranchée.

**À lire sur le serveur, en lecture seule, pour trancher Q2** (non lancé ; aucun nom de client affiché) :

```sql
-- 1. Documents portant une remise globale, par sorte de document, statut et sorte de remise
SELECT 'devis' AS doc, status::text, discount_type::text, COUNT(*) FROM quotes
 WHERE discount_type::text <> 'none' AND discount_value <> 0 GROUP BY 1, 2, 3
UNION ALL
SELECT CASE WHEN is_credit_note THEN 'avoir' ELSE 'facture' END, status::text, discount_type::text, COUNT(*) FROM invoices
 WHERE discount_type::text <> 'none' AND discount_value <> 0 GROUP BY 1, 2, 3
UNION ALL
SELECT 'execution_' || exec_type, status::text, discount_type::text, COUNT(*) FROM execution_documents
 WHERE discount_type::text <> 'none' AND discount_value <> 0 GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;

-- 2. Factures et avoirs remisés : totaux enregistrés, somme des lignes, paiement
SELECT i.organization_id, COALESCE(i.number, i.proforma_number) AS numero, i.status, i.is_credit_note,
       i.discount_type, i.discount_value, i.subtotal_ht, i.total_vat, i.total_ttc, i.amount_paid,
       COALESCE(SUM(il.total_ht), 0) AS somme_ht_lignes,
       i.subtotal_ht = COALESCE(SUM(il.total_ht), 0) AS remise_non_deduite,
       i.execution_document_id IS NOT NULL AS issue_d_un_document_d_execution
FROM invoices i LEFT JOIN invoice_lines il ON il.invoice_id = i.id
WHERE i.discount_type::text <> 'none' AND i.discount_value <> 0
GROUP BY i.id
ORDER BY i.organization_id, i.status, numero;

-- 3. Remises fixes sur des situations, ou sur des documents déjà facturés en plusieurs factures
SELECT ed.organization_id, ed.number, ed.exec_type, ed.status, ed.discount_value,
       (SELECT COUNT(*) FROM invoices inv WHERE inv.execution_document_id = ed.id) AS factures
FROM execution_documents ed
WHERE ed.discount_type = 'fixed' AND ed.discount_value <> 0
  AND (ed.exec_type = 'progress'
       OR (SELECT COUNT(*) FROM invoices inv WHERE inv.execution_document_id = ed.id) > 1);

-- 4. Sortes de remise réellement présentes sur les documents d'exécution (aucune borne aujourd'hui)
SELECT discount_type, COUNT(*) FROM execution_documents GROUP BY 1;

-- 5. Contrats dont le budget compte un devis accepté remisé
SELECT q.organization_id, q.contract_id, COUNT(*) FROM quotes q
WHERE q.status::text = 'accepted' AND q.contract_id IS NOT NULL
  AND q.discount_type::text <> 'none' AND q.discount_value <> 0
GROUP BY 1, 2;
```

Lecture : si la requête 1 ne renvoie aucune ligne, Q2 est close (rien d'ancien n'est remisé). La requête 2 donne les factures validées concernées (`remise_non_deduite` vrai) et, par `amount_paid`, celles déjà marquées payées au TTC sans remise. La requête 3 dit si CA4.5 bloque une situation réelle. La requête 4 dit si des sortes de remise inconnues existent (elles seraient refusées au prochain `PATCH`). La requête 5 dit quels budgets de contrat comptent un HT sans remise.

## Décisions prises pour Emmanuel
- **D1. Un seul sujet, découpé en tâches** (pas en deux fonctionnalités) : T1 tests backend rouges (un commit de tests seuls) ; T2 règle de calcul backend, unique, et devis, factures, avoirs ; T3 documents d'exécution et facture issue ; T4 PDF et Factur-X ; T5 écran (`money.ts`, `validation.ts`, `Totals`, écrans) et vitest. Raison : séparer PDF et Factur-X dans une seconde fonctionnalité laisserait un état intermédiaire pire qu'aujourd'hui (le PDF calculerait la remise sur un HT déjà net). Rien n'est déployé avant la fin des cinq tâches.
- **D2. Documents sans remise** : strictement inchangés (règle 3, CA1.7, CA6.3).
- **D3. Taux de reliquat d'une remise fixe** : le taux de plus grande base, à égalité le plus élevé. Raison : règle déterministe, reste d'arrondi porté par la plus grosse base, où il pèse le moins.
- **D4. Bornes** : remise fixe au plus égale au HT des lignes, 2 décimales au plus, refus serveur et écran. Raison : sans elles, un document à totaux négatifs ou des totaux différents entre écran (valeur saisie) et base (valeur arrondie par la colonne).
- **D5. Remise fixe sur une situation et remise sur `by_origin` à plusieurs factures : refusées** plutôt que répétées ou réparties selon une règle inventée. Aucune facture fausse ne peut sortir ; la vraie règle est Q3.
- **D6. Avoir** = opposé exact de la facture, remise comprise ; avoir d'une facture ancienne : comportement actuel.
- **D7. Documents anciens** : rien recalculé ni réécrit ; PDF et Factur-X inchangés ; à l'écran, un document ancien non modifiable affiche ses montants enregistrés (ceux de son PDF) avec une mention, au lieu de montants recalculés qui ne sont ceux d'aucun document légal. Les brouillons anciens suivent la nouvelle règle au prochain enregistrement.
- **D8. Aucune colonne nouvelle** : la ventilation après remise se recalcule par la même règle (règle 7).
- **D9. Tests** : les tests backend du sujet A (`test_progress_vat.py`) et `test_executions.py` ne sont pas modifiés ; les tests vitest de l'ancienne règle de remise sont remplacés (CA3.2). Les parcours de test passent par `POST /executions/{id}/invoice` et `accept_quote`, pas par `invoice_quote` (identifiant d'utilisateur nul, R2 du sujet A).

## Questions

### Bloquantes
- **Q1. Règle de calcul d'une remise globale (montant légal).** La formule de l'écran ne peut pas servir telle quelle : une remise fixe n'y réduit pas la TVA (TVA trop élevée, contraire au CGI art. 267 II 2°), et une remise en pourcentage n'y est pas ventilée par taux (impossible à décrire en Factur-X EN 16931, écarts d'un centime sur les cas B1, B4, B14). **Réponse par défaut : la règle de « Comportement attendu »** (remise répartie par taux, au prorata pour un montant fixe avec reliquat sur la plus grosse base ; TVA de chaque taux = arrondi(base nette x taux), conforme à BR-CO-17). Autre possibilité : TVA de chaque taux = arrondi(TVA des lignes du taux x (1 - p / 100)), plus proche du calcul ligne à ligne, mais qui peut s'écarter d'un centime de BR-CO-17 (cas B14 : 17.89 au lieu de 17.88). Conséquence visible dans les deux cas : sur un document à plusieurs taux, le TTC affiché peut bouger d'un centime par rapport à l'écran actuel.

### Non bloquantes (réponse par défaut retenue, à porter au tableau)
- **Q2. Documents existants remisés** : les corriger ? Réponse par défaut : rien tant que les requêtes ci-dessus n'ont pas été lues (par l'orchestrateur ou l'exploitant, en lecture seule). Si la requête 1 est vide, close. Sinon, Emmanuel décide pour chaque facture validée : laisser, ou émettre un avoir puis une facture juste (une facture validée ne se modifie pas) ; pour les devis et brouillons : les réenregistrer depuis l'écran. Toute correction automatique serait un sujet séparé avec retour arrière.
- **Q3. Remise fixe sur un marché facturé par situations, et sur une facturation `by_origin`** : quelle répartition ? (au prorata de l'avancement de chaque situation, en une fois sur la première ou la dernière facture, convertie en pourcentage du marché...). Réponse par défaut : refus (D5) jusqu'à décision.
- **Q4 (R5). TVA par taux des documents sans remise** : garder la somme des TVA de ligne, ou passer à arrondi(base du taux x taux) comme BR-CO-17 ? Réponse par défaut : garder (aucun montant existant ne bouge) ; vérifier sur un validateur EN 16931 officiel si l'écart d'un centime est toléré, puis décider.

## Relevés hors périmètre (pour le tableau)
- **RB1. Factur-X et TVA à 0 %** : toute ligne porte la catégorie `S` (`pdf.py` lignes 638 et 762), interdite à taux nul (BR-S-05) ; `_compute_vat_breakdown` omet tout taux dont la TVA totale est nulle (ligne 407), donc la base d'une ligne à 0 % n'apparaît dans aucune ventilation BG-23. Le Factur-X d'une facture avec une ligne à 0 % est probablement invalide aujourd'hui. Zone « facture électronique ». Lu dans le code, non passé au validateur.
- **RB2. Avoir en Factur-X** : type 381 avec des quantités et des montants négatifs ; la convention EN 16931 d'un avoir 381 est en montants positifs. À vérifier au validateur, zone « facture électronique ».
- **RB3. Remise perdue** par `create_from_execution` et `create_from_contract` (voir « Hors périmètre »).
- **RB4. `invoice_execution`** : une ligne à quantité négative est facturée avec la quantité 1 (`quantity=qty if qty > 0 else Decimal("1")`, ligne 1025) ; le mode `by_lot` est accepté par le schéma mais traité comme `global` (pas de `lot_label`).
- **RB5. Code mort** : `_create_invoice_from_quote` (`quotes.py` lignes 663 à 720) n'est appelé nulle part.
- **RB6. `ExecutionCreate.discount_type`** sans motif de validation (corrigé par CA1.6 pour les documents d'exécution, signalé pour mémoire).

## Journal
- 2026-12-12 : création (usine-analyste), d'après la demande d'Emmanuel du 2026-12-12 (sujet B) transmise par l'orchestrateur, sa décision du 2026-12-11, le relevé R5 du sujet A et le code de `beta` à `aa9d628`. Décisions D1 à D9 prises sans validation préalable, selon le cadre de la demande. Statut « en attente du propriétaire » à cause de Q1 (montant légal) ; si Emmanuel retient la réponse par défaut, la spec passe à « prête » sans autre changement.
