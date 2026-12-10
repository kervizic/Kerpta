# 19b - Inventaire fonctionnel : Factures, Suivi, Contrats

Étape 4a de la refonte UI (`19 - Refonte UI.md`). Relevé fait le 2026-12-10 sur les fichiers
d'origine : `pages/app/InvoicesPage.tsx` (1480 lignes), `pages/app/ExecutionsPage.tsx` (780),
`pages/app/ContractsPage.tsx` (678) et les composants qu'ils utilisent (ClientCombobox,
ProductAutocomplete, UnitCombobox, DatePicker, ColumnFilter, MobileFilterPanel, AttachmentsList,
AttachDocumentButton, ImportDocumentModal, BillingProfileModal, ClientPanel, CreateClientForm,
ProductDetailModal, PageLayout).

Même format que `19a` : c'est la checklist de non-régression. Chaque point est coché avec le
fichier qui le porte dans la nouvelle version. Chemins relatifs à `frontend/src/`.

Légende : `[x]` couvert, `[~]` couvert avec un écart assumé (décrit), `[ ]` en suspens,
`[!]` fonction morte à l'origine (route absente du backend), signalée.

Constats faits pendant le relevé (vérifiés dans le backend, lecture seule) :
- **Suivi** appelait `orgGet('/api/v1/executions...')` alors que `orgGet` préfixe déjà `/api/v1` :
  toutes les requêtes partaient vers `/api/v1/api/v1/executions` (404). La page n'a jamais pu
  afficher un document. Les chemins corrects sont ceux du routeur `api/routes/executions.py`.
- **Contrats** appelait `/contracts/{id}/situations`, `/situations/{id}` et
  `/situations/{id}/validate` : ces routes n'existent plus depuis la migration 0030 (situations
  remplacées par les documents d'exécution de type `progress`). L'onglet « Situations » et
  l'éditeur de situation étaient morts.
- Les montants `Decimal` de l'API arrivent en chaînes JSON (`"12.50"`) : l'ancien filtre « Payé »
  comparait `amount_paid === 0` (toujours faux sur `"0.00"`).

---

## A. Factures : liste

1. [ ] `GET /invoices` avec : `page`, `search` (filtre N°), `is_credit_note` (filtre Type : Facture `false` / Avoir `true`), `client_search` (filtre Client), `date_from` / `date_to` (filtre Date), `status` (seulement si un seul statut coché), `archived=true` (bascule Archivées), `assigned_to=me` (bascule Mes docs).
2. [ ] Plusieurs statuts cochés : filtrage côté navigateur sur la page reçue.
3. [ ] Filtre « Payé » (Non / Partiellement / Oui) côté navigateur : Non = rien payé ; Partiellement = payé > 0 et < TTC ; Oui = payé >= TTC et TTC > 0.
4. [ ] Filtres appliqués après 300 ms de pause.
5. [ ] Retour en page 1 à chaque changement de filtre ou de bascule.
6. [ ] Pagination par 25, Précédent / Suivant, « page x sur y ».
7. [ ] Colonnes : case à cocher, N° (numéro, sinon numéro de proforma, sinon tiret), Type (Facture / Avoir), Client (tiret si absent), Date, Échéance (tiret si absente), Total TTC, Payé (montant), Statut, action PDF.
8. [ ] Statuts : Brouillon, Validée, Envoyée, Partiel, Payée, En retard, Annulée.
9. [ ] Nombre de filtres actifs visible.
10. [ ] Bascule « Mes docs / Tous », par défaut « Mes docs » pour le rôle `commercial`.
11. [ ] Bascule « Archivées ».
12. [ ] Sélection multiple et « tout sélectionner » (page courante).
13. [ ] Action groupée PDF : `POST /invoices/batch/pdf {ids}` -> `factures.zip` ou `facture.pdf` selon le type renvoyé.
14. [ ] Action groupée Archiver / Désarchiver (selon la bascule) : `POST /invoices/batch/archive {ids, archive}`.
15. [ ] Après action groupée : sélection vidée, liste rechargée.
16. [ ] Clic sur une ligne : ouverture de la facture en overlay.
17. [ ] PDF d'une ligne : `GET /invoices/{id}/pdf?download=1`, nom `{numero ou proforma ou "facture"}.pdf`.
18. [ ] États chargement et vide (« Aucune facture trouvée »).
19. [ ] Mobile : cartes (case à cocher, numéro, statut, client, type et date, montant, PDF). À l'origine la carte affichait le total HT et le tableau le total TTC.
20. [ ] Mobile : panneau de filtres.
21. [ ] « Import IA » : `ImportDocumentModal documentType="invoice"` puis rechargement de la liste.
22. [ ] « Nouvelle facture » : overlay de création.
23. [ ] Ouverture directe via `?open=<id>` (redirection depuis « Facturer » d'un devis).
24. [ ] Fermeture de l'overlay : liste rechargée.

## B. Factures : formulaire (création, modification, consultation)

25. [ ] Chargement `GET /invoices/{id}` : statut, client, dates, profil, mode et délai de règlement, remise, référence client, n° de commande, notes, pied, coordonnées bancaires, lignes (aucune ligne -> une ligne vide).
26. [ ] Attente pendant le chargement.
27. [ ] Titre « Nouvelle facture » / « Modifier la facture » / « Facture » (consultation) et badge de statut.
28. [ ] Consultation seule si statut autre que brouillon, avec le message « Facture non modifiable : une facture validée ne peut plus être modifiée (obligation légale française) ».
29. [ ] Client : liste `GET /clients?page_size=100`, recherche, « Nouveau client » -> formulaire de création -> client choisi, liste rechargée.
30. [ ] Choix d'un client : application de son profil de facturation.
31. [ ] « Voir le client » : fiche client (ClientPanel compact).
32. [ ] Profils `GET /billing/profiles` (« Aucun », suffixe « (défaut) ») ; en création, profil par défaut appliqué.
33. [ ] Application d'un profil : profil choisi ; pied de page, mode de règlement, délai (et échéance = émission + délai) s'ils sont renseignés ; coordonnées bancaires du profil (IBAN, BIC, banque) ou aucune.
34. [ ] « + Nouveau profil » (dans la liste) et « Modifier le profil » (crayon) : BillingProfileModal, puis liste des profils rechargée.
35. [ ] Date d'émission (aujourd'hui par défaut) ; changement -> échéance recalculée si un délai est connu.
36. [ ] Date d'échéance effaçable.
37. [ ] Mode de règlement : `GET /billing/payment-methods`, « Non spécifié ». (Modifiable même en consultation à l'origine, sans pouvoir être enregistré.)
38. [ ] Référence client (« N° devis, contrat, marché... ») et N° de commande.
39. [ ] Colonnes des lignes : `GET /billing/document-columns` fusionné aux valeurs par défaut (sans type de document).
40. [ ] Taux de TVA : `GET /billing/vat-rates`, repli 20 / 10 / 5,5 / 2,1 / 0.
41. [ ] Lignes : référence, désignation avec recherche d'article (`GET /catalog/products`, client), détail, quantité, unité, PU HT, TVA, remise %, total HT, saisie TTC.
42. [ ] Choix d'un article : référence, nom + description, unité, prix, TVA ; saisie libre : la ligne n'est plus liée.
43. [ ] « Modifier l'article » (ProductDetailModal) et « Actualiser depuis le catalogue » (`GET /catalog/products/{id}`).
44. [ ] Supprimer une ligne (jamais la dernière), ajouter une ligne.
45. [ ] Badge « n nouvel(s) article(s) sera(ont) créé(s) ».
46. [ ] Alerte TVA à 0 % avec lien vers le profil de facturation (BillingProfileModal).
47. [ ] Remise globale : aucune / pourcentage / montant fixe + valeur.
48. [ ] Notes internes (modifiables même en consultation à l'origine, sans pouvoir être enregistrées).
49. [ ] Récapitulatif : sous-total HT, remise (montant), TVA par taux avec base, total TVA, total TTC. Ancien calcul : TVA ligne `round(ht * taux / 100 * 100) / 100` (écart d'un centime avec le backend sur certains demi-centimes).
50. [ ] Pas de champ « pied de page » dans le formulaire à l'origine : le pied venait du profil (et était envoyé).
51. [ ] Enregistrement : création préalable d'un article hors catalogue pour chaque ligne décrite sans article (`POST /catalog/products`, même corps que les devis), un échec n'empêche pas l'enregistrement.
52. [ ] Charge utile : client_id, issue_date, due_date ou null, payment_terms, payment_method ou null, billing_profile_id ou null, customer_reference ou null, purchase_order_number ou null, discount_type, discount_value, notes ou null, footer ou null, bank_details ou null, lignes (product_id, position, reference, description, quantity (1 si vide), unit, unit_price, vat_rate, discount_percent).
53. [ ] `POST /invoices` en création, `PATCH /invoices/{id}` en modification.
54. [ ] « Valider » : enregistrement puis `POST /invoices/{id}/validate`.
55. [ ] « Télécharger PDF » en brouillon : proforma `GET /invoices/{id}/pdf?proforma=true&download=1` (`proforma.pdf`), désactivé tant que la facture n'existe pas.
56. [ ] Après enregistrement : fermeture.
57. [ ] Boutons désactivés pendant l'enregistrement ou sans client.
58. [ ] Erreur d'enregistrement : message (détail de l'API) affiché, overlay ouvert.
59. [ ] Consultation : « Télécharger PDF » (`GET /invoices/{id}/pdf?download=1`, `facture.pdf`).
60. [ ] « Envoyer » si validée : `POST /invoices/{id}/send`, statut relu.
61. [ ] « Marquer payée » si envoyée, partielle ou en retard : `POST /invoices/{id}/mark-paid`.
62. [ ] « Créer un avoir » sauf brouillon, validée, annulée : `POST /invoices/{id}/credit-note`.
63. [ ] Erreurs de ces actions : ignorées en silence à l'origine.
64. [ ] Pièces jointes en consultation : liste, téléchargement, suppression, « Joindre » (`parent_type=invoice`).
65. [ ] Fermeture : Annuler, croix, clic sur le voile.

## C. Suivi (documents d'exécution) : liste

66. [ ] `GET /executions` avec `exec_type` (onglet), `status` (liste), `search` (numéro ou client, côté serveur), `page`, `page_size=25`. Chemin réel à l'origine : `/api/v1/api/v1/executions` (cassé).
67. [ ] Onglets de type : Tous, Commande, Bon de livraison, Attachement, Situation ; retour en page 1.
68. [ ] Recherche texte et filtre de statut (Brouillon, Validé, Facturé), retour en page 1.
69. [ ] Colonnes : Numéro, Client (tiret si absent), Type (badge), Statut (badge), Date (création), Montant HT, chevron.
70. [ ] États chargement et vide (« Aucun document »).
71. [ ] Pagination (total_pages renvoyé par l'API), Précédent / Suivant.
72. [ ] Mobile : cartes (numéro, statut, client, montant HT, type).
73. [ ] Clic sur une ligne : détail en overlay (`GET /executions/{id}`).
74. [ ] « Nouveau » : overlay de création, type par défaut = onglet actif (sinon Commande).

## D. Suivi : détail et création

75. [ ] En-tête : numéro, badge de type, badge de statut.
76. [ ] Informations : client, référence client, période, n° de situation (si renseignés).
77. [ ] Chaîne documentaire : devis source, document courant, documents liés (`linked_documents`), facture (numéro).
78. [ ] Lignes en lecture : quantités (Réf, Description, Unité, Qté, PU, TVA, Total HT) ou avancement (Réf, Description, Unité, Total contrat, % précédent, % actuel, Montant).
79. [ ] Totaux : HT, TVA, TTC (valeurs du serveur).
80. [ ] Notes.
81. [ ] « Valider » (brouillon) : `POST /executions/{id}/validate`.
82. [ ] « Facturer » (validé) : `POST /executions/{id}/invoice {}`.
83. [ ] « Dupliquer » : `POST /executions/{id}/duplicate {}`.
84. [ ] « Archiver » : `POST /executions/batch/archive {ids: [id], archive: true}`.
85. [ ] « Supprimer » (brouillon) avec confirmation native : `DELETE /executions/{id}`, fermeture.
86. [ ] Erreurs : ignorées en silence.
87. [ ] Création : type, client (obligatoire), référence client, période, lignes (description, quantité ou % actuel, PU ou total contrat, TVA 0 / 2,1 / 5,5 / 10 / 20), ajout et suppression de ligne, notes.
88. [ ] Charge utile `POST /executions` : exec_type, client_id, client_reference, period_label, notes (absents si vides), lignes (position, description, unit_price, vat_rate, quantity, total_contract, current_pct, discount_percent 0).
89. [ ] Après création : fermeture, liste rechargée.

## E. Contrats : liste

90. [ ] `GET /contracts` avec `page`, `contract_type` (filtre Type), `status` (un seul statut coché).
91. [ ] Filtres Réf. et Client et plusieurs statuts : côté navigateur sur la page reçue.
92. [ ] Colonnes : Réf., Client (tiret), Type (libellé), Budget, Facturé, Statut.
93. [ ] Types : Bon de commande, Prix fixe, Avancement, Récurrent (filtre) ; libellés aussi pour Travail, NDA, Autre.
94. [ ] Statuts : Brouillon, Actif, Terminé, Résilié, Annulé.
95. [ ] Nombre de filtres actifs, panneau de filtres mobile.
96. [ ] États chargement et vide (« Aucun contrat trouvé »).
97. [ ] Pagination par 25.
98. [ ] Mobile : cartes (référence, statut, client, type, budget).
99. [ ] Clic : détail en overlay ; fermeture -> liste rechargée.
100. [ ] Pas de création de contrat dans l'écran d'origine (aucun bouton).

## F. Contrats : détail

101. [ ] Chargement `GET /contracts/{id}` et `GET /contracts/{id}/quotes` ; « Contrat introuvable » en cas d'échec.
102. [ ] En-tête : référence et titre, type et client (« Sans client »), badge de statut.
103. [ ] Budget : total, facturé, restant, barre de progression et pourcentage.
104. [ ] Informations : début, fin, renouvellement (auto avec préavis en jours, ou non), nombre de devis, de situations (`situation_count`, absent de l'API : c'est `execution_count`), de factures, notes.
105. [!] Onglet « Situations » : `GET /contracts/{id}/situations` (route absente).
106. [!] « Nouvelle situation » (contrat à l'avancement et actif) : `POST /contracts/{id}/situations {period_label}` (route absente).
107. [!] Éditeur de situation : `GET /situations/{id}`, `PATCH /situations/{id}`, `POST /situations/{id}/validate` (routes absentes).
108. [ ] Onglet « Devis » : N°, type (avenant n°X ou type brut), statut, total HT, date ; « Aucun devis lié ».

## G. Raccordements prévus par la spec 18 (nouveaux)

109. [ ] Contrats : section « Suivi » listant les documents d'exécution du contrat (`GET /contracts/{id}/executions`).
110. [ ] Factures : type et numéro du document d'exécution source.
