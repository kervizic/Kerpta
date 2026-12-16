# Vision & Modules

## Cible

TPE, indépendants, artisans, auto-entrepreneurs français (1–10 salariés).
Positionnement : interface aussi simple que Google Search ou un iPhone — une action, un écran, rien de superflu. Normes comptables françaises complètes en dessous.

## Architecture des menus

```
🏠  Tableau de bord

💼  Vente
    ├── Clients
    ├── Catalogue          (articles & services)
    ├── Devis              (DV / BPU — engagement pre-vente)
    ├── Suivi              (Commandes / BL / Attachements / Situations — docs d'execution unifies)
    ├── Contrats           (enveloppes avec devis, avenants, budget)
    └── Factures & Avoirs

🛒  Achat
    ├── Fournisseurs
    ├── Devis reçus
    ├── Commandes
    ├── Factures reçues
    └── Notes de frais

👥  RH
    ├── Employés
    ├── Fiches de paie
    └── Contrats de travail  (→ contracts WHERE type = 'employment')

📊  Comptabilité
    ├── Journal
    ├── Déclaration TVA
    ├── Export FEC
    ├── Bilan & Résultat
    ├── PV d'Assemblées     (AG, résolutions, signature)
    └── URSSAF AE          (visible uniquement si legal_form = 'AE')

🌐  Mini-site              (entrée directe dans la sidebar)

⚙️  Paramètres
    ├── Général            (infos org, SIRET, logo, couleurs, police)
    ├── Membres & Rôles
    ├── Modules
    ├── Documents          (colonnes, intitulés, numérotation)
    ├── Stockage
    ├── Banque
    ├── Mini-site
    └── Intégrations       (URSSAF AE, DocuSeal, Nordigen)
```

**Règles de visibilité :** chaque entrée de menu disparaît si le module correspondant est désactivé (`module_*_enabled = false`). Le menu RH → Contrats de travail n'est visible que si `module_contracts_enabled = true`.

---

## Activation des modules

Chaque module peut être activé ou désactivé indépendamment par organisation depuis Paramètres → Modules. Par défaut tous les modules sont actifs. Un module désactivé disparaît complètement de la navigation et de l'API pour les membres de cette organisation.

Colonnes BDD : `module_quotes_enabled`, `module_invoices_enabled`, `module_purchase_orders_enabled`, `module_purchases_enabled`, `module_expenses_enabled`, `module_payroll_enabled`, `module_accounting_enabled`, `module_esignature_enabled`, `module_banking_enabled`, `module_contracts_enabled`, `module_minisite_enabled`, `module_urssaf_ae_enabled` — toutes BOOLEAN DEFAULT true, sauf `module_urssaf_ae_enabled` DEFAULT false (activé uniquement si `legal_form = 'AE'`).

---

## Modules

### Catalogue produits & services

Référentiel central des articles, prestations et fournitures de l'organisation. Utilisé à la saisie des lignes de devis et de factures.

**Catalogue général**
- Chaque article possède : référence, désignation, description, unité, taux TVA, compte PCG, prix unitaire HT.
- Prix de vente calculable soit en valeur fixe (`sale_price_mode: fixed`), soit par coefficient appliqué à un prix d'achat de référence (`sale_price_mode: coefficient`).

**Coefficients de prix (`price_coefficients`)**
- Liste de coefficients nommés, applicables partout où un prix est calculé par ratio.
- Exemples : `"Matière ×1.2"`, `"Main d'œuvre ×1.8"`, `"Remise client Dupont ×0.9"`.
- Un coefficient peut être général (toute l'organisation) ou attribué à un client spécifique (`client_id` non null).

**Articles client-spécifiques**
- Un article peut être créé directement pour un seul client (`client_id` non null, `is_in_catalog = false`) : ne pollue pas le catalogue général.
- Il peut être promu au catalogue général ultérieurement (`is_in_catalog = true`).

**Variantes client (`client_product_variants`)**
- Pour chaque article du catalogue général, on peut définir une ou plusieurs variantes pour un client donné : référence client, désignation client, prix adapté.
- Mode de prix de la variante : `inherit` (prix catalogue général), `fixed` (prix fixe), `coefficient` (coef entre prix général et prix client).
- Un même article général peut avoir **plusieurs variantes** chez un même client (pour deux déclinaisons tarifaires d'une même prestation) — distinguées par un `variant_index`.
- Si `price_mode = coefficient`, la mise à jour du prix général est répercutée automatiquement sur la variante.

**Achats liés à un article (`product_purchase_links`)**
- Un article peut référencer un ou plusieurs achats fournisseur, chacun avec un prix d'achat HT.
- Prix de vente calculé depuis l'achat : fixe ou par coefficient nommé.
- Un achat est marqué comme source principale (`is_default = true`).

**Articles composés — feature future (`product_components`)**
- Un article `is_composite = true` est constitué d'autres articles (composants) avec quantité et unité.
- Permet de composer par exemple : `"Installation" = 4h main d'œuvre + 2 câbles HV`.
- La valorisation d'un article composé est calculée à partir des prix de ses composants.

### Devis

Document commercial adressé à un client avant toute commande ou contrat.

- Création, envoi PDF/email, suivi statut
- Statuts : `draft → sent → accepted / refused / expired`
- **Statut affiché, calculé à la lecture** : la colonne `status` ne contient que ce que les actions y posent (`draft`, `sent`, `accepted`, `refused`) ; aucun code n'écrit `expired`. L'API (`GET /quotes`, `GET /quotes/{id}`, `GET /quotes/lines` champ `quote_status`, `GET /contracts/{id}/quotes`) rend un statut affiché qui en dérive : un devis dont la colonne vaut `sent` (ou `expired`, traitée comme `sent`) est `expired` si sa date de validité est renseignée et strictement antérieure à aujourd'hui, `sent` sinon (date absente, du jour ou future) ; tout autre statut est rendu tel quel (un brouillon à validité passée reste « Brouillon »). « Aujourd'hui » est la date calendaire à Paris au moment de la requête, calculée par PostgreSQL (`(now() AT TIME ZONE 'Europe/Paris')::date`), indépendante du fuseau du conteneur et de la session. Le paramètre `status` de ces listes filtre sur le statut affiché, `total` compris ; sur `GET /quotes` et `GET /quotes/lines`, il accepte une ou plusieurs valeurs séparées par des virgules (un document est rendu si son statut affiché est l'une d'elles ; espaces et valeurs vides ignorés ; valeur inconnue : rien ; paramètre fait seulement de virgules ou d'espaces : aucun filtre). Rien n'est écrit en base (pas de tâche planifiée). Expressions SQL uniques : `services/display_status.py`. `GET /clients/{id}/quotes` et la chaîne documentaire (`executions.get_chain`) rendent encore la colonne (aucun écran ne les affiche)
- **Liste des devis** (`GET /quotes`) : seulement les devis de la société qui ont un client enregistré (un devis sans client, par exemple créé par l'import IA sans client reconnu, n'est ni rendu ni compté) ; plus récents d'abord (date de création). `client_search` cherche, sans distinction de casse, une partie du nom du client de la société ; un devis dont le client enregistré est celui d'une autre société (données anciennes seulement : `POST` et `PATCH` le refusent) reste listé avec `client_name` nul et `client_id` tel qu'enregistré, et n'est jamais trouvé par cette recherche. Réponse `{items, total, page, page_size, total_pages}` : `total` = nombre de devis rendus par tous les filtres, sans pagination ; `total_pages` = `ceil(total / page_size)`, 0 si `total` vaut 0. Tout nombre de devis lu dans `total` (tableau de bord compris) exclut donc les devis sans client
- Devis expiré : modifiable, acceptable et refusable comme un devis envoyé (mêmes actions à l'écran) ; reporter sa validité à aujourd'hui ou plus tard le rend de nouveau « Envoyé ». **Limite connue** : un devis dont la colonne vaut déjà `expired` (valeur qu'aucun code n'écrit) s'affiche modifiable, mais l'enregistrer, l'accepter ou le refuser répond 409, car ces actions lisent la colonne et n'acceptent que `draft` ou `sent` (question au propriétaire, `docs/usine/TABLEAU.md`)
- Conversion devis → facture en 1 clic
- Numérotation : `DV-YYYY-NNNN` - automatique, non modifiable (règle commune : section Factures, « Numérotation des documents »)
- Validité par défaut : 30 jours (paramétrable)
- Un devis converti est verrouillé (immuable)

**Intitulé configurable :** chaque document peut avoir un intitulé choisi parmi une liste configurable par organisation. Liste par défaut du serveur : `["Devis", "Attachement", "BPU"]` (« Attachement » masqué à la saisie par le front). L'organisation peut ajouter ou retirer des intitulés depuis les Paramètres. Stocké dans `organizations.quote_document_types JSONB`.

**Types de devis et lien aux contrats :**

| Type (`document_type`) | Usage | Lien contrat |
|---|---|---|
| `devis` | Devis standard, prestation ou fourniture | Optionnel (`contract_id` nullable) |
| `bpu` | Bordereau de Prix Unitaires — tarification sans quantités | Devient le référentiel de prix du contrat (`bpu_source_id`) |
| `avenant` | Modification d'un contrat existant (`is_avenant = true`) | Obligatoire (`contract_id` + `avenant_number`) |

> **Note :** les attachements sont des documents d'exécution (voir `18 - Documents d'Execution.md`). Le type `attachement` des devis n'est retiré que de la saisie côté front (étape 7 de la refonte UI : ni proposé à la création, ni dans le filtre de la liste ; un devis existant de ce type le garde). Il reste accepté par le schéma backend (`devis`, `bpu`, `attachement`) et présent dans la liste par défaut des organisations (`["Devis","Attachement","BPU"]`, voir spec 00) ; son retrait des données est à décider.

**Mode BPU — champ unique :**
`show_quantity` (défaut `true`) : si `false`, la colonne quantité **et** tous les totaux (ligne + globaux) sont masqués. Sans quantité les montants n'ont pas de sens — les deux sont donc liés à ce seul champ. Seul le prix unitaire HT par prestation est affiché.

**Mentions obligatoires :** numéro, date émission/validité, coordonnées vendeur+client (SIRET), description, prix unitaire HT, taux TVA, conditions paiement. Quantité et totaux peuvent être omis selon la configuration du document.

**Signature électronique (module `esignature`) :**
- Moteur : **DocuSeal** (open source MIT, auto-hébergé) — voir `Agent/11 - Signature Électronique.md`
- Bouton "Envoyer pour signature" disponible sur : devis, contrats, bons de commande fournisseurs, fiches de paie
- Gestion multi-signataires : owner peut signer en premier, puis envoi au(x) destinataire(s)
- Statuts : `none → awaiting → viewed → signed / refused / expired`
- PDF signé avec audit trail rapatrié via `StorageAdapter` → champ `signed_pdf_url` du document
- Relances automatiques configurables (J+2, J+5 si non signé)
- Module désactivable indépendamment (`module_esignature_enabled = false`)

### Factures
- Création depuis devis ou directe
- Numérotation proforma : `PF-YYYY-NNNN` - attribué automatiquement à la création (brouillon)
- Numérotation définitive : `FA-YYYY-NNNN` - attribué à la validation, séquentielle, sans trou, immuable, unique même quand plusieurs processus du serveur valident en même temps (règle commune ci-dessous)
- Format de sortie : **Factur-X EN 16931** (pas un simple PDF)
- Statuts : `draft → validated → sent → partial / paid / overdue / cancelled`
- **Statut affiché, calculé à la lecture** : la colonne `status` ne contient que ce que les actions y posent (`draft`, `validated`, `sent`, `paid`, `cancelled`) ; aucun code n'écrit `partial` ni `overdue`. `GET /invoices` et `GET /invoices/{id}` rendent un statut affiché. Pour une facture qui n'est pas un avoir et dont la colonne vaut `sent` (ou `partial`, `overdue`, traitées comme `sent`), avec D l'échéance, P `amount_paid` et T `total_ttc` enregistrés, comparés au centime : (1) T > 0, P < T et D renseignée et strictement antérieure à aujourd'hui : `overdue` (prime sur « partiel ») ; (2) sinon 0 < P < T : `partial` ; (3) sinon `sent`. Échéance du jour ou absente : jamais en retard ; facture à montant nul : ni en retard ni partielle. Tout autre statut (une facture `validated` non envoyée n'est jamais en retard) et tout avoir sont rendus tels quels. « Aujourd'hui » : même règle que pour les devis (date calendaire à Paris, calculée par PostgreSQL). Le paramètre `status` de la liste filtre sur le statut affiché, `total` compris. Rien n'est écrit en base. `GET /clients/{id}/invoices` et la chaîne documentaire rendent encore la colonne
- **Liste des factures** (`GET /invoices`) : `status` = un seul statut affiché. `client_search` cherche, sans distinction de casse, une partie du nom recopié sur la facture (`client_name`), sinon du nom du client de la société (un client d'une autre société se lit absent : jamais trouvé). Réponse `{items, total, page, page_size, total_pages}` : `total` = nombre de factures rendues par tous les filtres, sans pagination ; `total_pages` = `ceil(total / page_size)`, 0 si `total` vaut 0
- Aucune saisie de paiement partiel n'existe (table `payments` inutilisée, `amount_paid` ne vaut que 0 ou `total_ttc`) : « Partiel » ne s'affiche donc aujourd'hui pour aucune facture créée par l'application. Les factures créées par « Facturer » un document d'exécution n'ont pas d'échéance : elles ne sont jamais « En retard » (questions au propriétaire, `docs/usine/TABLEAU.md`)
- Marquer payée (`POST /invoices/{id}/mark-paid`, permission `invoices:write`) : possible seulement depuis `sent`, `partial` ou `overdue`. La facture passe à `paid`, `amount_paid` prend la valeur de `total_ttc` et `paid_at` la date et l'heure du marquage. Depuis tout autre statut, refus 409 et rien ne change. Le marquage ne modifie aucun autre document (devis, document d'exécution, contrat) : le statut d'un document d'exécution s'arrête à `invoiced` (spec 18).
- Document d'exécution source : une facture créée par « Facturer » un document d'exécution garde ce document ; sa fiche affiche « Document d'exécution source » (type et numéro, par exemple « Situation SA-2026-0003 »). `GET /invoices` et `GET /invoices/{id}` rendent `execution_document_id`, `execution_document_type`, `execution_document_number`, à `null` sans source, source supprimée ou source d'une autre organisation (rien n'en est révélé). Règle complète : spec 18, « Source d'une facture, en lecture »
- Avoir : `AV-YYYY-NNNN` - attribué à la validation, reprend les lignes en négatif, lié à la facture d'origine ; sans document d'exécution source. Il reprend la remise globale de la facture (`discount_type` et `discount_value` recopiés, valeur positive) et ses totaux sont l'opposé exact des totaux enregistrés de la facture (règle de la remise globale ci-dessous). Il recopie aussi le motif de TVA à 0 % et son texte. Montants négatifs en base, à l'écran et sur le PDF ; le Factur-X les déclare en positif (type 381) avec le numéro et la date de la facture d'origine, et le PDF imprime « Avoir sur la facture FA-AAAA-NNNN du JJ/MM/AAAA » (spec 06, « Avoirs »)
- Relances automatiques configurables

**Motif de la TVA à 0 % (factures et avoirs).** Un document qui a au moins une ligne à 0 % porte **un** motif,
valable pour toutes ses lignes à 0 % (`invoices.vat_exemption_reason`, `vat_exemption_text`) :
`reverse_charge` (« Autoliquidation » : sous-traitance du bâtiment, ou services à un professionnel d'un autre pays
de l'UE), `intra_eu_goods` (« Livraison de biens dans un autre pays de l'UE »), `export_goods` (« Exportation de
biens hors de l'UE »), `exempt` (« Autre opération exonérée », référence de l'exonération saisie, 300 caractères
au plus) et `franchise` (jamais choisi : déduit de `organizations.vat_regime = 'none'`, quel que soit le motif
enregistré). Mention de chaque motif, catégorie et code Factur-X : spec 06, « TVA à 0 % ».
- Brouillon (`POST /invoices`, `PATCH /invoices/{id}`) : motif et référence facultatifs ; motif hors liste ou
  référence de plus de 300 caractères : 422. Facture validée : 409 « Champs non modifiables après validation :
  ... » ; envoyée ou au-delà : 409 comme toute modification.
- Validation (`POST /invoices/{id}/validate`, et `POST /invoices/{id}/send` depuis un brouillon), document à ligne
  à 0 % : contrôle **avant** de prendre le numéro ou de figer quoi que ce soit ; refus 422, rien d'écrit, premier
  refus seulement, dans cet ordre :
  1. pas de motif : « Indiquez le motif de la TVA à 0 % avant de valider la facture. » ;
  2. `exempt` sans référence : « Indiquez la référence de l'exonération avant de valider la facture. » ;
  3. `reverse_charge`, `intra_eu_goods`, `export_goods` sans numéro de TVA de la structure : « Le numéro de TVA
     intracommunautaire de votre structure est obligatoire pour ce motif (à renseigner dans Ma structure). » ;
  4. `franchise`, `exempt` sans numéro de TVA ni SIREN de la structure : « Le SIREN ou le numéro de TVA de votre
     structure est obligatoire pour ce motif (à renseigner dans Ma structure). » ;
  5. `reverse_charge`, `intra_eu_goods` sans numéro de TVA du client : « Le numéro de TVA intracommunautaire du
     client est obligatoire pour ce motif. » ;
  6. `intra_eu_goods` et client en France (`country_code` `FR`, ou absent) : « Une livraison intracommunautaire
     suppose un client établi dans un autre pays de l'Union européenne. » ;
  7. `export_goods` et client en France : « Une exportation suppose un client établi hors de France. »
- Accepté : motif effectif et texte de la mention **figés** avec le numéro et les copies ; les PDF et Factur-X
  suivants les relisent tels quels (changement de régime de la structure ou des textes de loi sans effet).
  Document sans ligne à 0 % : aucun motif exigé, colonnes vides après validation.
- Aucune liste des pays de l'UE : un client hors UE en « livraison UE » n'est pas détecté. Devis, BPU et
  documents d'exécution n'ont pas de motif. Une facture validée avant l'existence du motif n'en a pas : elle se
  régénère sans (spec 06).

**Remise globale (règle commune aux devis, factures, avoirs et documents d'exécution).** Un document porte
une remise globale `discount_type` (`none`, `percent`, `fixed`) et `discount_value`. Calcul unique pour
l'écran (`frontend/src/lib/money.ts`, `calcTotals`, en centimes), la base (`compute_document_totals` de
`services/invoices.py`, en `Decimal`), le PDF et le Factur-X (`services/pdf.py`, même fonction) ; « arrondi » =
ROUND_HALF_UP à 2 décimales, le demi-centime s'éloignant de zéro. La remise réduit la base HT de chaque taux, la
TVA du taux est calculée ensuite sur sa base remisée (CGI art. 267 II 2° ; décision d'Emmanuel du 2026-12-13).
1. Lignes inchangées : HT ligne = arrondi(quantité x prix x (1 - remise de ligne / 100)), TVA ligne = arrondi(HT
   ligne x taux / 100). Les lignes enregistrent ces montants, avant remise globale.
2. Par taux t : B_t = somme des HT de ligne, V_t = somme des TVA de ligne ; B = somme des B_t.
3. Sans remise (`none`, ou valeur 0) : HT = B, TVA = somme des V_t, TTC = HT + TVA.
4. Pourcentage p : remise du taux R_t = arrondi(B_t x p / 100).
5. Montant F : R_t = arrondi(F x B_t / B) pour chaque taux sauf le taux de reliquat (plus grand |B_t|, à
   égalité le taux le plus élevé), qui reçoit F - somme des autres R_t. Si B < 0 (avoir), calcul sur le document
   de signe opposé puis inversion des signes.
6. Avec remise : base nette N_t = B_t - R_t, TVA du taux T_t = arrondi(N_t x t / 100) ; HT = somme des N_t,
   TVA = somme des T_t, TTC = HT + TVA.
7. `subtotal_ht`, `total_vat`, `total_ttc` enregistrés sont ces montants après remise. La ventilation par taux
   n'est pas enregistrée : elle se recalcule par la même règle depuis les lignes et la remise enregistrées.
   Chaque taux positif présent dans les lignes figure dans la ventilation, même à TVA 0,00.

Exemple : 1 x 1 000,00 € à 20 %, remise 100,00 € : HT 900,00, TVA 180,00, TTC 1 080,00. Cas de référence
(B0 à B20), partagés par vitest et pytest : `frontend/src/lib/globalDiscount.cases.json`.

Bornes (serveur : 422, corps `{"detail": "<message>"}`, rien n'est écrit ; écran : message sous le champ,
enregistrement désactivé). Contrôles dans cet ordre, seul le premier refus est rendu ; avec `none` la valeur
n'est pas contrôlée :
- négative : « La remise globale ne peut pas être négative. » ;
- plus de 2 décimales non nulles (10.005 refusé, 10.500 accepté) : « La remise globale a au plus 2 décimales. » ;
- pourcentage au-delà de 100 : « La remise globale en pourcentage doit être comprise entre 0 et 100. » ;
- montant supérieur à |B| (document sans ligne compris) : « La remise globale ne peut pas dépasser le total HT
  des lignes. »
- à l'écran seulement, saisie illisible (contrôlée en premier) : « La remise globale doit être un nombre. »
  (côté serveur, Pydantic refuse un `Decimal` illisible avec son propre message).

Recalcul : à la création, et à chaque modification d'un brouillon qui envoie ses lignes ou `discount_type` /
`discount_value` (lignes envoyées, sinon enregistrées ; remise envoyée, sinon enregistrée), contrôles et calcul
avant toute écriture ; aucun autre chemin n'écrit de total. La duplication d'un devis recalcule ses totaux depuis
les lignes et la remise copiées. Une facture validée n'est jamais recalculée (ni lecture, ni PDF, ni Factur-X, ni
« Envoyer », ni « Marquer payée », ni modification de ses notes). Règles propres aux documents d'exécution
(situation à remise en montant, facturation `by_origin`) : spec 18.

**Remise sur un chantier facturé par situations.** Une situation ne porte jamais elle-même de remise de document
en montant, ni de remise de document en pourcentage quand son marché porte une remise en pourcentage (refus,
spec 18). La remise, en montant ou en pourcentage, d'un devis de son marché (BPU, avenant accepté, devis source)
y devient des **lignes Remise**, une par taux, de montant négatif égal à la ventilation que le devis imprime
(règle 5 ci-dessus en montant, règle 4 en pourcentage) : elles suivent le cumul des situations, sont déduites
une seule fois au total et facturées en lignes à quantité -1 (spec 18, « Remise du marché dans les
situations »). `from-quote` ne recopie plus la remise du devis sur une situation. Exemple : devis de
10 000,00 € à 20 %, remise 500,00 € ou 5 %, situations à 30 %, 70 %, 100 % : 2 850,00, 3 800,00, 2 850,00 € HT,
soit 9 500,00 € HT au total.

**Numérotation des documents (règle commune).** Un numéro a la forme `<préfixe>-AAAA-NNNN`. Préfixes :
FA, AV, PF (factures, avoirs, proformas), DV (devis), CT (contrats), PJ (pièces jointes), BC, BL, AT, SA
(documents d'exécution, spec 18). Une **séquence** est définie par l'organisation, le préfixe et l'année :
- chaque séquence a son propre compteur (une facture ne fait pas avancer les avoirs, une commande ne fait pas
  avancer les bons de livraison) ; le premier numéro de l'année est `0001`, le suivant est le plus grand
  numéro existant de la séquence plus un ;
- deux documents d'une même séquence demandés au même instant ne reçoivent jamais le même numéro, qu'ils
  viennent de la même instance de l'api, de plusieurs processus de l'api ou d'une tâche Celery : le second
  attend que le premier soit enregistré, puis reçoit le numéro suivant. Deux séquences différentes ne
  s'attendent pas, sauf rarement (attente inutile, jamais un numéro faux). Mécanisme : spec 02, « Numérotation :
  unicité et verrou » ;
- une transaction annulée ne consomme pas de numéro ; l'année est celle du jour où le numéro est attribué
  (horloge du serveur), pas la date d'émission saisie ;
- chaque organisation a ses propres séquences : deux organisations peuvent avoir le même numéro (chacune sa
  `FA-2026-0001`) ; dans une organisation, la base refuse un deuxième document de même numéro, proformas et
  pièces jointes compris (filet de sécurité, le calcul sous verrou n'en produit pas). Règles en base : spec 02
  (migration `0031`, **non appliquée au serveur de test au 2026-12-15** : celui-ci refuse encore un numéro
  déjà pris par une autre organisation).

**Mentions obligatoires (art. L441-9 Code de commerce) :** numéro unique, date émission, date prestation, identité vendeur (SIRET + TVA), identité acheteur, description, quantité, PU HT, taux TVA, total HT/TVA/TTC, échéance, pénalités de retard, indemnité forfaitaire 40€.

### Documents d'exécution (Suivi)

Architecture unifiée pour tous les documents intermédiaires entre l'engagement (devis) et la facturation. Voir `18 - Documents d'Execution.md` pour la spec complète.

**4 types, même table `execution_documents` :**
- **Commande** (`order`, BC-YYYY-NNNN) : confirmation de commande client
- **Bon de livraison** (`delivery`, BL-YYYY-NNNN) : preuve de livraison de marchandises
- **Attachement** (`work_report`, AT-YYYY-NNNN) : relevé terrain des quantités exécutées (BTP)
- **Situation** (`progress`, SA-YYYY-NNNN) : avancement cumulé en % (contrats long terme, BTP)

**Principes :**
- Tous au même niveau (pas de hiérarchie parent-enfant)
- Chacun peut indépendamment déclencher une facture
- Liens horizontaux entre pairs via `execution_links` (fulfills / consolidates)
- Liens verticaux vers devis source (`source_quote_id`), contrat (`contract_id`), facture (`invoice_id`)
- Types activables par organisation via `enabled_exec_types` JSONB
- Pré-remplissage intelligent : "Créer depuis..." copie les lignes avec calcul des quantités restantes/% précédents

### Achats fournisseurs

Gestion complète du cycle achat en trois étapes.

**Devis fournisseur reçu**
- Pas de numérotation interne Kerpta — on conserve la référence du fournisseur
- Statuts : `received → accepted / refused / expired`
- Conversion en bon de commande fournisseur en 1 clic
- Archivage pour comparaison tarifaire

**Bon de commande fournisseur**
- Pas de numérotation interne Kerpta — on conserve la référence du fournisseur
- Statuts : `draft → sent → confirmed / cancelled`
- Lié au devis fournisseur d'origine (optionnel)
- Lié à la facture fournisseur à réception

**Facture fournisseur reçue**
- Pas de numérotation interne Kerpta (référence propre du fournisseur conservée)
- Un même fournisseur ne peut pas avoir deux fois le même numéro dans une organisation, pour chaque type de
  document fournisseur (protection contre la double saisie) ; deux fournisseurs différents le peuvent (spec 02)
- Statuts : `received → validated → paid / contested`
- Lié au bon de commande fournisseur (optionnel)
- Génération automatique des écritures comptables (401xxx Fournisseurs + 6xxxxx Charges + 44566x TVA déductible)
- Stockage du PDF reçu dans le storage externe de l'organisation (via `StorageAdapter`)

### Notes de frais
- Saisie mobile ou desktop
- OCR automatique des justificatifs (Mindee API)
- Statuts : `draft → submitted → approved / rejected → reimbursed`
- Catégories et comptes PCG associés :

| Catégorie | Compte PCG |
|---|---|
| Repas / réception | 6257 |
| Transport (train, avion) | 6251 |
| Hébergement | 6257 |
| Carburant | 6061 |
| Indemnités kilométriques | 6251 |
| Matériel bureau | 6063 |
| Télécom | 6260 |

- Seuil de validation configurable par organisation (défaut : 0€ → toutes les dépenses requièrent validation)
- Validateur : tout membre ayant la permission `expenses:validate` (owner ou accountant par défaut)
- Indemnités kilométriques : barème fiscal annuel (fichier de config versionné)

### Fiches de paie
- Calcul automatique cotisations (taux dans fichier de config versionné)
- Statuts : génération → validation → paiement
- Export DSN (norme v3, Net-Entreprises, délai le 5 ou 15 du mois)
- Archivage légal 5 ans employeur / vie entière salarié

### Tableau de bord

**Livré (refonte étape 6)** : page d'accueil de `/app` avec une organisation. Uniquement des
documents et leur nombre, tirés des routes de liste existantes ; aucun montant agrégé.
- Actions « Nouveau devis » et « Nouvelle facture » : même fenêtre de création que les pages Devis
  et Factures, ouverte par-dessus le tableau de bord.
- « Factures à encaisser » : nombre de factures (hors avoirs) au statut affiché `sent`, `partial`
  ou `overdue` (somme des `total` des trois listes, statuts disjoints), et les 5 plus récentes
  (numéro, client, échéance, total TTC enregistré, statut) ; le retard se lit au badge « En retard »
  rendu par le serveur.
- « Devis en attente de réponse » : nombre de devis au statut affiché `sent` ou `expired` (un devis
  expiré peut encore être accepté) et les 5 plus récents (numéro, client, validité, total TTC
  enregistré, statut).
- Aucune comparaison de date dans le navigateur : les statuts affichés sont ceux du serveur.
- « À finaliser » : devis en brouillon (devis sans client exclus, comme de la liste Devis),
  factures en brouillon, factures validées non envoyées ;
  les nombres de factures comptent les avoirs (comme la page Factures vers laquelle ils mènent).
- Une ligne s'ouvre dans la fenêtre du document ; les sections se mettent à jour après une
  modification. Chaque section n'apparaît que si l'entrée Devis ou Factures de la barre latérale
  est visible (module actif et permission de lecture) ; état vide explicatif sinon. Chaque section
  a ses états de chargement, de liste vide et d'erreur.

**Cible, non construite** (données absentes : pas d'achats, pas de banque, aucune route
d'indicateurs) :
- 4 KPIs : CA du mois, Encaissements, Impayés, Dépenses
- Graphique trésorerie 12 mois glissants
- Feed activité (8 entrées max)
- Alertes : factures en retard, TVA due dans < 7j, devis expirant dans < 3j

### Inscription & Onboarding

Il n'y a pas de page d'inscription distincte : la connexion OAuth crée le compte s'il n'existe
pas (`GOTRUE_DISABLE_SIGNUP=false`). La vitrine annonce une bêta privée alors que l'inscription
est ouverte de fait (constat H6 de `19e`, non traité).

**Flux d'arrivée d'un nouvel utilisateur**
1. `/login` → « Continuer avec {fournisseur} » (un bouton par fournisseur actif)
2. OAuth → compte GoTrue créé ou retrouvé → `/callback` ouvre la session → `/invite/{jeton}` si
   l'utilisateur venait d'un lien d'invitation, sinon `/app`
3. Sans organisation, seul l'onboarding s'affiche, quel que soit le chemin (exception : un
   super-admin garde les deux pages Config Kerpta)

**Wizard d'onboarding (choix à l'arrivée)**

```
Bienvenue sur Kerpta
┌─────────────────────────────────────────────────────────┐
│  [Créer mon entreprise]  [Rejoindre une structure]       │
└─────────────────────────────────────────────────────────┘
```

- **Créer mon entreprise** → SIREN ou SIRET, « Rechercher » (au moins 9 chiffres) → entreprise trouvée → Nom (prérempli, modifiable, obligatoire), régime TVA (facultatif, prérempli en franchise si le CA connu est supérieur à 0 et au plus 36 800 €), email et téléphone facultatifs → l'utilisateur devient `owner` de la nouvelle organisation, qui devient son organisation active → tableau de bord
- **Rejoindre une structure** → recherche par SIREN (9 chiffres) ou SIRET (14 chiffres) exact, espaces ignorés, « Rechercher » désactivé sinon ; seules les structures de ce SIREN sont proposées (nom et SIREN, 10 au plus), pas de recherche par nom (règle dans la spec 05) → sélection → message facultatif (500 caractères maximum) → demande `pending` enregistrée → écran « Demande envoyée », sans promesse de notification ni d'email
- Depuis le sélecteur d'organisation, « Créer une structure » et « Rejoindre une structure » ouvrent directement l'étape (`/app/onboarding?action=create|join`) : c'est le chemin d'un utilisateur déjà membre qui veut une organisation de plus

**Invitation** : `/invite/{jeton}` montre l'organisation, le rôle, l'expiration et l'adresse attendue si l'invitation est nominative ; « Accepter l'invitation » rend l'organisation rejointe active ; « Plus tard » ramène à l'application sans refuser (aucune route de refus). Sans session, le jeton est mis de côté et repris après la connexion.

**Pas encore construit** (routes de lecture et de décision des demandes présentes côté backend, aucun écran) :
- Création d'invitations, écran Paramètres → Membres et onglet « Demandes en attente »
- Acceptation (avec choix du rôle) ou refus d'une demande depuis l'interface
- Toute notification, dans l'application ou par email (aucune n'est envoyée aujourd'hui)
- Menu « Mes organisations » dans le compte

> **Note technique :** `GOTRUE_DISABLE_SIGNUP` passe à `false` pour autoriser l'inscription libre. La sécurité repose sur la couche applicative Kerpta : un utilisateur sans organisation approuvée ne peut accéder à aucune donnée — le wizard d'onboarding est obligatoire.

### Multi-société

Un utilisateur peut appartenir à plusieurs organisations simultanément avec des rôles différents dans chacune. Le sélecteur d'organisation est accessible depuis le header de l'application.

- Sélecteur dans la sidebar : nom de l'organisation active + chevron → liste déroulante de toutes les organisations du compte
- Chaque organisation a son propre contexte de données, ses propres permissions, son propre abonnement
- Passer d'une organisation à l'autre ne nécessite pas de reconnexion

### Recherche entreprise (SIREN / SIRET / TVA / nom)

Disponible dans trois contextes : création d'organisation (onboarding owner), création de client, création de fournisseur.

- Recherche unifiée par **SIREN** (9 chiffres), **SIRET** (14 chiffres), **numéro TVA intracommunautaire** (extraction automatique du SIREN depuis le format `FR{2}{SIREN}`), ou **raison sociale** (recherche textuelle)
- API : **INSEE Sirene v3** — lookup direct sur SIREN/SIRET, recherche nominale avec pagination
- Auto-complétion des champs à la sélection : raison sociale, adresse complète, forme juridique, code APE/NAF, capital social, ville RCS
- Validation SIRET par algorithme de Luhn avant tout appel API
- Résultat affiché sous forme de liste sélectionnable (max 10 résultats) → sélection → pré-remplissage du formulaire
- Si la société est déjà connue (même SIRET en base) : avertissement sans blocage

### Clients & Fournisseurs
- Recherche par SIREN / SIRET / TVA / nom via API Sirene (voir module dédié ci-dessus)
- Fiche client : onglets Infos / Factures / Devis / Paiements / Notes
- Solde client en temps réel

### Rapprochement bancaire & suivi des règlements

Module de connexion aux comptes bancaires, import de relevés, et rapprochement automatique avec les factures et dépenses.

**Connexion bancaire — Nordigen (GoCardless Bank Data API)**
- Flux OAuth Nordigen : sélection de la banque → redirection → consentement PSD2 → retour Kerpta
- À la première connexion : récupération de l'historique complet disponible (selon la banque, 90j à 2 ans)
- Synchronisation automatique toutes les 24h via tâche Celery planifiée
- Gestion expiration consentement PSD2 (90 jours) :
  - Rappel email J-14, J-7, J-1 avant expiration
  - Alerte dans le dashboard dès J-14
  - À l'expiration : la connexion passe en statut `expired`, import automatique suspendu, lien de renouvellement affiché

**Import manuel de relevés**
- Formats supportés : CSV, OFX, QIF, MT940, CAMT.053
- Parseur par format → normalisation vers le schéma `BankTransaction` commun
- Déduplication automatique à l'import : si une transaction avec même `(account_id, date, amount, label)` existe déjà → ignorée avec rapport

**Schéma de transaction normalisé**
```
BankTransaction {
  id, account_id, date, amount, currency,
  label, reference,
  source        // nordigen | import
  external_id   // ID Nordigen (dédoublonnage synchro)
  status        // unmatched | suggested | reconciled | ignored
}
```

**Moteur de rapprochement**

Score calculé pour chaque paire (transaction, document) :

| Critère | Points |
|---|---|
| Montant identique | +50 |
| Date proche (±30 jours) | +20 |
| Nom client/fournisseur dans libellé | +20 |
| Numéro de facture dans libellé | +100 |

- Score ≥ 70 → proposition automatique de rapprochement (statut `suggested`)
- Score < 70 → transaction reste `unmatched`, rapprochement manuel possible
- Paiements **partiels** : un rapprochement peut couvrir une fraction du montant de la facture
- Paiements **groupés** : une transaction peut être rapprochée avec plusieurs documents
- **Abonnements** : détection de transactions récurrentes (même montant + même libellé sur N mois)

**Interface utilisateur**
```
┌────────────────────────────────────────────────────────────┐
│ Transaction : -1 200,00 €  —  15/03/2026  —  VRT DUPONT   │
│ Suggestion  : Facture FA-2026-0042  —  1 200,00 €          │
│ Score       : ████████░░  82/190                           │
│                          [Valider]  [Ignorer]  [Chercher]  │
└────────────────────────────────────────────────────────────┘
```
- Colonne gauche : transactions non rapprochées
- Colonne droite : suggestion de document + score de confiance + bouton "Valider le rapprochement"
- À la validation : statut transaction → `reconciled`, statut document → `paid` (ou `partial`), QR Code de paiement associé supprimé

### QR Code paiement (SEPA SCT)

Disponible sur les **factures clients** et les **fiches de paie**.

- Génère un QR Code au format **EPC069-12** (standard SEPA Credit Transfer) contenant : IBAN, BIC, montant, libellé (numéro de facture ou de bulletin)
- Affiché dans l'interface web (téléchargeable) et intégré au PDF généré
- **Suppression automatique** dès que le rapprochement bancaire correspondant est validé — évite les doublons de paiement
- Statuts : `active` → `reconciled` (supprimé à la validation du rapprochement) / `expired` (si date d'échéance dépassée)
- Libellé SEPA limité à 140 caractères — format : `{N° facture} {Raison sociale client tronquée}`

### Contrats

Un contrat dans Kerpta est une **enveloppe légère** qui regroupe des devis et des avenants. Il n'a pas de lignes propres — sa valeur découle des documents qui lui sont rattachés. Les documents d'exécution (commandes, BL, attachements, situations) sont dans la page **Suivi** (voir section ci-dessus) et liés au contrat via `contract_id`.

**Numérotation :** `CT-YYYY-NNNN` (règle commune : section Factures, « Numérotation des documents »)

**Statuts :** `draft → active → completed / terminated / cancelled`

**Types (`contract_type`) :**

| Type | Usage |
|---|---|
| `fixed_price` | Contrat à prix fixe — devis accepté, facturation directe |
| `progress_billing` | Contrat à facturation à l'avancement (BTP, chantiers) — situations par étapes |
| `recurring` | Contrat récurrent (abonnement, prestation mensuelle) |
| `employment` | Contrat de travail — géré dans le module RH |
| `nda` | Accord de confidentialité |
| `other` | Contrat libre |

**Structure d'un contrat :**
```
Contrat CT-2026-0001  (enveloppe)
  ├── Devis DV-2026-0010  (BPU ou devis initial — bpu_source_id)
  ├── Devis DV-2026-0012  (Avenant n°1 — is_avenant = true, avenant_number = 1)
  │
  └── Documents d'exécution liés (dans Suivi) :
        ├── AT-2026-0001  (Attachement — relevé terrain)
        ├── AT-2026-0002  (Attachement — relevé terrain)
        ├── SA-2026-0001  (Situation — consolide les attachements → FA-2026-0020)
        └── SA-2026-0002  (Situation → FA-2026-0021)
```

**Champs clés :**
- `client_id` — client lié (nullable si contrat fournisseur/RH)
- `total_budget NUMERIC` — calculé depuis les devis liés (BPU + avenants)
- `total_invoiced NUMERIC` — somme des factures de situation ou factures directes
- `auto_renew BOOLEAN` + `renewal_notice_days INTEGER` — renouvellement auto avec alerte J-N avant échéance
- `signed_pdf_url TEXT` — PDF signé stocké via `StorageAdapter`

**Avenants :**
Un avenant est un devis ordinaire avec `is_avenant = true` + `avenant_number` + `contract_id`. Il modifie le périmètre ou le budget du contrat. Pas de type de document séparé.

**Signature électronique :** via DocuSeal (module `esignature`) — bouton disponible sur les contrats `employment`, `nda`, et `other` ; multi-signataires, PDF signé avec audit trail.

> Voir `Agent/15 - Contrats & Situations.md` pour le détail technique complet.
> Voir `Agent/11 - Signature Électronique.md` pour le flux de signature.

### Situations d'avancement

Mécanisme de facturation progressive pour les contrats à facturation à l'avancement (`progress_billing`). Applicable à tout secteur (BTP, informatique, conseil, etc.).

**Principe :** l'avancement est saisi ligne par ligne en pourcentage **cumulé depuis le début du chantier**. Kerpta calcule automatiquement le delta à facturer (ce qui reste à facturer après déduction des situations précédentes).

**Workflow :**
```
BPU accepté → Contrat créé → Nouvelle situation
  └─ Saisie % cumulé par ligne
  └─ Kerpta affiche : déjà facturé (grisé) / à facturer ce mois (calculé)
  └─ Validation → Facture de situation générée automatiquement
```

**Exemple sur une ligne :**
- Montant total BPU ligne : 10 000 €
- Situation 1 : 30% cumulé → facturé 3 000 €
- Situation 2 : 70% cumulé → cumulé 7 000 € - déjà facturé 3 000 € = 4 000 € facturés
- Situation 3 : 100% cumulé → 10 000 € - 7 000 € = 3 000 € facturés → clôture de la ligne

Le cumulé est arrondi au centime, puis on retranche ce qui a déjà été facturé : la somme des factures d'une ligne égale exactement son cumulé final (règle complète : spec 18, règle 4).

Une remise en montant accordée sur le devis du marché est déduite au fil des situations par des lignes Remise ; par défaut elle suit l'avancement, elle passe à 100 % quand le marché du devis est terminé (voir « Remise globale » ci-dessus et spec 18).

**Tables BDD :** une situation est un document d'exécution de type `progress` : `execution_documents` (en-tête par période) + `execution_lines` (détail par ligne du marché, champs d'avancement) ; les anciennes tables `situations` et `situation_lines` ont été supprimées en 0030 (spec 18).

> Voir `Agent/15 - Contrats & Situations.md` pour le schéma BDD complet et les règles métier.

### Design tokens & personnalisation de marque

Chaque organisation peut définir ses couleurs et sa police de marque. Ces tokens sont appliqués de manière cohérente partout où la marque de l'organisation apparaît.

**Tokens disponibles (stockés dans `organizations`) :**
- `brand_color_primary VARCHAR(7)` — couleur principale (hex, ex: `#1A73E8`)
- `brand_color_secondary VARCHAR(7)` — couleur secondaire (ex: `#FF6D00`)
- `brand_font VARCHAR(100)` — police (ex: `Inter`, `Roboto`, `Montserrat`) — nullable, défaut: police Kerpta
- `logo_url TEXT` — URL du logo dans le storage

**Propagation en CSS custom properties :**
```css
:root {
  --brand-color-primary: {brand_color_primary};
  --brand-color-secondary: {brand_color_secondary};
  --brand-font: {brand_font};
}
```

**Contextes d'application :**
- **App Kerpta** : header, couleur d'accentuation des boutons primaires
- **PDF générés** : en-tête des devis/factures/bulletins (logo + couleur du titre)
- **Mini-site** : palette principale du thème Puck

### Colonnes de documents configurables

Configuration par organisation des colonnes affichées sur les devis et factures, stockée en JSONB sur `organizations.invoice_columns_config`.

**Schéma par défaut :**
```json
{
  "reference":    true,
  "description":  true,
  "quantity":     true,
  "unit":         true,
  "unit_price_ht":true,
  "vat_rate":     true,
  "discount":     false,
  "total_ht":     true
}
```

- Les colonnes à `false` sont masquées sur le PDF et dans l'interface de saisie
- Le champ `show_quantity` de la table `quotes` reste prioritaire pour le mode BPU (masque quantité + totaux)
- Configurable depuis Paramètres → Documents → Colonnes
- Applicable aux devis ET factures (même config partagée)

### Mini-site vitrine

Module permettant à chaque organisation de publier une page vitrine publique, sans outil externe, directement depuis Kerpta.

**URLs :**
- Plan Free : `kerpta.fr/societe/{slug}` — `slug` calculé depuis la raison sociale, unique, modifiable une fois
- Plan Vitrine+ : domaine custom via enregistrement CNAME (ex: `www.maboite.fr CNAME sites.kerpta.fr`)

**Plans :**

| Feature | Free | Vitrine+ (€2/mois) |
|---|---|---|
| URL kerpta.fr/societe/{slug} | ✓ | ✓ |
| Domaine personnalisé (CNAME) | — | ✓ |
| Google Analytics 4 | — | ✓ (via `site_ga4_id`) |
| Sections illimitées | ✓ | ✓ |
| Annuaire employés | ✓ | ✓ |
| Badge Kerpta position fixe | ✓ | modifiable |
| Badge Kerpta masquable | — | — (toujours présent) |

**Éditeur visuel : Puck (MIT)**
- `@measured-co/puck` — composant React, intégré côté frontend Kerpta
- La config de la page est sérialisée en JSON dans `organizations.site_config JSONB`
- L'éditeur est accessible depuis Paramètres → Mini-site → Éditer la page

**Blocs disponibles :**

| Bloc | Description |
|---|---|
| `Hero` | Titre, accroche, bouton CTA, image de fond |
| `About` | Texte libre (TipTap) + photo |
| `Services` | Grille de cartes depuis le catalogue ou saisie libre |
| `NewsLatest` | 3 derniers articles publiés (depuis `site_articles`) |
| `Map` | Carte de localisation — OpenStreetMap + Leaflet.js (défaut) ou Google Maps embed iframe |
| `OpeningHours` | Horaires jour par jour (lun–dim, AM/PM, fermé) |
| `Testimonials` | Avis clients saisis manuellement |
| `TrustpilotWidget` | Widget Trustpilot officiel (nécessite un ID Trustpilot Business) |
| `SocialLinks` | Icônes cliquables : LinkedIn, Facebook, X, Instagram, YouTube, TikTok, autre |
| `ContactForm` | Formulaire de contact sécurisé (honeypot + rate limiting) |
| `EmployeeDirectory` | Annuaire membres authentifiés (opt-in) |
| `Gallery` | Galerie photos (max 12) |
| `FAQ` | Accordéon question/réponse éditable |
| `CustomHTML` | HTML libre — Vitrine+ uniquement |
| `Footer` | Pied de page : mentions légales, SIRET, liens |

**News / Articles (section `site_articles`) :**
- Éditeur TipTap (MIT) : rich text, images inline, blocs de code, tableaux
- Statuts : `draft / published / archived`
- Slug auto-généré depuis le titre, modifiable
- Champ `published_at` pour planifier une publication
- Accessibles sur le mini-site à `kerpta.fr/societe/{slug}/actualites/{article-slug}`

**Contacts CRM-lite (`site_contacts`) :**
- Chaque soumission du formulaire de contact peut être convertie en contact ou créée manuellement
- Champs : nom, email, téléphone, société, notes, étiquettes (JSONB), source (`form / manual`)
- Accessible dans Kerpta → Mini-site → Contacts

**Intégrations externes :**
- **Carte** : OpenStreetMap + Leaflet.js par défaut (open source, aucun compte) ; adresse pré-remplie depuis `organizations.address`. Option Google Maps embed via iframe URL stockée dans `site_google_maps_url`
- **Trustpilot** : widget officiel JS, ID business stocké dans `organizations.site_trustpilot_id`
- **Réseaux sociaux** : URLs stockées dans `organizations.site_social_links JSONB` — clés : `linkedin`, `facebook`, `x`, `instagram`, `youtube`, `tiktok`

**Sécurité formulaires publics :**
- Champ honeypot invisible (bots le remplissent → soumission ignorée silencieusement)
- Rate limiting : 5 soumissions / IP / heure (middleware FastAPI)
- Validation stricte Pydantic côté serveur (longueurs max, types, format email)
- Sanitization HTML avec `bleach` sur tous les champs texte libre
- En-têtes HTTP de sécurité : `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options` — configurés dans Caddy

**Badge Kerpta :**
- Toujours présent sur le mini-site (acquisition Kerpta)
- Texte fixe : "Kerpta" — stylisé avec la police et la couleur **de Kerpta** (pas des tokens de l'org)
- Free : position fixe bas-droite, non déplaçable
- Vitrine+ : position configurable (bas-droite, bas-gauche, haut-droite, haut-gauche), taille S/M/L

**Annuaire employés :**
- Section optionnelle sur le mini-site, activable dans l'éditeur Puck
- Visible uniquement par les membres authentifiés de l'organisation (section protégée)
- Chaque profil employé dispose de 3 cases dans Paramètres → Employés → Profil :
  - `site_show_in_directory` (apparaître dans l'annuaire du mini-site)
  - `site_show_email` (afficher l'email dans l'annuaire)
  - `site_show_phone` (afficher le téléphone dans l'annuaire)
- Toutes les cases sont à `false` par défaut (opt-in)

**Formulaire de contact :**
- Les soumissions sont reçues par email (adresse email de l'organisation)
- Données stockées dans `site_contact_submissions` (id, organization_id, data JSONB, submitted_at)

> Voir `Agent/12 - Mini-Site & CMS.md` pour le détail technique (routing, DNS, Puck, articles, contacts, intégrations).

### Documentation intégrée (kerpta.fr/docs)

Documentation publique de Kerpta, servie par le même frontend React à `kerpta.fr/docs`. Contenu versionné en fichiers `.md` dans le dépôt Git (`/docs-site/`), rendu côté client avec `react-markdown` + sidebar auto-générée.

**Sections :**
- `kerpta.fr/docs/installation/` — guide self-hosting (prérequis, install.sh, Docker, VPS, mises à jour)
- `kerpta.fr/docs/guide/` — guide utilisateur fonctionnel (devis, factures, clients, paie…)
- `kerpta.fr/docs/api/` — référence API REST (générée depuis OpenAPI)
- `kerpta.fr/docs/contribuer/` — guide contributeurs open source (architecture, conventions, PR)

> Voir `Agent/13 - Documentation Intégrée.md` pour le détail technique.

### URSSAF — Tierce Déclaration Auto-Entrepreneur

Disponible uniquement si `organizations.legal_form = 'AE'`. Permet aux auto-entrepreneurs de déclarer leur chiffre d'affaires et de payer leurs cotisations directement depuis Kerpta, via l'**API Tierce Déclaration AE** de l'URSSAF (REST, OAuth2 Client Credentials, gratuite).

**Prérequis :**
- Habilitation Kerpta soumise sur https://portailapi.urssaf.fr/fr/catalogue-api/prd/td-ae/souscription-api
- `URSSAF_AE_CLIENT_ID` / `URSSAF_AE_CLIENT_SECRET` dans `.env` — token OAuth2 mis en cache Redis (TTL), jamais en BDD
- NIR de l'AE stocké chiffré AES-256 (`organizations.urssaf_ae_nir_encrypted`)
- Logo **AE Connect** affiché obligatoirement dans l'interface (kit URSSAF)
- Un seul tiers-déclarant autorisé à la fois par AE

**Endpoints URSSAF utilisés :**
- `GET /td-ae/comptes/{nir|siret}` — vérification éligibilité + périodicité
- `POST /td-ae/mandats` — enregistrement du mandat de tierce déclaration
- `DELETE /td-ae/mandats/{id}` — révocation
- `POST /td-ae/estimer` — simulation cotisations (avant soumission)
- `POST /td-ae/declarer` — soumission officielle du CA (par NIR ou SIRET)
- `POST /td-ae/payer` — initialisation du télépaiement SEPA
- `GET|POST|DELETE /td-ae/sepa-mandats` — gestion des mandats SEPA

**Parcours :** consentement AE → mandat → saisie CA (pré-rempli depuis factures) → estimation temps réel → déclaration → paiement SEPA → confirmation. L'AE peut toujours modifier sa déclaration directement sur autoentrepreneur.urssaf.fr jusqu'à la date d'exigibilité.

> Voir `Agent/14 - URSSAF Auto-Entrepreneur.md` pour le détail technique complet (auth, endpoints, gestion erreurs, sécurité).

### PV d'Assemblées Générales

Module de génération de procès-verbaux d'assemblée générale, intégré à la comptabilité. Permet de produire un PV complet en quelques minutes, avec des résolutions pré-rédigées et des données comptables injectées automatiquement.

**Workflow complet :**

```
1. Créer une AG → type (AGO / AGE / Mixte)
2. Renseigner les champs généraux → date, lieu, convocation, quorum
3. Établir la feuille de présence → associés, parts/actions, pouvoirs
4. Choisir des résolutions depuis la bibliothèque
5. Éditer chaque résolution (TipTap) → variables auto-remplies
6. Voter chaque résolution → pour / contre / abstention
7. Prévisualiser le PV complet (PDF)
8. Valider → PDF final → envoi signature électronique (DocuSeal)
```

**Types d'assemblées :** `AGO` (Assemblée Générale Ordinaire), `AGE` (Extraordinaire), `AGM` (Mixte — les deux à la fois).

**Champs généraux du PV :**
- Dénomination sociale, forme juridique, capital, siège, SIRET, RCS
- Date, heure, lieu (ou mention visioconférence / consultation écrite)
- Convocation : date, mode (LRAR, email, remise en main propre), délai respecté
- Ordre du jour : liste numérotée des résolutions
- Bureau : président de séance, secrétaire (optionnel), scrutateur (optionnel)

**Feuille de présence :**
- Pré-remplie depuis la table `organization_memberships` + données associés
- Colonnes : nom, qualité (associé / représenté par), parts/actions, voix, présent/représenté/absent
- Calcul automatique du quorum et de la majorité requise selon le type d'AG et la forme juridique

**Bibliothèque de résolutions :**

Chaque résolution est un template avec :
- Titre (ex: "Approbation des comptes de l'exercice clos le {{end_date}}")
- Corps (texte TipTap avec variables `{{...}}`)
- Variables disponibles (auto-remplies depuis la compta, l'org, ou saisies manuellement)
- Majorité requise (simple, 2/3, unanimité — selon forme juridique et type de résolution)
- Catégorie (`recurring` / `specific` / `event`)

**Résolutions pré-établies (bibliothèque par défaut) :**

| Catégorie | Résolution | Variables auto-remplies |
|---|---|---|
| **Récurrentes (toutes sociétés)** | | |
| | Approbation des comptes annuels | `{{resultat_net}}`, `{{total_actif}}`, `{{total_passif}}`, `{{exercice_start}}`, `{{exercice_end}}` |
| | Affectation du résultat | `{{resultat_net}}`, `{{report_a_nouveau_precedent}}`, `{{dividende_par_part}}`, `{{reserve_legale}}` |
| | Quitus au dirigeant | `{{nom_dirigeant}}`, `{{qualite_dirigeant}}` |
| | Nomination / renouvellement de dirigeant | `{{nom_dirigeant}}`, `{{qualite}}`, `{{duree_mandat}}`, `{{date_fin_mandat}}` |
| | Révocation de dirigeant | `{{nom_dirigeant}}`, `{{qualite}}` |
| | Fixation de la rémunération du dirigeant | `{{nom_dirigeant}}`, `{{montant_remuneration}}`, `{{periodicite}}` |
| **Modifications statutaires** | | |
| | Changement de dénomination sociale | `{{ancienne_denomination}}`, `{{nouvelle_denomination}}` |
| | Transfert de siège social | `{{ancien_siege}}`, `{{nouveau_siege}}` |
| | Modification de l'objet social | `{{ancien_objet}}`, `{{nouvel_objet}}` |
| | Changement de date de clôture | `{{ancienne_date}}`, `{{nouvelle_date}}` |
| | Augmentation de capital (numéraire) | `{{ancien_capital}}`, `{{nouveau_capital}}`, `{{prix_emission}}`, `{{nb_parts_nouvelles}}` |
| | Réduction de capital | `{{ancien_capital}}`, `{{nouveau_capital}}`, `{{motif}}` |
| | Cession de parts / agrément associé | `{{nom_cedant}}`, `{{nom_cessionnaire}}`, `{{nb_parts}}`, `{{prix_cession}}` |
| **Spécifiques par forme juridique** | | |
| | SCI — Autorisation d'emprunt | `{{montant_emprunt}}`, `{{objet_emprunt}}`, `{{organisme_preteur}}` |
| | SCI — Autorisation de vente immobilière | `{{adresse_bien}}`, `{{prix_vente}}` |
| | SAS/SASU — Fixation rémunération président | `{{nom_president}}`, `{{montant}}` |
| | SARL — Transformation en SAS | — |
| **Événementiels** | | |
| | Dissolution anticipée | — |
| | Liquidation amiable — Nomination liquidateur | `{{nom_liquidateur}}`, `{{pouvoirs}}` |
| | Clôture de liquidation | `{{boni_mali}}` |
| | Prorogation de la durée | `{{duree_prorogation}}` |
| | Transformation de forme juridique | `{{ancienne_forme}}`, `{{nouvelle_forme}}` |

**Personnalisation par l'organisation :**
- L'utilisateur peut ajouter ses propres templates de résolution depuis Paramètres → PV d'AG
- Il peut aussi modifier la rédaction des résolutions par défaut (une copie org-spécifique est créée au premier edit)
- Templates organisés par catégorie dans l'interface

**Injection de données comptables :**
- À la création d'un PV d'AGO avec "Approbation des comptes", Kerpta pré-remplit automatiquement les variables depuis :
  - `journal_entries` → résultat net de l'exercice
  - `tax_declarations` → TVA collectée / déductible
  - `organizations` → capital, forme juridique, siège
  - `organization_memberships` → associés et parts
- Les variables sont modifiables manuellement après injection

**Vote et majorité :**
- Chaque résolution a un vote : pour, contre, abstention — en nombre de voix
- La majorité requise est calculée automatiquement selon la forme juridique :
  - SARL/AGO : majorité simple (> 50% des voix)
  - SARL/AGE : majorité des 2/3 (≥ 66,67%)
  - SAS : selon les statuts (paramétrable)
  - SA : majorité simple AGO, 2/3 AGE
  - SCI : unanimité par défaut (sauf statuts)
- Résultat affiché : ✅ Adoptée / ❌ Rejetée

**Génération du PDF :**
- PDF professionnel, format A4, avec en-tête société
- Sections : en-tête, feuille de présence, ordre du jour, texte de chaque résolution + vote + résultat, clôture de séance, signatures
- Signature électronique via DocuSeal : envoi au président de séance + secrétaire

> Voir `Agent/16 - PV d'Assemblées Générales.md` pour le détail technique complet.

### Comptabilité
- Journal comptable automatique à partir des factures et dépenses
- Comptabilisation automatique TVA à chaque facture/dépense saisie
- Export FEC (format légal, 18 colonnes, `|` délimiteur, UTF-8)
- Déclaration TVA pré-remplie (CA3 mensuelle / CA12 annuelle)
- Bilan simplifié + compte de résultat (formulaire 2033-A)
- Clôture d'exercice guidée

