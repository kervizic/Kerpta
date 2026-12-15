# Factur-X : TVA à 0 % avec son motif, avoirs, validateur EN 16931
Statut : livrée (sur `beta` à `eb72e94`, relue, contrôles verts ; **non déployée**, migration `0032` non appliquée au serveur)

Demande d'Emmanuel transmise le 2026-12-15 (accord du 2026-12-15 : « ok du coup c'est prevu ? », puis « ok go »), voie complète, zones critiques « Montants et TVA » (`services/invoices.py`) et « Facture électronique » (`services/pdf.py`). Avancée sans validation préalable de la spec, à la demande d'Emmanuel : les détails sont tranchés au plus prudent dans « Décisions prises pour Emmanuel ». Reprend les relevés RB1, RB2, RB7 (partie taux 0 %), « catégorie des BG-20 écrite `S` en dur » et « Factur-X jamais passé dans un validateur » du tableau.

Sources : `docs/usine/facturx-tva-zero/sources.md` (recherche du 2026-12-15). Les renvois S1 à S8 et les marques **[lu]**, **[déduit]**, **[tiers]** sont ceux de ce fichier. L'analyste n'a pas d'accès au réseau : il n'a pas relu les textes eux-mêmes ; il a recoupé chaque règle retenue avec les extraits **[lu]** de ce fichier et avec le code de `beta` (`ddad12d`). Une règle qui ne repose que sur du **[déduit]** est dite comme telle.

## Besoin
L'entreprise qui facture une opération sans TVA (KERLAM, sous-traitante du bâtiment, en premier) doit remettre une facture qui dit pourquoi il n'y a pas de TVA, avec la mention que la loi impose, et dont le Factur-X est accepté par un contrôle EN 16931.
Même exigence pour ses avoirs, qui doivent être lus comme des avoirs et non comme des factures négatives.
Aujourd'hui rien ne dit le motif, le Factur-X d'une facture à 0 % est non conforme, et aucun Factur-X n'a jamais été passé dans un validateur.

## Constat avant correction (lu dans le code, `beta`, `ddad12d`)

- **Catégorie de TVA** : `_build_document_xml` (`services/pdf.py`) écrit `S` en dur pour chaque ligne (ligne 637), chaque ventilation BG-23 (ligne 763) et chaque remise de pied BG-20 (ligne 777), y compris à 0 %. La norme interdit `S` à taux nul (BR-S-05, BR-S-06, **[lu S1]**).
- **Ventilation** : la BG-23 saute tout taux nul (lignes 757 et 758) ; une facture dont toutes les lignes sont à 0 % n'a aucune BG-23 (BR-CO-18 « at least one », **[lu S1]**). Aucun motif d'exonération (BT-120, BT-121) n'est jamais écrit.
- **Motif** : aucune colonne, aucun champ d'API. Seule trace : le pied de page automatique imprime « TVA non applicable, art. 293 B du CGI. » si l'organisation est en franchise (`billing.py`, `generate_auto_footer`, ligne 207 ; `organizations.vat_regime = 'none'`), et l'écran de facture affiche un avertissement sous les lignes à 0 % qui renvoie au profil de facturation (`LineEditor`, `zeroVatAction`).
- **PDF** : la ventilation du bloc des totaux omet le taux 0 % (`_compute_vat_breakdown`, `r.rate > 0`) ; sans remise, une ligne « TVA 20.00% » par taux, sans la base (RB7).
- **Avoir** : `create_credit_note` (`services/invoices.py`) recopie les lignes avec quantité, HT et TVA négatifs et des totaux négatifs ; le XML est un type 381 avec ces montants négatifs (RB2). Aucune référence à la facture d'origine dans le XML (pas de `InvoiceReferencedDocument`) ni sur le PDF, alors que `invoices.credit_note_for` la connaît ; la note créée par défaut est « Avoir pour facture <identifiant technique> ».
- **Validation** : `validate_invoice` et `send_invoice` (depuis un brouillon) prennent le numéro FA ou AV et figent les copies du client et du vendeur sans aucun contrôle de TVA. Ce sont les deux seuls chemins qui sortent une facture du brouillon (toutes les créations, y compris import IA, facturation d'un document d'exécution et avoir, créent un brouillon).
- **Régénération** : le PDF et le XML sont recalculés à chaque demande depuis la base, y compris pour une facture validée. `_embed_facturx` est appelé avec `check_xsd=False` et, en cas d'échec, rend le PDF sans XML en écrivant seulement un avertissement au journal.
- **Validateur** : aucun. Les tests du sujet remise-globale vérifient les règles BR-CO et BR-S à la main, sur des documents sans ligne à 0 %.

## Règles retenues, vérifiées sur les sources

### Une seule catégorie par motif, un seul motif par document
EN 16931 : un document qui a une ligne de catégorie `E`, `AE`, `K` ou `G` doit avoir **exactement une** BG-23 de cette catégorie (BR-E-01, BR-AE-01, BR-IC-01, BR-G-01, **[lu S1]**, résumé « BR-x-01 » de S1). Un même document ne peut donc pas porter deux motifs d'exonération différents dans la même catégorie. D'où la règle : **un motif par document, qui s'applique à toutes ses lignes à 0 %** (D1). Une ligne à taux positif reste en catégorie `S`, avec ou sans motif sur le document (autoliquidation et livraison intracommunautaire peuvent côtoyer des lignes `S`, aucune règle ne l'interdit hors catégorie `O`, **[lu S1]**).

### Les motifs
| Motif (valeur d'API) | Libellé à l'écran | Catégorie BT-151 / BT-118 | Code BT-121 | Texte BT-120 = mention imprimée | Identifiants exigés à la validation |
|---|---|---|---|---|---|
| `reverse_charge` | Autoliquidation | `AE` | `VATEX-EU-AE` | « Autoliquidation » | n° de TVA de la structure et n° de TVA du client |
| `franchise` | Franchise en base de TVA (jamais choisi : déduit de « Ma structure ») | `E` | `VATEX-FR-FRANCHISE` | « TVA non applicable, article 293 B du CGI » | n° de TVA ou, à défaut, SIREN de la structure |
| `intra_eu_goods` | Livraison de biens dans un autre pays de l'UE | `K` | `VATEX-EU-IC` | « Exonération de TVA, article 262 ter, I du CGI » | n° de TVA de la structure et du client, client hors de France |
| `export_goods` | Exportation de biens hors de l'UE | `G` | `VATEX-EU-G` | « Exonération de TVA, article 262, I du CGI » | n° de TVA de la structure, client hors de France |
| `exempt` | Autre opération exonérée | `E` | aucun | texte saisi par l'utilisateur (référence de l'exonération), obligatoire | n° de TVA ou, à défaut, SIREN de la structure |

Justification, motif par motif :

1. **Autoliquidation**. Sous-traitance du bâtiment : CGI art. 283, 2 nonies, la taxe est acquittée par le preneur **[lu S5]**. Prestation de services à un professionnel établi dans un autre État de l'UE : lieu chez le preneur (CGI art. 259, 1°) **[lu S5]**, le preneur autoliquide **[déduit, directive art. 196 non lue]**. Dans les deux cas la facture porte la mention « Autoliquidation » (CGI ann. II, art. 242 nonies A, I-13° ; BOFiP BOI-TVA-DECLA-30-20-20-10 § 520, **[lu S5, S6]**) et les numéros de TVA du prestataire et du preneur (I-4°, **[lu S5]**). D'où un seul motif pour les deux cas, avec la seule mention imposée, sans article : citer l'article 283, 2 nonies serait faux pour un service intracommunautaire (D2). Factur-X : `AE` (BR-AE-05 taux 0 ; BR-AE-10 motif présent, contrôle de présence seulement ; BR-AE-02 vendeur BT-31/32/63 et acheteur BT-48 ou BT-47, **[lu S1]**). Code : `VATEX-EU-AE` (« Reverse charge », « Supports BR-AE-10 », **[lu S4]**) plutôt que `VATEX-FR-AE`, dont le libellé vise « 2 of article 283 » et non le 2 nonies **[lu S4]** (D3).
2. **Franchise en base**. CGI art. 293 E, II : la facture comporte « TVA non applicable, article 293 B du CGI » ; ces assujettis « ne peuvent faire apparaître la taxe sur leurs factures » **[lu S5]**. Le texte de loi dit « article » ; Kerpta imprime aujourd'hui « art. » dans le pied automatique : la mention du motif reprend le texte de l'article 293 E (D4). Catégorie `E` + `VATEX-FR-FRANCHISE` : la norme CEN ne vise pas la franchise **[lu S1]** ; la DGFiP suppose `E` (règle G1.47) **[lu S2]** ; une règle AFNOR liant ce code à `E` est citée par un tiers mais absente du schematron FNFE **[tiers, S3 lu]** ; `O` est exclu, la franchise étant une dispense de paiement d'une opération dans le champ (CGI 293 B, I) **[lu S5]**. Choix **[déduit]**, le plus prudent connu (D5). `E` exige un identifiant du vendeur (BR-E-02 : BT-31 ou BT-32 ou BT-63, **[lu S1]**) : sans numéro de TVA, BT-32 `schemeID="FC"` porte le SIREN **[déduit, valeur à confirmer par un expert-comptable ou une plateforme agréée]** (D6).
3. **Livraison intracommunautaire de biens**. CGI art. 262 ter, I-1° (acquéreur identifié à la TVA dans un autre État membre) **[lu S5]** ; mention de la disposition (I-12°, BOFiP § 540 : la disposition, pas « Autoliquidation ») et numéros de TVA du vendeur et de l'acquéreur (I-3°) **[lu S5, S6]** ; jamais de dispense à 150 € (II) **[lu S5]**. Libellé « Exonération de TVA, article 262 ter, I du CGI » : formule usuelle conforme au 12° **[déduit]**. Factur-X `K` : BR-IC-02 (vendeur BT-31 `VA` seulement, acheteur BT-48), BR-IC-11 (date de livraison BT-72, déjà écrite : date d'émission à défaut), BR-IC-12 (pays de livraison BT-80, **jamais écrit aujourd'hui**) **[lu S1]**. Le pays de livraison est celui du client (D7).
4. **Exportation de biens hors UE**. CGI art. 262, I-1° et 2° **[lu S5]** ; mention de la disposition (I-12°) ; libellé « Exonération de TVA, article 262, I du CGI » **[déduit]**. Factur-X `G` : BR-G-02 vendeur BT-31 `VA` seulement **[lu S1]**.
5. **Autre opération exonérée** (CGI art. 261 et suivants). Mention : « la référence à la disposition pertinente du code général des impôts ou à la disposition correspondante de la directive [...] ou toute autre mention indiquant que l'opération bénéficie d'une mesure d'exonération » (I-12°) **[lu S5]** ; à défaut de l'article, la nature de l'opération exonérée « de manière non équivoque » (BOFiP § 500) **[lu S6]**. Les cas sont trop nombreux pour une liste courte : l'utilisateur écrit la référence (exemple affiché : « Exonération de TVA, article 261, 4, 4° du CGI »), qui devient la mention et BT-120 (D8). Factur-X `E`, BT-120 seul : BR-E-10 accepte le code **ou** le texte **[lu S1]** ; la règle française G1.41 qui exige les deux **[lu S2]** n'est pas appliquée par le validateur retenu (voir « Validateur ») ; écrire un code `VATEX-FR-CGI261-n` que l'utilisateur n'a pas choisi serait inventer une base légale (D8, au tableau).

Motifs **non retenus** : `Z` (taux zéro, aucun usage en France métropolitaine identifié, BR-Z-10 interdit tout motif) ; `O` (hors champ : services à un client hors UE, par exemple) : hors périmètre, au tableau. `L` et `M` sont interdits en France (BR-FR-15, G2.31) **[lu S2, S3]**.

### Avoir
- Type `381`. Dans un avoir, le crédit est porté par le type de document : les montants restent positifs (Peppol BIS 3.0 § 5.6.1 **[lu, Peppol et non le texte EN 16931-1, non lu]**). Un 381 à quantités négatives passe le schematron mais vaut un débit (double négation) **[déduit S1, Peppol]** : c'est le défaut RB2.
- Référence à la facture d'origine : exigée par le droit français (CGI art. 289, I-5 : document qui modifie la facture initiale et y « fait référence de façon spécifique et non équivoque » **[lu S5]**) et par les règles françaises de la facture électronique (BR-FR-CO-05 fatal, G1.31 : BT-25 numéro et BT-26 date **[lu S2, S3]**). Le validateur EN 16931 retenu ne l'exige pas (BG-3 facultatif, BR-55 **[lu S1]**). Retenue quand même : obligation légale, donnée connue (`credit_note_for`), coût faible (D9).

### Validateur
- **Mustang-CLI 2.27.0** (Maven Central), profil EN 16931 : XSD Factur-X, schematron Factur-X 1.09.2, puis schematron CEN EN 16931 CII 1.3.17 (identique à la publication officielle, même empreinte), code de sortie non nul si invalide **[lu S8]**. Un seul fichier, Java déjà présent sur le runner GitHub (Java 25, constaté à l'exécution de T0, et non Java 17 comme l'annonçait la lecture des images du runner ; Mustang compilé pour Java 11) **[lu S8 ; mesuré sur T0]**. Empreintes : SHA-1 `c2c880c6dc509062366e8e461684dd8a6b24a14b` (publiée par Maven Central), SHA-256 `b1e6b4acc5ff0ea9458d3c57f21291f2614560a10e9ac9bb47df826b5b7641b0` (calculée par la recherche).
- **Règles françaises BR-FR (schematron FNFE)** : Mustang ne les applique qu'au profil EXTENDED-CTC-FR **[lu S8]**. Les ajouter demanderait Saxon et un second outil, et elles exigent des données hors du besoin (cadre de facturation BT-23, BR-FR-08, **[lu S3]**). Décision au plus prudent réaliste (D10) : **le critère est le validateur EN 16931 officiel** (XSD + Factur-X + CEN) ; les règles françaises qui sont aussi des obligations du CGI sont appliquées par le comportement (BT-25 de l'avoir, mentions, numéros de TVA) ; le passage au schematron FNFE est au tableau, avant la facturation électronique obligatoire (émission PME 2027, spec 06).
- **Ce qui est validé** : le XML extrait du PDF réel produit par le vrai chemin HTTP (ce qui prouve aussi que le XML est bien embarqué). La conformité PDF/A-3 du fichier (veraPDF, incluse dans Mustang) est mesurée une fois pour information, pas exigée (D11).

## Comportement attendu

### 1. Choisir le motif (écran de facture et d'avoir)
1. L'utilisateur saisit ses lignes. Dès qu'une ligne est à 0 % (même règle que le serveur : toute ligne du document dont le taux vaut 0), un champ « Motif de la TVA à 0 % » apparaît sous les lignes, à la place de l'avertissement actuel qui renvoie au profil de facturation (l'avertissement reste inchangé sur les devis). Sans ligne à 0 %, le champ n'apparaît pas.
2. Liste, dans cet ordre : « Autoliquidation », « Livraison de biens dans un autre pays de l'UE », « Exportation de biens hors de l'UE », « Autre opération exonérée ». Option vide par défaut (`NO_VALUE`). Aide sous le champ : « Autoliquidation : sous-traitance du bâtiment, ou prestation de services à un professionnel d'un autre pays de l'UE. »
3. « Autre opération exonérée » fait apparaître un second champ « Référence de l'exonération » (obligatoire pour valider, 300 caractères au plus, exemple affiché : « Exonération de TVA, article 261, 4, 4° du CGI »).
4. **Structure en franchise en base** (« Ma structure », régime « Franchise en base de TVA ») : aucun choix. Si le document a une ligne à 0 %, le champ s'affiche en lecture seule avec « Franchise en base de TVA ».
5. « Enregistrer » reste possible sans motif (un brouillon peut être incomplet). « Valider » est désactivé tant que le motif (et, pour « Autre opération exonérée », la référence) manque, avec sous le champ : « Choisissez le motif de la TVA à 0 % pour valider la facture. » ou « Indiquez la référence de l'exonération pour valider la facture. » Une référence de plus de 300 caractères affiche sous le champ « La référence de l'exonération ne peut pas dépasser 300 caractères. » et désactive **« Enregistrer » et « Valider »** (le serveur la refuserait).
6. Facture validée, envoyée, payée : le motif s'affiche en lecture seule ; il n'est plus modifiable.
7. Seuls les blocs du kit servent : `Field`, `SelectInput`, `TextInput` (ou `TextareaInput`), option vide `NO_VALUE` ; aucun style nouveau, aucune valeur en dur.

### 2. Valider (serveur, référence)
À `POST /invoices/{id}/validate` et à `POST /invoices/{id}/send` depuis un brouillon, **avant** de prendre un numéro ou de figer quoi que ce soit, pour un document (facture ou avoir) qui a au moins une ligne à 0 % :
1. Motif effectif : `franchise` si la structure est en franchise en base (quel que soit le motif enregistré), sinon le motif enregistré.
2. Refus 422, rien n'est écrit (statut, numéro, copies), un seul message, dans cet ordre :
   - pas de motif : « Indiquez le motif de la TVA à 0 % avant de valider la facture. »
   - `exempt` sans référence : « Indiquez la référence de l'exonération avant de valider la facture. »
   - `reverse_charge`, `intra_eu_goods`, `export_goods` et structure sans numéro de TVA : « Le numéro de TVA intracommunautaire de votre structure est obligatoire pour ce motif (à renseigner dans Ma structure). »
   - `franchise`, `exempt` et structure sans numéro de TVA ni SIREN : « Le SIREN ou le numéro de TVA de votre structure est obligatoire pour ce motif (à renseigner dans Ma structure). »
   - `reverse_charge`, `intra_eu_goods` et client sans numéro de TVA : « Le numéro de TVA intracommunautaire du client est obligatoire pour ce motif. »
   - `intra_eu_goods` et client en France (`country_code = 'FR'`) : « Une livraison intracommunautaire suppose un client établi dans un autre pays de l'Union européenne. »
   - `export_goods` et client en France : « Une exportation suppose un client établi hors de France. »
3. Accepté : le motif effectif et le texte de la mention sont **figés** dans la facture (colonnes nouvelles) en même temps que le numéro et les copies. Les PDF et Factur-X ultérieurs les relisent tels quels, même si la structure change de régime ou si Kerpta change un jour le texte des mentions (recodification de la TVA dans le CIBS au 1er janvier 2027, renvois au CGI admis jusqu'au 30 juin 2028, **[lu S7]**).
4. Document sans ligne à 0 % : aucun motif exigé ; un motif envoyé n'est pas figé (colonnes vides après validation) ; rien ne change par rapport à aujourd'hui.
5. Enregistrement d'un brouillon (`POST /invoices`, `PATCH /invoices/{id}`) : motif et référence acceptés, facultatifs ; valeur hors de la liste ou référence de plus de 300 caractères : 422 (message de validation Pydantic). Facture validée : champs non modifiables, réponse 409 « Champs non modifiables après validation : ... » comme pour les autres champs.

### 3. PDF
Pour un document qui a une ligne à 0 % **et** un motif (figé, ou pour un brouillon : enregistré, ou franchise déduite de la structure) :
- Bloc des totaux : chaque ligne de TVA porte la base du taux, au format des documents remisés : « TVA 20 % sur 90,00 € » ; le taux 0 % y figure en dernier : « TVA 0 % sur 900,00 € » : 0,00 €.
- Bloc « Règlement, mentions, notes » : première ligne « **TVA à 0 % :** <mention> » (par exemple « TVA à 0 % : Autoliquidation »).
- Le pied de page automatique d'une structure en franchise contient déjà « TVA non applicable, art. 293 B du CGI. » : la mention apparaît alors deux fois, ce qui est accepté (D12).
Sans ligne à 0 %, ou sans motif (brouillon incomplet, facture validée avant ce sujet) : PDF identique à aujourd'hui.

### 4. Factur-X
Pour un document qui a une ligne à 0 % et un motif (mêmes cas qu'au 3) :
- Lignes à 0 % : `CategoryCode` = catégorie du motif, `RateApplicablePercent` 0. Lignes à taux positif : `S`, inchangées.
- BG-20 (remise globale) du taux 0 % : catégorie du motif ; des taux positifs : `S` (fin du `S` écrit en dur).
- Une BG-23 pour le taux 0 % : catégorie du motif, `RateApplicablePercent` 0, `BasisAmount` = base nette du taux 0 % (lignes moins remise du taux, règle de la spec 01, « Remise globale »), `CalculatedAmount` 0.00, `ExemptionReason` = texte figé, `ExemptionReasonCode` = code du tableau (absent pour `exempt`).
- `K` : pays de livraison BT-80 = pays du client (`ShipToTradeParty/PostalTradeAddress/CountryID`).
- `E` sans numéro de TVA de la structure : BT-32 `SpecifiedTaxRegistration/ID schemeID="FC"` = SIREN de la structure.
Sans motif : XML identique à aujourd'hui (non conforme : catégorie `S` à 0 %), **jamais avec un motif deviné** (D13). Sans ligne à 0 % : identique à aujourd'hui.

### 5. Avoir
1. À la création (`POST /invoices/{id}/credit-note`), l'avoir recopie le motif et le texte de la facture d'origine.
2. Base, écran et PDF : montants négatifs comme aujourd'hui (aucune donnée, aucun total ne change de signe en base ; D14). Le PDF ajoute sous les dates : « Avoir sur la facture FA-2026-0003 du 12/12/2026 » (numéro et date d'émission de la facture d'origine, lus avec le filtre de l'organisation de l'avoir ; introuvable : ligne absente, aucune erreur).
3. Factur-X : type 381 ; **chaque montant et chaque quantité est l'opposé du montant enregistré** : quantités BT-129, montants de ligne BT-131, remises BG-20, bases et TVA BG-23, BT-106, BT-107, BT-109, BT-110, BT-112, BT-115 ; prix unitaires BT-146 inchangés (déjà positifs). BT-25 (numéro) et BT-26 (date, format 102) de la facture d'origine dans `ApplicableHeaderTradeSettlement/InvoiceReferencedDocument` ; absents si l'origine est introuvable.
4. S'applique à tout avoir dont on génère le PDF, y compris un avoir validé avant ce sujet (montants enregistrés inchangés, seule leur écriture dans le XML change ; lecture du serveur du 2026-12-14 : 0 avoir).

### 6. Documents déjà enregistrés
- Aucune facture ni aucun avoir validé n'est recalculé ni modifié ; la migration ne fait qu'ajouter deux colonnes vides.
- **Facture validée avant ce sujet, avec une ligne à 0 %, dont on régénère le PDF ou le Factur-X** : elle n'a pas de motif figé ; elle est produite exactement comme aujourd'hui (PDF sans mention de motif, XML en catégorie `S` à 0 %, donc non conforme), rien n'est écrit en base. Kerpta ne devine pas après coup un motif que la facture ne portait pas. Si une telle facture doit circuler en Factur-X conforme, la voie légale est un avoir puis une nouvelle facture avec le motif ; décision d'Emmanuel, facture par facture, après la lecture ci-dessous.
- Un avoir créé après ce sujet depuis une telle facture n'a pas de motif : sa validation est refusée tant qu'on ne l'a pas choisi (voir RB8, hors périmètre, qui gêne ce choix à l'écran).

Lecture seule à faire sur le serveur avant tout déploiement de ce sujet (orchestrateur ou exploitant, transaction READ ONLY, aucun nom ni numéro affiché) :
```sql
-- Factures et avoirs sortis du brouillon qui ont au moins une ligne à 0 %
SELECT i.is_credit_note, i.status::text, COUNT(DISTINCT i.id)
  FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id
 WHERE l.vat_rate = 0 AND i.status::text <> 'draft'
 GROUP BY 1, 2;
-- Avoirs par statut
SELECT status::text, COUNT(*) FROM invoices WHERE is_credit_note GROUP BY 1;
```
Vide : rien à décider. Non vide : Emmanuel décide (sujet séparé).

## Critères d'acceptation

Montants comparés en `Decimal` (backend) ou en centimes (vitest), jamais en flottant. Tests backend sur la base jetable (fixtures `main_client`, `db`), par les vraies routes HTTP ; PDF réel rendu par WeasyPrint sur le runner, XML extrait du PDF (`get_xml_from_pdf`), comme `test_pdf_reel_de_la_facture_b18`.

Données communes : structure « vendeur » en régime normal avec SIREN, numéro de TVA FR, adresse, email ; client FR avec SIREN, numéro de TVA FR, email. Dates fixes. Les variantes sont dites cas par cas.

### CA1. Validateur dans les contrôles GitHub
- [x] **CA1.1** Le job `backend` de `verification.yml` télécharge `Mustang-CLI-2.27.0.jar` depuis Maven Central et vérifie son SHA-256 (`b1e6b4ac...b7641b0`, valeur complète en « Validateur ») ; empreinte fausse ou téléchargement en échec : le job échoue. Aucun secret, aucun service payant, aucun déploiement. C'est la seule modification de `.github/workflows/` (une étape et le chemin du fichier passé aux tests) ; `ci.yml` et `deploy.yml` intacts.
- [x] **CA1.2** Une fonction d'aide des tests lance `java -jar <Mustang> --action validate --no-notices --source <fichier XML>` ; « valide » = les trois conditions ensemble : code de sortie 0 ; le dernier élément `<summary` du rapport porte `status="valid"` (`<summary` absent = non valide) ; aucun élément `<error`, `<fatal` ni `<exception` dans le rapport (`<errorMessage>` de veraPDF n'en est pas un). En échec, le message du test contient les identifiants des règles (par exemple `BR-S-05`) lus dans ces seuls éléments `<error`, `<fatal`, `<exception`. Java ou le fichier absents : le test **échoue** (ni `skip`, ni validation simulée).
- [x] **CA1.3** Pour information (pas un critère de réussite) : la note de livraison de la tâche T0 donne le résultat de la validation du **PDF complet** de R1 (PDF/A-3). S'il est invalide, l'écart part au tableau.
  Constat sur T0 (mesuré, pour information) : Mustang rend un verdict global « valide » sur le PDF complet de R1, alors que veraPDF, qu'il inclut, y signale deux non-conformités PDF/A-3b : 6.1.3 (identifiant `ID` absent du trailer) et 6.2.4.3 (OutputIntent). Le verdict global de Mustang ne suffit donc pas à juger la conformité PDF/A ; écart reporté en R-FX9.

### CA2. Référence « identique à aujourd'hui » (taux positifs et factures anciennes)
Documents de référence, données fixes :
- R1 facture validée : 2 x 450.00 @ 20 ;
- R2 facture validée à plusieurs taux : 1 x 100.00 @ 20 ; 1 x 50.00 @ 10 ; 1 x 30.00 @ 5,5 ;
- R3 facture validée avec remise globale : lignes de R2, remise 20.00 € (cas B18 de `remise-globale`) ;
- R4 brouillon (proforma, type 325) de R2 ;
- R5 devis aux lignes de R2 (type 310) ;
- R6 facture validée **avant ce sujet** à ligne à 0 % : insérée telle quelle par le test, 1 x 100.00 @ 20 ; 1 x 1000.00 @ 0, sans motif.
- [x] **CA2.1** Tâche T0 (premier commit du sujet, avant tout test rouge) : l'étape du validateur (CA1.1), la fonction d'aide (CA1.2), et un test qui génère par le vrai chemin le XML et le HTML du PDF de R1 à R6 et les écrit en entier dans le journal du job, puis passe R1, R2 et R3 au validateur et écrit le résultat au journal sans échouer. Le SHA de T0 et le numéro de son exécution sont notés.
- [x] **CA2.2** Si le validateur refuse R1, R2 ou R3 sur T0 : arrêt avant T1, retour à l'analyste (mode 2) avec les règles en cause ; aucune correction de ces documents n'est faite sans spec (une correction de montant, par exemple la TVA par taux de la question Q4 de `remise-globale`, se décide par Emmanuel).
- [x] **CA2.3** Le commit de tests T1 contient, copiés du journal de T0 sans retouche, les fichiers de référence de R1 à R6 (XML et HTML), et un test qui compare octet pour octet le XML et le HTML produits par le code à ces fichiers. Vert dès T1 (code inchangé), il reste vert jusqu'au commit final ; ni les fichiers de référence ni ce test ne sont modifiés après T1. Une partie variable d'une exécution à l'autre (s'il en existe une) n'est neutralisée que si le plan la nomme, et la même neutralisation vaut pour T0 et T1.
- [x] **CA2.4** R1, R2 et R3 passent le validateur (CA1.2), sur T1 et sur le commit final.

### CA3. Preuve du défaut : rouge puis vert, tests inchangés
- [x] **CA3.1** Le commit T1 ne contient que des tests (et les fichiers de CA2.3). Il est poussé sur `beta` avant toute correction ; son exécution `Verification` est rouge sur le job `backend`, et les seuls échecs sont ceux du sujet, sur des assertions (validateur, codes HTTP, messages, valeurs XML et HTML), jamais une erreur d'import ou de fixture. Il contient au moins :
  - **V1** (défaut RB1) : facture M1 de CA4 (le motif est envoyé dans la requête ; le serveur d'avant l'ignore) validée, XML extrait du PDF réel passé au validateur : **refusé** avant (le rapport cite au moins BR-S-05), accepté après.
  - **V2** (défaut RB2) : avoir de R1 validé, XML extrait du PDF réel : avant, quantités et montants négatifs et pas de BT-25 ; après, CA6.1.
  - les autres tests de CA4, CA5 et CA6 et de CA7.1 qui ne demandent ni la migration ni l'écran ;
  - la réécriture de la vue Factur-X des avoirs de `test_global_discount_pdf.py` (CA6.3, E1), 11 cas d'avoir rouges ;
  - l'adaptation des tests de la remise globale aux factures à ligne à 0 % (CA6.3, E4), par un commit complémentaire de T1 poussé avant le gel : le SHA rouge de référence de CA3.2 est celui de ce commit, et « le commit T1 » désigne dans tout ce document l'état à ce SHA.
- [x] **CA3.2** L'exécution du commit final est verte sur les deux jobs ; `git diff <SHA de T1> <SHA final>` restreint aux fichiers de T1 est vide. Les tests de la migration (CA9) et les tests vitest du nouvel écran (CA8), comportements nouveaux et non défauts, s'écrivent avec leur code, dans des fichiers que T1 ne touche pas. La note de livraison donne les numéros des exécutions T0, rouge (T1) et verte (finale), le nombre d'échecs de la rouge et leur liste, et l'extrait du rapport du validateur de V1 sur la rouge.

### CA4. Les cinq motifs (backend, base jetable, PDF réel)
Pour chaque cas : la facture est créée avec ses lignes (et son motif s'il y a lieu), validée par `POST /invoices/{id}/validate`, puis son PDF est demandé par la route réelle.

| Cas | Variante des données | Lignes | Motif envoyé | Catégorie des lignes à 0 % / BG-23 | BT-121 | BT-120 et mention « TVA à 0 % : » |
|---|---|---|---|---|---|---|
| M1 | - | 1 x 1000.00 @ 0 | `reverse_charge` | `AE` | `VATEX-EU-AE` | Autoliquidation |
| M1b | remise 10 % | 1 x 100.00 @ 20 ; 1 x 1000.00 @ 0 | `reverse_charge` | `AE` (et `S` pour 20 %) | `VATEX-EU-AE` | Autoliquidation |
| M2 | structure en franchise (`vat_regime = 'none'`) | 1 x 500.00 @ 0 | aucun | `E` | `VATEX-FR-FRANCHISE` | TVA non applicable, article 293 B du CGI |
| M2b | franchise, structure sans numéro de TVA | 1 x 500.00 @ 0 | `reverse_charge` (ignoré) | `E`, BT-32 `FC` = SIREN | `VATEX-FR-FRANCHISE` | TVA non applicable, article 293 B du CGI |
| M3 | client `DE`, numéro de TVA `DE...` | 10 x 25.00 @ 0 | `intra_eu_goods` | `K`, BT-80 = `DE` | `VATEX-EU-IC` | Exonération de TVA, article 262 ter, I du CGI |
| M4 | client `CH` sans numéro de TVA | 1 x 800.00 @ 0 | `export_goods` | `G` | `VATEX-EU-G` | Exonération de TVA, article 262, I du CGI |
| M5 | - | 1 x 300.00 @ 0 | `exempt`, référence « Exonération de TVA, article 261, 4, 4° du CGI » | `E` | absent | la référence saisie |

- [x] **CA4.1** Base : après validation, `GET /invoices/{id}` rend le motif effectif et le texte figés (M2b : `franchise`, pas `reverse_charge`).
- [x] **CA4.2** Factur-X de chaque cas : catégorie et taux 0 de chaque ligne à 0 %, une seule BG-23 de la catégorie du motif avec `BasisAmount` = base nette du taux 0 %, `CalculatedAmount` 0.00, `ExemptionReason` et `ExemptionReasonCode` du tableau ; lignes et BG-23 à 20 % en `S`. M1b : BT-106 1100.00, BG-20 `S` 20 % = 10.00 et BG-20 `AE` 0 % = 100.00, BT-107 110.00, BG-23 `S` 90.00 / 18.00, BG-23 `AE` 900.00 / 0.00, BT-109 990.00, BT-110 18.00, BT-112 1008.00 (règle de la spec 01, « Remise globale »).
- [x] **CA4.3** Le XML de chaque cas passe le validateur (CA1.2).
- [x] **CA4.4** PDF (HTML du vrai gabarit, et texte du PDF réel pour M1) : la ligne « TVA à 0 % : <mention> » ; les lignes de TVA portent la base (« TVA 0 % sur 1 000,00 € » et 0,00 € pour M1 ; M1b : « TVA 20 % sur 90,00 € » 18,00 € et « TVA 0 % sur 900,00 € » 0,00 €) ; Total HT, Total TTC égaux aux enregistrés.
- [x] **CA4.5** Brouillon (proforma) de M1 avec motif enregistré : XML en `AE` comme M1 ; brouillon de M2 dans une structure en franchise : `E` franchise sans motif enregistré.

### CA5. Refus, brouillons, taux positifs
- [x] **CA5.1** Facture brouillon 1 x 1000.00 @ 0 sans motif : `POST /invoices` et `PATCH` acceptés ; `POST /invoices/{id}/validate` et `POST /invoices/{id}/send` répondent 422 avec « Indiquez le motif de la TVA à 0 % avant de valider la facture. » ; après le refus, la facture est toujours `draft`, sans numéro FA ni copies figées, et la séquence FA n'a pas avancé (la facture suivante validée reçoit `-0001`).
- [x] **CA5.2** Chacun des autres refus de la règle 2 de « Valider », avec son message exact, sans écriture : `exempt` sans référence ; M1, M3, M4 avec une structure sans numéro de TVA ; M2 avec une structure sans numéro de TVA ni SIREN ; M1 et M3 avec un client sans numéro de TVA ; M3 et M4 avec un client en France. Un cas qui cumule deux refus rend le premier de l'ordre de la règle 2.
- [x] **CA5.3** Motif hors liste, ou référence de 301 caractères : 422 à l'enregistrement, rien d'écrit.
- [x] **CA5.4** Facture R1 envoyée avec `vat_exemption_reason = reverse_charge` : validée, colonnes du motif vides après validation, XML et HTML égaux aux références de R1 (CA2.3).
- [x] **CA5.5** Facture validée : `PATCH` du motif répond 409 « Champs non modifiables après validation : ... ».

### CA6. Avoirs
- [x] **CA6.1** Avoir de R1 (facture envoyée, avoir créé puis validé par l'API) : XML de type 381 ; quantités, BT-131, BG-23, BT-106, BT-109, BT-110, BT-112 et BT-115 positifs et égaux à l'opposé des montants enregistrés de l'avoir (donc à ceux de R1) ; BT-25 = numéro FA de R1, BT-26 = sa date d'émission ; validateur accepté.
- [x] **CA6.2** Avoir de M1b : même chose, plus le motif et le texte recopiés à la création, BG-20 positifs (`S` 10.00, `AE` 100.00), BG-23 `AE` 900.00 ; validateur accepté.
- [x] **CA6.3** Base inchangée : les totaux et les lignes enregistrés de l'avoir restent négatifs (opposé exact de la facture) ; `backend/tests/test_global_discount_*.py` et `global_discount_support.py` inchangés et verts, sauf les deux écarts admis ci-dessous, tous deux faits **dans T1** (E4 par le commit complémentaire de CA3.1), sans autre modification après T1, sans aucun montant attendu changé ni aucune assertion retirée ou affaiblie.
  - **E1, vue Factur-X des avoirs** de `test_global_discount_pdf.py` (12 cas `kind = "avoir"` : 8 de `test_pdf_et_facturx_d_un_document_remise`, 4 de `test_pdf_et_facturx_sans_remise_inchanges`), qui figeait le défaut RB2 : réécrite pour attendre l'opposé des montants enregistrés (montants positifs, BG-20 comprises) ; dans ces mêmes cas, la base reste comparée comme aujourd'hui. **11** de ces cas sont rouges sur T1 et verts à la fin ; `sans_remise[B9-avoir]` est vert sur T1 comme à la fin, tous ses montants valant 0.00 (leur opposé est égal).
  - **E4, factures à ligne à 0 % de la remise globale**. Dès la règle 2 de « Valider », les cas B1 et B8 (une ligne à 0 %) et B15 (avoir de B1) ne pourraient plus valider leur facture. Dans `global_discount_support.py` (et, seulement si nécessaire, `test_global_discount_documents.py`), la facture d'un cas qui a une ligne à 0 % est créée avec le motif `exempt` et la référence « Exonération de TVA, article 261, 4, 4° du CGI » (comme M5), et la structure de ce cas reçoit un SIREN avant la validation. Le serveur d'avant ignore ce motif. Tests concernés : `test_pdf_et_facturx_d_un_document_remise[B1-facture, B1-avoir, B8-facture, B8-avoir]`, `test_avoir_oppose_exact_de_la_facture_remisee[B15]`, `test_avoir_brouillon_modifie_sans_lignes_garde_ses_totaux[B15]` ; les deux derniers ne lisent ni PDF ni XML et restent verts sur T1.
  - **Conséquence d'E4 sur le PDF** (règle 3 de « PDF » : document à ligne à 0 % avec motif) : le bloc des totaux de B1 et B8, facture **et** avoir (l'avoir recopie le motif), gagne en dernière ligne de TVA la ligne du taux 0 % sur sa base nette, au format des autres lignes : « TVA 0 % sur 9,00 € » (B1), « TVA 0 % sur 900,00 € » (B8), « TVA 0 % sur -9,00 € » et « TVA 0 % sur -900,00 € » pour leurs avoirs, montant « 0,00 € » dans les quatre cas (jamais « -0,00 € »). Le bloc des totaux attendu de ces quatre cas l'inclut ; aucun autre montant attendu ne change. Les cas `B1-facture` et `B8-facture` deviennent donc rouges sur T1 (attendu nouveau), verts à la fin ; `B1-avoir` et `B8-avoir` étaient déjà parmi les 11.
  - **Vue Factur-X de B1 et B8 : inchangée**. Pour un document qui a un taux à 0 %, elle ne compare ni la BG-23 ni ses sommes (`full` faux), et la catégorie attendue de chaque BG-20 est lue sur les lignes du même XML : `S` et `S` avant, `E` et `E` après, égales dans les deux cas. La catégorie `E`, la BG-23 à 0 % et le motif de ces documents sont prouvés par CA4 (M5), pas par ces tests.
  - Décompte sur le commit rouge pour `test_global_discount_pdf.py` : **13 cas rouges** (11 avoirs, plus `B1-facture` et `B8-facture`), tous sur des assertions.
- [x] **CA6.4** PDF de l'avoir de R1 : ligne « Avoir sur la facture <numéro FA> du <date> » ; montants des lignes et des totaux tels qu'aujourd'hui (négatifs).
- [x] **CA6.5** Avoir dont la facture d'origine appartient à une autre organisation (lien inséré tel quel par le test) : ni BT-25 ni ligne de référence, aucune erreur, rien de l'autre organisation dans le PDF ni le XML.

### CA7. Documents déjà enregistrés
- [x] **CA7.1** R6 (facture validée ancienne, ligne à 0 %, sans motif) : génération du PDF et du Factur-X égale aux références de R6 (CA2.3) ; toutes les colonnes de `invoice_lines` de cette facture, et toutes celles de `invoices` sauf `pdf_url` et `updated_at`, identiques avant et après (montants, statut, numéro, dates, copies, motif vide). `pdf_url` et `updated_at` sont exclues parce que générer un PDF stocke le fichier et les met à jour (`services/pdf.py`), comportement existant et voulu, étranger au motif ; le critère porte sur le contenu de la facture, qui ne doit pas changer.
- [x] **CA7.2** La migration ne modifie aucune ligne existante (CA9.2).

### CA8. Écran
- [x] **CA8.1** Fonctions pures de `src/lib/` testées par vitest : présence du champ (ligne à 0 %, structure hors franchise ; lecture seule en franchise ; absent sans ligne à 0 %), messages de la règle 5 de « Choisir le motif », « Valider » bloqué et « Enregistrer » permis sans motif, référence obligatoire pour `exempt` ; référence de 301 caractères : message « La référence de l'exonération ne peut pas dépasser 300 caractères. », « Enregistrer » et « Valider » bloqués (300 caractères acceptés) ; motif et référence dans la charge utile envoyée.
- [x] **CA8.2** Les quatre options, dans l'ordre et avec les libellés de « Choisir le motif » ; l'avertissement du profil de facturation n'apparaît plus sur l'écran de facture et reste sur celui du devis.
- [x] **CA8.3** L'écran n'utilise que des blocs existants du kit (`Field`, `SelectInput`, `TextInput` ou `TextareaInput`, `NO_VALUE`) ; aucune classe de couleur, de taille ou de valeur en dur ajoutée ; aucun fichier de `components/ui/` touché (relecture du diff).
- [x] **CA8.4** Job `frontend` vert (vitest, `tsc`, build) sur le commit final.

### CA9. Migration
- [x] **CA9.1** Une migration `0032` (après `0031`, sans la toucher) ajoute à `invoices` deux colonnes facultatives, sans valeur par défaut écrite dans les lignes existantes : le motif (texte court, valeurs de la liste) et le texte de la mention (texte). Rien d'autre (aucune table, aucune contrainte sur les données existantes, aucun index requis).
- [x] **CA9.2** Testée sur la base jetable : montée, descente, remontée ; la descente retire ces deux colonnes et rien d'autre ; une facture et ses lignes présentes avant la montée ont toutes leurs autres colonnes identiques après montée, après descente et après remontée.
- [x] **CA9.2b** Écart admis (E2 du plan) : `backend/tests/test_migration_0031_populated.py`, test du sujet clos `numerotation-par-societe`, est adapté dans la tâche de la migration, parce qu'il appelle les services de facture sur des schémas `0030` et `0031`, qui n'auront plus les colonnes de `0032` lues par ces services. Adaptation : la base est peuplée en `0030` par `generate_number` et des requêtes SQL (comme les données réelles du serveur), la montée à `0031` et toutes ses assertions restent, puis `upgrade head` avant toute suite passant par les services. Ce que le test prouvait (montée de `0031` sur une base peuplée, continuité de la numérotation) reste prouvé ; aucune assertion n'est retirée ni affaiblie. E2 couvre aussi `backend/tests/test_migration_0031.py` (même sujet clos), adapté dans la même tâche : avec `0032` en tête, `test_montee_descente_remontee` comparerait une empreinte prise à la tête (factures à deux colonnes de plus) à la base en `0030`, et `test_descente_refusee_si_un_numero_est_partage` attendrait `0031` alors que le refus de descente, toutes migrations dans une transaction, laisse la base en `0032`. Adaptation : ces deux tests commencent par descendre la base à `0031` (`migration_sandbox.migrate("downgrade", "0031")`) avant le peuplement et l'empreinte ; le reste du test, ses assertions et `backend/migrations/env.py` sont inchangés. Modification de ces deux fichiers de test de sujet clos signalée à Emmanuel dans le compte rendu.
- [x] **CA9.3** Non appliquée au serveur (aucun accès au serveur par ce sujet). La carte du tableau rappelle que `beta` porte `0032`, non autorisée. (Depuis la rédaction, `0031` a été appliquée au serveur de test le 2026-12-15 avec `ddad12d`, sur autorisation écrite d'Emmanuel : le serveur est en `0031`.)

### CA10. Fin
- [x] **CA10.1** `python3 scripts/ci_status.py` réussit sur le commit final de `beta` ; rien n'est déployé.
- [x] **CA10.2** Specs de référence à jour à la clôture (liste plus bas), tableau compris.

## Livraison : preuves des critères et écarts (clôture du 2026-12-15)

Base `0b39ae8`, commit final `eb72e94` (`beta`). L'analyste n'a pas pu lire `git diff` (aucun accès au shell dans cette clôture) : il a relu dans le code de `eb72e94` les fonctions concernées (`services/invoices.py` : `VAT_EXEMPTION_RULES`, `draft_vat_exemption`, `frozen_vat_exemption`, `check_vat_exemption`, `_vat_exemption_to_freeze`, `validate_invoice` ; `services/pdf.py` : BT-32, BT-80, BG-23, BG-20, BT-25/26, `_credit_note_positive`, choix du motif à la génération ; `lib/invoices.ts`, `VatExemptionFields.tsx`, `InvoiceOverlay.tsx`, `LineEditor.tsx`, `verification.yml`), la liste des tests, et s'appuie pour le reste sur les revues acceptées et les exécutions transmises par l'orchestrateur.

| Critère | Preuve |
|---|---|
| CA1.1, CA1.2 | `verification.yml`, étape « Validateur Factur-X (Mustang-CLI 2.27.0) » (téléchargement, `sha256sum -c`, `MUSTANG_CLI_JAR`) ; `validate_facturx` / `assert_valid` de `backend/tests/facturx_support.py` ; T0 `e897ab0`, `1f9a506`, `43e844f` |
| CA1.3 | Constat noté en CA1.3 (veraPDF 6.1.3, 6.2.4.3), au tableau |
| CA2.1, CA2.2 | T0 : R1, R2, R3 acceptés par le validateur ; pas de retour à l'analyste nécessaire |
| CA2.3, CA2.4 | `test_facturx_references.py` (`test_reference_identique`, `test_reference_acceptee_par_le_validateur`), fichiers `backend/tests/facturx_references/`, neutralisation `neutralize` (année des numéros, adresse `at 0x...`) |
| CA3.1 | SHA rouge `9adc961`, exécution 49627089895 : 63 échecs, dont V1 refusé pour BR-S-05 et V2 (avoir négatif sans BT-25) |
| CA3.2 | `f1c896d`, exécution 49637543669 : 582 passés, 0 échec, fichiers de T1 inchangés ; `eb72e94`, exécution 49639515865, verte |
| CA4.1 à CA4.5 | `test_facturx_exemption.py` : `test_motif_fige_a_la_validation`, `test_facturx_du_motif`, `test_facturx_valide`, `test_pdf_du_motif`, `test_pdf_reel_m1`, `test_brouillon_proforma` |
| CA5.1 à CA5.5 | `test_validation_refusee_sans_motif`, `test_refus`, `test_motif_invalide_refuse`, `test_motif_non_modifiable_apres_validation` ; `test_motif_sans_ligne_a_zero_non_fige` (CA5.4) |
| CA6.1 à CA6.5 | `test_facturx_credit_notes.py` : `test_avoir_de_r1`, `test_avoir_de_m1b`, `test_avoir_base_inchangee`, `test_pdf_avoir_reference`, `test_avoir_origine_autre_organisation` ; E1 et E4 dans `test_global_discount_pdf.py` et `global_discount_support.py` (T1) |
| CA7.1, CA7.2 | `test_facture_ancienne_regeneree_a_l_identique` ; `test_migration_0032.py` |
| CA8.1 à CA8.4 | `lib/invoices.test.ts` (motif absent, référence obligatoire, facture émise en lecture seule, charge utile) ; options et ordre lus dans `VAT_EXEMPTION_OPTIONS` ; `InvoiceOverlay.tsx` passe `zeroVatNotice={false}`, l'alerte de `LineEditor` reste vraie par défaut (devis) ; `VatExemptionFields.tsx` n'emploie que `Field`, `FieldGrid`, `SelectInput`, `TextInput`, `NO_VALUE` ; vitest 384 sur `eb72e94`. Non relu par l'analyste : l'absence de modification de `components/ui/` (relecteur) |
| CA9.1 à CA9.3 | `20261215_0032_invoice_vat_exemption.py` (`140915d`) ; `test_migration_0032.py` ; E2 dans `test_migration_0031.py` et `test_migration_0031_populated.py` ; non appliquée au serveur |
| CA10.1, CA10.2 | `usine.py verif` réussie sur `eb72e94` ; rien déployé ; specs de référence mises à jour à cette clôture |

Écarts entre prévu et livré :
- **E1, E2, E4** : admis en cours de route (journal ci-dessous), faits comme décrit en CA6.3 et CA9.2b.
- **Client sans pays** : le contrôle de validation et BT-80 traitent un client dont `country_code` est vide comme établi en France (`or "FR"`), alors que la règle 2 ne visait que `country_code = 'FR'`. Effet : `intra_eu_goods` et `export_goods` refusés pour un client sans pays. Plus prudent que prévu ; reporté dans la spec 01.
- **Option vide** du motif libellée « Non choisi » (la spec ne fixait pas de libellé).
- **Aide sous le champ** : masquée tant que le message « Choisissez le motif... » est affiché (comportement du bloc `Field`) ; prévu : aide et message ensemble. Au tableau.
- **Avoir brouillon** : son Factur-X est un type 381 en montants positifs (le choix 381 précède celui du proforma 325 dans `generate_invoice_pdf`) ; conforme à la règle 5.4 « tout avoir dont on génère le PDF ».
- Aucun comportement non demandé trouvé dans le code relu.

**Pour Emmanuel : facture validée avant ce sujet, avec une ligne à 0 %, dont on régénère le PDF ou le Factur-X.** Elle n'a pas de motif enregistré. Kerpta la reproduit exactement comme avant (preuve : `test_facture_ancienne_regeneree_a_l_identique`, sortie égale octet pour octet à celle d'avant) : PDF sans ligne « TVA à 0 % : », Factur-X avec la catégorie `S` à 0 %, donc refusé par un contrôle EN 16931, et rien n'est écrit en base. Kerpta ne devine pas après coup un motif que la facture ne portait pas. Si une telle facture doit circuler en Factur-X conforme : avoir de la facture, puis nouvelle facture avec son motif (l'avoir devra lui-même recevoir un motif, gêné à l'écran par RB8). La lecture seule de « Documents déjà enregistrés » dira, avant tout déploiement, s'il en existe sur le serveur.

## Hors périmètre
- **RB8, avoir brouillon non réenregistrable avec ses lignes** (quantités négatives refusées par `InvoiceLineIn`) : ce sujet garde les avoirs négatifs en base (D14) et ne touche pas la validation des lignes ; le défaut reste. Conséquence : à l'écran, valider un avoir (qui enregistre d'abord ses lignes) est probablement refusé aujourd'hui comme après ce sujet, et choisir le motif d'un avoir issu d'une facture ancienne aussi ; par l'API, un `PATCH` sans lignes fonctionne. Question Q1.
- **Devis, BPU, attachements** : pas de motif (aucune mention d'exonération n'est exigée sur un devis à notre connaissance) ; l'avertissement actuel reste ; type 310 hors liste EN 16931, non conforme par construction (au tableau). Question Q2.
- **Documents d'exécution** : pas de motif ; la facture qui en sort le reçoit à sa validation.
- **Motif par défaut** (par client, par article, recopié du devis) : non. Question Q3.
- **Opérations hors champ** (`O`, par exemple services à un client hors UE) et taux zéro `Z` : non.
- **Règles françaises BR-FR (FNFE)** : cadre de facturation BT-23 (BR-FR-08), code VATEX obligatoire pour `E` (G1.41), etc. : au tableau (D10).
- **Conformité PDF/A-3** du fichier : mesurée pour information (CA1.3), pas corrigée.
- **Factures à taux positif d'une structure sans numéro de TVA** (BR-S-02) : inchangées, au tableau.
- **Structure en franchise qui saisit une ligne à 20 %** : inchangé (catégorie `S`), au tableau.
- **Base par taux sur le PDF d'un document sans ligne à 0 % et sans remise** (reste de RB7) : inchangé, pour ne changer aucun PDF à taux positif.
- **Note « Avoir pour facture <identifiant technique> »** créée par défaut sur un avoir et imprimée en « Notes » : inchangée (la référence lisible est ajoutée par la règle 5.2), au tableau.
- **Échec silencieux de l'embarquement** (`_embed_facturx` rend le PDF sans XML) : inchangé ; les tests de ce sujet l'attraperaient (XML extrait du PDF). Au tableau.
- **Adresse mémoire imprimée par le gabarit** (`backend/templates/pdf/base.html`, lignes 78, 87, 89, 99 et 103) : `cl.values` y trouve la méthode `dict.values` et imprime une représentation qui contient `at 0x...`, couleur CSS invalide, dans tous les PDF. Défaut existant, non corrigé ici : le corriger changerait tous les PDF et casserait la preuve « identique à aujourd'hui » (CA2). Au tableau (R-FX11).

## Contrats touchés
- **Base** : `invoices` gagne deux colonnes facultatives (motif, texte de la mention), migration `0032`. Valeurs du motif : `reverse_charge`, `franchise`, `intra_eu_goods`, `export_goods`, `exempt` (contrat entre l'écran et le serveur ; l'architecte peut les renommer avant T1, pas après).
- **API** : `InvoiceCreate`, `InvoiceUpdate` acceptent le motif et la référence ; `InvoiceOut` (liste et détail) les rend. `POST /invoices/{id}/validate` et `POST /invoices/{id}/send` : nouvelles réponses 422 (règle 2 de « Valider »). `POST /invoices/{id}/credit-note` recopie le motif.
- **PDF** des factures et avoirs à ligne à 0 % avec motif : ligne « TVA à 0 % : », bases par taux, taux 0 % dans la ventilation. PDF d'un avoir : ligne « Avoir sur la facture ... ».
- **Factur-X** : catégories `AE`, `E`, `K`, `G` ; BG-23 du taux 0 % avec motif ; BT-80 pour `K` ; BT-32 `FC` pour `E` sans numéro de TVA ; avoir 381 à montants positifs avec BT-25 et BT-26 (tous les avoirs).
- **Contrôles GitHub** : le job `backend` télécharge et lance Mustang-CLI (Java du runner) ; durée du job allongée (de l'ordre de 10 à 30 s par validation **[déduit, non mesuré]**).
- **Front** : type `Invoice` et charge utile de la facture (motif, référence) ; `LineEditor` n'affiche plus son avertissement sur l'écran de facture.

## Zones critiques concernées
Montants et TVA : `services/invoices.py` (validation, avoir). Facture électronique : `services/pdf.py`. Chaque commit qui en touche une contient un test, sauf dérogation motivée par CA3.2 comme aux sujets A à E (la preuve est le commit rouge, inchangé). Hors barrière mais à relire : la migration `0032`, et la requête qui lit la facture d'origine d'un avoir (filtre `organization_id`).

## Specs de référence concernées (clôture)
- `docs/Agent/06 - Facturation Électronique.md` : gabarit XML (catégories, BG-23 à 0 %, BT-120/121, BT-80, BT-32, avoir positif, BT-25/26), validateur, limites RB1 et RB2 retirées, case « Validation XML (outil officiel EN 16931) ».
- `docs/Agent/01 - Vision & Modules.md` : Factures (motif de TVA à 0 %, règles de validation, avoir).
- `docs/Agent/02 - Base de Données.md` : colonnes de `invoices`, migration `0032`.
- `docs/Agent/03 - Interface Utilisateur.md` : règles de saisie du motif et de la référence.
- `docs/Agent/19b - Inventaire fonctionnel Factures Suivi Contrats.md` : point 46 (avertissement remplacé par le motif) et récapitulatif.
- `docs/Agent/07 - Infrastructure & DevOps.md`, `CLAUDE.md` (Déploiement, Tests), `.claude/rules/testing.md`, fiche (sections 3, 6, 7) : validateur dans le job `backend`, migration `0032` non appliquée.
- `docs/Agent/00 - Contexte Implémenté.md` si elle décrit le Factur-X ou les avoirs ; `docs/usine/TABLEAU.md`.

## Décisions prises pour Emmanuel
- **D1. Un motif par document**, pour toutes ses lignes à 0 %, choisi une fois sous les lignes. Raison : la norme n'admet qu'une ventilation par catégorie d'exonération, et c'est le plus simple à saisir.
- **D2. Un seul motif « Autoliquidation »** pour la sous-traitance du bâtiment et les services à un professionnel de l'UE, avec la seule mention « Autoliquidation » que la loi impose ; pas d'article cité, qui serait faux pour l'un des deux cas.
- **D3. Code `VATEX-EU-AE`** pour l'autoliquidation, et non `VATEX-FR-AE` (son libellé vise un autre alinéa de l'article 283).
- **D4. Mention de franchise** au mot près de l'article 293 E du CGI : « TVA non applicable, article 293 B du CGI ».
- **D5. Franchise en catégorie `E`** avec `VATEX-FR-FRANCHISE` (choix de la DGFiP, non tranché par la norme).
- **D6. Franchise ou exonération sans numéro de TVA** : le SIREN de la structure est écrit comme identifiant fiscal (`FC`) pour que le Factur-X passe ; à faire confirmer par un expert-comptable ou une plateforme agréée avant 2027 (au tableau).
- **D7. Livraison intracommunautaire** : le pays de livraison est celui du client ; client en France refusé. Export : client en France refusé. Pas de liste des pays de l'UE (un client hors UE choisi en « livraison UE » n'est pas détecté).
- **D8. « Autre opération exonérée »** : l'utilisateur écrit la référence légale, obligatoire ; Kerpta n'invente pas d'article ni de code.
- **D9. Avoir : référence à la facture d'origine** dans le XML et sur le PDF, bien que le validateur retenu ne l'exige pas (obligation du CGI, art. 289).
- **D10. Validateur** : Mustang-CLI 2.27.0, profil EN 16931 officiel ; règles françaises de la facture électronique reportées au tableau.
- **D11. On valide le XML extrait du vrai PDF** ; la conformité PDF/A est mesurée, pas exigée.
- **D12. Franchise : mention possiblement imprimée deux fois** (pied automatique et ligne du motif), accepté plutôt qu'une règle de dédoublonnage.
- **D13. Jamais de motif deviné** : facture validée sans motif = PDF et XML d'aujourd'hui ; brouillon sans motif = idem jusqu'au choix.
- **D14. Avoirs toujours négatifs en base, à l'écran et sur le PDF** ; seul le XML les écrit en positif. Changer le signe en base toucherait listes, tableau de bord, sommes de contrats et l'écran : hors besoin.
- **D15. Motif figé à la validation**, comme le numéro et les copies du client et du vendeur : une facture validée se régénère à l'identique, même si la structure change de régime ou si les textes de loi changent (CIBS 2027).
- **D16. Preuve de « rien ne change » pour les taux positifs** : sortie du code d'avant capturée par les contrôles GitHub (T0), figée dans le commit de tests, comparée octet pour octet jusqu'à la fin (CA2).
- **D17. RB8 hors périmètre** (voir Q1) ; BT-23, devis 310, numéro de TVA absent pour `S` : au tableau, car non exigés par le validateur retenu sur les factures testées.

## Questions

### Bloquantes
Aucune.

### Non bloquantes (réponse par défaut appliquée)
1. **Valider un avoir depuis l'écran.** Aujourd'hui, un avoir créé depuis une facture ne peut probablement pas être enregistré ni validé depuis l'écran (ses lignes négatives sont refusées par le serveur, relevé RB8, non essayé à l'écran). Exemple : vous créez l'avoir de la facture FA-2026-0003, vous cliquez « Valider » : refus. Ce sujet rend le Factur-X des avoirs conforme, mais ne corrige pas ce blocage. **Réponse par défaut** : le corriger dans le sujet suivant, en priorité.
2. **Motif sur les devis.** Exemple : un devis de sous-traitance à 0 % n'imprimera pas « Autoliquidation ». Ce n'est pas une mention obligatoire d'un devis à notre connaissance. **Réponse par défaut** : non ; la mention n'apparaît que sur la facture.
3. **Motif proposé d'office.** Exemple : KERLAM facture toujours la même entreprise générale en autoliquidation ; faut-il que Kerpta propose « Autoliquidation » automatiquement pour ce client ? **Réponse par défaut** : non pour l'instant ; le motif se choisit sur chaque facture, une fois. À demander plus tard si c'est pénible.

## Relevés hors périmètre (pour le tableau)
- **R-FX1. Règles françaises BR-FR (FNFE XP Z12-012)** non contrôlées : cadre de facturation BT-23 (BR-FR-08 fatal), code VATEX obligatoire pour `E` en plus du texte (G1.41), et le reste du schematron FNFE (`BR-FR-Flux2-Schematron-CII`, S3). À faire avant l'émission obligatoire (PME, 2027).
- **R-FX2. Devis, BPU, attachements en type 310**, absent des listes EN 16931 et Factur-X : XML non conforme par construction.
- **R-FX3. Factures `S` d'une structure sans numéro de TVA** : BR-S-02 non respectée.
- **R-FX4. Identifiant `FC` = SIREN pour une franchise sans numéro de TVA** (D6) : à confirmer.
- **R-FX5. Opérations hors champ (`O`)**, par exemple services à un client hors UE : aucun motif.
- **R-FX6. Structure en franchise avec une ligne à taux positif** : acceptée, catégorie `S` ; la loi interdit à une structure en franchise de faire apparaître la TVA (CGI 293 E).
- **R-FX7. Note par défaut d'un avoir** « Avoir pour facture <identifiant technique> » imprimée en Notes.
- **R-FX8. Échec silencieux de l'embarquement du Factur-X** (`_embed_facturx`, `check_xsd=False`) : PDF rendu sans XML, avertissement au journal seulement.
- **R-FX9. Conformité PDF/A-3** du PDF produit : non conforme d'après veraPDF sur R1 (6.1.3 `ID` absent du trailer, 6.2.4.3 OutputIntent), bien que Mustang rende un verdict global valide (CA1.3).
- **R-FX11. Adresse mémoire `at 0x...` imprimée par `backend/templates/pdf/base.html`** (`cl.values` lu comme la méthode `dict.values`), couleur CSS invalide dans tous les PDF ; partie variable d'une exécution à l'autre des HTML de référence de CA2.3.
- **R-FX10. Textes des mentions après la recodification CIBS** (1er janvier 2027 ; renvois au CGI admis jusqu'au 30 juin 2028) : textes à revoir avant mi-2028 ; les factures validées gardent leur texte figé.

## Journal
- 2026-12-15 : création (usine-analyste, mode 1), d'après la demande d'Emmanuel du 2026-12-15 transmise par l'orchestrateur, ses consignes, `sources.md` du même jour et le code de `beta` à `ddad12d`. Statut « prête » (aucune question bloquante, avancée sans validation préalable à la demande d'Emmanuel). Retiré ou resserré par rapport à la demande : « livraison ou prestation intracommunautaire » scindé (la prestation rejoint l'autoliquidation, D2) ; motif choisi par document et non par ligne (D1) ; franchise non choisissable (déduite de la structure) ; avoirs inchangés en base (D14) ; règles BR-FR, devis, RB8 hors périmètre (D10, D17).
- 2026-12-15 : correction (usine-analyste, mode 2), d'après les écarts E1 à E3 du plan de l'architecte transmis par l'orchestrateur ; décidé par l'analyste au plus prudent. E1 : CA6.3 n'exige plus l'invariance de la vue Factur-X des avoirs de `test_global_discount_pdf.py` (elle figeait RB2) ; réécrite dans T1 pour attendre des montants positifs, base et HTML contrôlés comme avant ; ajoutée au contenu de T1 (CA3.1). E2 : CA9.2b, adaptation de `test_migration_0031_populated.py` (sujet clos) dans la tâche de la migration, écart admis. E3 : message « La référence de l'exonération ne peut pas dépasser 300 caractères. », qui bloque « Enregistrer » et « Valider » (règle 5 de « Choisir le motif », CA8.1).
- 2026-12-15 : correction (usine-analyste, mode 2), d'après la relecture de T0 (usine-relecteur, constats vérifiés dans le code) transmise par l'orchestrateur ; décidé par l'analyste. CA7.1 : `invoices.pdf_url` et `invoices.updated_at` exclues de la comparaison avant/après (mises à jour par le stockage du PDF, comportement existant). CA2.3 inchangé (la neutralisation reste celle que le plan nomme) ; adresse mémoire `at 0x...` du gabarit ajoutée au hors périmètre et en R-FX11. Java du runner : 25, non 17. CA1.3 : constat PDF/A de R1 noté (Mustang valide, veraPDF 6.1.3 et 6.2.4.3), R-FX9 précisé.
- 2026-12-15 : correction (usine-analyste, mode 2), alignement demandé par l'orchestrateur sur la section « Verdict » du plan. CA1.2 : « valide » = code de sortie 0, dernier `<summary` à `status="valid"` (absent = non valide), aucun `<error`, `<fatal` ni `<exception` (`<errorMessage>` exclu) ; identifiants de règles extraits de ces seuls éléments. Critère durci, dont dépendent CA2.1, CA2.4, CA4.3 et CA6.
- 2026-12-15 : correction (usine-analyste, mode 2), d'après l'écart relevé par le développeur de T1 (`8519849`) et la décision de l'orchestrateur (écart admis E4). CA6.3 : factures à ligne à 0 % de la remise globale (B1, B8, B15) créées avec le motif `exempt` et une référence, structure dotée d'un SIREN, dans un commit complémentaire de T1 qui devient le SHA rouge de référence (CA3.1). Constat de l'analyste : avec un motif, le bloc des totaux du PDF de B1 et B8 (facture et avoir) gagne la ligne « TVA 0 % sur <base> » (règle 3 de « PDF ») ; attendu ajouté, `B1-facture` et `B8-facture` rouges sur T1 ; vue Factur-X de B1 et B8 inchangée (BG-23 non comparée, catégorie des BG-20 lue sur les lignes). Décompte : 11 avoirs rouges (et non 12, `sans_remise[B9-avoir]` à 0.00), 13 cas rouges en tout dans `test_global_discount_pdf.py`. Montant « 0,00 € » de la ligne à 0 % d'un avoir, jamais « -0,00 € » : décidé par l'analyste.
- 2026-12-15 : correction (usine-analyste, mode 2), d'après le constat du développeur de T2 (lu dans le code, HEAD `9adc961`) et la décision de l'orchestrateur (option A). CA9.2b : E2 étendu à `test_migration_0031.py` ; `test_montee_descente_remontee` et `test_descente_refusee_si_un_numero_est_partage` descendent d'abord la base à `0031` ; aucune assertion retirée ni affaiblie, `env.py` inchangé. Deux fichiers de test du sujet clos `numerotation-par-societe` adaptés, à signaler à Emmanuel.
- 2026-12-15 : clôture (usine-analyste, mode 3), sur `eb72e94` (base `0b39ae8`), d'après le code relu et les exécutions transmises par l'orchestrateur ; `git diff` non lu (pas d'accès au shell). Statut « livrée (non déployée) » ; tous les critères cochés avec leur preuve (section « Livraison ») ; écarts : client sans pays traité comme français, option vide « Non choisi », aide masquée par le message d'erreur, avoir brouillon en 381 ; paragraphe pour Emmanuel sur la régénération d'une facture validée ancienne. Specs de référence mises à jour : 00, 01, 02, 03, 06, 07, 19b, fiche, `testing.md`, tableau (y compris `0031` appliquée au serveur le 2026-12-15, information du propriétaire).
