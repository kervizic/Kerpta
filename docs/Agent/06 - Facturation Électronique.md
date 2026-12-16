# Facturation Électronique

Factur-X EN 16931 implemente. XML CII embarque dans tous les PDF. Connexion PDP planifiee en Phase 5.

---

## Calendrier reglementaire

| Date | Obligation |
|---|---|
| 1er sept. 2026 | Reception obligatoire pour toutes les entreprises |
| 1er sept. 2026 | Emission obligatoire grandes entreprises (CA > 1,5 Md EUR) |
| 1er sept. 2027 | Emission obligatoire ETI + PME/TPE/micro |

> Verifier les mises a jour sur impots.gouv.fr et l'AIFE.

---

## Format retenu : Factur-X EN 16931

Fichier hybride : **PDF/A-3** + **XML CII EN 16931** embarque.
Le PDF est lisible par l'humain. Le XML est traitable par machine.

**Profil cible : EN 16931** (norme europeenne complete).

Librairie Python officielle :
```bash
pip install factur-x
```

---

## Implementation actuelle

### Generation PDF

```
Utilisateur -> "Telecharger / Envoyer"
    |
API FastAPI -> generate_invoice_pdf() ou generate_quote_pdf()
    |
pdf.py (service synchrone)
    -> genere HTML (template Jinja2 : classique/moderne/minimaliste)
    -> WeasyPrint : HTML -> PDF
    -> _build_document_xml() : genere XML CII
    -> _embed_facturx() : embarque XML dans PDF via lib factur-x
    |
    -> stocke via StorageAdapter (FTP/SFTP/GDrive/OneDrive/Dropbox/S3)
    -> met a jour pdf_url en base
```

### XML CII embarque dans TOUS les documents

La meme structure XML CII est embarquee dans tous les PDF generes,
pas seulement les factures validees. Cela permet un parsing uniforme
par Doctext ou tout autre outil d'extraction.

| Type de document | TypeCode UNTDID 1001 | Embarque |
|---|---|---|
| Facture validee | 380 | Oui (Factur-X officiel) |
| Avoir (brouillon ou valide) | 381, montants positifs, voir « Avoirs » | Oui (Factur-X officiel) |
| Proforma / brouillon de facture | 325 | Oui (meme structure) |
| Devis | 310 | Oui (meme structure) |
| Bordereau de prix | 310 | Oui (meme structure) |
| Attachement | 310 | Oui (meme structure) |

### Fonction `_build_document_xml()`

Fonction generique qui construit le XML CII pour tout type de document.
Accepte un parametre `type_code` pour le code UNTDID.

Les champs optionnels (payment_method, bank_details, due_date) sont
omis du XML quand ils sont absents (cas des devis).

Coordonnees bancaires imprimees (`IBANID`, bloc RIB du PDF) : `bank_details` de la facture, sinon
le compte bancaire du profil de facturation de la facture, sinon celui du profil par defaut, toujours
un compte de l'organisation (`_get_bank_details_from_profile`, jointure conditionnee sur l'organisation
du compte ; vaut aussi pour les devis). Acheteur et mentions legales figes a la validation : client et
profil de l'organisation seulement (spec 05, « Factures et IBAN »). Une facture deja validee garde ce
qu'elle a fige.

---

## Structure XML CII (champs BDD -> XML)

```xml
<rsm:CrossIndustryInvoice>
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>

  <rsm:ExchangedDocument>
    <ram:ID>{number}</ram:ID>
    <ram:TypeCode>{380|381|325|310}</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">{YYYYMMDD}</udt:DateTimeString>
    </ram:IssueDateTime>
  </rsm:ExchangedDocument>

  <rsm:SupplyChainTradeTransaction>
    <!-- Lignes (repete pour chaque ligne) -->
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>{position}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:SellerAssignedID>{reference}</ram:SellerAssignedID>
        <ram:Name>{description}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>{unit_price}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="{unit}">{quantity}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>{S si taux > 0 ; categorie du motif (AE|E|K|G) si taux 0 et motif}</ram:CategoryCode>
          <ram:RateApplicablePercent>{vat_rate}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>{total_ht}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>

    <!-- Vendeur -->
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty>
        <ram:Name>{organization.name}</ram:Name>
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">{organization.siret}</ram:ID>
        </ram:SpecifiedLegalOrganization>
        <ram:PostalTradeAddress>...</ram:PostalTradeAddress>
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">{organization.vat_number}</ram:ID>
          <!-- sans numero de TVA, motif de categorie E : <ram:ID schemeID="FC">{organization.siren}</ram:ID> (BT-32) -->
        </ram:SpecifiedTaxRegistration>
      </ram:SellerTradeParty>

      <!-- Acheteur -->
      <ram:BuyerTradeParty>
        <ram:Name>{client.name}</ram:Name>
        ...
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>

    <ram:ApplicableHeaderTradeDelivery>
      <!-- motif K seulement : BT-80, pays de livraison = pays du client -->
      <ram:ShipToTradeParty><ram:PostalTradeAddress><ram:CountryID>{client.country_code}</ram:CountryID></ram:PostalTradeAddress></ram:ShipToTradeParty>
      <ram:ActualDeliverySupplyChainEvent>...{delivery_date ou issue_date}...</ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>

    <!-- Reglement (optionnel - absent pour devis) -->
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>{30=virement|20=cheque|48=carte|49=prelevement|10=especes}</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>{iban}</ram:IBANID>
        </ram:PayeePartyCreditorFinancialAccount>
      </ram:SpecifiedTradeSettlementPaymentMeans>

      <!-- Ventilation TVA BG-23 : une par taux positif des lignes, TVA 0,00 comprise -->
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>{T_t}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>{N_t}</ram:BasisAmount>
        <ram:CategoryCode>S</ram:CategoryCode>
        <ram:RateApplicablePercent>{rate}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>

      <!-- BG-23 du taux 0 % : seulement si une ligne est a 0 % ET le document a un motif (voir « TVA a 0 % ») -->
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>0.00</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:ExemptionReason>{mention, BT-120}</ram:ExemptionReason>
        <ram:BasisAmount>{N_0, base nette du taux 0 %}</ram:BasisAmount>
        <ram:CategoryCode>{AE|E|K|G}</ram:CategoryCode>
        <ram:ExemptionReasonCode>{code VATEX, BT-121, absent pour exempt}</ram:ExemptionReasonCode>
        <ram:RateApplicablePercent>0</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>

      <!-- Remise globale BG-20 : une par taux dont la remise R_t n'est pas nulle (document remise seulement) -->
      <ram:SpecifiedTradeAllowanceCharge>
        <ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>
        <ram:ActualAmount>{R_t}</ram:ActualAmount>
        <ram:Reason>Remise globale</ram:Reason>
        <ram:CategoryTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>{S si taux > 0 ; categorie du motif si taux 0 et motif}</ram:CategoryCode>
          <ram:RateApplicablePercent>{rate}</ram:RateApplicablePercent>
        </ram:CategoryTradeTax>
      </ram:SpecifiedTradeAllowanceCharge>

      <!-- SpecifiedTradePaymentTerms (si echeance) -->

      <!-- Totaux -->
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>{B, somme des HT de ligne}</ram:LineTotalAmount>
        <ram:AllowanceTotalAmount>{remise globale}</ram:AllowanceTotalAmount> <!-- document remise seulement -->
        <ram:TaxBasisTotalAmount>{subtotal_ht}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">{total_vat}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>{total_ttc}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>{total_ttc - amount_paid}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>

      <!-- Avoir seulement : facture d'origine (BT-25, BT-26), absente si introuvable dans l'organisation -->
      <ram:InvoiceReferencedDocument>
        <ram:IssuerAssignedID>{numero FA d'origine}</ram:IssuerAssignedID>
        <ram:FormattedIssueDateTime><qdt:DateTimeString format="102">{YYYYMMDD}</qdt:DateTimeString></ram:FormattedIssueDateTime>
      </ram:InvoiceReferencedDocument>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
```

**IMPORTANT** : les valeurs numeriques dans le XML utilisent le format decimal
avec point (ex: `580.00`), jamais le format affichage avec virgule et euro.

### Remise globale dans le PDF et le Factur-X

Regle de calcul : spec 01, « Remise globale ». Le PDF et le XML sont regeneres a chaque demande ; la
ventilation par taux est recalculee par `compute_document_totals` (`services/invoices.py`) depuis les lignes et
la remise enregistrees ; `TaxBasisTotalAmount` (BT-109), `TaxTotalAmount` (BT-110), `GrandTotalAmount` (BT-112)
et `DuePayableAmount` (BT-115 = TTC - `amount_paid`) reprennent les totaux enregistres. Le devis (type 310) suit
la meme construction.

- XML : `LineTotalAmount` (BT-106) = B ; une BG-20 par taux de remise non nulle : `ActualAmount` (BT-92) = R_t,
  motif « Remise globale » (BT-97), categorie et taux du taux (BT-95, BT-96) ; ni base (BT-93) ni pourcentage
  (BT-94) ; `AllowanceTotalAmount` (BT-107) = remise, present seulement si remise ; BG-23 : `BasisAmount`
  (BT-116) = base nette N_t, `CalculatedAmount` (BT-117) = T_t. Ordre dans `ApplicableHeaderTradeSettlement` :
  moyens de paiement, BG-23, BG-20, conditions de paiement, totaux. Sans remise : ni BG-20 ni BT-107, BT-109 = BT-106.
- PDF, bloc des totaux (gabarit `templates/pdf/base.html`, lignes `tr.totals-row`) :
  - document remise : « Total HT avant remise » (B), « Remise globale (10 %) » ou « Remise globale » (montant
    negatif ; positif sur un avoir), « Total HT », puis pour chaque taux positif decroissant « TVA 20 % sur
    66,67 € » avec T_t, puis « Total TTC » ;
  - sans remise et sans motif de TVA a 0 % : « Total HT », « TVA 20.00% » par taux positif, « Total TTC » ;
  - document a ligne a 0 % avec motif (remise ou non) : chaque taux sur sa base, au format du document remise
    (« TVA 20 % sur 90,00 € »), le taux 0 % en dernier (« TVA 0 % sur 900,00 € » : 0,00 €, jamais « -0,00 € »).
  - Le reste a payer n'est pas imprime, avec ou sans remise ; il est declare dans BT-115.
- Ventilation du PDF et du XML : chaque taux **positif** present dans les lignes y figure, meme a TVA 0,00 (une
  BG-20 de categorie `S` exige une BG-23 de categorie `S`). Le taux 0 % n'y figure que si le document a un motif
  (section suivante).
- Avoir : montants negatifs en base et sur le PDF ; positifs dans le XML (section « Avoirs »).

### TVA a 0 % : motif, categorie et mention

Regles metier (motifs, controles a la validation, gel) : spec 01, « Factures », « Motif de la TVA a 0 % ». Le motif
est lu par `services/pdf.py` : **fige** (`invoices.vat_exemption_reason`, `vat_exemption_text`) pour un document
sorti du brouillon ; pour un brouillon, deduit (franchise si `organizations.vat_regime = 'none'`, sinon le motif
enregistre ; `exempt` sans reference = pas de motif). Il ne sert que si une ligne est a 0 %.

| Motif | Categorie (BT-151, BT-118, BT-95) | BT-121 | BT-120 = mention imprimee |
|---|---|---|---|
| `reverse_charge` | `AE` | `VATEX-EU-AE` | Autoliquidation |
| `franchise` | `E` | `VATEX-FR-FRANCHISE` | TVA non applicable, article 293 B du CGI |
| `intra_eu_goods` | `K` | `VATEX-EU-IC` | Exonération de TVA, article 262 ter, I du CGI |
| `export_goods` | `G` | `VATEX-EU-G` | Exonération de TVA, article 262, I du CGI |
| `exempt` | `E` | absent | reference saisie par l'utilisateur |

- Lignes a 0 % et BG-20 du taux 0 % : categorie du motif ; lignes et BG-20 a taux positif : `S`.
- Une BG-23 du taux 0 % : categorie du motif, `BasisAmount` = base nette du taux 0 % (lignes moins remise du
  taux), `CalculatedAmount` 0.00, `ExemptionReason` (texte), `ExemptionReasonCode` (si code).
- `K` : `ShipToTradeParty` porte le pays du client (BT-80).
- Categorie `E` et structure sans numero de TVA : BT-32 `schemeID="FC"` = SIREN (a confirmer par un
  expert-comptable ou une plateforme agreee, au tableau).
- PDF, bloc « Reglement, mentions, notes » : premiere ligne « **TVA a 0 % :** <mention> ». Structure en
  franchise : la mention peut figurer deux fois (pied automatique « art. 293 B » et ligne du motif), accepte.
- **Sans motif** (brouillon incomplet, ou facture validee avant l'existence du motif, sans valeur figee) : PDF et
  XML sans aucun element du motif, lignes a 0 % en categorie `S` et taux 0 % absent de la BG-23 : **non
  conforme**, jamais complete par un motif devine. Une facture validee avant le 2026-12-15 avec une ligne a 0 %
  se regenere donc a l'identique (non conforme) ; la voie legale pour la remplacer est un avoir puis une
  nouvelle facture avec motif (decision d'Emmanuel, facture par facture).

### Avoirs

- Type 381, brouillon comme valide. Base, ecran et PDF : montants negatifs (inchanges). XML : chaque quantite
  (BT-129) et chaque montant (BT-131, BG-20, BG-23, BT-106, BT-107, BT-109, BT-110, BT-112, BT-115) est l'oppose
  du montant enregistre, donc positif ; prix unitaires (BT-146) inchanges ; jamais « -0.00 ».
- Facture d'origine (`invoices.credit_note_for`), lue avec le filtre `organization_id` de l'avoir et seulement si
  elle est numerotee : BT-25 (numero) et BT-26 (date d'emission) dans `InvoiceReferencedDocument` ; sur le PDF,
  ligne « Avoir sur la facture FA-2026-0003 du 12/12/2026 » sous les dates. Introuvable : ni l'un ni l'autre,
  aucune erreur.
- Motif de TVA a 0 % : recopie de la facture d'origine a la creation de l'avoir.

### Lignes a quantite negative (ligne Remise d'une situation)

- `InvoiceLineIn.quantity` accepte toute quantite non nulle, negative comprise, pour toute facture (saisie, issue
  d'un document d'execution, reenregistrement depuis l'ecran) ; quantite nulle : 422, erreur sur `quantity`
  dont le message contient « La quantité ne peut pas être nulle. ».
- La facture issue d'une situation porte chaque ligne Remise du marche (spec 18) a **quantite -1**, prix
  unitaire positif, HT et TVA negatifs ; une ligne Remise a 0,00 n'est pas facturee (pas de ligne a prix nul).
  Construction du PDF et du XML inchangee : BT-129 = -1, BT-146 = montant positif, BT-131 = -montant,
  categorie `S` et taux de la ligne ; la base BG-23 du taux en est reduite ; aucune BG-20. Avoir d'une telle
  facture : ligne a +1 en base, -1 dans le XML (convention des avoirs).
- Valide au validateur EN 16931 (tests `backend/tests/test_progress_discount_facturx.py`) : factures de situation
  a une et trois taux, leurs avoirs, et la derniere situation d'un marche a total negatif (remise gardee pour la
  fin).

### Validateur EN 16931

- Le job `backend` de `.github/workflows/verification.yml` telecharge **Mustang-CLI 2.27.0** depuis Maven Central
  et verifie son SHA-256 (`b1e6b4acc5ff0ea9458d3c57f21291f2614560a10e9ac9bb47df826b5b7641b0`) ; chemin passe aux
  tests par `MUSTANG_CLI_JAR`. Profil EN 16931 : XSD Factur-X, schematron Factur-X 1.09.2, schematron CEN EN 16931
  CII 1.3.17. Les regles francaises BR-FR (schematron FNFE) ne sont **pas** controlees (au tableau).
- Les tests passent au validateur le XML **extrait du PDF reel** produit par la route HTTP (ce qui prouve aussi
  l'embarquement) : factures a taux positifs (avec et sans remise), les cinq motifs, avoirs. « Valide » = code de
  sortie 0, dernier `<summary` a `status="valid"`, aucun `<error`, `<fatal`, `<exception`. Java ou le fichier
  absents : echec du test.
- `ci.yml` (demande de fusion vers `main`) ne telecharge pas le fichier : les tests du validateur y echoueraient
  (au tableau, modification du workflow soumise a l'accord d'Emmanuel).
- Conformite PDF/A-3 du fichier : non exigee ; veraPDF y signale 6.1.3 et 6.2.4.3 (au tableau).

Limites connues (au tableau, `docs/usine/TABLEAU.md`) :
- Factures sans motif a ligne a 0 % (voir plus haut) : non conformes par construction.
- Devis, BPU, attachements en type 310 : hors des listes EN 16931, non conformes par construction.
- Factures a taux positif d'une structure sans numero de TVA : BR-S-02 non respectee.
- TVA par taux d'un document sans remise = somme des TVA de ligne (et non arrondi(base x taux), BR-CO-17) :
  ecart possible d'un centime, inchange (question Q4 au tableau) ; les factures de reference R1 a R3 (taux
  positifs, avec ou sans remise) passent le validateur, de meme qu'une facture qui porte cet ecart (deux lignes
  1 x 10,03 a 20 % : TVA 4,02 pour arrondi(20,06 x 20 %) = 4,01 ; `backend/tests/test_facturx_vat_rounding.py`) :
  le validateur Mustang-CLI 2.27.0 accepte l'ecart d'un centime par taux.

---

## Colonnes PDP sur `invoices` (nullables, pour Phase 5)

```sql
pdp_reference    VARCHAR(255)  -- nullable
pdp_status       ENUM          -- nullable : submitted/rejected/available/accepted/refused
pdp_submitted_at TIMESTAMP     -- nullable
```

---

## Checklist conformite

### Implemente

- [x] Schema BDD complet (organization, clients, invoice_lines avec TVA)
- [x] Numerotation : PF-YYYY-NNNN (proforma) puis FA-YYYY-NNNN (validation)
- [x] Colonnes PDP en base (nullables)
- [x] Templates HTML facture (3 styles : classique, moderne, minimaliste)
- [x] Generation PDF via WeasyPrint
- [x] Generation XML CII EN 16931 via `_build_document_xml()`
- [x] Embarquement XML dans PDF via lib `factur-x`
- [x] XML embarque dans tous les documents (factures, avoirs, proformas, devis)
- [x] Stockage via StorageAdapter (FTP/SFTP/GDrive/OneDrive/Dropbox/S3)
- [x] TVA a 0 % avec motif (categories `AE`, `E`, `K`, `G`, BT-120, BT-121) ; avoirs 381 en montants positifs avec BT-25 et BT-26
- [x] Validation XML (outil officiel EN 16931 : Mustang-CLI 2.27.0 dans les controles GitHub, regles CEN ; regles francaises BR-FR non controlees)

### Phase 5

- [ ] Connexion a une PDP agreee DGFIP (API REST)
- [ ] Gestion des statuts retour PDP (webhooks)
- [ ] E-reporting B2C et international (flux DGFIP)
- [ ] Support format UBL (Chorus Pro / marches publics)
- [ ] Regles francaises de la facture electronique (schematron FNFE BR-FR, cadre de facturation BT-23)
