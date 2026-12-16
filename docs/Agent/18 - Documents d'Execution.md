# Documents d'Execution - Architecture unifiee

## Vue d'ensemble

L'architecture documentaire de Kerpta repose sur 3 niveaux :

1. **Engagement** : devis, BPU, contrats, avenants - definit le "quoi" et le "combien"
2. **Execution** : commandes, bons de livraison, attachements, situations - prouve le "qu'est-ce qu'on a fait"
3. **Facturation** : factures, avoirs - formalise le "combien on facture"

Le niveau 2 (execution) est unifie dans un seul concept : le **document d'execution**. Ce document prend 4 formes selon le metier de l'utilisateur, mais partage la meme structure, les memes liens, et le meme mecanisme de facturation.

---

## Les 4 types de documents d'execution

| Type (`exec_type`) | Prefixe | Usage | Qui l'utilise |
|---|---|---|---|
| `order` | BC-YYYY-NNNN | Confirmation de commande client | Freelance, services, commerce |
| `delivery` | BL-YYYY-NNNN | Bon de livraison (quantites livrees) | Commerce, logistique, vente |
| `work_report` | AT-YYYY-NNNN | Attachement - releve terrain (quantites executees) | BTP, artisans, chantiers |
| `progress` | SA-YYYY-NNNN | Situation d'avancement (% d'avancement cumule) | Contrats long terme, BTP, ESN |

Chaque organisation active uniquement les types dont elle a besoin via la configuration des modules. Un freelance ne voit que les commandes. Une entreprise BTP voit les attachements et les situations.

---

## Modele de donnees

### Table `execution_documents`

| Colonne | Type | Description |
|---|---|---|
| id | UUID PK | |
| organization_id | UUID FK organizations | Multi-tenant |
| exec_type | VARCHAR(20) NOT NULL | `order` / `delivery` / `work_report` / `progress` |
| number | VARCHAR(50) NOT NULL | Auto-genere : BC-YYYY-NNNN, BL-YYYY-NNNN, AT-YYYY-NNNN, SA-YYYY-NNNN ; unique par organisation (voir Index), deux organisations peuvent avoir le meme numero |
| client_id | UUID FK clients | Client concerne |
| source_quote_id | UUID FK quotes NULL | Devis/BPU d'origine (lien vertical vers l'engagement) |
| contract_id | UUID FK contracts NULL | Contrat rattache (lien vertical vers l'engagement) |
| invoice_id | UUID FK invoices NULL | Facture generee (lien vertical vers la facturation) |
| status | VARCHAR(20) NOT NULL | `draft` → `validated` → `invoiced` |
| period_label | VARCHAR(255) | Libre : "Mars 2026", "Lot 2", "Livraison partielle n.3" |
| client_reference | VARCHAR(255) | Reference du client (PO, bon de commande client...) |
| observation_date | DATE | Date du releve / livraison / commande |
| notes | TEXT | Observations, commentaires |
| billing_profile_id | UUID FK billing_profiles NULL | Profil de facturation |
| subtotal_ht | NUMERIC(15,2) DEFAULT 0 | Total HT apres remise globale (regle commune, spec 01 « Remise globale ») ; sans remise = somme des `total_ht` des lignes (tous types, situations comprises) |
| total_vat | NUMERIC(15,2) DEFAULT 0 | Total TVA apres remise globale ; sans remise = somme des `total_vat` des lignes |
| total_ttc | NUMERIC(15,2) DEFAULT 0 | subtotal_ht + total_vat |
| discount_type | VARCHAR(10) DEFAULT 'none' | `none` / `percent` / `fixed` ; l'API refuse toute autre valeur (422, validation Pydantic de `ExecutionCreate` / `ExecutionUpdate`) |
| discount_value | NUMERIC(15,2) DEFAULT 0 | Valeur de la remise ; bornes et messages de la spec 01 ; en montant non nul, refusee sur une situation (voir « Remise globale d'un document d'execution ») |
| validated_at | TIMESTAMP NULL | Date de validation |
| validated_by | UUID FK users NULL | Utilisateur qui a valide |
| created_by | UUID FK users NULL | Utilisateur createur |
| is_archived | BOOLEAN DEFAULT false | Archivage soft |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

**Index :**
- `ix_exec_docs_org_type` : (organization_id, exec_type)
- (organization_id, number) UNIQUE : contrainte sans nom de la migration 0030 (`UniqueConstraint` du modele, nom par defaut `execution_documents_organization_id_number_key`) ; gardee par la migration 0031, qui ne cree `idx_execution_document_number` que sur une base ou cette regle manquerait (spec 02, « Numerotation : unicite et verrou »)
- `ix_exec_docs_source_quote` : (source_quote_id) WHERE NOT NULL
- `ix_exec_docs_contract` : (contract_id) WHERE NOT NULL
- `ix_exec_docs_invoice` : (invoice_id) WHERE NOT NULL

### Table `execution_lines`

| Colonne | Type | Description |
|---|---|---|
| id | UUID PK | |
| execution_document_id | UUID FK execution_documents CASCADE | |
| source_line_id | UUID NULL | ID de la ligne source (devis, BPU, commande) pour tracabilite ; pour une ligne Remise de situation, cle synthetique du couple (devis, taux) (section « Remise en montant du marche dans les situations ») |
| source_quote_id | UUID FK quotes NULL | Devis/avenant d'origine de cette ligne (pour facturation par avenant) |
| position | INT NOT NULL | Ordre d'affichage |
| reference | VARCHAR(100) | Reference article |
| description | TEXT | Libelle |
| unit | VARCHAR(50) | Unite (m2, h, kg, pce, forfait...) |
| product_id | UUID FK products NULL | Lien catalogue |
| unit_price | NUMERIC(15,4) NOT NULL | Prix unitaire HT |
| vat_rate | NUMERIC(5,2) NOT NULL | Taux TVA (0, 2.1, 5.5, 10, 20) |
| discount_percent | NUMERIC(5,2) DEFAULT 0 | Remise ligne en % |
| total_ht | NUMERIC(15,2) DEFAULT 0 | Quantite : qty x unit_price x (1 - discount%). Situation : line_invoice_amount x (1 - discount%). Arrondi a 2 decimales |
| total_vat | NUMERIC(15,2) DEFAULT 0 | total_ht x vat_rate / 100, arrondi a 2 decimales (tous types) |
| **Champs quantite** (order, delivery, work_report) | | |
| quantity | NUMERIC(15,4) DEFAULT 0 | Quantite commandee / livree / mesuree |
| **Champs avancement** (progress) | | |
| total_contract | NUMERIC(15,2) DEFAULT 0 | Montant total du marche pour cette ligne. Ligne creee depuis une ligne de devis (`from-quote`, `from-contract`, `accept_quote`) : `quote_lines.total_ht` tel qu'enregistre, remise de ligne du devis deduite (section « Remise de ligne d'une ligne du marche ») |
| previous_pct | NUMERIC(5,2) DEFAULT 0 | Plus grand % cumule de cette ligne du marche dans les situations precedentes (calcule par le serveur, regle 4) |
| current_pct | NUMERIC(5,2) DEFAULT 0 | % cumule a cette situation |
| cumulative_amount | NUMERIC(15,2) DEFAULT 0 | arrondi(total_contract x current_pct / 100) |
| previously_invoiced | NUMERIC(15,2) DEFAULT 0 | Somme des line_invoice_amount de cette ligne du marche dans les situations precedentes (calcule par le serveur, regle 4) |
| line_invoice_amount | NUMERIC(15,2) DEFAULT 0 | Ce qu'on facture = cumulative_amount - previously_invoiced |

**Contraintes en base :**
- CHECK current_pct BETWEEN 0 AND 100
- CHECK previous_pct BETWEEN 0 AND 100

Il n'existe pas de contrainte `current_pct >= previous_pct` en base : la regle est appliquee par le service (regle 4). En entree (`ExecutionLineIn`), `current_pct` n'est borne qu'a 0 par Pydantic (`ge=0`) ; la borne de 100 % est portee par le service pour tous les types de documents (422 « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. »). `ExecutionLineIn` n'a pas de champ `previous_pct` ni `previously_invoiced` : le client ne les envoie pas.

`ExecutionLineIn` et `ExecutionLineOut` portent `is_discount` (booleen, `false` par defaut) : marque d'une ligne Remise de situation. Ce n'est pas une colonne : a la lecture (`get_execution`), `is_discount` vaut vrai quand `source_quote_id` est renseigne et que `source_line_id` egale la cle synthetique de ce devis et du taux de la ligne.

**Index :**
- `ix_exec_lines_doc` : (execution_document_id)
- `ix_exec_lines_source_quote` : (source_quote_id) WHERE NOT NULL

### Table `execution_links`

Liens horizontaux entre documents d'execution pairs (pas de hierarchie).

| Colonne | Type | Description |
|---|---|---|
| id | UUID PK | |
| execution_a_id | UUID FK execution_documents CASCADE | |
| execution_b_id | UUID FK execution_documents CASCADE | |
| link_type | VARCHAR(20) NOT NULL | `fulfills` ou `consolidates` |
| created_at | TIMESTAMP | |

**Semantique des liens :**
- `fulfills` : "B realise ce que A a engage" (ex: BL realise une commande)
- `consolidates` : "B synthetise/regroupe plusieurs A" (ex: situation consolide des attachements)

**Contraintes :**
- UNIQUE (execution_a_id, execution_b_id) — un seul lien entre deux documents
- CHECK execution_a_id != execution_b_id — pas d'auto-reference

**Index :**
- `ix_exec_links_a` : (execution_a_id)
- `ix_exec_links_b` : (execution_b_id)

---

## Referentiel de lignes du contrat

Quand un contrat a des avenants, le referentiel de lignes = devis initial + lignes de chaque avenant. Chaque ligne garde la trace de son origine via `execution_lines.source_quote_id`.

**Fonctionnement :**
1. Devis initial accepte → ses lignes sont le referentiel de base
2. Avenant 1 accepte → ses lignes s'ajoutent au referentiel
3. Avenant 2 accepte → idem
4. Quand on cree un attachement ou une situation, toutes les lignes du referentiel sont disponibles
5. Chaque ligne de l'attachement/situation sait de quel devis/avenant elle vient

**Budget total du contrat :**
```
contracts.total_budget = SUM(quotes.total_ht)
  WHERE contract_id = :id AND status = 'accepted'
```
Inchange — les avenants acceptes s'ajoutent automatiquement.

---

## Workflows complets

### Workflow 1 : Freelance / Service simple

```
Devis accepte
  └→ Execution (order) auto-creee, status = validated
       └→ Facture (1 clic ou automatique si "Accepter et facturer")
```

L'utilisateur ne voit meme pas l'intermediaire. "Accepter et facturer" sur un devis fait tout en transparence.

### Workflow 2 : Commerce avec livraisons

```
Devis accepte
  └→ Execution (order) creee
       └→ Execution (delivery) n.1 — livraison partielle
            └→ Facture n.1
       └→ Execution (delivery) n.2 — solde
            └→ Facture n.2
```

Lien entre commande et BL via execution_links (fulfills). Chaque BL connait les quantites restantes a livrer.

### Workflow 3 : BTP simple (attachements directs)

```
BPU accepte → Contrat cree
  └→ Execution (work_report) n.1 — releve semaine 1
       └→ Facture n.1
  └→ Execution (work_report) n.2 — releve semaine 2
       └→ Facture n.2
```

Chaque attachement est facture individuellement.

### Workflow 4 : BTP complet (attachements + situations)

```
BPU accepte → Contrat cree
  └→ Execution (work_report) n.1, n.2, n.3 — releves terrain
  └→ Execution (progress) n.1 — situation mensuelle
       ├── consolidates work_report 1, 2, 3 (via execution_links)
       ├── auto-calcul des % depuis les quantites relevees
       └→ Facture n.1
```

La situation consolide les attachements. L'avancement est calcule automatiquement depuis les quantites cumulees.

### Workflow 5 : Contrat long terme avec avenants

```
Devis initial accepte → Contrat cree
  └→ Avenant 1 accepte (3 devis TS) → budget mis a jour
  └→ Avenant 2 accepte → budget mis a jour
  └→ Execution (progress) n.1 — toutes les lignes (initial + avenants)
       └→ Facture n.1 (globale ou par avenant, au choix)
  └→ Execution (progress) n.2
       └→ Facture n.2
```

Le referentiel de lignes inclut automatiquement les lignes des avenants.

### Workflow 6 : Devis simple avec BL

```
Devis accepte
  └→ Execution (delivery) — BL
       └→ Facture
```

Pas de commande intermediaire. Le BL reference directement le devis.

---

## Remise globale d'un document d'execution

- Les totaux enregistres des quatre types deduisent la remise globale par la regle commune (spec 01, « Remise
  globale ») : `_calc_document_totals` (`services/executions.py`) passe a `compute_document_totals` les montants
  de chaque ligne (pour une situation, ses montants a facturer). Les lignes gardent leurs HT et TVA avant remise.
  Sans remise, les totaux sont les sommes des lignes, comme avant.
- Recalcul a la creation (`POST /executions`, `from-quote`, duplication, acceptation d'un devis) et a la
  modification d'un brouillon qui envoie ses lignes ou `discount_type` / `discount_value` (lignes et remise
  envoyees, sinon enregistrees), avant toute ecriture et avant l'attribution du numero ; un refus n'ecrit rien
  et ne consomme aucun numero.
- La remise est recopiee du devis par `create_from_quote` (route `from-quote` et `accept_quote`) et par
  `duplicate_execution` ; elle n'est pas reprise par `create_from_execution` ni posee par `create_from_contract`.
  Exception : pour une situation, `create_from_quote` ne recopie pas une remise de devis, **en montant ni en
  pourcentage** (le document est cree sans remise) ; elle est portee par les lignes Remise de la situation
  (section suivante). Pour une commande, un BL ou un attachement, la recopie est inchangee.
  Un devis remise accepte avec creation d'une commande donne une commande aux memes totaux.
- Controles (premier refus seulement, 422) :
  1. situation (`progress`) dont la remise est en montant non nul : « Une remise globale en montant n'est pas
     acceptée sur une situation : elle serait déduite à chaque situation. » Ce controle passe **avant** les
     bornes de la spec 01 : une remise en montant negative sur une situation recoit ce message, et non « ne peut
     pas être négative » ; une remise en montant sur une situation a 0 % recoit ce message, et non « dépasse le
     total HT ». Une remise en pourcentage reste acceptee sur une situation sans marche (autonome) ou dont le
     marche ne porte que des remises en montant ;
  2. situation dont le marche porte une remise en pourcentage (section suivante) et qui porte une remise de
     document en pourcentage non nulle, ou dont une situation validee ou facturee du meme engagement (meme
     contrat ; sans contrat, meme devis source) en porte une : « Ce marché porte une remise en pourcentage,
     déduite par les lignes Remise : une situation de ce chantier ne peut pas porter aussi une remise
     globale. » (`DISCOUNT_PERCENT_IN_LINES`, `_refuse_double_discount`). Controle a la creation, a la
     modification, a la duplication et a la facturation (ces deux dernieres verifiees par lecture du code,
     sans test). Une situation deja validee qui porte elle-meme une telle remise ne peut donc plus etre
     facturee. Dans `update_execution`, ce refus passe avant le 404 d'un client d'une autre societe envoye dans
     le corps (rien n'est lu de l'autre societe) ;
  3. puis les bornes de la spec 01 (negative, decimales, pourcentage, montant superieur au HT des lignes).
  Le refus 1 s'applique a la creation par `POST /executions`, a la duplication, a la modification et a la
  facturation d'une situation qui porte elle-meme une remise de document en montant. Il ne s'applique plus a
  `from-quote` ni a l'acceptation d'un devis qui demande une situation : ces chemins ne posent pas la remise en
  montant sur le document (voir l'exception ci-dessus).
- Ecran du Suivi (`ExecutionOverlay`, `lib/executions.ts` `executionTotals`) : il affiche la remise du document
  (non saisissable) et « Total HT avant remise », la remise, le HT, la TVA et le TTC, sans ventilation par taux.
  Brouillon modifiable : totaux calcules par la regle avec la remise enregistree ; lecture seule : HT, TVA, TTC
  enregistres, remise recalculee depuis les lignes et la remise enregistrees ; creation : aucune remise.
- Defaut connu (au tableau) : un `PATCH` qui envoie `discount_value: null` explicitement ecrit NULL en base,
  alors que les totaux sont calcules avec la valeur enregistree avant le `PATCH`.

---

## Remise du marche dans les situations (montant ou pourcentage)

Une remise globale non nulle, **en montant ou en pourcentage**, accordee sur un devis du marche est deduite une
seule fois, au fil des situations, par des **lignes Remise**. Specification detaillee, exemples chiffres et
decisions : `docs/usine/remise-situations/spec.md` (montant) et `docs/usine/remise-pourcentage-situations/spec.md`
(pourcentage). Code : `services/executions.py`, section « Remise du marche
(situations) » ; ecran : `lib/money.ts` (`progressDiscountDefault`), `lib/executions.ts`
(`withDiscountDefaults`), `lib/validation.ts` (`progressLineErrors`), bloc `ProgressLineEditor`.

- **Marche d'une situation** : BPU et avenants acceptes de son contrat, plus son devis source s'il n'est ni
  l'un ni l'autre (devis standard rattache a un contrat) ; sans contrat, son devis source. Situation autonome :
  pas de marche, pas de ligne Remise. Devis lus avec filtre sur `organization_id`.
- **Montant par taux** : pour chaque devis du marche a remise non nulle, la remise est ventilee par taux comme
  le devis l'imprime, sur les lignes du devis, remises de ligne comprises : en montant, regle 5 de la spec 01,
  « Remise globale » ; en pourcentage p, R_t = arrondi(base du taux x p / 100), ROUND_HALF_UP (regle 4). Un taux
  a 0,00 n'a pas de ligne. Un devis n'a qu'un type de remise, donc une seule serie de lignes Remise. Tout le
  reste (ligne, calcul, defaut, refus, ecran, facture) est identique pour les deux types.
- **Ligne Remise** : une par (devis, taux) ; `total_contract` = -montant du taux, taux du devis, remise de
  ligne 0 ; libelle « Remise », complete par le numero du devis si plusieurs devis du marche ont une remise, et
  par « TVA 20 % » (taux au format francais, « 5,5 ») si la remise du devis a plusieurs taux. `source_quote_id`
  = le devis ; `source_line_id` = `uuid5(DISCOUNT_LINE_NAMESPACE, "<devis>:<taux a 2 decimales>")`, espace de
  noms fixe jamais modifie (il relie les lignes Remise des situations deja enregistrees). Placees apres toutes
  les autres lignes a l'enregistrement, dans l'ordre BPU, avenants par date de creation, devis source, puis taux
  decroissant.
- **Calcul** : regle de cumul inchangee (regle 4, par `source_line_id`) et chiffrage de la regle 9 : la remise
  reduit la base et la TVA de son taux, TVA arrondie par ligne. Sa somme facturee sur un marche termine vaut
  exactement la remise du devis, au centime.
- **Serveur seul juge** : a chaque creation (`POST /executions`, `from-quote`, `from-contract`, `accept_quote`,
  duplication) et a chaque envoi des lignes d'un brouillon, les lignes Remise attendues completent les lignes
  envoyees. Une ligne envoyee est une Remise si et seulement si `is_discount` est vrai ; elle est reconnue par
  son `source_line_id` seul ; libelle, montant, taux, remise de ligne et precedent sont refaits par le serveur,
  seul `current_pct` est garde. Une Remise absente est ajoutee avec le pourcentage par defaut, de meme qu'une
  Remise envoyee sans pourcentage. Une ligne non marquee qui porte la cle d'une Remise tombe sur le refus de
  doublon de la regle 4.
- **Pourcentage par defaut** (P = precedent de la Remise ; G = avancement des lignes du devis dans la situation,
  moyenne des % ponderee par `total_contract`, arrondie a 2 decimales ; G_prec = meme calcul sur les %
  precedents) : 100 si le marche du devis est termine dans la situation (au moins une ligne du devis, toutes a
  100 %) ; sinon max(P, G) si P = G_prec et la somme des `total_contract` du devis est positive (la remise suit
  l'avancement) ; sinon P. Un devis sans ligne dans la situation garde sa Remise a P.
- **Refus** 422, rien n'est ecrit ni numerote, en plus de ceux de la regle 4 : « Ligne n : la remise doit être à
  100 % quand toutes les lignes du marché sont à 100 %. » ; « Ligne n : la remise déduite dans cette situation
  dépasse les travaux facturés ; baissez son pourcentage. » (somme des HT a facturer des lignes du devis, Remises
  comprises, negative alors que son marche n'est pas termine, y compris sans aucune ligne du devis ; n = premiere
  Remise du devis) ; « Ligne n : cette remise ne correspond à aucune remise du marché. » (ligne marquee Remise de
  cle inconnue). `n` = rang envoye, ou rang enregistre pour une Remise ajoutee par le serveur. La situation qui
  termine le marche peut avoir un total negatif.
- **Ecran** (overlay du Suivi) : lignes Remise en fin de tableau ; designation, total contrat et TVA en texte,
  seul le % cumule se saisit, pas de bouton de suppression. Le % affiche le defaut, recalcule a chaque saisie
  tant que l'utilisateur ne l'a pas change (une Remise relue d'un brouillon dont le % egale le defaut est
  traitee comme non saisie) ; une Remise non saisie part avec `current_pct` nul. Messages sous le champ :
  « Doit être à 100 % : toutes les lignes du marché sont à 100 % » et « Dépasse les travaux de cette situation ;
  baissez le pourcentage », en plus des deux de la regle 4 ; ils bloquent « Enregistrer » et « Valider ». « Ajouter
  une ligne » insere la nouvelle ligne avant les Remises ; la derniere ligne de travaux ne se supprime pas.
- **Tests** : `backend/tests/test_progress_discount.py`, `test_progress_discount_facturx.py`,
  `test_facturx_vat_rounding.py`, deux tests de `test_global_discount_executions.py` ; vitest `money.test.ts`,
  `validation.test.ts`, `executions.test.ts`, `documentLines.test.ts` ; valeurs partagees
  `frontend/src/lib/progressDiscount.cases.json`.
- **Limites** (tableau) : `create_from_execution` vers une situation recopie une ligne Remise comme ligne
  ordinaire ; les situations enregistrees avant ce code n'ont pas de ligne Remise (aucune sur le serveur de test
  au 2026-12-14).

---

## Remise de ligne d'une ligne du marche

Une remise de ligne accordee sur une ligne d'un devis du marche (BPU, avenant accepte, devis source) est
facturee par les situations au prix remise, une seule fois. Specification detaillee, exemples chiffres et
decisions : `docs/usine/remise-ligne-situations/spec.md`. Code : `services/executions.py` (`create_from_quote`,
`create_from_contract`, `_prefill_pct`, `_refuse_market_line_discount`).

- **Montant du marche** : `total_contract` d'une ligne de situation creee depuis une ligne de devis
  (`from-quote`, `from-contract`, `accept_quote`) = `quote_lines.total_ht` tel que le devis l'a enregistre et
  l'imprime : arrondi(quantite x prix x (1 - remise de ligne / 100)), ROUND_HALF_UP, calcule une fois sur le devis,
  jamais recalcule sur la situation. Sans remise de ligne : quantite x prix arrondi, comme avant.
- **Une seule representation** : la remise de ligne n'existe que dans ce montant. La ligne de situation porte
  `discount_percent` = 0, sa ligne de facture aussi (quantite 1, prix unitaire = a facturer remise). Le cumul
  (regle 4) s'applique tel quel : a 100 %, la somme facturee de la ligne vaut son HT sur le devis, au centime.
  Avec une remise globale du devis, les lignes Remise (section precedente) sont calculees sur les bases du devis
  apres remises de ligne ; leur pourcentage par defaut, pondere par `total_contract`, suit donc les montants
  remises. Somme des factures d'un marche termine = HT du devis ; la TVA peut differer d'un centime par taux
  (TVA arrondie par ligne, regle 9).
- **Refus** 422, rien n'est ecrit ni numerote : une ligne du marche (hors ligne Remise, `source_line_id` d'une
  ligne d'un devis du marche de la situation, compare en minuscules) envoyee avec une remise de ligne non nulle,
  a la creation (`POST /executions`, duplication) ou a l'envoi des lignes d'un brouillon (`PATCH`) : « Ligne n : la
  remise de cette ligne du marché est déjà comprise dans son montant ; elle ne peut pas porter de remise de
  ligne. » (`MARKET_LINE_DISCOUNT`, n = rang envoye). Ce refus passe avant les autres refus de ligne d'une
  situation. Inatteignable depuis l'ecran (`buildExecutionPayload` envoie toujours `discount_percent: 0`). Une
  ligne sans `source_line_id`, ou dont le `source_line_id` n'est pas une ligne du marche (situation autonome,
  ligne ajoutee a la main, ligne d'un devis d'une autre organisation), garde sa remise de ligne (regle 9).
- **Pre-remplissage d'une ligne deja facturee au-dela de son cumul** (`_prefill_pct`, `from-contract` et
  `from-quote`, donc `accept_quote`) : pour une ligne du marche de montant M > 0, de % precedent p et de deja
  facture F : si arrondi(M x p / 100) >= F, la ligne part a p ; sinon, si M >= F, elle part au plus petit
  pourcentage au centieme dont le cumule arrondi (ROUND_HALF_UP) est >= F (a facturer pre-rempli positif ou nul,
  0,00 dans les exemples) ; sinon (F > M) elle part a p et le refus « montant cumulé inférieur au déjà facturé » de
  la regle 4 s'applique. Ne concerne en pratique que les chantiers factures avant cette regle (montant du marche
  baisse) ; un chantier ordinaire part toujours a p, et une ligne de montant du marche nul ou negatif aussi.
  `previous_pct`, `previously_invoiced`, le cumul et les refus
  sont inchanges ; `POST /executions`, `PATCH`, duplication et lignes Remise ne passent pas par cette regle.
- **Donnees enregistrees avant cette regle** (commit `ea06d33`, non deploye au 2026-12-16) : situations validees
  ou facturees, factures, brouillons et contrats gardent leurs montants (regle 1) ; les situations suivantes
  rattrapent l'ecart ; un chantier deja facture au-dela du montant remise d'une ligne ne peut plus avoir de
  situation (refus de la regle 4) ; un chantier a remise de ligne et remise globale facture avant la regle voit la
  creation de la situation suivante refusee par le refus « la remise déduite dans cette situation dépasse les
  travaux facturés » (limite connue, tableau). Comptage en lecture seule avant deploiement : spec du sujet,
  « Donnees existantes ».
- **Factur-X** : inchange ; ligne du marche remisee : BT-129 = 1, BT-146 = BT-131 = a facturer remise, ni BT-147, ni
  BT-148, ni BG-27 ; la remise de ligne n'apparait pas comme montant separe sur la facture de situation (question 1
  du sujet, en attente d'Emmanuel).
- **Tests** : `backend/tests/test_progress_line_discount.py`, `test_progress_line_discount_facturx.py`,
  `test_progress_line_discount_prefill.py`, module d'aide `progress_line_discount_support.py` ; vitest
  `progressLineDiscount.test.ts` ; valeurs partagees `frontend/src/lib/progressLineDiscount.cases.json`.

---

## Regroupement a la facturation

Quand on facture un document d'execution, 3 modes de regroupement sont possibles :

| Mode | Description | Cas d'usage |
|---|---|---|
| `global` | Toutes les lignes dans une seule facture | Cas par defaut, le plus courant |
| `by_origin` | Une facture par devis/avenant d'origine | Marches publics, certains contrats BTP |
| `by_lot` | Une facture par lot/section | Chantiers organises en lots |

Le choix se fait au moment de facturer (pas avant). Le document d'execution reste unique — c'est le decoupage de la facture qui change.

**Implementation :** le service de facturation regroupe les `execution_lines` par `source_quote_id` (mode by_origin) ou par un champ `lot_label` sur les lignes (mode by_lot). En mode global, toutes les lignes vont dans une seule facture.

### Facturation d'un document d'execution (`invoice_execution`)

- Une ligne de facture par ligne du document. Ligne a quantite : quantite, prix, taux et remise de la ligne (lignes a quantite nulle ignorees ; une quantite negative est facturee a quantite 1, relevé au tableau). Ligne de situation : quantite 1, prix unitaire = `line_invoice_amount` (negatif si la ligne l'est), taux et remise de la ligne, libelle « description (x% -> y%) ». Ligne Remise de situation (section « Remise en montant du marche dans les situations ») : quantite -1, prix unitaire = opposé de `line_invoice_amount` (positif), meme taux, libelle « description (x% -> y%) » ; aucune ligne de facture si son `line_invoice_amount` est nul. En `by_origin`, chaque ligne Remise va dans la facture de son devis (`source_quote_id`).
- La facture est creee en brouillon par `create_invoice` (`services/invoices.py`), qui calcule elle-meme ses montants. La remise globale du document (`discount_type`, `discount_value`) est recopiee sur la facture, qui la deduit par la regle commune (spec 01) : en mode `global`, la facture a les memes HT, TVA, TTC et la meme ventilation par taux que le document.
- Refus avant toute facture (aucune facture creee, le document reste `validated`), apres le 409 de statut : situation dont la remise est en montant non nul : 422 « Une remise globale en montant n'est pas acceptée sur une situation : elle serait déduite à chaque situation. » (rendu en priorite) ; remise non nulle, en pourcentage ou en montant, en mode `by_origin` quand les lignes donnent plus d'une facture : 422 « Une remise globale ne peut pas être répartie sur plusieurs factures. ». En `by_origin` a une seule facture, le resultat est celui du mode `global`. Une remise en montant du marche se repartit entre situations par les lignes Remise (section dediee) ; la repartition d'une remise de document entre plusieurs factures `by_origin` reste refusee.
- `invoices.assigned_to` = l'utilisateur qui demande la facturation (`POST /executions/{id}/invoice`). Exception : « Accepter et facturer » un devis (`invoice_quote`, `services/quotes.py`) passe encore l'identifiant nul `00000000-0000-0000-0000-000000000000`, qui viole probablement la cle etrangere `fk_invoices_assigned_to` (defaut connu, non corrige).
- Chaque facture creee porte son document source dans `invoices.execution_document_id` (une seule source par facture ; en `by_origin`, toutes les factures du document ont la meme). `by_lot` est accepte mais se comporte comme `global` (aucun lot sur les lignes).
- Le document passe a `invoiced`, `invoice_id` = premiere facture creee ; pour une situation rattachee a un contrat de l'organisation, `contracts.total_invoiced` (et `total_budget`) de ce contrat est recalcule sur la seule organisation. Le client, le devis source et le contrat recopies sur la facture sont ceux lus par `GET /executions/{id}` : un lien vers une autre organisation n'est pas recopie (`null`), un client d'une autre organisation refuse la facturation (404 « Client introuvable », section « Isolation entre organisations »).
- Reponse : `{"invoices": [{"invoice_id": "<id>", "invoice_number": null}, ...]}`. `invoice_number` vaut toujours `null` : la facture est un brouillon (numero PF), le numero FA n'est attribue qu'a sa validation ; il se lit ensuite par `GET /executions/{id}` (`invoice_number`).
- Aucune ligne facturable (document sans ligne, ou lignes a quantite nulle) : 422 « Aucune ligne facturable », aucune facture creee. Document non `validated` : 409.
- Situation dont le precedent enregistre (`previous_pct`, `previously_invoiced` d'une ligne) differe de celui que donnent les situations validees avant elle : 409 « Le déjà facturé de cette situation ne correspond pas aux situations précédentes : elle ne peut pas être facturée. », aucune facture creee (cas des situations enregistrees avant la regle 4).
- Une situation sans avancement se facture comme aujourd'hui : facture brouillon a 0,00.
- Le document facture n'est jamais recalcule : ses totaux et ses lignes restent ceux enregistres (regle 1).

### Source d'une facture, en lecture (`GET /invoices`, `GET /invoices/{id}`)

- Chaque facture de la liste et du detail rend toujours trois champs : `execution_document_id`, `execution_document_type` (`order`, `delivery`, `work_report`, `progress`) et `execution_document_number`. Ils sont lus a chaque requete par une jointure filtree sur l'organisation de la facture (`EXECUTION_SOURCE_COLUMNS` et `EXECUTION_SOURCE_JOIN` de `services/invoices.py`).
- Les trois valent `null` ensemble quand la facture n'a pas de source (saisie directe, avoir, import IA, facture directe d'un devis), quand la source a ete supprimee (`ON DELETE SET NULL`), ou quand `execution_document_id` designe un document d'une autre organisation : la reponse n'en contient alors ni l'identifiant, ni le numero, ni le type, sans erreur.
- Le statut, l'archivage du document source et les types d'execution actives ne changent rien. Une facture d'un document tire d'un autre (`from-execution`) rend le document facture, pas son origine. Ces lectures n'ecrivent rien.
- Ecran : la fiche d'une facture affiche « Document d'exécution source » (libelle du registre `EXEC_TYPES` suivi du numero, `invoiceSourceLabel` de `frontend/src/lib/invoices.ts`) a partir de la reponse de la facture, sans relire le document ; ligne absente sans source. La liste n'affiche pas la source.
- Ecriture : `POST /invoices` accepte encore un `execution_document_id` sans verifier qu'il appartient a l'organisation (limite connue, question Q1 au tableau de l'usine) ; le front ne l'envoie jamais.
- Tests : `backend/tests/test_invoice_source.py`, `frontend/src/lib/invoices.test.ts`.

---

## Pre-remplissage "Creer depuis..."

Quand on cree un document d'execution depuis un autre document, les lignes sont pre-remplies intelligemment :

| Action | Source des lignes | Logique de pre-remplissage |
|---|---|---|
| Devis accepte → Commande | Lignes du devis | Copie directe (quantites, prix, TVA) |
| Devis accepte → BL | Lignes du devis | Copie directe |
| Commande → BL | Lignes de la commande | Quantites restantes = cmd.qty - sum(BL precedents.qty) |
| Contrat → Attachement | Lignes du BPU + avenants | Quantites a 0 (a saisir), avec cumul deja releve |
| Contrat → Situation | Lignes du BPU + avenants acceptes | Montant du marche = HT de la ligne de devis, remise de ligne deduite ; % cumule pre-rempli = % precedent de chaque ligne (regle 4), sauf une ligne dont le cumul a ce % est inferieur au deja facture et que 100 % couvre : plus petit % au centieme qui couvre le deja facture (section « Remise de ligne d'une ligne du marche ») ; une ligne ajoutee par avenant part de 0 ; lignes Remise des devis du marche a remise en montant ou en pourcentage, au % par defaut |
| Devis → Situation | Lignes du devis | Idem (montant du marche, % pre-rempli), engagement = contrat du devis s'il en a un, sinon le devis ; lignes Remise du marche (devis source compris) |
| Attachements → Situation | Quantites cumulees des attachements | Auto-calcul des % depuis quantites / total marche |

Le lien horizontal (execution_links) est cree automatiquement lors du pre-remplissage.

---

## Configuration par organisation

Dans la table `organizations`, un champ JSONB `enabled_exec_types` controle les types actives :

```json
["order"]                               -- Freelance simple
["order", "delivery"]                   -- Commerce / logistique
["order", "work_report"]                -- BTP simple
["order", "work_report", "progress"]    -- BTP complet
["order", "progress"]                   -- Contrats long terme
```

Par defaut : `["order"]` (le minimum). Les types supplementaires sont actives depuis Parametres → Modules.

La page Parametres → Modules propose des presets :
- **Service / Freelance** : commandes uniquement
- **Commerce** : commandes + BL
- **BTP / Chantier** : commandes + attachements + situations
- **Contrats long terme** : commandes + situations

L'utilisateur peut aussi configurer manuellement.

---

## API Endpoints

| Methode | URL | Description |
|---|---|---|
| `GET` | `/api/v1/executions` | Liste paginee, filtre par exec_type, status, client, contrat |
| `POST` | `/api/v1/executions` | Creer un document d'execution |
| `GET` | `/api/v1/executions/{id}` | Detail avec lignes et liens |
| `PATCH` | `/api/v1/executions/{id}` | Modifier (draft uniquement) |
| `POST` | `/api/v1/executions/{id}/validate` | Valider le document |
| `POST` | `/api/v1/executions/{id}/invoice` | Generer la facture (avec option de regroupement) |
| `POST` | `/api/v1/executions/{id}/duplicate` | Dupliquer en draft (une situation garde l'origine de ses lignes, `source_line_id` et `source_quote_id`, et recoit son precedent par la regle 4) |
| `DELETE` | `/api/v1/executions/{id}` | Supprimer (draft uniquement) |
| `POST` | `/api/v1/executions/batch/archive` | Archivage en lot |
| `GET` | `/api/v1/executions/{id}/links` | Liens horizontaux du document |
| `POST` | `/api/v1/executions/{id}/links` | Creer un lien entre deux documents |
| `GET` | `/api/v1/executions/{id}/chain` | Chaine complete (devis → ... → facture) |
| `POST` | `/api/v1/executions/from-quote/{quote_id}` | Creer depuis un devis (pre-remplissage) |
| `POST` | `/api/v1/executions/from-execution/{exec_id}` | Creer depuis un autre doc d'execution |
| `POST` | `/api/v1/executions/from-contract/{contract_id}` | Creer depuis un contrat |

### Isolation entre organisations

Regles I1 a I3 (spec 05, « Ce qu'un membre peut atteindre d'une autre organisation par un identifiant » ; sujet `docs/usine/isolation-situations/spec.md`). Tests : `backend/tests/test_isolation_executions.py`, `backend/tests/test_isolation_rules.py`.

- **Identifiants recus (I1)** : `assert_owned(org_id, db, *refs)` de `services/ownership.py` (importe par `executions.py`, `contracts.py`, `quotes.py`, `invoices.py`, `billing.py`), un registre table -> message (`NOT_FOUND`), une requete par table, premier identifiant faux dans l'ordre donne. Un identifiant d'une autre organisation recoit la reponse d'un inexistant : 404 et le message de l'objet ; rien d'ecrit, aucun numero consomme. Un identifiant vide (`null`, `""`) n'est pas controle.
  - `POST /executions`, avant tout calcul (pas de 422 de pourcentage avant le 404) : `client_id` (« Client introuvable »), `source_quote_id` (« Devis introuvable »), `contract_id` (« Contrat introuvable »), `billing_profile_id` (« Profil introuvable »), puis par ligne `source_quote_id` (« Devis introuvable ») et `product_id` (« Article introuvable »). Un inexistant donne ce meme 404 (500 de cle etrangere avant).
  - `PATCH /executions/{id}`, apres le 404 du document et le 409 du statut : `client_id`, `billing_profile_id`, puis les lignes envoyees.
  - `POST /executions/{id}/links` : document du chemin puis `execution_b_id`, « Document d'execution introuvable », avant l'ecriture (404, pas 409). `GET /executions/{id}/links` : 404 « Document d'execution introuvable » pour un document d'une autre organisation comme pour un inexistant (200 `[]` avant).
  - Les autres routes de ce tableau lisaient deja le document, le devis ou le contrat du chemin avec le filtre d'organisation : meme reponse qu'un inexistant (404, ou 409 pour `DELETE` et `/validate` ; `batch/archive` : `count` 0).
- **Liens deja en base (I2)** : chaque lien se lit par un `LEFT JOIN` conditionne sur l'organisation, et la reponse rend l'identifiant de la table jointe (`_CLIENT_JOIN`, `_DOC_JOINS`, `_DOC_REFS`). Un lien vers une autre organisation vaut `null`, avec ce qui en depend :
  - `GET /executions` et `GET /contracts/{id}/executions` : `client_id`, `client_name`, `source_quote_id`, `contract_id`, `invoice_id` ; la recherche (`search`) ne trouve pas un document par le nom d'un client d'une autre organisation. Les filtres `client_id` et `contract_id` comparent encore la colonne du document (relevé au tableau) ;
  - `GET /executions/{id}` : memes champs, plus `billing_profile_id`, `source_quote_number`, `contract_reference`, `invoice_number` ; par ligne, `source_quote_id` et `product_id` (une ligne dont le devis d'origine est d'une autre organisation n'est pas une ligne Remise) ; `linked_documents` sans les documents d'une autre organisation ;
  - `/links` : un lien vers un document d'une autre organisation n'apparait pas ; `/chain` : `quote` et `invoice` lus dans l'organisation seule, liste des documents par le devis source, sinon le contrat, sinon le document seul.
  - Creations derivees (`from-quote`, `accept` et « Accepter et facturer » d'un devis, `from-contract`, `from-execution`, `duplicate`) et facturation (`/invoice`) : les identifiants neutralises ne sont jamais recopies. Le client est obligatoire. Pour `duplicate`, `from-execution` et `/invoice` (`_doc_client`) : client d'une autre organisation ou absent, 404 « Client introuvable », rien d'ecrit. Pour les creations depuis un devis ou un contrat (`create_execution`) : client d'une autre organisation, 404 « Client introuvable », rien d'ecrit ; contrat sans client (`client_id` facultatif dans `ContractCreate`) : `from-contract` leve une `ValidationError` (500 au lieu d'une erreur claire, releve au tableau de l'usine). Un devis peut etre sans client : `POST /quotes` l'exige (obligatoire dans `QuoteCreate`), mais l'import IA en devis (`import_as_quote` de `services/document_import.py`) cree un brouillon sans client quand aucun n'est fourni ni reconnu par son nom (`_resolve_client_id` rend `None`), et un `PATCH /quotes/{id}` avec `client_id: null` explicite l'efface (`exclude_unset`) ; `from-quote` et `accept` sur un tel devis leveraient la meme `ValidationError` (500, lu dans le code, non essaye ; releve au tableau de l'usine).
  - Aucune donnee n'est corrigee en base.
- **Ecritures et cumuls (I3)** : le statut `invoiced` et `situation_number` ne sont poses que sur le document de l'organisation ; `contracts.total_budget` et `total_invoiced` ne sont mis a jour que sur le contrat de l'organisation et ne somment que ses devis et ses documents (spec 15).

---

## Regles metier

1. **Un document d'execution n'est modifiable qu'en draft.** Une fois `validated` ou `invoiced`, il est fige : `PATCH` repond 409 « Seuls les brouillons peuvent etre modifies », `DELETE` 409 « Seuls les brouillons peuvent etre supprimes ». Les lignes d'une situation brouillon se modifient a l'ecran comme a la creation.

2. **Numerotation sequentielle par type, par organisation et par annee.** BC-2026-0001, BL-2026-0001, AT-2026-0001, SA-2026-0001 - chaque type a son propre compteur, qui repart a 0001 chaque annee. Deux documents du meme type crees au meme instant dans une organisation ne recoivent jamais le meme numero, meme depuis deux processus du serveur : le second attend le premier puis recoit le numero suivant. Meme regle et meme verrou que les autres documents (spec 01, « Numérotation des documents » ; spec 02, « Numérotation : unicité et verrou »), appliques par `_next_number` de `services/executions.py` avec `lock_sequence` de `services/numbering.py`. La suppression d'un brouillon libere son numero : reattribue s'il etait le dernier de la sequence, sinon il reste un trou.

3. **Situations sequentielles par contrat.** Une nouvelle situation ne peut etre creee que si la precedente est `invoiced`. Le `situation_number` est auto-incremente par contrat, sur les seules situations de l'organisation (une situation d'une autre organisation qui porterait en base le meme `contract_id` ne compte pas). **Non applique par le code** : `create_from_contract` refuse seulement s'il existe deja une situation brouillon de l'organisation sur ce contrat (409 « Une situation en brouillon existe deja pour ce contrat ») ; `POST /executions` et `from-quote` acceptent un second brouillon (ecart au tableau de l'usine). Sans danger pour les montants : une situation validee non facturee compte deja dans le precedent des suivantes (regle 4), et la validation d'un brouillon au precedent perime est refusee.

4. **Cumul des situations : chaque situation ne facture que l'avancement nouveau.** Calcule par le serveur seul (`_previous_by_line`, `_line_dicts`, `_assert_previous_unchanged` de `services/executions.py`), a chaque creation (`POST /executions`, `from-quote`, `from-contract`, `duplicate`) et a chaque envoi des lignes d'un brouillon (`PATCH`) :
   - **Engagement** d'une situation : son contrat (`contract_id`), sinon son devis source (`source_quote_id`, situations sans contrat de ce devis). Sans l'un ni l'autre, la situation est autonome : precedents a 0.
   - **Situations precedentes** : situations de la meme organisation et du meme engagement, autres qu'elle, `validated` ou `invoiced` ; pour une situation validee, seulement celles validees avant elle (`validated_at` anterieur ; une situation sans `validated_at` n'en fait pas partie). Si la situation validee ou facturee n'a elle-meme pas de `validated_at` (impossible par l'API, possible pour une ligne inseree a la main), toutes les autres situations validees ou facturees de l'engagement comptent, comme pour un brouillon. Les brouillons ne comptent jamais ; un brouillon supprime n'existe plus ; il n'existe pas de situation annulee.
   - Par ligne du marche (`source_line_id`) : `previous_pct` = plus grand `current_pct` des situations precedentes ; `previously_invoiced` = somme de leurs `line_invoice_amount` ; `cumulative_amount` = arrondi(`total_contract` x `current_pct` / 100), ROUND_HALF_UP ; `line_invoice_amount` = `cumulative_amount` - `previously_invoiced`, sans nouvel arrondi. Ligne sans `source_line_id` : precedents a 0.
   - Consequence : sur une suite de situations, les montants factures d'une ligne s'additionnent exactement en cumul de la derniere (ex. ligne de 1 234,57 a 50 % puis 100 % : 617,29 puis 617,28). L'egalite au centime porte sur le HT ; chaque facture garde sa TVA arrondie par ligne (regle 9).
   - Refus 422, rien n'est ecrit ni numerote (`n` = rang de la ligne dans la liste envoyee + 1) : « Ligne n : le pourcentage cumulé ne peut pas dépasser 100 %. » (tous types de documents) ; « Ligne n : le pourcentage cumulé (x %) ne peut pas être inférieur à celui des situations précédentes (y %). » ; « Ligne n : le montant cumulé (x €) est inférieur au déjà facturé (y €). » (montant du marche baisse sous le deja facture) ; « Ligne n : cette ligne du marché figure déjà dans la situation. » (meme `source_line_id` deux fois, situation a engagement). Pourcentage negatif : 422 de validation Pydantic. Refus propres aux lignes Remise : section « Remise du marche dans les situations ». Remise de ligne non nulle sur une ligne du marche : « Ligne n : la remise de cette ligne du marché est déjà comprise dans son montant ; elle ne peut pas porter de remise de ligne. », avant les refus ci-dessus (section « Remise de ligne d'une ligne du marche »).
   - Refus 409 : valider un brouillon dont le precedent enregistre n'est plus celui des situations validees (« Une situation précédente a été validée depuis le dernier enregistrement de celle-ci : enregistrez de nouveau ses lignes avant de la valider. ») ; facturer une situation au precedent faux (section « Facturation »).
   - Les valeurs `previous_pct` et `previously_invoiced` envoyees par un client sont ignorees. Dupliquer une situation qui n'est plus la derniere de son engagement donne une copie sous le precedent : 422.
   - Ecran : « % precedent » en lecture seule (valeur du serveur) ; sous « % cumule », « Ne peut pas dépasser 100 % » ou « Ne peut pas être inférieur au % précédent (y %) » (une valeur negative recoit ce second message, avec 0 %) ; « Enregistrer » et « Valider » desactives tant qu'un message est affiche (`progressLineErrors` de `frontend/src/lib/validation.ts`, bloc `ProgressLineEditor`).
   - Tests : `backend/tests/test_progress_cumulative.py` (trois situations sur un marche a trois taux, cas limites, refus), `frontend/src/lib/validation.test.ts`.
   - Limites connues (tableau de l'usine) : deux validations simultanees sur un meme engagement ne sont pas verrouillees ; un avoir sur la facture d'une situation laisse la situation `invoiced`, comptee comme facturee ; une facture brouillon issue d'une situation reste modifiable a la main ; deux situations autonomes successives ne se connaissent pas. Les situations enregistrees avant cette regle (commit `f6a35a6`, non deploye au 2026-12-13) ne sont pas recalculees.

5. **Quantites restantes pour les BL.** Quand un BL est cree depuis une commande, les quantites pre-remplies = quantite commandee - quantites deja livrees (BL non brouillons de l'organisation relies a la commande ; un BL d'une autre organisation ne compte pas). L'utilisateur peut ajuster a la baisse (livraison partielle) mais pas au-dessus du restant.

6. **Facturation possible uniquement si status = validated.** Un draft ne peut pas generer de facture.

7. **Montants en Decimal, ROUND_HALF_UP a 2 decimales.** Pas de float, jamais.

8. **Chaque requete filtre par organization_id.** Aucune exception. Directement, ou par le document parent quand la table n'a pas cette colonne (`execution_lines`, `execution_links`, `quote_lines`) et que ce parent est controle par l'organisation dans la meme fonction. Un lien vers une autre table se lit par une jointure qui porte la condition d'organisation. L'identifiant du chemin (document, devis, contrat) est lu avec le filtre `organization_id`. Les identifiants du corps passent par `assert_owned` (`services/ownership.py`) dans les routes `/executions` (en-tetes et lignes), `/contracts` et `/quotes` (en-tetes) (section « Isolation entre organisations »), `/invoices` (en-tetes et articles des lignes) et `/billing/profiles` (`bank_account_id`) (spec 05, « Factures et IBAN ») ; ne sont pas encore controles, notamment : `product_id` et `client_product_variant_id` des lignes de `POST` et `PATCH /quotes`, `supplier_id` de `POST /contracts`, `target_id` (`action=attach`, ecrit comme `parent_id` dans `import_file_attachments`) et `quote_ids` de `POST /imports/{id}/validate`, `client_id` de `PATCH /imports/{id}`, identifiants du catalogue (`client_id`, `product_id`, `supplier_id`, `price_coefficient_id`... de `schemas/catalog.py`) ; et les routes non encore auditees (clients, catalogue, imports, reglages), voir `docs/usine/TABLEAU.md`. Tout code nouveau qui recoit dans un corps l'identifiant d'une autre table le controle par `assert_owned` avant tout calcul ; un `source_line_id` de ligne n'est pas controle ainsi : il ne sert que de cle de cumul entre documents de l'organisation, deja filtres par leur document parent (D10 du sujet `isolation-situations`).

9. **Les totaux enregistres d'une situation sont ceux de la facture qui en sortira.** A chaque creation (`POST /executions`, `from-quote`, `from-execution`, `from-contract`, `duplicate`) et a chaque modification des lignes d'un brouillon (`PATCH`), chaque ligne `progress` est chiffree comme sa future ligne de facture, en `Decimal`, ROUND_HALF_UP a 2 decimales (`_calc_progress_line`, `_progress_invoice_amounts` de `services/executions.py`, meme formule que `_calc_invoice_line` de `services/invoices.py`) :
   - `cumulative_amount`, `previously_invoiced` et `line_invoice_amount` : regle 4 ;
   - `total_ht` = arrondi(`line_invoice_amount` x (1 - `discount_percent` / 100)) ; une ligne du marche venue d'un devis porte `discount_percent` = 0 (toute autre valeur est refusee, regle 4), sa remise de ligne etant deja dans `total_contract` (section « Remise de ligne d'une ligne du marche ») : la formule sert aux lignes sans ligne de devis du marche ;
   - `total_vat` = arrondi(`total_ht` x `vat_rate` / 100), TVA arrondie par ligne ;
   - document sans remise globale : `subtotal_ht` et `total_vat` = sommes des lignes, sans nouvel arrondi ; `total_ttc` = `subtotal_ht` + `total_vat` ; ventilation par taux = sommes des `total_ht` et `total_vat` des lignes de chaque taux ;
   - document avec une remise globale en pourcentage (seule acceptee sur une situation) : regle commune de la spec 01 appliquee a ces montants de ligne (section « Remise globale d'un document d'execution »).
   Facturee (mode `global`, ou `by_origin` sans remise), la situation donne une ou des factures dont les totaux, au total et par taux, sont egaux aux siens (tests `backend/tests/test_progress_vat.py`, `test_global_discount_executions.py`). L'ecran calcule les memes totaux (`calcProgressTotals` de `frontend/src/lib/money.ts`, avec la remise du document, croise sur les memes valeurs par vitest). Les situations enregistrees avant la mise en service de cette regle (commit `3811abe` sur `beta`, non deploye au 2026-12-12) gardent `total_vat = 0`, `total_ttc = subtotal_ht` et des lignes a 0 : elles ne sont jamais recalculees (regle 1), un brouillon ne l'est que si ses lignes sont renvoyees par `PATCH`, ce que fait l'ecran a chaque enregistrement d'une situation brouillon.

---

## Migration depuis l'architecture actuelle

### Tables a supprimer
- `orders` → remplacee par `execution_documents` WHERE exec_type = 'order'
- `order_lines` → remplacee par `execution_lines`
- `order_types` → conservee pour la compatibilite, mais simplifiee
- `order_quotes` → remplacee par source_quote_id + execution_links
- `order_invoices` → remplacee par invoice_id sur execution_documents
- `situations` → remplacee par `execution_documents` WHERE exec_type = 'progress'
- `situation_lines` → remplacee par `execution_lines` (champs avancement)

### Tables inchangees
- `quotes` — les devis restent tels quels, sauf retrait de `document_type = 'attachement'`
- `contracts` — inchange, garde bpu_quote_id et total_budget
- `invoices` : `situation_id` supprime, remplace par `execution_document_id` ; `is_situation` et `situation_number` sont conserves
- `quote_lines` — inchange

### Modifications sur `quotes`
- Retirer `attachement` des `document_type` possibles. Les types restent : `devis`, `bpu`
- Les devis existants de type `attachement` sont migres vers `devis`
- `organizations.quote_document_types` par defaut passe de `["Devis", "Attachement", "BPU"]` a `["Devis", "BPU"]`

### Modifications sur `invoices`
- `situation_id` (FK situations) supprime ; `execution_document_id` ajoute (UUID nullable, FK `execution_documents` `ON DELETE SET NULL`, migration 0030)
- `is_situation` et `situation_number` **conserves** (prevu au depart : les remplacer par la reference au document source) : `invoice_execution` les remplit encore (`is_situation` vrai pour un document `progress`, `situation_number` recopie du document, nul s'il n'en a pas)
- `quote_id` et `contract_id` conserves pour compatibilite
- `InvoiceOut` a encore un champ `situation_id`, toujours `null` (colonne supprimee ; ecart au tableau de l'usine)

### Modifications sur `organizations`
- Ajouter `enabled_exec_types JSONB DEFAULT '["order"]'`
- Le module_orders_enabled existant controle l'activation globale de la section execution

---

## Frontend

### Page "Suivi" (ou "Executions")

Une seule page dans le menu Vente, entre Devis et Factures :

```
💼  Vente
    ├── Clients
    ├── Catalogue
    ├── Devis              (DV / BPU)
    ├── Suivi              (Commandes / BL / Attachements / Situations)
    └── Factures & Avoirs
```

La page affiche une liste filtrable par type (onglets ou filtres) :
- [Tous] [Commandes] [Livraisons] [Attachements] [Situations]
- Seuls les types actives pour l'organisation sont affiches

### Overlay de detail

Un overlay unique avec des sections conditionnelles selon le type :
- **Header** : numero, client, date, statut, reference client — commun a tous
- **Lignes** : tableau avec colonnes adaptees au type (quantite OU %)
- **Liens** : fil d'Ariane montrant la chaine complete (devis → ... → facture)
- **Actions** : Valider, Facturer, Dupliquer, Archiver — toujours au meme endroit

### Boutons contextuels

Sur un **devis accepte** : "Creer une commande" / "Creer un BL" / "Facturer directement"
Sur un **contrat actif** : "Nouvel attachement" / "Nouvelle situation"
Sur une **commande validee** : "Creer un BL" / "Facturer"
Sur un **document valide** : "Facturer" (avec choix de regroupement si lignes de plusieurs origines)

---

## Compatibilite et cas simples

Le cas "Devis → Facture" en 1 clic continue de fonctionner exactement comme avant. En interne, une commande est creee en arriere-plan (status = validated), mais l'utilisateur ne le voit pas. L'experience ne change pas pour les utilisateurs simples.

Les situations existantes sont migrees vers des execution_documents de type `progress` avec les memes donnees. Le workflow ne change pas pour les utilisateurs qui utilisent deja les situations sur contrats.
