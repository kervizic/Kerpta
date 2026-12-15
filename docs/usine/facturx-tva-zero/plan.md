# Plan - Factur-X : TVA à 0 % avec son motif, avoirs, validateur EN 16931

Spec : `docs/usine/facturx-tva-zero/spec.md` (statut prête, `f90e246`) et `sources.md`. Code lu sur `beta` à
`f90e246` : `services/pdf.py`, `services/invoices.py` (entiers), `services/numbering.py` (année du numéro),
`services/billing.py` (`generate_auto_footer`), `schemas/invoices.py`, `models/invoice.py`, `api/routes/invoices.py`,
`templates/pdf/base.html`, migration `0031` ; tests : `conftest.py`, `global_discount_support.py`,
`test_global_discount_pdf.py`, `test_global_discount_documents.py` (avoirs), `numbering_support.py`,
`test_migration_0031.py`, `test_migration_0031_populated.py`, `test_unique_numbers.py` ; front :
`InvoiceOverlay.tsx`, `blocks/LineEditor.tsx` (avertissement), `documents/DocumentLinesSection.tsx`,
`lib/invoices.ts`, `lib/validation.ts`, `lib/documentLines.ts` (`editorLineToPayload`), `hooks/useBilling.ts`
(`useOrgVatRegime`) ; `.github/workflows/verification.yml`, `ci.yml`, `.claude/usine/config.json`.
Vérifié : M1b de CA4.2 recalculé en `Decimal` par `compute_document_totals` (remise 10 % : R 10.00 et 100.00, bases
90.00 et 900.00, TVA 18.00, TTC 1008.00) : exact.

## Approche retenue

Deux colonnes facultatives sur `invoices` (motif, texte), écrites en brouillon, **figées** à la validation par un
contrôle unique placé dans `services/invoices.py` et appelé par `validate_invoice` et `send_invoice` avant tout numéro.
Le tableau des motifs (catégorie, code VATEX, mention) vit au même endroit ; `pdf.py` l'importe comme il importe déjà
`compute_document_totals`. Un avoir reste négatif partout ; seule la frontière du XML le convertit : `generate_invoice_pdf`
passe à `_build_document_xml` une copie positive des lignes et des totaux, le constructeur du XML ne connaît qu'un signe.
Le validateur Mustang-CLI tourne **dans pytest** (sous-processus Java), le jar étant téléchargé et vérifié par une étape du
job `backend` ; jar ou Java absent = échec du test.

## Approches écartées

| Sujet | Approche | Pourquoi écartée |
|---|---|---|
| Stockage du motif | A. **Deux colonnes `vat_exemption_reason`, `vat_exemption_text`** | Retenue : ce que demande CA9.1, lisible en SQL, figeable avec le numéro, rien sur les données existantes |
| | B. Clés dans un JSONB existant (`seller_snapshot`) | Le snapshot est nul en brouillon et réécrit à la validation : il faudrait fusionner ; le motif n'est pas une donnée du vendeur ; illisible pour une requête |
| | C. Une colonne (motif seul), texte recalculé à l'impression | Contraire à D15 : une facture validée changerait de texte si Kerpta change ses mentions (CIBS 2027) |
| | D. Table séparée `invoice_vat_exemptions` | Une jointure et un `organization_id` de plus pour deux valeurs 1-1 ; aucun gain |
| Signe des avoirs dans le XML | A. **Copie positive en entrée de `_build_document_xml`** (lignes : quantité, HT, TVA ; document : HT, TVA, TTC, payé ; totaux recalculés par `compute_document_totals` sur les lignes positives) | Retenue : un seul endroit, fonction pure testable, le constructeur garde une seule convention. Exact : `ROUND_HALF_UP` est symétrique et la remise fixe calcule déjà sur le document positif (vérifié par CA2.1 de la remise globale) |
| | B. Facteur de signe dans `_build_document_xml` | Une douzaine d'appels `_dec(...)` à modifier, oubli facile d'un montant, `DocumentTotals` à inverser aussi |
| | C. Retouche du XML produit (retirer les `-` des montants) | Fragile : inverserait aussi une ligne négative légitime, dépend des noms d'éléments |
| | D. Avoirs positifs en base | Écarté par D14 (listes, tableau de bord, contrats, écran) |
| Validateur | A. **Sous-processus `java -jar` dans pytest, chemin du jar par variable d'environnement** | Retenue : chaque test valide son propre XML, le message d'échec cite les règles, jar absent = échec |
| | B. Étape séparée du workflow qui valide des fichiers écrits par les tests | Plus de YAML (boucle), lien test/résultat perdu, rouge non attribuable à un critère |
| | C. Schematron CEN par Saxon en Python (`saxonche`, 39 Mo) | Nouvelle dépendance dans `requirements.txt`, donc dans l'image de production ; ni XSD ni schematron Factur-X |
| Avertissement TVA 0 % | `LineEditor` reçoit une prop `zeroVatNotice` (vrai par défaut) qui remplace `zeroVatAction` (seul utilisateur : la facture) | Une prop de plus plutôt qu'un second éditeur de lignes ; le devis garde l'avertissement sans rien changer |

**Dépendance nouvelle** : Mustang-CLI 2.27.0 (jar de 59 Mo, Apache-2.0), **seulement dans le job `backend` des contrôles
GitHub**, jamais dans `requirements.txt` ni dans une image. Ne remplace rien (aucun validateur aujourd'hui) ; `factur-x`
3.9 du projet ne contrôle que la XSD. Java 25 du runner (constaté par `java -version` dans le journal de T0), rien à
installer.

## Contrats

### Base - migration `backend/migrations/versions/20261215_0032_invoice_vat_exemption.py`

`revision = "0032"`, `down_revision = "0031"`. Montée : `ADD COLUMN vat_exemption_reason VARCHAR(20) NULL`,
`ADD COLUMN vat_exemption_text TEXT NULL` sur `invoices`, sans défaut, sans contrainte, sans index. Descente : retire ces
deux colonnes et rien d'autre. `models/invoice.py` : deux `mapped_column` facultatifs.

Sens des colonnes : brouillon = motif choisi et, pour `exempt`, la référence saisie ; facture sortie du brouillon = motif
**effectif** et **mention** figés (les deux nuls si le document n'a pas de ligne à 0 %).

### API - `schemas/invoices.py`

```python
VatExemptionReason = Literal["reverse_charge", "franchise", "intra_eu_goods", "export_goods", "exempt"]
# InvoiceCreate, InvoiceUpdate
vat_exemption_reason: VatExemptionReason | None = None
vat_exemption_text: str | None = Field(None, max_length=300)
# InvoiceOut (liste et détail)
vat_exemption_reason: str | None = None
vat_exemption_text: str | None = None
```
Les cinq valeurs sont acceptées en entrée (contrat de la spec) : l'écran ne propose jamais `franchise`, mais un avoir qui
l'a recopiée doit pouvoir être réenregistré. Valeur hors liste ou texte de 301 caractères : 422 de Pydantic. Facture
validée : 409 « Champs non modifiables après validation : ... » par le mécanisme existant (`VALIDATED_EDITABLE`).
Noms figés par T1.

### Backend - `services/invoices.py` (zone critique)

```python
@dataclass(frozen=True)
class VatExemption:
    reason: str          # valeur d'API
    category: str        # BT-151 / BT-118 : AE, E, K, G
    code: str | None     # BT-121, None pour exempt
    text: str            # BT-120 = mention imprimée après « TVA à 0 % : »

VAT_EXEMPTION_RULES: dict[str, tuple[str, str | None, str | None]]   # motif -> (catégorie, code, mention ; None = saisie)
EXEMPTION_MISSING, EXEMPTION_REFERENCE_MISSING, SELLER_VAT_REQUIRED, SELLER_ID_REQUIRED,
BUYER_VAT_REQUIRED, INTRA_EU_CLIENT_IN_FRANCE, EXPORT_CLIENT_IN_FRANCE   # textes exacts de la règle 2 de « Valider »

def draft_vat_exemption(reason: str | None, reference: str | None, franchise: bool) -> VatExemption | None
    """Motif effectif d'un brouillon : franchise si la structure l'est, sinon le motif enregistré ; mention du tableau,
    référence saisie pour exempt. None si aucun motif, ou exempt sans référence (brouillon incomplet)."""

def frozen_vat_exemption(reason: str | None, text: str | None) -> VatExemption | None
    """Motif figé relu tel quel (texte enregistré, jamais celui du tableau) ; None si colonnes nulles."""

def check_vat_exemption(reason, reference, *, franchise: bool, seller_vat: str | None, seller_siren: str | None,
                        buyer_vat: str | None, buyer_country: str) -> VatExemption
    """HTTPException(422, message) au premier refus, dans l'ordre de la règle 2 ; sinon le motif effectif."""
```
- `validate_invoice` et `send_invoice` (branche brouillon) appellent, **avant** `generate_number`,
  `_vat_exemption_to_freeze(org_id, invoice_id, db) -> tuple[str | None, str | None]` : aucune ligne à 0 %
  (`EXISTS ... vat_rate = 0` sur la facture déjà lue avec son organisation) = `(None, None)` ; sinon lecture du motif
  enregistré, de `organizations.vat_regime / vat_number / siren` et de `clients.vat_number / country_code` (jointure
  filtrée par `organization_id`, pays nul lu `FR`), `check_vat_exemption`, puis `(reason, text)` écrits dans le même
  `UPDATE` que le numéro et les snapshots.
- `create_invoice`, `update_invoice` : enregistrent les deux champs tels qu'envoyés (brouillon).
  `list_invoices`, `get_invoice` : les rendent. `create_credit_note` : recopie les deux colonnes de la facture.
- Franchise = `organizations.vat_regime = 'none'` (même règle que `generate_auto_footer`).

### Backend - `services/pdf.py` et `templates/pdf/base.html` (zone critique)

Points d'entrée gardés : `_render_pdf`, `_embed_facturx`, `_jinja_env` (doublés par les tests de la remise globale).
- `_build_document_xml(doc_data, seller, client, lines, *, type_code, totals, exemption: VatExemption | None = None,
  preceding: tuple[str, date] | None = None)`. `exemption` nul : XML octet pour octet identique à aujourd'hui.
  Sinon : catégorie des lignes et BG-20 du taux 0 = `exemption.category`, `S` aux taux positifs ; une BG-23 du taux 0
  en dernier (ordre CII : `CalculatedAmount`, `TypeCode`, `ExemptionReason`, `BasisAmount`, `CategoryCode`,
  `ExemptionReasonCode`, `RateApplicablePercent`) ; `K` : `ShipToTradeParty/PostalTradeAddress/CountryID` = pays du
  client, **avant** `ActualDeliverySupplyChainEvent` ; `E` sans numéro de TVA du vendeur : `SpecifiedTaxRegistration/ID
  schemeID="FC"` = SIREN. `preceding` : `InvoiceReferencedDocument` (`IssuerAssignedID`, `FormattedIssueDateTime/
  qdt:DateTimeString format="102"`) après la somme du règlement. L'ordre exact est tranché par la XSD du validateur.
- `_credit_note_positive(inv: dict, lines: list[dict]) -> tuple[dict, list[dict]]` : copies où quantité, HT, TVA de ligne
  et HT, TVA, TTC, payé du document sont opposés ; prix unitaires intacts.
- `generate_invoice_pdf` : motif = `frozen_vat_exemption` hors brouillon, `draft_vat_exemption` (régime lu sur
  l'organisation, filtré par `organization_id`) en brouillon ; appliqué seulement si une ligne est à 0 %. Avoir :
  facture d'origine lue par `id = credit_note_for AND organization_id = :org_id AND number IS NOT NULL` ; absente = ni
  BT-25 ni ligne. XML d'un avoir construit sur `_credit_note_positive` et ses totaux recalculés.
- Contexte du gabarit : `vat_breakdown` (avec motif et ligne à 0 % : base sur chaque taux, « TVA 0 % sur 900,00 € »
  en dernier ; sinon inchangé), `vat_exemption_mention` (première ligne du bloc « Règlement, mentions, notes » :
  « **TVA à 0 % :** <mention> »), `credit_note_reference` (« Avoir sur la facture FA-2026-0003 du 12/12/2026 », sous
  les dates). **Contrainte d'octet** : quand ces clés sont vides, le HTML rendu doit être identique à aujourd'hui, retours
  à la ligne compris (balises `{%- ... -%}` ou ajout sur une ligne existante) : CA2.3 compare octet pour octet.

### Validateur - `.github/workflows/verification.yml` (job `backend`, seule modification) et `backend/tests/facturx_support.py`

Étape ajoutée après l'installation des dépendances :
```yaml
      - name: Validateur Factur-X (Mustang-CLI 2.27.0)
        run: |
          mkdir -p "$RUNNER_TEMP/mustang"
          curl -fsSL --retry 3 -o "$RUNNER_TEMP/mustang/Mustang-CLI-2.27.0.jar" \
            https://repo1.maven.org/maven2/org/mustangproject/Mustang-CLI/2.27.0/Mustang-CLI-2.27.0.jar
          echo "b1e6b4acc5ff0ea9458d3c57f21291f2614560a10e9ac9bb47df826b5b7641b0  $RUNNER_TEMP/mustang/Mustang-CLI-2.27.0.jar" | sha256sum -c -
          java -version
```
et, dans l'étape « Tests (pytest) », `MUSTANG_CLI_JAR: ${{ runner.temp }}/mustang/Mustang-CLI-2.27.0.jar`. Rien d'autre
(ni secret, ni cache, ni artefact) ; `ci.yml`, `deploy.yml` intacts. Si `java` n'est pas sur le chemin du runner, l'arrêt
est signalé à l'orchestrateur (ajouter `actions/setup-java` sort du cadre fixé).

Aide des tests :
```python
def validate_facturx(document: bytes, workdir: Path, *, suffix: str = ".xml") -> ValidationReport
    # java -jar $MUSTANG_CLI_JAR --action validate --no-notices --source <fichier>, cwd=workdir, délai 180 s
    # MUSTANG_CLI_JAR absent, fichier absent ou java introuvable : pytest.fail (jamais skip)
@dataclass
class ValidationReport: valid: bool; rules: list[str]; raw: str
def assert_valid(xml: bytes, workdir: Path) -> None   # message = identifiants des règles en erreur (BR-S-05...)
```
Verdict (forme T1, figée par le gel) : `valid` est vrai **seulement si** les trois conditions tiennent ensemble :
1. code de sortie 0 ;
2. le **dernier** élément `<summary` du rapport porte `status="valid"` (un `<summary` absent = non valide) ;
3. aucun élément `<error`, `<fatal` ni `<exception` dans le rapport (balise suivie d'une limite de mot : `<errorMessage>`
   de veraPDF n'en est pas un).

`rules` = identifiants de règles (forme `BR-S-05`, `BR-CO-18`...) extraits du contenu de ces seuls éléments `<error`,
`<fatal`, `<exception`, sans doublon, dans l'ordre. En T0, `validate_facturx` ne regardait que le code de sortie et
`<error` : forme provisoire, suffisante pour la capture, durcie dans T1.
Docstring de `validate_facturx` (obligatoire) : le verdict global de Mustang **ne compte pas le PDF/A** ; sur un PDF,
`valid` ne prouve que le Factur-X embarqué, la conformité PDF/A se lit à part dans le rapport brut (constat de CA1.3,
R-FX9 de la spec).
Le format exact du rapport est lu dans le journal de T0 ; l'analyse du verdict et des identifiants est fixée dans T1
(avant le gel), jamais après.

### Neutralisation nommée (CA2.3)

Deux parties varient d'une exécution à l'autre, et `neutralize(data: bytes) -> bytes` (`backend/tests/facturx_support.py`,
commit `43e844f`) remplace exactement ces deux motifs, dans cet ordre :
1. **Année des numéros**, prise sur `date.today()` par `generate_number` (T0 en 2026, commit final peut-être en 2027) :
   `re.sub(rb"\b(FA|PF|AV|DV)-20\d\d-", rb"\1-AAAA-", data)`.
2. **Adresse mémoire imprimée par le gabarit** : `backend/templates/pdf/base.html` (lignes 78 à 103) lit `cl.values`
   comme la méthode `dict.values` et en imprime la représentation, qui contient une adresse différente à chaque
   exécution : `re.sub(rb"at 0x[0-9a-f]+", rb"at 0xADRESSE", data)`. Vérifié : 12 empreintes identiques sur deux
   tentatives de l'exécution 49604699575. Le défaut du gabarit (couleur CSS invalide) est **hors périmètre** (R-FX11 de
   la spec) : le corriger changerait tous les PDF et casserait CA2.3.

Les deux remplacements s'appliquent au XML et au HTML, à l'identique dans T0 (avant écriture au journal) et dans T1
(avant comparaison) : `neutralize` n'est pas modifiée par T1. Chaque document de référence est produit dans son propre test (base vidée) : ses numéros valent `-0001`.
Dates du document fixes (`2026-12-12`, échéance `2027-01-11`), aucune configuration d'impression, ni logo, ni profil.

## Tâches

Ordre : la preuve (T0, T1), le schéma, le contrôle, le PDF et le XML du motif, l'avoir, l'écran. Chaque tâche est
poussée seule, contrôles attendus jusqu'au bout (`gh run watch`) avant la suivante. Rien n'est déployé, aucun accès au
serveur.

### T0 - Installer le validateur et capturer les sorties d'aujourd'hui
- Périmètre : `.github/workflows/verification.yml` (étape ci-dessus et variable du pas pytest) ;
  `backend/tests/facturx_support.py` (nouveau, non collecté : `validate_facturx`, `assert_valid`, fixture
  `facturx_org` : installation terminée, propriétaire, structure régime normal avec SIREN, TVA FR, adresse, email,
  client FR avec SIREN, TVA FR, email ; constructeurs `build_reference(name)` de R1 à R6 par les vraies routes, R6 inséré
  en SQL avec les seules colonnes existantes ; `produce(main_client, org, url, id, monkeypatch) -> (html, xml, pdf)` qui
  enveloppe `_render_pdf` (garde le HTML du vrai gabarit puis appelle l'original : PDF réel) et extrait le XML par
  `facturx.get_xml_from_pdf(..., check_xsd=False)` ; `neutralize`) ; `backend/tests/test_facturx_capture.py` (nouveau,
  temporaire).
- Le test de capture, un cas par document : écrit au journal (par `capsys.disabled()`, la sortie de pytest est capturée
  sinon), pour chaque fichier, une ligne `FACTURX-REF <R1.xml> sha256=<...>` puis le contenu neutralisé en base64 par
  lignes de 76 caractères préfixées `FACTURX-REF <R1.xml>|` ; puis R1, R2, R3 au validateur et le PDF complet de R1
  (CA1.3, PDF/A), rapport brut au journal. **N'échoue que si** le jar, Java ou le XML embarqué manquent.
- Fait quand : job `backend` vert ; note de livraison : SHA, numéro d'exécution, verdict du validateur sur R1, R2, R3 avec
  les règles en cause, verdict PDF/A de R1, format du rapport. **R1, R2 ou R3 refusé : arrêt, retour à l'analyste
  (CA2.2)**, aucune tâche suivante. Couvre CA1.1, CA1.2, CA1.3, CA2.1.
- Tests à écrire : le test de capture (pytest, base jetable, PDF réel).
- Taille : environ 15 lignes comptées (YAML) ; le reste sous `backend/tests/`.
- Zone critique : non. Dépend de : -

### T1 - Écrire les tests rouges du motif et des avoirs
- Périmètre (tests seuls, aucun fichier de `app/`, `templates/`, `migrations/`, `frontend/`) :
  - `backend/tests/facturx_references/R1.xml ... R6.xml`, `R1.html ... R6.html` : décodés du journal de T0 sans retouche
    (empreintes du journal vérifiées dans la note) ;
  - `backend/tests/facturx_support.py` : `validate_facturx` durcie selon « Verdict » des contrats (code 0, dernier
    `<summary status="valid"/>`, aucun `<error`, `<fatal`, `<exception` ; règles extraites de ces éléments ; docstring :
    PDF/A hors du verdict global de Mustang) ; complété (variantes de structure et de client par `UPDATE`, cas M1 à M5 et M1b,
    lecture XML : catégories de ligne, BG-20, BG-23 avec `ExemptionReason` / `ExemptionReasonCode`, BT-32, BT-80,
    BT-25, BT-26, quantités ; lecture HTML : lignes du bloc des totaux par `totals_rows` de la remise globale, lignes
    « TVA à 0 % : » et « Avoir sur la facture »). Constructeurs R1 à R6 et `neutralize` **inchangés depuis T0** ;
  - `backend/tests/test_facturx_capture.py` : supprimé (remplacé par la comparaison) ;
  - `backend/tests/test_facturx_references.py`, `test_facturx_exemption.py`, `test_facturx_credit_notes.py` (nouveaux) ;
  - `backend/tests/test_global_discount_pdf.py` et `global_discount_support.py` : vue Factur-X des avoirs réécrite pour
    attendre l'opposé des montants enregistrés (voir « Écarts avec la spec », E1).
- Aucun test de T1 ne lit ni n'écrit en SQL une colonne de `0032` : le motif est envoyé dans le corps JSON (ignoré par
  le serveur d'avant, Pydantic laisse passer les champs inconnus) et relu par `GET` avec `.get(...)` (absent = `None`,
  donc un échec d'assertion, pas un `KeyError`) ; les insertions directes (R6, CA6.5) ne nomment que des colonnes
  existantes ; CA7.1 compare `SELECT *` de `invoice_lines` et de `invoices`, quelles que soient les colonnes, **sauf
  `invoices.pdf_url` et `invoices.updated_at`** (mises à jour par le stockage du PDF, comportement existant ; spec
  corrigée le 2026-12-15).
- **V1 est la première preuve d'un refus** : `test_facturx_valide[M1]` doit sortir rouge sur T1 avec BR-S-05 parmi les
  règles du message. S'il sort vert, ce n'est pas le code qui est juste mais la logique de verdict de `validate_facturx`
  qui est fausse : correction dans T1 (nouveau commit de tests seuls), aucun gel avant que V1 soit rouge pour BR-S-05.
- Résultat attendu sur ce SHA (job `frontend` vert, rien n'y change) :

| Test (fichier) | Critère | Sur T1 | Raison de l'échec avant correction |
|---|---|---|---|
| `test_reference_identique[R1..R6]` (references) | CA2.3 | vert | - |
| `test_reference_acceptee_par_le_validateur[R1..R3]` | CA2.4 | vert | - (refus = arrêt dès T0) |
| `test_motif_sans_ligne_a_zero_non_fige` | CA5.4 | vert | - (motif ignoré, sortie = R1) |
| `test_facture_ancienne_regeneree_a_l_identique` (R6) | CA7.1 | vert | - (hors `pdf_url`, `updated_at`) |
| `test_motif_fige_a_la_validation[M1..M5, M1b, M2b]` (exemption) | CA4.1 | rouge | `GET` sans `vat_exemption_reason` : `None` au lieu du motif |
| `test_facturx_du_motif[...]` | CA4.2 | rouge | catégorie `S` à 0 %, aucune BG-23 à 0 %, ni BT-120, BT-121, BT-80, BT-32 |
| `test_facturx_valide[M1 (= V1), M1b, M2, M2b, M3, M4, M5]` | CA4.3, CA3.1 V1 | rouge | validateur : BR-S-05 (et BR-CO-18 quand tout est à 0 %), règles citées dans le message |
| `test_pdf_du_motif[...]`, `test_pdf_reel_m1` | CA4.4 | rouge | ni ligne « TVA à 0 % : », ni base par taux, ni taux 0 % |
| `test_brouillon_proforma[M1, M2]` | CA4.5 | rouge | XML en `S` |
| `test_validation_refusee_sans_motif[validate, send]` | CA5.1 | rouge | 200 au lieu de 422, numéro FA pris |
| `test_refus[...]` (neuf cas de CA5.2) | CA5.2 | rouge | 200 au lieu de 422 |
| `test_motif_invalide_refuse[hors liste, 301 caractères] x [POST, PATCH]` | CA5.3 | rouge | 201 / 200 au lieu de 422 |
| `test_motif_non_modifiable_apres_validation` | CA5.5 | rouge | 200 au lieu de 409 |
| `test_avoir_de_r1` (credit_notes, = V2) | CA6.1 | rouge | quantités et montants négatifs, pas de BT-25 / BT-26 |
| `test_avoir_de_m1b` | CA6.2 | rouge | négatif, `S`, motif non recopié |
| `test_avoir_base_inchangee` | CA6.3 | vert | - (garde) |
| `test_pdf_avoir_reference` | CA6.4 | rouge | ligne « Avoir sur la facture » absente |
| `test_avoir_origine_autre_organisation` | CA6.5 | vert | - (garde : rien n'est imprimé aujourd'hui) |
| `test_pdf_et_facturx_d_un_document_remise[avoir-*]` (8), `..._sans_remise_inchanges[avoir-*]` (4) | E1 | rouge | XML de l'avoir négatif |

  Un rouge pour une autre raison (import, fixture, 302 vers `/setup`, validateur introuvable, XML absent du PDF) se
  corrige **dans T1** par un nouveau commit de tests seuls ; le SHA rouge de référence est le dernier de T1.
- Fait quand : exécution terminée, `backend` rouge avec exactement ces échecs, `frontend` vert, V1 rouge pour BR-S-05 ;
  note : numéro d'exécution, nombre et liste des échecs, extrait du rapport du validateur pour V1. `usine.py verif` refusera ce SHA.
- Taille : 0 ligne comptée (tout sous `backend/tests/`).
- Zone critique : non. Dépend de : T0 (R1 à R3 acceptés).

### T2 - Ajouter les colonnes du motif (migration 0032)
- Périmètre : migration `0032`, `models/invoice.py` ; `backend/tests/test_migration_0032.py` (nouveau) ;
  `backend/tests/test_migration_0031_populated.py` (adapté, E2).
- Tests à écrire (`migration_sandbox` de `numbering_support.py`) : montée, descente, remontée ; colonnes du schéma
  (`information_schema.columns`, toutes tables) avant et après : seule différence, les deux colonnes ; une facture et ses
  lignes insérées en `0031` gardent toutes leurs autres colonnes identiques après montée, descente et remontée ; valeurs
  nulles après montée. Couvre CA9.1, CA9.2, CA7.2.
- Adaptation E2 : ces deux tests créent et valident des factures **par les services** sur un schéma `0030` puis `0031` ;
  à partir de T3, ces services lisent et écrivent les colonnes de `0032`. Le peuplement en `0030` passe par
  `generate_number` et des `INSERT` / `UPDATE` SQL (ce que le serveur a réellement en base), la montée à `0031` et ses
  assertions restent, puis `upgrade head` avant la suite par les services. La continuité de la numérotation reste prouvée.
- Fait quand : nouveaux tests verts, suite existante verte hors échecs de T1 (inchangés).
- Taille : environ 50 lignes comptées. Zone critique : non (migration à relire de près). Dépend de : T1.

### T3 - Enregistrer, contrôler et figer le motif
- Périmètre : `schemas/invoices.py`, `services/invoices.py` (tableau, contrôles, `create_invoice`, `update_invoice`,
  `list_invoices`, `get_invoice`, `validate_invoice`, `send_invoice`, `create_credit_note`).
- Fait quand : verts CA4.1, CA5.1, CA5.2, CA5.3, CA5.5 ; restent rouges seulement les tests XML et PDF ;
  `git diff <SHA rouge> HEAD` sur les fichiers de T1 vide. Note : chaque requête nouvelle filtre par `organization_id`.
- Tests à écrire : aucun, la preuve est T1.
- Taille : environ 150 lignes. Zone critique : **oui** : `Derogation-usine: correction prouvee par les tests de T1
  (<SHA rouge>, execution <n>), inchanges entre rouge et vert (CA3.2 de la spec facturx-tva-zero)`.
- Dépend de : T2.

### T4 - Écrire le motif dans le PDF et le Factur-X
- Périmètre : `services/pdf.py` (`_compute_vat_breakdown`, `_build_common_context`, `_build_document_xml`,
  `generate_invoice_pdf` pour le motif), `templates/pdf/base.html` (ventilation, ligne « TVA à 0 % : »).
- Fait quand : verts CA4.2 à CA4.5 et les sept validations de CA4.3 ; CA2.3, CA2.4, CA5.4, CA7.1 toujours verts
  (octet pour octet) ; fichiers de T1 inchangés.
- Taille : environ 100 lignes. Zone critique : **oui** : dérogation, même motif. Dépend de : T3.

### T5 - Déclarer les avoirs en montants positifs avec leur facture d'origine
- Périmètre : `services/pdf.py` (`_credit_note_positive`, lecture de la facture d'origine, `preceding`),
  `templates/pdf/base.html` (ligne « Avoir sur la facture ... »).
- Fait quand : job `backend` entièrement vert (CA6.1 à CA6.5, avoirs de la remise globale) ; fichiers de T1 inchangés.
- Taille : environ 70 lignes. Zone critique : **oui** : dérogation, même motif. Dépend de : T4 (avoir de M1b).

### T6 - Choisir le motif sur l'écran de facture
- Périmètre : `frontend/src/lib/invoices.ts` (types `Invoice`, `InvoiceForm`, `emptyInvoiceForm`, `invoiceToForm`,
  `buildInvoicePayload`, `VAT_EXEMPTION_OPTIONS`, `vatExemptionLabel`, `vatExemptionState`), `lib/invoices.test.ts`,
  `components/blocks/LineEditor.tsx` (`zeroVatNotice` remplace `zeroVatAction`), `documents/DocumentLinesSection.tsx`
  (relais et contenu sous les lignes), `components/app/invoices/VatExemptionFields.tsx` (nouveau : `Field`,
  `SelectInput` avec `NO_VALUE`, `TextInput`), `InvoiceOverlay.tsx` ; `pages/kit/previewApi.ts` si `tsc` l'exige.
- Contrat : `vatExemptionState({ lines, reason, text, franchise, readOnly })` -> `{ visible, readOnly, showReference,
  error, referenceError }` ; ligne à 0 % = règle de la charge utile (`parseFloat(vat_rate) || 0` vaut 0, comme
  `editorLineToPayload`) ; franchise par `useOrgVatRegime` ; « Valider » désactivé si `error` ou `referenceError`,
  « Enregistrer » seulement si `referenceError` (texte de plus de 300 caractères, E3). Charge utile :
  `vat_exemption_reason: reason || null`, `vat_exemption_text` = référence si `exempt`, sinon `null`.
- Tests à écrire (vitest, `lib/invoices.test.ts`) : CA8.1 et l'ordre et les libellés des options (CA8.2).
- Fait quand : deux jobs verts sur ce SHA (SHA final) ; `git diff <SHA rouge> HEAD` sur les fichiers de T1 vide ;
  relecture : seuls des blocs du kit, aucune classe de couleur ou valeur en dur, `components/ui/` intact, seul
  `InvoiceOverlay` coupe l'avertissement (CA8.2, CA8.3) ; `python3 ~/.claude/usine/usine.py verif` acceptée (CA10.1).
- Taille : environ 180 lignes. Zone critique : non (`documentLines.ts`, `money.ts` non touchés). Dépend de : T3.

Clôture (analyste, hors tâches) : specs de référence de la liste de la spec, fiche, `CLAUDE.md`,
`.claude/rules/testing.md` (validateur, `MUSTANG_CLI_JAR`, fichiers de référence sous `backend/tests/facturx_references/`),
tableau (`beta` porte `0031` et `0032`, non autorisées ; `ci.yml` sans validateur). Aucun document d'architecture du
dépôt ne décrit la structure touchée ; aucune structure de dossiers ne change.

## Écarts avec la spec (retour à l'analyste avant T1)

- **E1, contradiction** : CA6.3 exige `test_global_discount_*.py` « inchangés et verts », or
  `test_global_discount_pdf.py` vérifie le XML des **avoirs** (paramètre `kind = "avoir"`, 12 cas) contre les montants
  enregistrés, négatifs : c'est le défaut RB2 que CA6.1 corrige. Les deux critères ne peuvent pas tenir ensemble.
  Correction proposée : dans T1, ces vues Factur-X d'avoir attendent l'opposé des montants enregistrés (le HTML et la base
  restent comparés tels quels) ; CA6.3 devient « inchangés et verts, sauf la vue Factur-X des avoirs de
  `test_global_discount_pdf.py`, réécrite dans T1 ».
- **E2** : `test_migration_0031_populated.py` (sujet clos) appelle les services de facture sur des schémas `0030` et
  `0031` ; dès que ces services utilisent les colonnes de `0032`, il échoue (« colonne inexistante »). Il est adapté dans
  T2 (peuplement en SQL, `upgrade head` avant les services). Rendre les services tolérants à un schéma ancien a été écarté
  (SQL conditionnel écrit pour un test).
- **E3, texte nouveau** : la spec borne la référence à 300 caractères sans message à l'écran. Retenu : « La référence de
  l'exonération ne peut pas dépasser 300 caractères. », qui bloque aussi « Enregistrer » (le serveur refuserait).

## Décisions du propriétaire

Aucune ne bloque. Déjà tranché par Emmanuel : modification du workflow limitée au validateur, migration de deux colonnes
facultatives non appliquée au serveur, aucun déploiement. Lui seront remontées : les trois dérogations de T3 à T5 (même
motif qu'aux sujets précédents) et la modification d'un test d'un sujet clos (E2). Q1 à Q3 de la spec gardent leur
réponse par défaut.

## Décisions prises pour Emmanuel

- Deux colonnes : en brouillon le choix (et la référence pour `exempt`), après validation le motif effectif et la
  mention figés.
- Les cinq valeurs acceptées en entrée de l'API (l'avoir doit pouvoir renvoyer `franchise`) ; l'écran n'en propose que
  quatre.
- Contrôle et tableau des motifs dans `invoices.py`, zone critique existante, plutôt qu'un module hors barrière.
- Avoir : conversion de signe à la frontière du XML, facture d'origine lue avec le filtre de l'organisation et un numéro
  non nul.
- Validateur dans pytest, jar vérifié par SHA-256, aucune mise en cache.
- Neutralisation de deux parties variables des références, nommées au contrat : l'année des numéros et l'adresse
  mémoire `at 0x...` imprimée par le gabarit (défaut laissé en place, R-FX11).
- Le test de capture de T0 est retiré par T1.

## Risques

- **Risque principal : la comparaison octet pour octet (CA2.3).** Un `{% if %}` ajouté au gabarit sur sa propre ligne
  émet des retours à la ligne même quand il est faux, et tous les PDF à taux positifs changeraient d'un octet : CA2.3
  rouge. Parade : contrainte écrite au contrat, relecture de T4 et T5 ; la comparaison le dira à chaque commit.
- **Verdict du validateur trop indulgent** : un rapport mal lu donnerait des verts sans valeur à CA2.4, CA4.3 et CA6.
  Parade : verdict à trois conditions (« Verdict » des contrats) et V1 qui doit être rouge pour BR-S-05 sur T1.
- **Validateur et documents d'aujourd'hui** : si Mustang refuse R1, R2 ou R3 sur T0 (règle Factur-X inattendue), le sujet
  s'arrête à T0 (CA2.2). Le journal de T0 le dira avant tout test rouge.
- **Durée du job `backend`** : une quinzaine de validations Java (environ 10 à 30 s chacune, non mesuré) et une
  quarantaine de PDF réels : quelques minutes de plus, sous le délai de 20 min ; mesurée sur T0 et T1.
- **`ci.yml`** (demandes de fusion vers `main` ou `develop`) lance pytest sans le jar : les tests du validateur y
  échoueront. Spec : `ci.yml` intact. À traiter avant la première fusion vers `main` (tableau, accord d'Emmanuel pour
  toucher ce workflow).
- **Ligne à prix unitaire négatif** sur une facture d'origine : l'avoir positif aurait un BT-146 négatif (BR-27), déjà
  non conforme aujourd'hui sur la facture elle-même ; hors périmètre, au tableau s'il est rencontré.
- **Ordre des éléments CII** (BG-23 à 0 %, `ShipToTradeParty`, `InvoiceReferencedDocument`) : une erreur d'ordre est
  refusée par la XSD du validateur, donc vue par CA4.3 et CA6.
