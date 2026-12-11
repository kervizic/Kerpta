# Inventaire des saisies utilisateur du frontend (étape 7, point 4)

Relevé de l'analyste le 2026-12-11 sur `beta` (après `e707b11`), par lecture des écrans et
recherche par motif dans `frontend/src/` (`Field label=`, `invalid=`, `disabled={!`,
`*Errors(`, `min=`, `maxLength=`, `accept=`) ; schémas du serveur lus quand c'est indiqué
(`backend/app/schemas/`, `backend/app/organizations/schemas.py`, `services/billing.py`).
Chemins relatifs à `frontend/src/`. Ce relevé sert à écrire la règle de validation de
`CLAUDE.md` et à lister ce qui n'est contrôlé nulle part ; ce n'est pas une preuve de
comportement (rien n'a été essayé).

**Mis à jour à la clôture (2026-12-11, `f7c47aa`)** : saisies Z1 à Z10 passées en code **L**
(`lib/validation.ts`, branché par T7 à T10, relu, testé et construit chez GitHub sur `c7d2e6a`,
pas essayé à l'écran) ; email de
l'onboarding sur `emailError` (plus d'`EMAIL_PATTERN` dans `onboarding.ts`) ; `zod`,
`react-hook-form` et `@hookform/resolvers` retirés de `package.json`.

## Constat d'ensemble

Le frontend n'utilise plus aucune bibliothèque de schéma (`zod`, `react-hook-form` et
`@hookform/resolvers` ne sont importés nulle part). Les saisies sont contrôlées de quatre façons :

| Code | Contrôle | Où |
|---|---|---|
| **L** | Fonction pure de `src/lib/`, testée par vitest, qui rend le message affiché sous le champ | `validation.ts` (Z1 à Z10, `emailError`), `onboarding.ts` (`sirenInputError`, `createOrgErrors` sur `emailError`), `apiKeys.ts` (`inpiErrors`, `s3Errors`), `billing.ts` (`bankAccountErrors`), `storage.ts` (`ftpErrors`), `organization.ts` (`logoFileError`), `catalog.ts` (`isDiscountValid`), `clients.ts` (`canSearch`), `imports.ts` (`canImportToCatalog`), `session.ts` (`isInviteToken`) |
| **C** | Contrôle écrit dans le composant : bouton d'envoi désactivé tant qu'un champ obligatoire est vide, sans message ni test | `QuoteOverlay` (client), `ClientCreateOverlay` et `ProductCreateOverlay` (nom), `ImportOverlay` (fichier), `ProductSubLists` (client d'une variante), `AiProviderOverlay`, `BillingProfileOverlay` (nom), `VatRoundingSections` (taux), `ColumnsSections` (clé, titre) |
| **K** | Contrainte du contrôle du kit : liste fermée (`SelectInput`, `ChoiceList`, interrupteur), sélecteur de date, `MoneyInput` (ne garde que chiffres, signe moins et séparateur décimal, sans borne), `maxLength`, `accept` d'un sélecteur de fichier | partout |
| **S** | Seulement le serveur (Pydantic ou service) ; l'erreur revient en message générique (« Vérifiez les champs puis réessayez. ») | voir tableaux |
| **T** | Texte libre sans format attendu (nom, libellé, note, référence) ; aucune validation nécessaire au-delà de la longueur | voir tableaux |
| **0** | **Contrôlé nulle part** : ni par le frontend, ni par le schéma du serveur lu | voir la liste en fin de document |

Conclusion (relevé initial) : la règle « Zod pour toute entrée utilisateur » est fausse aujourd'hui, et la règle
« toute entrée utilisateur est validée par des fonctions pures testées dans `src/lib/` » le serait
aussi (contrôles **C** dans les composants, saisies **0**). La spec retient une règle qui décrit
ce que le code fera à la fin de l'étape (voir `spec.md`, section Règle de validation).

## Ventes

### Devis (`QuoteOverlay`, `QuoteHeaderFields`, `QuoteDecisionDialog`)
| Saisie | Contrôle |
|---|---|
| Client | C (actions désactivées sans client) + S |
| Type de document | K (types de l'organisation) ; S (`devis`, `bpu`, `attachement` seulement) |
| Date d'émission | K |
| Date d'expiration | K ; L (`expiryDateError`, Z4) ; serveur : `date` sans contrôle d'ordre |
| Profil de facturation | K |
| N° de commande client (acceptation) | T |

### Lignes de document (`LineEditor`, `ProgressLineEditor` ; devis, factures, suivi, contrats)
| Saisie | Contrôle |
|---|---|
| Désignation, unité | T |
| Quantité | K (`MoneyInput`, négatif et zéro acceptés) ; S (`gt=0`, message générique) |
| Prix unitaire | K ; négatif accepté partout (légitime : ligne de déduction) |
| TVA | K (taux de l'organisation) ; S (`0 <= taux <= 20`) |
| Remise % | K ; L (`discountPercentError` par `documentErrors`, Z1 : devis, factures, suivi hors situations, message sous la remise de la ligne) ; serveur : `discount_percent` sans borne |
| Pourcentage d'avancement (situation) | borné 0 à 100 par `lib/executions.ts` (non testé à ce titre) |

### Options et récapitulatif (`DocumentOptionsFields`)
| Saisie | Contrôle |
|---|---|
| Remise globale : type | K ; S (`percent`, `fixed`, `none`) |
| Remise globale : valeur | K ; L (`globalDiscountError`, Z2) ; serveur : `discount_value` sans borne |
| Pied de page | T |

### Factures (`InvoiceHeaderFields`)
| Saisie | Contrôle |
|---|---|
| Date d'émission | K |
| Date d'échéance | K ; L (`dueDateError`, Z5) |
| Mode de règlement | K |
| Référence client, N° de commande | T |

### Suivi (`ExecutionHeaderFields`) et Contrats (`ContractOverlay`)
| Saisie | Contrôle |
|---|---|
| Type de document | K |
| Référence client, période | T |
| Période d'une nouvelle situation (contrat) | T |

### Clients (`ClientCreateOverlay`, `ClientIdentificationFields`, `CreateAddressFields`, `ClientOverlay`, `ClientContactsSection`)
| Saisie | Contrôle |
|---|---|
| Type, pays | K |
| Recherche SIREN / SIRET / TVA | L (`canSearch`) + `maxLength` |
| Dénomination / nom | C (création) ; fiche : nom vidé non envoyé ; S |
| SIREN | S (9 caractères) |
| Email du client (création et fiche) | L (`emailError`, Z8) ; serveur : longueur seule |
| Téléphone, poste, notes, adresse, TVA intracommunautaire | T |
| Email d'un contact | **0** (même constat) |
| Profil de facturation | K |

### Catalogue (`ProductCreateOverlay`, `ProductOverlay`, `ProductSubLists`)
| Saisie | Contrôle |
|---|---|
| Désignation | C (création) ; S |
| Référence, unité, compte comptable, description | T / K |
| Prix HT, TTC, prix d'achat | K ; S (schéma `catalog.py`, bornes non relues une par une) |
| TVA | K |
| Variante : client | C ; mode de prix K ; prix K |
| Achat lié : prix, coefficient | K |
| Palier : quantité minimum, remise | L (`isDiscountValid` : quantité > 0, 0 < remise <= 100) |

### Import IA (`ImportOverlay`, `ImportDetailOverlay`, `LineMapper`, `CatalogImportSection`)
| Saisie | Contrôle |
|---|---|
| Fichier | C (bouton désactivé sans fichier) ; type et taille contrôlés par le serveur (non relu) |
| Type de document, client associé, action, article existant | K ; L (`canImportToCatalog`) |
| Numéro, référence, N° de commande | T |
| Dates d'émission et d'échéance | K ; L pour l'ordre des dates (`dueDateError`, Z5 : enregistrement et validation désactivés) |
| Lignes : description, quantité, PU, TVA | T / K (mêmes constats que les lignes de document) ; aucune saisie de remise de ligne |

## Réglages

| Écran | Saisie | Contrôle |
|---|---|---|
| Ma structure | Dénomination, forme juridique, ville du RCS, objet social, adresse | T / K |
| Ma structure | SIREN, SIRET, APE | `maxLength` ; S (SIREN 9 caractères) ; chiffres non contrôlés |
| Ma structure | Capital social | L (`capitalError` par `useCheckedCommit`, Z10 : valeur refusée ni enregistrée ni envoyée) ; serveur non borné |
| Ma structure | Email de contact | L (`emailError`, Z6) ; serveur : `str` libre ; imprimé en pied des PDF |
| Ma structure | Téléphone | T |
| Ma structure | Site web | L (`websiteError`, Z7) ; serveur : `str` libre ; imprimé en pied des PDF |
| Ma structure | Régimes fiscaux | K |
| Ma structure | Logo | L (`logoFileError`) + `accept` |
| Ma structure, associés | Nom, prénom, dénomination, qualité, adresse | T |
| Ma structure, associés | SIREN | `maxLength=9` ; S (9 caractères) |
| Ma structure, associés | Nombre de parts | **0** (négatif accepté) |
| Ma structure, associés | Détention (%) | `min`/`max` HTML sans effet ; **0** (hors 0 à 100 accepté) |
| Ma structure, associés | Dates d'entrée et de sortie | K ; **0** pour l'ordre des dates |
| Documents | Types de devis : clé, titre | C ; la clé est normalisée par le serveur, mais une clé autre que `devis`, `bpu`, `attachement` ne pourra jamais servir (schéma des devis) : défaut backend signalé |
| Documents | Tailles, graisses, bordures | K |
| Documents | Libellés des PDF | `maxLength=30` |
| Documents | Couleurs | `ColorInput` (format hexadécimal du contrôle) |
| Documents | Espacements | `min=0`, `max=300` HTML (non relu à l'enregistrement) |
| Vente | Compte bancaire : libellé, IBAN | L (`bankAccountErrors` : présents) ; S (IBAN 15 à 34 caractères) |
| Vente | BIC | S (11 caractères au plus) |
| Vente | Profil : nom | C |
| Vente | Profil : délai, type, jour du mois | K ; S (jour 1 à 31) |
| Vente | Profil : pénalités, escompte | K ; L (`nonNegativeRateError`, Z9 : bouton désactivé) ; imprimés dans les mentions légales. En « mentions manuelles » les taux sont masqués mais envoyés : un taux négatif ancien bloque l'enregistrement sans message visible |
| Vente | Profil : mentions, note de règlement | T |
| Vente | Listes (unités, modes de règlement) | T |
| Vente | Taux de TVA | L (`vatRateError`, Z3 : nombre 0 à 20, 2 décimales au plus, sans doublon) ; serveur (`update_vat_rates`) sans contrôle |
| Vente | Arrondis | K |
| Stockage | FTP : hôte, port, identifiant, mot de passe | L (`ftpErrors` : présents) ; port non borné |
| Modules | Interrupteurs | K |
| Clés API | INPI, S3 | L (`inpiErrors`, `s3Errors` : présents) |
| Clés API | OAuth : Client ID, secret | T |
| IA | Fournisseur : nom | C |
| IA | Adresse du fournisseur, adresses LiteLLM et PaddleX | T (URL non contrôlée ; réservé au super-admin) |
| IA | Rôles, prompt | K / T |

## Entrée

| Écran | Saisie | Contrôle |
|---|---|---|
| Connexion, retour de connexion | aucune saisie | - |
| Invitation | jeton de l'adresse | L (`isInviteToken`) |
| Onboarding, créer | SIREN ou SIRET | L (`sirenInputError`) |
| Onboarding, créer | Nom, email | L (`createOrgErrors`, `emailError`) |
| Onboarding, créer | Régime de TVA | K |
| Onboarding, créer | Téléphone | T |
| Onboarding, rejoindre | Recherche | C (2 caractères, constante `ORG_SEARCH_MIN` de `lib/onboarding.ts`) |
| Onboarding, rejoindre | Message | `maxLength=500` ; S |

Tableau de bord, vitrine, aperçus : aucune saisie. Filtres de liste (`DataList`) : texte libre
envoyé en paramètre de recherche, T.

## Saisies contrôlées nulle part au relevé (code 0)

Z1 à Z10 sont désormais en code L (fonctions de `lib/validation.ts`, tests écrits dans
`validation.test.ts`, passés chez GitHub sur `c7d2e6a`, exécution 48749575077). Restent en code 0 : Z11,
Z12, Z13.

| # | Saisie | Effet d'une valeur fausse | Sort retenu par la spec |
|---|---|---|---|
| Z1 | Remise % d'une ligne (devis, factures, suivi ; l'import n'a pas de saisie de remise de ligne) | HT de ligne négatif ou gonflé sur un document légal | **Corrigée** (0 à 100) |
| Z2 | Remise globale (pourcentage, montant) | Récapitulatif faux | **Corrigée** (pourcentage 0 à 100, montant >= 0) |
| Z3 | Taux de TVA de l'organisation | Taux proposé puis refusé à l'enregistrement de chaque ligne | **Corrigé** (nombre, 0 à 20) |
| Z4 | Date d'expiration d'un devis avant sa date d'émission | Imprimée sur le devis | **Corrigée** |
| Z5 | Date d'échéance d'une facture (et d'un import) avant sa date d'émission | Imprimée sur la facture | **Corrigée** |
| Z6 | Email de l'organisation | Imprimé en pied des PDF | **Corrigé** |
| Z7 | Site web de l'organisation | Imprimé en pied des PDF | **Corrigé** |
| Z8 | Email d'un client (création et fiche) | Repris comme email de l'acheteur dans le PDF et le Factur-X (`services/pdf.py`) | **Corrigé** |
| Z9 | Taux de pénalités et d'escompte d'un profil | Imprimés dans les mentions légales | **Corrigés** (>= 0) |
| Z10 | Capital social | Imprimé dans les mentions légales | **Corrigé** (>= 0) |
| Z11 | Email d'un contact client | Contact inutilisable | Signalé, renvoyé : n'apparaît sur aucun document généré (lecture de `services/pdf.py`) |
| Z12 | Associés : nombre de parts, détention %, ordre des dates | PV d'assemblée faux | Signalé, renvoyé : module PV non livré (spec 16), aucune génération de PV dans l'interface |
| Z13 | Clé d'un type de devis autre que `devis`, `bpu`, `attachement` | Type inutilisable (422 à l'enregistrement d'un devis) | Signalé : défaut backend (schéma des devis), au tableau |
