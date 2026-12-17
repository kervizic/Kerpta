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

1. [x] `GET /invoices` avec : `page`, `search` (filtre N°), `is_credit_note` (filtre Type : Facture `false` / Avoir `true`), `client_search` (filtre Client), `date_from` / `date_to` (filtre Date), `status` (seulement si un seul statut coché), `archived=true` (bascule Archivées), `assigned_to=me` (bascule Mes docs, ignoré par le serveur). - `lib/invoices.ts` (`buildInvoiceListParams`), `hooks/useInvoices.ts`. Le filtre Client répondait 500 jusqu'au sujet `recherche-client-listes` (`a33d554`, non déployé) : il fonctionne, avec `total` et `total_pages` justes (spec 01, « Liste des factures »)
2. [x] Plusieurs statuts cochés : filtrage côté navigateur sur la page reçue. - `lib/invoices.ts` (`filterInvoices`)
3. [~] Filtre « Payé » (Non / Partiellement / Oui) côté navigateur : Non = rien payé ; Partiellement = payé > 0 et < TTC ; Oui = payé >= TTC et TTC > 0. - `lib/invoices.ts` (`filterInvoices`). Écart : montants relus en nombres (`toAmount`) ; l'ancien filtre comparait des chaînes et « Non » ne trouvait jamais rien
4. [x] Filtres appliqués après 300 ms de pause. - bloc `DataList` (filtres texte)
5. [~] Retour en page 1 à chaque changement de filtre ou de bascule. - `pages/app/InvoicesPage.tsx`. Écart (navigation, lot 1) : filtres et page dans l'adresse (`client`, `nom`, `numero`, `type=facture|avoir`, `du`, `au`, `statut`, `paye=non|partiel|oui`, `page`), changement sans nouvelle étape d'historique
6. [x] Pagination par 25, Précédent / Suivant, « page x sur y ». - `pages/app/InvoicesPage.tsx` + bloc `DataList`
7. [x] Colonnes : case à cocher, N° (numéro, sinon numéro de proforma, sinon tiret), Type (Facture / Avoir), Client (tiret si absent), Date, Échéance (tiret si absente), Total TTC, Payé (montant), Statut, action PDF. - `components/app/invoices/invoiceColumns.tsx`
8. [x] Statuts : Brouillon, Validée, Envoyée, Partiel, Payée, En retard, Annulée. - `lib/status.ts` (registre unique). « En retard » et « Partiel » sont le statut affiché calculé par le serveur à la lecture (sujet `statuts-derives`, règle en spec 01, Factures) : le filtre `status` et le `total` portent sur lui
9. [x] Nombre de filtres actifs visible. - bloc `DataList`
10. [~] Bascule « Mes docs / Tous », par défaut « Mes docs » pour le rôle `commercial`. - `pages/app/InvoicesPage.tsx`. Écart : onglets « Toutes / Mes factures » comme les devis (l'ancien bouton basculait « Mes docs / Tous ») ; dans l'adresse (`vue`, navigation lot 1, comme 19a point 40)
11. [~] Bascule « Archivées ». - `pages/app/InvoicesPage.tsx` (interrupteur). Écart (navigation, lot 1) : dans l'adresse (`archives=1`)
12. [x] Sélection multiple et « tout sélectionner » (page courante). - bloc `DataList`
13. [x] Action groupée PDF : `POST /invoices/batch/pdf {ids}` -> `factures.zip` ou `facture.pdf` selon le type renvoyé. - `hooks/useInvoices.ts` (`useInvoiceBatch`), `lib/invoices.ts` (`invoiceBatchPdfFilename`)
14. [x] Action groupée Archiver / Désarchiver (selon la bascule) : `POST /invoices/batch/archive {ids, archive}`. - `hooks/useInvoices.ts`, `pages/app/InvoicesPage.tsx`
15. [~] Après action groupée : sélection vidée, liste rechargée. - `pages/app/InvoicesPage.tsx`. Écart : erreurs signalées par un toast (ignorées à l'origine)
16. [~] Clic sur une ligne : ouverture de la facture. - `pages/app/InvoicesPage.tsx` + bloc `DataList`. Écart (navigation, lot 1) : écran de la facture ou de l'avoir à la place de la liste (`/app/factures/<id>`), plus d'overlay
17. [x] PDF d'une ligne : `GET /invoices/{id}/pdf?download=1`, nom `{numero ou proforma ou "facture"}.pdf`. - `pages/app/InvoicesPage.tsx` (`invoicePdfName`)
18. [~] États chargement et vide (« Aucune facture trouvée »). - bloc `DataList`. Nouveau : état d'erreur avec « Réessayer »
19. [~] Mobile : cartes (case à cocher, numéro, statut, client, type et date, montant, PDF). À l'origine la carte affichait le total HT et le tableau le total TTC. - `components/app/invoices/invoiceColumns.tsx` (emplacements mobiles). Écart : la carte affiche le total TTC, comme le tableau (HT à l'origine)
20. [x] Mobile : panneau de filtres. - bloc `DataList`
21. [~] « Import IA » : `ImportDocumentModal documentType="invoice"` puis rechargement de la liste. - `components/app/ImportOverlay.tsx` (`documentType="invoice"`), même écart que 19a point 51 (toast de confirmation)
22. [~] « Nouvelle facture » : création. - `pages/app/InvoicesPage.tsx`. Écart (navigation, lot 1) : écran de création `/app/factures/nouveau`
23. [~] Ouverture directe d'une facture par l'adresse. - `pages/app/InvoicesPage.tsx`. Écart assumé (navigation, lot 1) : `/app/factures/<id>` (toute facture, rechargeable, partageable) ; `?open=<id>` et `initialTarget` supprimés sans redirection ; « Facturer » d'un devis ouvre la facture sans rechargement (19a point 86)
24. [~] Retour à la liste : liste rechargée. - `hooks/useInvoices.ts` (invalidation après chaque mutation). Écart (navigation, lot 1) : Retour remplace la fermeture de l'overlay

## B. Factures : formulaire (création, modification, consultation)

25. [x] Chargement `GET /invoices/{id}` : statut, client, dates, profil, mode et délai de règlement, remise, référence client, n° de commande, notes, pied, coordonnées bancaires, lignes (aucune ligne -> une ligne vide). - `hooks/useInvoices.ts` (`useInvoice`), `lib/invoices.ts` (`invoiceToForm`)
26. [x] Attente pendant le chargement. - `components/app/invoices/InvoiceOverlay.tsx` (squelette)
27. [~] Titre « Nouvelle facture » / « Modifier la facture » / « Facture » (consultation) et badge de statut. - `components/app/invoices/InvoiceOverlay.tsx`. Écart assumé (navigation, lot 1) : titres « Nouvelle facture », « Facture FA-... », « Facture PF-... » (brouillon), « Avoir AV-... », « Avoir PF-... » (avoir brouillon) ; plus de « Modifier » ni « Consulter », le statut est dit par le badge
28. [x] Consultation seule si statut autre que brouillon, avec le message « Facture non modifiable : une facture validée ne peut plus être modifiée (obligation légale française) ». - `components/app/invoices/InvoiceOverlay.tsx` (bloc `Notice`)
29. [~] Client : liste `GET /clients?page_size=100`, recherche, « Nouveau client » -> formulaire de création -> client choisi, liste rechargée. - `components/app/documents/ClientField.tsx`, `components/app/documents/DocumentPanels.tsx`. Mêmes écarts que 19a point 58, dont « Nouveau client » en écran normal avec saisie de la facture mise de côté (navigation lot 1, N9)
30. [x] Choix d'un client : application de son profil de facturation. - `components/app/invoices/useInvoiceForm.ts`
31. [~] « Voir le client ». - `components/app/documents/ClientField.tsx`. Écart (navigation, lot 1) : lien (`AppLink`) vers l'écran du client, question de N6 si la facture est modifiée ; plus de fiche empilée. Ajouts : « Devis d'origine : DV-... » (facture issue d'un devis) et « Facture d'origine : FA-... » (avoir) en liens, absents si l'origine est illisible (`InvoiceHeaderFields.tsx`)
32. [x] Profils `GET /billing/profiles` (« Aucun », suffixe « (défaut) ») ; en création, profil par défaut appliqué. - `components/app/documents/ProfileField.tsx`, `components/app/invoices/useInvoiceForm.ts`
33. [x] Application d'un profil : profil choisi ; pied de page, mode de règlement, délai (et échéance = émission + délai) s'ils sont renseignés ; coordonnées bancaires du profil (IBAN, BIC, banque) ou aucune. - `lib/invoices.ts` (`applyInvoiceProfile`, testé)
34. [~] « + Nouveau profil » (dans la liste) et « Modifier le profil » (crayon) : BillingProfileModal, puis liste des profils rechargée. - `components/app/documents/ProfileField.tsx` (boutons « Modifier le profil » et « Nouveau profil »), `components/app/documents/DocumentPanels.tsx` (ancien BillingProfileModal). Écart : « Nouveau profil » est un bouton à côté du champ, plus une ligne de la liste ; une seule couche par-dessus l'écran de la facture (navigation lot 1, transitoire jusqu'au lot 2)
35. [x] Date d'émission (aujourd'hui par défaut) ; changement -> échéance recalculée si un délai est connu. - `lib/invoices.ts` (`changeIssueDate`, testé)
36. [x] Date d'échéance effaçable. - `components/app/invoices/InvoiceHeaderFields.tsx`
37. [~] Mode de règlement : `GET /billing/payment-methods`, « Non spécifié ». (Modifiable même en consultation à l'origine, sans pouvoir être enregistré.) - `components/app/invoices/InvoiceHeaderFields.tsx`, `hooks/useBilling.ts` (`usePaymentMethods`). Écart : désactivé en consultation
38. [x] Référence client (« N° devis, contrat, marché... ») et N° de commande. - `components/app/invoices/InvoiceHeaderFields.tsx`
39. [x] Colonnes des lignes : `GET /billing/document-columns` fusionné aux valeurs par défaut (sans type de document). - `hooks/useBilling.ts` (`resolveLineColumns` sans type de document)
40. [x] Taux de TVA : `GET /billing/vat-rates`, repli 20 / 10 / 5,5 / 2,1 / 0. - `hooks/useBilling.ts`
41. [~] Lignes : référence, désignation avec recherche d'article (`GET /catalog/products`, client), détail, quantité, unité, PU HT, TVA, remise %, total HT, saisie TTC. - `components/app/documents/DocumentLinesSection.tsx` + bloc `LineEditor`. Même écart que 19a point 67 (saisie libre)
42. [x] Choix d'un article : référence, nom + description, unité, prix, TVA ; saisie libre : la ligne n'est plus liée. - bloc `LineEditor`
43. [~] « Modifier l'article » et « Actualiser depuis le catalogue » (`GET /catalog/products/{id}`). - `components/app/invoices/InvoiceOverlay.tsx`, `lib/documentLines.ts` (`applyCatalogProduct`). Écart (navigation, lot 1) : fiche article en une seule couche par-dessus l'écran (transitoire jusqu'au lot 2)
44. [x] Supprimer une ligne (jamais la dernière), ajouter une ligne. - bloc `LineEditor`
45. [x] Badge « n nouvel(s) article(s) sera(ont) créé(s) ». - `components/app/documents/DocumentLinesSection.tsx`
46. [~] Alerte TVA à 0 % avec lien vers le profil de facturation (BillingProfileModal). - Remplacée sur l'écran de facture et d'avoir (2026-12-15, `docs/usine/facturx-tva-zero/`) par le champ « Motif de la TVA à 0 % » sous les lignes (`components/app/invoices/VatExemptionFields.tsx`, règles `vatExemptionState` de `lib/invoices.ts`, testées) : options « Autoliquidation », « Livraison de biens dans un autre pays de l'UE », « Exportation de biens hors de l'UE », « Autre opération exonérée » (option vide « Non choisi ») ; aide sous le champ ; « Autre opération exonérée » ajoute « Référence de l'exonération » (exemple affiché « Exonération de TVA, article 261, 4, 4° du CGI ») ; structure en franchise ou facture émise : lecture seule ; messages et blocages : spec 03, règles de saisie. `InvoiceOverlay.tsx` passe `zeroVatNotice={false}` à `DocumentLinesSection` ; l'alerte du bloc `LineEditor` (`zeroVatNotice`, vrai par défaut) reste sur les devis
47. [x] Remise globale : aucune / pourcentage / montant fixe + valeur. Règle de saisie `globalDiscountError` (spec 03 ; borne du montant = total HT des lignes avant remise, en valeur absolue pour un avoir), message sous le champ, enregistrement désactivé ; le serveur refuse les mêmes cas (422, mêmes messages, spec 01). - `components/app/documents/DocumentOptionsFields.tsx`, `InvoiceOverlay.tsx`, `lib/validation.ts`
48. [~] Notes internes (modifiables même en consultation à l'origine, sans pouvoir être enregistrées). - `components/app/documents/DocumentOptionsFields.tsx`. Écart : désactivées en consultation
49. [~] Récapitulatif : sous-total HT, remise (montant), TVA par taux avec base, total TVA, total TTC. Ancien calcul : TVA ligne `round(ht * taux / 100 * 100) / 100` (écart d'un centime avec le backend sur certains demi-centimes). - `lib/money.ts` (formule unique alignée sur le backend). Écart voulu : TVA ligne = ROUND_HALF_UP(HT x taux / 100), calcul en centimes ; 89,00 HT à 5,5 % donne 4,90 (4,89 avant), comme le backend. Écart voulu (sujet remise-globale, 2026-12-14) : avec une remise globale, « Total HT avant remise », remise, total HT net, puis TVA de chaque taux **sur sa base nette** avec cette base (remise répartie par taux, spec 01) ; la somme des TVA par taux égale le total TVA affiché ; mêmes montants en base, dans le PDF et dans le Factur-X. Avoir : opposé exact de la facture, remise comprise
50. [~] Pas de champ « pied de page » dans le formulaire à l'origine : le pied venait du profil (et était envoyé). - `components/app/documents/DocumentOptionsFields.tsx`. Écart : champ « Pied de page » ajouté, comme les devis (la valeur était déjà envoyée)
51. [x] Enregistrement : création préalable d'un article hors catalogue pour chaque ligne décrite sans article (`POST /catalog/products`, même corps que les devis), un échec n'empêche pas l'enregistrement. - `hooks/useProducts.ts` (`createMissingProducts`, partagé avec les devis)
52. [x] Charge utile : client_id, issue_date, due_date ou null, payment_terms, payment_method ou null, billing_profile_id ou null, customer_reference ou null, purchase_order_number ou null, discount_type, discount_value, notes ou null, footer ou null, bank_details ou null, vat_exemption_reason ou null, vat_exemption_text (référence, seulement pour `exempt`, sinon null ; ajoutés le 2026-12-15), lignes (product_id, position, reference, description, quantity (1 si vide), unit, unit_price, vat_rate, discount_percent). - `lib/invoices.ts` (`buildInvoicePayload`, testé)
53. [x] `POST /invoices` en création, `PATCH /invoices/{id}` en modification. - `hooks/useInvoices.ts` (`useSaveInvoice`)
54. [x] « Valider » : enregistrement puis `POST /invoices/{id}/validate`. - `hooks/useInvoices.ts` (`validate`)
55. [~] « Télécharger PDF » en brouillon : proforma `GET /invoices/{id}/pdf?proforma=true&download=1` (`proforma.pdf`), désactivé tant que la facture n'existe pas. - `components/app/invoices/InvoiceOverlay.tsx` (bouton icône d'en-tête). Écart : masqué tant que la facture n'existe pas (désactivé à l'origine) ; bouton icône d'en-tête de l'écran (navigation lot 1)
56. [~] Après enregistrement : retour à l'écran d'origine (comme Retour, sans question), liste rechargée. - `components/app/invoices/InvoiceOverlay.tsx`. Écart (navigation, lot 1) : remplace la fermeture ; « Envoyer » et « Marquer payée » restent sur la facture
57. [x] Boutons désactivés pendant l'enregistrement ou sans client. - `components/app/documents/DocumentFooter.tsx`
58. [~] Erreur d'enregistrement : message (détail de l'API) affiché, overlay ouvert. - `components/app/invoices/InvoiceOverlay.tsx`. Écart : message dans un toast (détail de l'API), écran ouvert (navigation lot 1)
59. [~] Consultation : « Télécharger PDF » (`GET /invoices/{id}/pdf?download=1`, `facture.pdf`). - `components/app/invoices/InvoiceOverlay.tsx`. Écart (navigation, lot 1) : bouton icône d'en-tête de l'écran
60. [x] « Envoyer » si validée : `POST /invoices/{id}/send`, statut relu. - `hooks/useInvoices.ts` (`useInvoiceAction`), `lib/invoices.ts` (`invoiceActions`)
61. [~] « Marquer payée » si envoyée, partielle ou en retard : `POST /invoices/{id}/mark-paid`. - `hooks/useInvoices.ts`. **Route backend cassée** (relevé partie A : `mark-paid` lit `invoices.situation_id`, colonne supprimée en 0030) : le bouton est raccordé à l'identique, l'appel échouera et l'erreur s'affiche désormais
62. [~] « Créer un avoir » sauf brouillon, validée, annulée : `POST /invoices/{id}/credit-note`. - `components/app/invoices/InvoiceOverlay.tsx`. Écart : confirmation avant création (aucune à l'origine) ; écart assumé (navigation, lot 1) : toast, puis l'avoir créé s'ouvre (la route rend son `id`), Retour ramène à la facture
63. [~] Erreurs de ces actions : ignorées en silence à l'origine. - `components/app/invoices/InvoiceOverlay.tsx`. Écart : toasts de succès et d'erreur
64. [x] Pièces jointes en consultation : liste, téléchargement, suppression, « Joindre » (`parent_type=invoice`). - `components/app/AttachmentsSection.tsx` (`parent_type=invoice`)
65. [~] Quitter la facture. - bloc `Page`, `lib/navigationContext.tsx`. Écart assumé (navigation, lot 1) : Retour (écran ou navigateur) et Échap hors champ ; plus de croix ni de voile ; « Annuler » et « Fermer » retirés de la barre d'actions ; une facture modifiée non enregistrée demande « Quitter sans enregistrer ? »

## C. Suivi (documents d'exécution) : liste

66. [~] `GET /executions` avec `exec_type` (onglet), `status` (liste), `search` (numéro ou client, côté serveur), `page`, `page_size=25`. Chemin réel à l'origine : `/api/v1/api/v1/executions` (cassé). - `hooks/useExecutions.ts`, `lib/executions.ts`. Écart voulu : chemins corrects `/executions` (le double préfixe rendait la page inutilisable)
67. [x] Onglets de type : Tous, Commande, Bon de livraison, Attachement, Situation ; retour en page 1. - `pages/app/ExecutionsPage.tsx` (bloc `Tabs`, défilant en mobile)
68. [~] Recherche texte et filtre de statut (Brouillon, Validé, Facturé), retour en page 1. - `components/app/executions/executionColumns.tsx`. Écart : recherche et statut sont des filtres de colonne (N° : « Numéro ou client », Statut) au lieu d'un champ et d'une liste au-dessus du tableau
69. [~] Colonnes : Numéro, Client (tiret si absent), Type (badge), Statut (badge), Date (création), Montant HT, chevron. - `components/app/executions/executionColumns.tsx`. Écart : colonne Période ajoutée, chevron remplacé par la ligne cliquable (Entrée au clavier)
70. [~] États chargement et vide (« Aucun document »). - bloc `DataList`. Nouveau : état d'erreur
71. [x] Pagination (total_pages renvoyé par l'API), Précédent / Suivant. - `pages/app/ExecutionsPage.tsx` (`totalPages` de l'API)
72. [x] Mobile : cartes (numéro, statut, client, montant HT, type). - `components/app/executions/executionColumns.tsx` (emplacements mobiles)
73. [x] Clic sur une ligne : détail en overlay (`GET /executions/{id}`). - `hooks/useExecutions.ts` (`useExecution`), `components/app/executions/ExecutionOverlay.tsx`
74. [x] « Nouveau » : overlay de création, type par défaut = onglet actif (sinon Commande). - `pages/app/ExecutionsPage.tsx`

## D. Suivi : détail et création

75. [~] En-tête : numéro, badge de type, badge de statut. - `components/app/executions/ExecutionOverlay.tsx`. Écart : type en titre, numéro en sous-titre, badge de statut (le type est aussi un champ de l'en-tête)
76. [x] Informations : client, référence client, période, n° de situation (si renseignés). - `components/app/executions/ExecutionHeaderFields.tsx`
77. [~] Chaîne documentaire : devis source, document courant, documents liés (`linked_documents`), facture (numéro). - `components/app/executions/DocumentChain.tsx`, `lib/executions.ts` (`executionChain`, testé). Écart : section masquée si le document est seul
78. [~] Lignes en lecture : quantités (Réf, Description, Unité, Qté, PU, TVA, Total HT) ou avancement (Réf, Description, Unité, Total contrat, % précédent, % actuel, Montant). - bloc `LineEditor` (quantités) et bloc `ProgressLineEditor` (avancement). Écart : mêmes éditeurs qu'en saisie, désactivés en consultation
79. [~] Totaux : HT, TVA, TTC (valeurs du serveur). - `components/app/executions/ExecutionOverlay.tsx`, `lib/executions.ts` (`executionTotals`, testé). Valeurs du serveur en consultation ; recalculées (`lib/money.ts`) pendant la saisie d'un brouillon, avec la remise globale enregistrée du document. Nouveau (sujet remise-globale) : la remise du document est affichée (« Total HT avant remise », remise, HT net), sans saisie possible ; aucune remise à la création ; pas de ventilation par taux
80. [x] Notes. - `components/app/documents/DocumentOptionsFields.tsx` (« Notes »)
81. [~] « Valider » (brouillon) : `POST /executions/{id}/validate`. - `hooks/useExecutions.ts`. Écart : « Valider » enregistre d'abord le brouillon
82. [~] « Facturer » (validé) : `POST /executions/{id}/invoice {}`. - `components/app/executions/ExecutionOverlay.tsx`. Écart : toast avec le numéro de la facture créée
83. [x] « Dupliquer » : `POST /executions/{id}/duplicate {}`. - `hooks/useExecutions.ts`
84. [x] « Archiver » : `POST /executions/batch/archive {ids: [id], archive: true}`. - `hooks/useExecutions.ts`
85. [~] « Supprimer » (brouillon) avec confirmation native : `DELETE /executions/{id}`, fermeture. - `components/app/executions/ExecutionOverlay.tsx`. Écart : `ConfirmDialog` au lieu de `confirm()`
86. [~] Erreurs : ignorées en silence. - Toasts d'erreur (ignorées à l'origine)
87. [~] Création : type, client (obligatoire), référence client, période, lignes (description, quantité ou % actuel, PU ou total contrat, TVA 0 / 2,1 / 5,5 / 10 / 20), ajout et suppression de ligne, notes. - `components/app/executions/ExecutionHeaderFields.tsx`, `components/app/documents/DocumentLinesSection.tsx`, bloc `ProgressLineEditor`. Écart : éditeur de lignes complet (réf., unité, remise, recherche d'articles) ; nouveau : un brouillon existant se modifie (`PATCH /executions/{id}`, route existante, jamais appelée à l'origine)
88. [x] Charge utile `POST /executions` : exec_type, client_id, client_reference, period_label, notes (absents si vides), lignes (position, description, unit_price, vat_rate, quantity, total_contract, current_pct, discount_percent 0). - `lib/executions.ts` (`buildExecutionPayload`, testé). Situation : `current_pct` envoyé tel que saisi (plus de bornage à 0-100, la saisie hors bornes est bloquée, point 107) ; une ligne Remise est renvoyée avec `is_discount`, `source_line_id` et `source_quote_id` tels que lus, et `current_pct` nul si l'utilisateur ne l'a pas saisi (défaut du serveur) ; mêmes lignes pour `PATCH` d'un brouillon. Facture : une ligne à quantité négative (ligne Remise d'une situation, quantité -1) garde sa quantité (`editorLineToPayload`, testé)
89. [x] Après création : fermeture, liste rechargée. - `hooks/useExecutions.ts` (invalidation)

## E. Contrats : liste

90. [x] `GET /contracts` avec `page`, `contract_type` (filtre Type), `status` (un seul statut coché). - `lib/contracts.ts` (`buildContractListParams`, testé)
91. [x] Filtres Réf. et Client et plusieurs statuts : côté navigateur sur la page reçue. - `lib/contracts.ts` (`filterContracts`, testé)
92. [x] Colonnes : Réf., Client (tiret), Type (libellé), Budget, Facturé, Statut. - `components/app/contracts/contractColumns.tsx`
93. [x] Types : Bon de commande, Prix fixe, Avancement, Récurrent (filtre) ; libellés aussi pour Travail, NDA, Autre. - `lib/contracts.ts`
94. [x] Statuts : Brouillon, Actif, Terminé, Résilié, Annulé. - `lib/status.ts`
95. [x] Nombre de filtres actifs, panneau de filtres mobile. - bloc `DataList`
96. [~] États chargement et vide (« Aucun contrat trouvé »). - bloc `DataList`. Nouveau : état d'erreur
97. [x] Pagination par 25. - `pages/app/ContractsPage.tsx`
98. [x] Mobile : cartes (référence, statut, client, type, budget). - `components/app/contracts/contractColumns.tsx` (emplacements mobiles)
99. [~] Clic : détail en overlay ; fermeture -> liste rechargée. - `pages/app/ContractsPage.tsx`. Écart : titre « Contrats » (« Contrats & Commandes » à l'origine ; les commandes sont dans Suivi)
100. [x] Pas de création de contrat dans l'écran d'origine (aucun bouton). - `pages/app/ContractsPage.tsx` (aucune création, comme avant)

## F. Contrats : détail

101. [x] Chargement `GET /contracts/{id}` et `GET /contracts/{id}/quotes` ; « Contrat introuvable » en cas d'échec. - `hooks/useContracts.ts`
102. [x] En-tête : référence et titre, type et client (« Sans client »), badge de statut. - `components/app/contracts/ContractOverlay.tsx`
103. [~] Budget : total, facturé, restant, barre de progression et pourcentage. - `components/app/contracts/ContractOverlay.tsx` (blocs `DescriptionList` et `Meter`)
104. [~] Informations : début, fin, renouvellement (auto avec préavis en jours, ou non), nombre de devis, de situations (`situation_count`, absent de l'API : c'est `execution_count`), de factures, notes. - `components/app/contracts/ContractOverlay.tsx`. Écart : « Documents de suivi » (`execution_count`) remplace « Situations » (`situation_count`, absent de l'API)
105. [~] Onglet « Situations » : `GET /contracts/{id}/situations` (route absente). - Remplacé par la section « Suivi » (point 109), qui liste aussi les situations (documents `progress`)
106. [~] « Nouvelle situation » (contrat à l'avancement et actif) : `POST /contracts/{id}/situations {period_label}` (route absente). - `components/app/contracts/ContractOverlay.tsx`, `hooks/useExecutions.ts` (`useCreateFromContract`) : `POST /executions/from-contract/{id} {exec_type: "progress", period_label}`, route existante ; la situation créée s'ouvre aussitôt
107. [~] Éditeur de situation : `GET /situations/{id}`, `PATCH /situations/{id}`, `POST /situations/{id}/validate` (routes absentes). - Remplacé par l'overlay Suivi (`components/app/executions/ExecutionOverlay.tsx`) : enregistrer, valider, facturer. Les lignes d'une situation brouillon existante se modifient comme à la création (`PATCH /executions/{id}` envoie les lignes ; le serveur recalcule « % précédent » et « déjà facturé », spec 18 règle 4) ; « % précédent » en lecture seule ; sous « % cumulé », « Ne peut pas dépasser 100 % » ou « Ne peut pas être inférieur au % précédent (y %) », envoi bloqué (`progressLineErrors` de `lib/validation.ts`, testé ; bloc `ProgressLineEditor`, prop `errors`). Situation validée ou facturée : lecture seule. Lignes Remise du marché (remise en montant d'un devis du marché, spec 18, « Remise en montant du marché dans les situations ») : en fin de tableau, désignation, total contrat (négatif) et TVA en texte, seul le « % cumulé » se saisit, pas de bouton de suppression ; leur % affiche le défaut (`progressDiscountDefault` de `lib/money.ts`), recalculé à chaque saisie tant qu'il n'a pas été changé (`withDiscountDefaults` de `lib/executions.ts`) ; messages en plus sous leur champ : « Doit être à 100 % : toutes les lignes du marché sont à 100 % », « Dépasse les travaux de cette situation ; baissez le pourcentage » ; « Ajouter une ligne » insère avant les Remises ; la dernière ligne de travaux ne se supprime pas. Non vu à l'écran connecté. Limite : le « % précédent » affiché ne se met pas à jour si une autre situation est validée pendant la saisie (le serveur refuse ou recalcule à l'enregistrement)
108. [~] Onglet « Devis » : N°, type (avenant n°X ou type brut), statut, total HT, date ; « Aucun devis lié ». - `components/app/contracts/ContractOverlay.tsx` (section « Devis liés »). Écarts : libellé du type (et non le code), statut au registre des devis ; nouveau : clic -> devis en overlay empilé

## G. Raccordements prévus par la spec 18 (nouveaux)

109. [x] Contrats : section « Suivi » listant les documents d'exécution du contrat (`GET /contracts/{id}/executions`). - `components/app/contracts/ContractOverlay.tsx` (`GET /contracts/{id}/executions`, paginé ; clic -> document en overlay empilé)
110. [x] Factures : type et numéro du document d'exécution source. - `components/app/invoices/InvoiceHeaderFields.tsx` (ligne « Document d'exécution source », bloc `DescriptionList`, absente sans source), `lib/invoices.ts` (`invoiceSourceLabel`, libellé du registre `EXEC_TYPES`, testé). Lu dans la réponse de `GET /invoices/{id}` (`execution_document_id`, `execution_document_type`, `execution_document_number`, `null` sans source ou pour une source d'une autre organisation ; spec 18, « Source d'une facture, en lecture »), sans relire le document. Sujet `docs/usine/source-facture/` (`300a8de` sur `beta`, non déployé). La liste n'affiche pas la source

## H. Bilan et points en suspens

110 points relevés : 70 à l'identique `[x]`, 40 avec un écart assumé `[~]` (dont les fonctions
mortes 105 à 107, routes `/situations` supprimées en 0030, remplacées par la section Suivi et la
création par `from-contract`), aucun en suspens : le point 110 (source d'une facture) est couvert
depuis le sujet « source d'une facture » (`docs/usine/source-facture/`, `300a8de` sur `beta`, non déployé).
Point 107 : la modification des % d'une situation brouillon existante est ouverte depuis le sujet
« cumul des situations » (`docs/usine/cumul-situations/`, `4fefb41` sur `beta`, non déployé).
Et une route backend cassée raccordée à l'identique : `POST /invoices/{id}/mark-paid` (point 61).

À la livraison de l'étape 4a, fiche client, création de client, fiche article et profil de
facturation restaient en ancienne version (hôte `LegacyLayer`). Ils ont été réécrits avec Clients,
Catalogue (4b) et Réglages (5) ; ils s'ouvrent aujourd'hui en `Overlay` empilé par
`components/app/documents/DocumentPanels.tsx` (`useDocumentPanels`, nommé `LegacyPanels` /
`useLegacyPanels` jusqu'à l'étape 7).
