# Factur-X EN 16931 : TVA a taux zero, exonerations, avoirs, validateur - sources

Recherche documentaire du 2026-12-15. Aucun code modifie.

Convention de lecture :
- **[lu]** : texte lu par moi sur la source citee (fichier telecharge ou page lue), citation exacte ou quasi exacte.
- **[deduit]** : deduction de ma part a partir de sources lues, a confirmer.
- **[tiers]** : affirmation d'une source non officielle, non verifiee sur le texte officiel.

Sources principales (telechargees et lues) :
- S1 : schematron CEN EN 16931 CII, release `validation-1.3.17` (2026-10-12) de ConnectingEurope/eInvoicing-EN16931 :
  - https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/validation-1.3.17/cii/schematron/abstract/EN16931-CII-model.sch (textes des regles)
  - https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/validation-1.3.17/cii/schematron/CII/EN16931-CII-model.sch (tests XPath CII)
  - https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/validation-1.3.17/cii/schematron/codelist/EN16931-CII-codes.sch (listes de codes)
- S2 : DGFiP, specifications externes B2B v3.2 du 30/04/2026 (derniere version, page modifiee le 11/12/2026) : https://www.impots.gouv.fr/specifications-externes-b2b, zip `specifications-externes-v3.2.zip`, fichiers `20260430_Annexe 7 - Règles de gestion - V1.9.xlsx` et `20260430_Annexe 1 - Format sémantique FE e-invoicing - Flux 1 - v1.2.xlsx`.
- S3 : FNFE-MPE, artefacts de validation XP Z12-012 / Factur-X, depot https://github.com/fnfempe/France_RFE, tag `v1.4.0.04` (2026-09-04) :
  - `FNFE_RFE_INVOICE/Factur-X/EN16931/schematron/BR-FR-Flux2-Schematron-CII.sch` (regles BR-FR)
  - `FNFE_RFE_INVOICE/Factur-X/EN16931/schematron/FACTUR-X_EN16931.sch` (entete : « Factur-X 1.09.2, Release date 2026-08-04, Effective date 2026-09-01 ») et `FACTUR-X_EN16931_codedb.xml`
- S4 : liste VATEX (CEF) vue sur le miroir Peppol https://docs.peppol.eu/poacc/billing/3.0/codelist/vatex/ (release mai 2026) ; registre officiel CEF : https://ec.europa.eu/digital-building-blocks/sites/display/DIGITAL/Registry+of+supporting+artefacts+to+implement+EN16931 (non ouvert, Legifrance et le registre CEF n'ont pas ete lus directement).
- S5 : CGI et CGI annexe II, editions consolidees codes.droit.org (copie de Legifrance) : CGI edition 2026-11-21 https://codes.droit.org/PDF/Code%20g%C3%A9n%C3%A9ral%20des%20imp%C3%B4ts.pdf ; annexe II edition 2026-12-09 https://codes.droit.org/PDF/Code%20g%C3%A9n%C3%A9ral%20des%20imp%C3%B4ts%2C%20annexe%20II.pdf (Legifrance a renvoye 403 et l'API PISTE 429).
- S6 : BOFiP BOI-TVA-DECLA-30-20-20-10 (mentions generales) https://bofip.impots.gouv.fr/bofip/140-PGP.html ; BOI-TVA-DECLA-30-20-20-30 (mentions specifiques) https://bofip.impots.gouv.fr/bofip/1531-PGP.html/identifiant=BOI-TVA-DECLA-30-20-20-30-20250108.
- S7 : BOFiP recodification CIBS : BOI-RES-TVA-000253 https://bofip.impots.gouv.fr/bofip/14901-PGP.html et actualite ACTU-2026-00126 du 07/10/2026 https://bofip.impots.gouv.fr/bofip/15140-PGP.html/ACTU-2026-00126.
- S8 : Mustang (ZUGFeRD/mustangproject), tag `core-2.27.0` (2026-12-10), sources `Mustang-CLI/.../Main.java` et `validator/.../XMLValidator.java` ; Maven Central https://repo1.maven.org/maven2/org/mustangproject/Mustang-CLI/2.27.0/.

---

## A. Norme EN 16931 (syntaxe CII)

### A.1 Categories UNTDID 5305 et regles par categorie

Codes acceptes par la syntaxe CII (BR-CL-17 pour BG-20/21, BR-CL-18 pour BG-23 et lignes) : `AE L M E S Z G O K B` **[lu S1, EN16931-CII-codes.sch]**.
En France, seuls `S, E, AE, K, G, O, Z` sont acceptes ; `L` et `M` « ne sont pas pertinents en France » **[lu S2 Annexe 7, regle G2.31 ; lu S3, BR-FR-15, fatal]**.

Regles communes aux categories a taux zero (meme schema pour AE, E, Z, G, K) **[lu S1]** :
- `BR-x-01` : une ligne / BG-20 / BG-21 de la categorie impose dans BG-23 « exactly one » ventilation de cette categorie (pour S : « at least one », une par taux, BR-S-08).
- `BR-x-05` / `-06` / `-07` : taux de ligne BT-152 / BG-20 BT-96 / BG-21 BT-103 « shall be 0 (zero) ».
- `BR-x-08` : base BT-116 = somme des BT-131 - BG-20 + BG-21 de la categorie.
- `BR-x-09` : montant de TVA BT-117 = 0.

| Cat. | Sens | Taux | Motif BT-120 / code BT-121 | Identifiants exiges | Autres | Source |
|---|---|---|---|---|---|---|
| S | Standard | > 0 (BR-S-05/06/07) | **interdit** (BR-S-10) | BT-31 ou BT-32 ou BT-63 (BR-S-02) | une BG-23 par taux, BT-117 = BT-116 x taux (BR-S-08, BR-S-09) | [lu S1] |
| Z | Taux zero | 0 (BR-Z-05) | **interdit** (BR-Z-10) | BT-31 ou BT-32 ou BT-63 (BR-Z-02) | une seule BG-23 Z | [lu S1] |
| E | Exonere | 0 (BR-E-05) | code **ou** texte obligatoire (BR-E-10) | BT-31 ou BT-32 ou BT-63 (BR-E-02) | une seule BG-23 E | [lu S1] |
| AE | Autoliquidation | 0 (BR-AE-05) | code « meaning Reverse charge » ou texte « Reverse charge » (BR-AE-10) | vendeur BT-31/32/63 **et** acheteur BT-48 ou BT-47 (BR-AE-02) | une seule BG-23 AE | [lu S1] |
| K | Livraison intracom. | 0 (BR-IC-05) | code ou texte « Intra-community supply » (BR-IC-10) | vendeur BT-31 ou BT-63 **et** acheteur BT-48 (BR-IC-02) | BT-72 ou BG-14 non vide (BR-IC-11) ; pays de livraison BT-80 non vide (BR-IC-12) | [lu S1] |
| G | Export hors UE | 0 (BR-G-05) | code ou texte « Export outside the EU » (BR-G-10) | vendeur BT-31 ou BT-63 (BR-G-02) | une seule BG-23 G | [lu S1] |
| O | Hors champ | **absent** (BR-O-05/06/07 « shall not contain » de taux) | code ou texte « Not subject to VAT » (BR-O-10) | **interdits** : BT-31, BT-63, BT-48 (BR-O-02/03/04) | aucune autre BG-23 (BR-O-11), aucune ligne/BG-20/BG-21 d'une autre categorie (BR-O-12/13/14) | [lu S1] |

Precisions CII **[lu S1, EN16931-CII-model.sch]** :
- BT-31 = `SellerTradeParty/SpecifiedTaxRegistration/ID[@schemeID='VA']`, BT-32 = meme chemin avec `schemeID='FC'` (BR-S-02, BR-E-02, BR-Z-02 acceptent `('VA','FC')` ; BR-IC-02 et BR-G-02 n'acceptent que `VA`).
- BR-AE-02 accepte pour l'acheteur `SpecifiedTaxRegistration/ID[@schemeID='VA']` **ou** `SpecifiedLegalOrganization/ID` (BT-47).
- BR-E-10 / BR-AE-10 testent seulement la presence de `ram:ExemptionReason` ou `ram:ExemptionReasonCode` (la valeur n'est pas controlee par ce test).
- BR-IC-11 : `ApplicableHeaderTradeDelivery/ActualDeliverySupplyChainEvent/OccurrenceDateTime/DateTimeString` ou `BillingSpecifiedPeriod/StartDateTime|EndDateTime`.
- BR-IC-12 : `ApplicableHeaderTradeDelivery/ShipToTradeParty/PostalTradeAddress/CountryID`.
- BR-CO-18 : « An Invoice shall at least have one VAT breakdown group (BG-23) ».
- BR-48 : chaque BG-23 a un taux BT-119 « except if the Invoice is not subject to VAT ».

Regles francaises supplementaires **[lu S2 Annexe 7]** :
- G1.41 (flux 1, EN 16931) : une BG-23 `E` « doit comprendre un code de motif d'exoneration de la TVA (BT-121) **et** un motif d'exoneration de la TVA (BT-120) », sauf facture rectificative ou facture de moins de 150 EUR. Plus strict que BR-E-10 (code ou texte).
- G1.47 : si BG-23 contient `E`, l'identifiant TVA du vendeur BT-31 est obligatoire ; « Les entreprises en franchise en base ne disposant pas systematiquement d'un numero de TVA pourront utiliser un code "Z" en BT-118. »
- G2.32 : rejet des donnees F1 si la facture ne comporte que des `O` et/ou que des `E` avec un code VATEX-FR-CGI261* (operations exonerees hors e-invoicing) **[lu, texte tronque a la lecture, portee exacte a relire]**.
- G6.21 : `VATEX-FR-CNWVAT` impose un type avoir (261, 381, 396).
- BR-FR-16 **[lu S3]** : taux autorises `0, 0.00, 2.1, 2.10, 5.5, 5.50, 10, 10.00, 20, 20.00`, etc. ; `20.00` tel que produit par Kerpta est accepte.

### A.2 BR-S-05 et la categorie S a 0 %

Texte **[lu S1]** : « [BR-S-05]-In an Invoice line (BG-25) where the Invoiced item VAT category code (BT-151) is "Standard rated" the Invoiced item VAT rate (BT-152) shall be greater than zero. » Test CII : `ram:RateApplicablePercent > 0`. Meme regle pour BG-20 (BR-S-06) et BG-21 (BR-S-07).
Consequence **[deduit]** : toute ligne `S` a 0 % est une erreur fatale du schematron CEN ; aucune categorie `S` a 0 % n'est conforme. Une ligne a 0 % doit porter Z, E, AE, K, G ou O selon le motif, avec la BG-23 correspondante (BR-x-01), sinon BR-CO-18 tombe aussi si toutes les lignes sont a 0 % et qu'aucune BG-23 n'est produite.

### A.3 Codes VATEX (BT-121)

Liste acceptee par la syntaxe CII v1.3.17 **[lu S1, EN16931-CII-codes.sch, regle sur `ram:ExemptionReasonCode`]** : contient notamment `VATEX-EU-AE`, `VATEX-EU-IC`, `VATEX-EU-G`, `VATEX-EU-O`, `VATEX-EU-79-C`, `VATEX-EU-132`, `VATEX-EU-132-1A` a `-1Q`, `VATEX-EU-143*`, `VATEX-EU-148*`, `VATEX-EU-151*`, `VATEX-EU-D/F/I/J`, `VATEX-FR-AE`, `VATEX-FR-FRANCHISE`, `VATEX-FR-CNWVAT`, `VATEX-FR-298SEXDECIESA`, `VATEX-FR-CGI261-1` a `-8` (sans -6), `VATEX-FR-CGI261A`, `261B`, `261C-1..3`, `261D-1..4` et `261D-1BIS`, `261E-1..2`, `VATEX-FR-CGI275`, `VATEX-FR-CGI277A`, `VATEX-FR-CGI295`.

Libelles **[lu S4, miroir Peppol de la liste CEF]** :
- `VATEX-EU-AE` : « Reverse charge » - « Supports EN 16931-1 rule BR-AE-10 - Only use with VAT category code AE »
- `VATEX-EU-IC` : « Intra-Community supply » - « Only use with VAT category code K »
- `VATEX-EU-G` : « Export outside the EU » - « Only use with VAT category code G »
- `VATEX-EU-O` : « Not subject to VAT » - « Only use with VAT category code O »
- `VATEX-EU-79-C` : « Exempt based on article 79, point c of Council Directive 2006/112/EC » (debours)
- `VATEX-EU-132` : « Exempt based on article 132 of Council Directive 2006/112/EC »
- `VATEX-FR-FRANCHISE` : « France domestic VAT franchise in base » - « For domestic invoicing in France »
- `VATEX-FR-CNWVAT` : « France domestic Credit Notes without VAT, due to supplier forfeit of VAT for discount » - « For domestic Credit Notes only in France »
- `VATEX-FR-AE` : « Exempt based on 2 of article 283 of the Code General des Impots (CGI ; General tax code) »
- `VATEX-FR-CGI261-n` : « Exempt based on n of article 261 of the Code General des Impots »
La liste ne precise pas la categorie a utiliser avec `VATEX-FR-FRANCHISE` **[lu S4]**.

Franchise en base (art. 293 B CGI), categorie recommandee :
- Norme CEN : aucune regle ne vise la franchise **[lu S1, aucune occurrence]**.
- DGFiP : G1.47 suppose la franchise en `E` (avec BT-31) et autorise `Z` pour les franchises sans numero de TVA **[lu S2]**. Attention **[deduit]** : en `Z`, BR-Z-10 interdit BT-120/BT-121, donc ni code ni texte de franchise dans la BG-23 ; et BR-Z-02 exige quand meme BT-31 ou BT-32 (`FC`).
- XP Z12-012 : une regle « BR-FR-CO-16 » liant `VATEX-FR-FRANCHISE` a la seule categorie `E` est citee par un editeur tiers (https://github.com/Geekles007/facturx/releases/tag/v1.7.0) qui precise qu'aucun schematron ne la porte **[tiers]**. Confirme : BR-FR-CO-16 est absente du schematron FNFE v1.4.0.04 **[lu S3]**. Texte AFNOR XP Z12-012 non lu (payant / sur compte AFNOR).
- Recommandation **[deduit]** : `E` + `VATEX-FR-FRANCHISE` + BT-120 « TVA non applicable, art. 293 B du CGI », vendeur avec BT-31 si l'entreprise a un numero de TVA, sinon BT-32 `schemeID="FC"` (valeur a confirmer : quel identifiant fiscal mettre). `O` est a exclure : la franchise est une dispense de paiement d'une operation dans le champ (CGI 293 B I, « franchise qui les dispense du paiement de la taxe ») et non une operation hors champ **[lu S5]**.

### A.4 Avoir

- BT-3 : `381` (avoir) fait partie des types autorises en France : 380, 389, 393, 501, 386, 500, 384, 471, 472, 473, 261, 262, 381, 396, 502, 503 ; « Les autres types de factures definis dans la norme (UNTDID 1001) ne doivent pas etre utilises » **[lu S2 G1.01 ; lu S3 BR-FR-04, fatal]**.
- Signe : dans un avoir 381, le credit est porte par le type de document, les montants restent positifs ; le credit par signe passe par une facture 380 a montants negatifs. Peppol BIS 3.0 § 5.6.1 : « The function of crediting or debiting is controlled merely by the business document type » ; § 5.6.2 (facture negative) : « Price amount must always be positive » **[lu, https://docs.peppol.eu/poacc/billing/3.0/bis/ ; c'est Peppol, pas le texte EN 16931-1 lui-meme, payant, non lu]**.
- Regles EN 16931 sur les signes **[lu S1]** : BR-27 « The Item net price (BT-146) shall NOT be negative » ; aucune regle n'interdit une quantite ou un total negatif. Une 381 a quantites negatives passe donc le schematron mais vaut semantiquement un debit (double negation) **[deduit]**. BR-FR-DEC-03 (prix net strictement positif) **[lu S3]**.
- Reference a la facture initiale :
  - EN 16931 : BG-3 facultatif ; BR-55 « Each Preceding Invoice reference (BG-3) shall contain a Preceding Invoice reference (BT-25) » **[lu S1]**.
  - France, fatal : BR-FR-CO-05 « Si le type de facture (BT-3) est un avoir (261, 381, 396, 502, 503), alors : soit au moins une reference a une facture anterieure (BT-25) avec sa date (BT-26) doit etre presente au niveau entete, soit chaque ligne [...] doit contenir une reference [...] » **[lu S3]**. Meme exigence DGFiP G1.31 (« un avoir comporte obligatoirement les numeros de facture anterieure (BT-25) » ; date BT-26 obligatoire en trajectoire cible) et G1.32 **[lu S2]**. Chemin CII : `ApplicableHeaderTradeSettlement/InvoiceReferencedDocument/IssuerAssignedID` + `FormattedIssueDateTime/qdt:DateTimeString format="102"` **[lu S2 Annexe 1 ; exemple FNFE UC4b lu S3]**.
  - Fondement legal : CGI art. 289, I-5 : « Tout document ou message qui modifie la facture initiale [...] et qui fait reference a la facture initiale de facon specifique et non equivoque est assimile a une facture. Il doit comporter l'ensemble des mentions prevues au II. » **[lu S5]**. (Ce n'est pas l'art. 242 nonies A, qui ne traite pas des avoirs **[lu S5]**.)

### A.5 Profil Factur-X EN 16931

- BT-24 : `urn:cen.eu:en16931:2017` pour le profil EN 16931 (BASIC = `urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic`, EXTENDED = `...#conformant#urn:factur-x.eu:1p0:extended`) **[lu, commentaire du code akretion/factur-x `src/facturx/facturx.py` l. 1358-1363 ; exemple FNFE UC4b lu S3]**.
- Version courante : Factur-X **1.09.2** (publiee 2026-08-04, effective 2026-09-01) **[lu S3, entete FACTUR-X_EN16931.sch]**. La specification PDF Factur-X n'a pas ete lue ; pas d'autre contrainte propre trouvee sur les points TVA/avoir.
- Types BT-3 admis par le schematron Factur-X EN16931 (regle FX-SCH-A-000555, liste cl id=2) : contient 325 (proforma), 380, 381, 384... mais **pas 310** **[lu S3 codedb]**. Meme constat pour la liste CEN BR-CL-01 **[lu S1]**.
- BT-23 (cadre de facturation, `BusinessProcessSpecifiedDocumentContextParameter/ID`, ex. `S1`, `B1`, `M1`) : obligatoire en France, BR-FR-08 fatal **[lu S3]**.

---

## B. Droit francais

Texte de reference : CGI annexe II, art. 242 nonies A, version issue du decret n° 2024-1195 du 21 decembre 2024 **[lu S5]**. Attention : la numerotation n'est pas celle citee dans la demande (l'exoneration est au **12°**, l'autoliquidation au **13°**).

Extraits **[lu S5]** :
- I-3° : « Les numeros d'identification a la taxe sur la valeur ajoutee du vendeur et de l'acquereur pour les livraisons designees au I de l'article 262 ter »
- I-4° : « Le numero d'identification a la taxe sur la valeur ajoutee du prestataire ainsi que celui fourni par le preneur pour les prestations pour lesquelles le preneur est redevable de la taxe »
- I-8° : pour chaque bien ou service, « le taux de taxe sur la valeur ajoutee legalement applicable ou, le cas echeant, le benefice d'une exoneration »
- I-11° : « Le montant de la taxe a payer et, par taux d'imposition, le total hors taxe et la taxe correspondante mentionnes distinctement »
- I-12° : « En cas d'exoneration, la reference a la disposition pertinente du code general des impots ou a la disposition correspondante de la directive 2006/112/ CE [...] ou a toute autre mention indiquant que l'operation beneficie d'une mesure d'exoneration »
- I-13° : « Lorsque l'acquereur ou le preneur est redevable de la taxe, la mention : " Autoliquidation " »
- II : les factures <= 150 EUR HT et celles des assujettis en franchise (293 B, 293 B ter) « peuvent ne pas comporter les mentions enoncees aux 2° et 12° », sauf notamment pour les livraisons exonerees au titre du I de l'article 262 ter.

BOFiP BOI-TVA-DECLA-30-20-20-10 (version du 18/10/2013, toujours en vigueur) **[lu S6]** : § 320 « Ce montant, ainsi que la taxe correspondante, doivent apparaitre pour chaque taux d'imposition different » ; § 490 mention des dispositions du CGI ou de la directive justifiant l'exoneration ; § 500 a defaut, indication « de maniere non equivoque » de la nature de l'operation exoneree ; § 520 mention « Autoliquidation » ; § 540 pour les livraisons intracommunautaires, « seule la mention de la disposition qui fonde la mesure d'exoneration » (pas « Autoliquidation ») ; § 450 franchise : « TVA non applicable, art. 293 B du CGI ».

Par motif :

1. **Autoliquidation sous-traitance BTP** : CGI art. 283, 2 nonies : « Pour les travaux de construction, y compris ceux de reparation, de nettoyage, d'entretien, de transformation et de demolition effectues en relation avec un bien immobilier par une entreprise sous-traitante [...] pour le compte d'un preneur assujetti, la taxe est acquittee par le preneur. » **[lu S5]**. Facture : pas de TVA, mention « Autoliquidation » (242 nonies A I-13°), numeros de TVA du prestataire et du preneur (I-4°) **[lu S5]**. Factur-X **[deduit]** : `AE`, taux 0, BT-121 `VATEX-EU-AE` (ou `VATEX-FR-AE`, « article 283-2 CGI », a trancher), BT-120 « Autoliquidation », BT-31 vendeur et BT-48 acheteur.
2. **Franchise en base** : CGI art. 293 E, II : « la facture [...] doit comporter la mention correspondant a la base legale de la franchise : " TVA non applicable, article 293 B du CGI " ou " TVA non applicable, article 293 B bis du CGI " ou une reference a l'article 284 de la directive 2006/112/ CE » ; ces assujettis « ne peuvent faire apparaitre la taxe sur leurs factures » **[lu S5]**. Factur-X : voir A.3.
3. **Livraison intracommunautaire de biens** : CGI art. 262 ter, I-1° (exoneration si l'acquereur est identifie a la TVA dans un autre Etat membre et a communique son numero ; exclue pour les assujettis en franchise 293 B) **[lu S5]**. Facture : reference a la disposition (I-12°, BOFiP § 540) et numeros de TVA vendeur et acquereur (I-3°) ; pas de dispense a 150 EUR (II b) **[lu S5, S6]**. Libelle usuel « Exoneration de TVA, article 262 ter I du CGI » **[deduit : formule usuelle conforme au 12°, pas un texte impose]**. Factur-X : `K`, `VATEX-EU-IC`, BT-72 ou BG-14, BT-80 (BR-IC-11/12).
4. **Prestation de services intracommunautaire B2B** : lieu chez le preneur assujetti (CGI art. 259, 1° a contrario) **[lu S5]** ; le preneur autoliquide dans son Etat (directive art. 196) **[deduit, non lu]**. Facture : « Autoliquidation » (I-13°, BOFiP § 520) et numeros de TVA des deux parties (I-4°) **[lu S5, S6]**. Factur-X **[deduit]** : `AE` + `VATEX-EU-AE`. `O` est incompatible car BR-O-02 interdit les numeros de TVA que le I-4° impose.
5. **Export hors UE** : CGI art. 262, I-1° et 2° (livraisons de biens expedies hors de l'UE) **[lu S5]**. Facture : reference a la disposition (I-12°). Libelle usuel « Exoneration de TVA, article 262 I du CGI » **[deduit]**. Factur-X : `G`, `VATEX-EU-G`, BT-31 vendeur (BR-G-02).
6. **Operation exoneree generique** (art. 261 et suivants) : reference a la disposition du CGI ou de la directive (I-12°) **[lu S5]**. Factur-X : `E` + code VATEX le plus precis (`VATEX-FR-CGI261-n`, `VATEX-EU-132-1x`...) + BT-120 avec l'article (G1.41 FR : code **et** texte) **[lu S2]**.

**Recodification CIBS (point de vigilance)** : la TVA entre dans le code des impositions sur les biens et services au **1er janvier 2027** (report du 1er septembre 2026 par l'ordonnance n° 2026-671 du 27 juillet 2026) ; les renvois au CGI dans les mentions restent possibles jusqu'au **30 juin 2028** (au lieu du 31 decembre 2027) **[lu S7, ACTU-2026-00126]**. Le rescrit BOI-RES-TVA-000253 indique qu'il n'y a « aucune incidence, sur le fond de ces regles, ni sur leur forme » pour la facturation **[lu S7]**. Les nouveaux numeros CIBS (ex. L. 223-3 pour la franchise, cite par des sites tiers) n'ont pas ete verifies **[tiers]**. Les textes de mention devraient etre parametrables.

---

## C. Validateurs utilisables dans GitHub Actions

| Outil | Constat | Statut |
|---|---|---|
| KoSIT validator v1.6.3 (2026-08-20, jar standalone 10,6 Mo) + configuration XRechnung (release v2026-08-31) | Les scenarios de la configuration XRechnung s'appliquent sur la `CustomizationID` XRechnung (`<match>exists(...CustomizationID[ . = '@xrechnung.spec.id@'])`) : un CII EN 16931 pur (`urn:cen.eu:en16931:2017`) ne correspond a aucun scenario. KoSIT ne publie pas de configuration EN 16931 generique ; il existe une configuration tierce `LandrixSoftware/validator-configuration-zugferd` (Apache-2.0, release 2026-12-14) | [lu : `gh api` releases et `scenarios.xml` ; configuration tierce non testee] |
| **Mustang-CLI 2.27.0** (Maven Central, 2026-12-10) | Valide PDF ou XML. Profil EN 16931 : XSD Factur-X (dossier `ZF_260`), schematron Factur-X `FACTUR-X_EN16931.xslt`, puis schematron CEN `EN16931-CII-validation.xslt` identique octet pour octet a la release CEN 1.3.17 (meme SHA-1) ; PDF/A par veraPDF ; schematron BR-FR (XP Z12-014 V1.4.04) **seulement** pour le profil EXTENDED-CTC-FR avec vendeur et acheteur FR. Rapport XML sur la sortie standard ; `System.exit(-1)` (code 255) si non valide | [lu S8 : Main.java l. 520-552, XMLValidator.java l. 234-445, PDFValidator imports veraPDF] |
| Schematron CEN (cii/xslt, 1.3.17, 730 Ko) via Saxon-HE (jar 12.7 : 5,8 Mo ; release 13.1) ou `saxonche` 13.1.1 (wheel cp312 manylinux x86_64 39 Mo) | Faisable mais il faut ecrire l'appel et lire le SVRL soi-meme ; la XSD Factur-X et le PDF/A ne sont pas couverts | [lu : tailles Maven/PyPI ; faisabilite deduite] |
| `factur-x` (akretion) | 7.10 (2026-11-19) : `xml_check_xsd()` en local ; `xml_check_schematron()` passe par un **serveur Saxon HTTP** (saxonche abandonne, bug #77 « GraalVM isolate ») ; Kerpta est fige en `factur-x==3.9` | [lu : README.rst, PyPI, issue #77, backend/requirements.txt l. 42] |

Java sur `ubuntu-24.04` (GitHub) : 8, 11, **17 (defaut)**, 21, 25 preinstalles **[lu : actions/runner-images, Ubuntu2404-Readme.md]**. Mustang est compile pour Java 11 (`Build-Jdk-Spec: 11`, `maven.compiler.release` 11) **[lu, MANIFEST et pom]**.

**Recommandation : Mustang-CLI 2.27.0** (un seul jar, rien a installer, couvre XSD + schematron Factur-X + schematron CEN officiel + PDF/A ; outil de reference de la communaute ZUGFeRD/Factur-X). Pour les regles BR-FR sur un PDF de profil EN 16931, ajouter si besoin une deuxieme etape avec l'XSLT FNFE `BR-FR-Flux2-Schematron-CII.xslt` (S3) via Saxon-HE.

Commandes (a placer dans le job `backend`, apres generation d'un PDF ou XML d'exemple par un test) :
```
curl -fsSL -o /tmp/Mustang-CLI.jar https://repo1.maven.org/maven2/org/mustangproject/Mustang-CLI/2.27.0/Mustang-CLI-2.27.0.jar
echo "c2c880c6dc509062366e8e461684dd8a6b24a14b  /tmp/Mustang-CLI.jar" | sha1sum -c -
echo "b1e6b4acc5ff0ea9458d3c57f21291f2614560a10e9ac9bb47df826b5b7641b0  /tmp/Mustang-CLI.jar" | sha256sum -c -
java -jar /tmp/Mustang-CLI.jar --action validate --no-notices --source facture.pdf > rapport.xml
```
- SHA-1 : publie par Maven Central (`.jar.sha1`) et verifie par moi ; SHA-256 : **calcule par moi** sur le jar telecharge (Maven Central ne publie pas de `.sha256` pour cet artefact, signature `.asc` disponible) **[lu/calcule]**.
- Options disponibles : `--no-notices`, `--fail-on-warnings`, `--log-as-pdf`, `--disable-file-logging` ; toujours passer `--source` sinon la CLI demande le fichier en interactif **[lu S8, Main.java]**.
- Lecture du resultat : code de sortie non nul = invalide ; detail dans `rapport.xml` (elements de resultat avec severite et identifiant de regle) **[lu S8 pour le code de sortie ; format du rapport non examine en detail]**.
- Temps : telechargement 59 Mo en 5,4 s depuis ce poste **[mesure]** ; sur un runner GitHub, quelques secondes, plus le demarrage JVM et veraPDF (ordre de 10 a 30 s par fichier **[deduit, non mesure]**). Aucun secret, aucun service payant.

---

## D. Ecarts constates entre le XML produit et ces regles (`backend/app/services/pdf.py`)

1. l. 637 et l. 777 : `CategoryCode` code en dur `S` pour toute ligne et toute BG-20, y compris a 0 % : viole BR-S-05 / BR-S-06 (fatal) ; aucun moyen d'exprimer Z, E, AE, K, G, O.
2. l. 757-763 : BG-23 ignoree pour `rate <= 0` et toujours `S` : pas de BG-23 pour les lignes a 0 % (BR-x-01 ; BR-CO-18 si toutes les lignes sont a 0 %), aucun `ExemptionReason` / `ExemptionReasonCode` (BR-E-10, BR-AE-10, BR-IC-10, BR-G-10, G1.41).
3. Pas de BG-3 / `InvoiceReferencedDocument` pour l'avoir alors que `invoices.credit_note_for` existe : viole BR-FR-CO-05 (fatal) et G1.31.
4. Avoir : type 381 (l. 1118-1119) avec quantites et totaux negatifs (`services/invoices.py` l. 904, 909-910) : semantiquement un debit (Peppol 5.6.1) ; il faut des valeurs positives en 381.
5. l. 676-678 : numero de TVA du vendeur facultatif ; sans BT-31/BT-32, toute ligne `S` viole BR-S-02 (et une franchise en `E`/`Z` viole BR-E-02/BR-Z-02).
6. l. 723-731 : `ShipToTradeParty` vide, jamais de `CountryID` : une livraison intracommunautaire `K` violerait BR-IC-12.
7. l. 465-467 et 1243 : devis, BPU et attachement en type `310`, absent de BR-CL-01 (CEN) et de la liste Factur-X : leur XML est non conforme par construction.
8. l. 575-577 : pas de BT-23 (`BusinessProcessSpecifiedDocumentContextParameter`) : BR-FR-08 fatal dans le schematron FNFE (hors perimetre TVA, signale pour memoire).
9. La mention franchise existe seulement en pied de PDF (`services/billing.py` l. 207), pas dans le XML (BT-120/BT-121).
