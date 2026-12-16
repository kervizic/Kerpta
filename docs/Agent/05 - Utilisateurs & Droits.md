# Utilisateurs & Droits

Multi-tenant : isolation stricte par `organization_id`. Un utilisateur peut appartenir à plusieurs organisations avec des rôles différents.

---

## Architecture des niveaux

```
Niveau 1 — Plateforme
  users.is_platform_admin = true
  → accès back-office admin.kerpta.fr uniquement

Niveau 2 — Organisation
  role + custom_permissions dans organization_memberships
  Rôles : owner / accountant / commercial / employee / custom

Niveau 3 — Multi-société
  Un user peut être owner de plusieurs orgs
  et avoir n'importe quel rôle dans d'autres orgs
```

---

## Tokens de permission (12 au total)

| Token | Description |
|---|---|
| `quotes:read` | Voir les devis |
| `quotes:write` | Créer / modifier / supprimer / convertir devis |
| `invoices:read` | Voir les factures et avoirs |
| `invoices:write` | Créer / modifier / supprimer factures et avoirs |
| `payroll:self` | Voir **ses propres** fiches de paie, poser congés, justifier absences |
| `payroll:manage` | Éditer toutes les fiches, valider congés, gérer contrats |
| `expenses:submit` | Soumettre **ses propres** notes de frais |
| `expenses:validate` | Valider / rejeter les notes de frais des autres |
| `accounting:read` | Afficher et exporter (FEC, bilan, CA3, DSN...) |
| `accounting:write` | Saisir / modifier des écritures manuelles |
| `members:manage` | Inviter, révoquer, changer les rôles des membres |
| `org:manage` | Paramètres société, abonnement, suppression |

> **Règle de scoping :** `payroll:self` et `expenses:submit` filtrent automatiquement par `user_id` au niveau API — un employé ne voit jamais les données d'un collègue.

---

## Rôles prédéfinis

### Matrice complète

| Token | owner | accountant | commercial | employee |
|---|:---:|:---:|:---:|:---:|
| `quotes:read` | ✓ | ✓ | ✓ | ✗ |
| `quotes:write` | ✓ | ✓ | ✓ | ✗ |
| `invoices:read` | ✓ | ✓ | ✓ | ✗ |
| `invoices:write` | ✓ | ✓ | ✓ | ✗ |
| `payroll:self` | ✓ | ✓ | ✗ | ✓ |
| `payroll:manage` | ✓ | ✓ | ✗ | ✗ |
| `expenses:submit` | ✓ | ✓ | ✗ | ✓ |
| `expenses:validate` | ✓ | ✓ | ✗ | ✗ |
| `accounting:read` | ✓ | ✓ | ✗ | ✗ |
| `accounting:write` | ✓ | ✓ | ✗ | ✗ |
| `members:manage` | ✓ | **✗** | ✗ | ✗ |
| `org:manage` | ✓ | **✗** | ✗ | ✗ |
| **Total** | **12/12** | **10/12** | **4/12** | **2/12** |

### Cas d'usage par rôle

| Rôle | Profil type | Tokens |
|---|---|---|
| **owner** | Fondateur, gérant | Tout |
| **accountant** | Expert-comptable, comptable interne | Tout sauf `members:manage` et `org:manage` |
| **commercial** | Commercial, chargé d'affaires, assistant de gestion | Devis + Factures (lecture + écriture) |
| **employee** | Salarié, collaborateur, prestataire | Ses propres fiches de paie + ses propres notes de frais |
| **custom** | RH, manager, chef de projet... | Voir section ci-dessous |

---

## Rôle `custom`

Quand aucun rôle prédéfini ne correspond, l'owner peut créer un rôle sur-mesure en cochant les permissions souhaitées parmi les 12 tokens.

Exemples de rôles custom courants :

| Rôle custom | Tokens typiques |
|---|---|
| RH / Gestionnaire paie | `payroll:manage` + `payroll:self` + `expenses:validate` + `expenses:submit` |
| Manager commercial | `quotes:write` + `invoices:write` + `expenses:validate` + `payroll:self` |
| Chef de projet | `quotes:read` + `quotes:write` + `invoices:read` + `expenses:submit` |

Stockage : `organization_memberships.custom_permissions JSONB` — tableau de tokens.
Exemple : `["quotes:read", "quotes:write", "expenses:submit"]`

---

## Implémentation backend

### Constantes Python (`app/core/permissions.py`)

```python
from typing import Final

ALL_PERMISSIONS: Final = [
    "quotes:read", "quotes:write",
    "invoices:read", "invoices:write",
    "payroll:self", "payroll:manage",
    "expenses:submit", "expenses:validate",
    "accounting:read", "accounting:write",
    "members:manage", "org:manage",
]

ROLE_PERMISSIONS: Final[dict[str, list[str]]] = {
    "owner": ALL_PERMISSIONS,
    "accountant": [
        "quotes:read", "quotes:write",
        "invoices:read", "invoices:write",
        "payroll:self", "payroll:manage",
        "expenses:submit", "expenses:validate",
        "accounting:read", "accounting:write",
    ],
    "commercial": [
        "quotes:read", "quotes:write",
        "invoices:read", "invoices:write",
    ],
    "employee": [
        "payroll:self",
        "expenses:submit",
    ],
}

def get_permissions(role: str, custom_permissions: list[str] | None = None) -> list[str]:
    if role == "custom":
        return custom_permissions or []
    return ROLE_PERMISSIONS.get(role, [])

def has_permission(membership, permission: str) -> bool:
    perms = get_permissions(membership.role, membership.custom_permissions)
    return permission in perms
```

### Dépendance FastAPI (`app/api/dependencies.py`)

```python
def require_permission(permission: str):
    async def check(
        current_user = Depends(get_current_user),
        org_id: UUID = Depends(get_active_org),
        db: AsyncSession = Depends(get_db),
    ):
        membership = await db.execute(
            select(OrganizationMembership)
            .where(
                OrganizationMembership.user_id == current_user.id,
                OrganizationMembership.organization_id == org_id,
            )
        )
        m = membership.scalar_one_or_none()
        if not m or not has_permission(m, permission):
            raise HTTPException(status_code=403)
        return current_user
    return check

# Usage dans les routes :
@router.post("/invoices")
async def create_invoice(
    _: User = Depends(require_permission("invoices:write")),
    ...
):
```

### Scoping `payroll:self` et `expenses:submit`

```python
# Dans invoice_service.py, expenses_service.py, etc.
# Si l'utilisateur a payroll:self mais PAS payroll:manage :
# → filtrer WHERE user_id = current_user.id

async def list_payslips(user, membership, org_id, db):
    q = select(Payslip).where(Payslip.organization_id == org_id)
    if "payroll:manage" not in get_permissions(membership.role, membership.custom_permissions):
        q = q.where(Payslip.employee_id == user.id)  # scoped à soi
    return await db.execute(q)
```

---

## Authentification — OAuth uniquement

**Il n'y a pas de login email/mot de passe dans Kerpta.** La connexion se fait exclusivement via OAuth (Google, Microsoft, Apple). Aucun mot de passe n'est jamais créé, stocké ou transmis.

Configuration Supabase Auth (variables d'environnement) :
```bash
GOTRUE_EXTERNAL_EMAIL_ENABLED=false    # désactive email/password
GOTRUE_DISABLE_SIGNUP=false            # inscription libre autorisée — sécurité gérée par la couche Kerpta
GOTRUE_EXTERNAL_GOOGLE_ENABLED=true    # ou false selon config
GOTRUE_EXTERNAL_AZURE_ENABLED=true     # Microsoft
GOTRUE_EXTERNAL_APPLE_ENABLED=true     # Apple
```

**Raison :** OAuth transfère la gestion des mots de passe, du 2FA et de la récupération de compte à des fournisseurs spécialisés (Google, Microsoft). Cela supprime toute surface d'attaque liée aux mots de passe côté Kerpta.

> `GOTRUE_DISABLE_SIGNUP=false` : un utilisateur inconnu peut créer un compte GoTrue via OAuth. Il n'accède aux données d'aucune organisation tant qu'il n'a pas soit créé la sienne, soit vu sa demande de rattachement approuvée ; seules exceptions, celles de la règle ci-dessous. La restriction d'accès est dans la couche Kerpta, pas dans GoTrue.

**Ce qu'un compte connecté non membre peut obtenir d'une organisation** (règle valable pour tout compte, avec ou sans organisation ; seule exception, le super-admin, en fin de liste) :
- Par `GET /api/v1/organizations/search?q=` (parcours « Rejoindre une structure ») : `q` doit être un SIREN (9 chiffres) ou un SIRET (14 chiffres), blancs ignorés, sinon 422 « Saisissez un SIREN (9 chiffres) ou un SIRET (14 chiffres) ». Un SIRET est ramené à ses 9 premiers chiffres. La réponse liste les organisations dont le SIREN est **exactement** celui-là, 10 au plus, triées par nom, avec trois champs seulement : `org_id`, `org_name`, `org_siren`. Pas de recherche par nom, pas de correspondance partielle ; une organisation sans SIREN n'est jamais trouvée.
- Par `POST /api/v1/organizations` : 409 « Une organisation avec ce SIRET existe déjà sur Kerpta » si le SIRET est déjà enregistré (existence révélée sur un SIRET exact).
- Par `POST /api/v1/organizations/{org_id}/join-requests` : le nom de l'organisation, à qui connaît déjà son identifiant.
- Par une invitation (`/invite/{jeton}`) : nom de l'organisation, rôle, expiration, adresse attendue, au seul porteur du jeton.
- Rien d'autre. Toute autre route rattachée à une organisation (en-tête `X-Organization-Id`, ou identifiant dans le chemin `/api/v1/organizations/{org_id}/…`) exige l'appartenance et refuse un non-membre avant toute lecture ou écriture : 403 « Vous n'êtes pas membre de cette organisation », ou 404 « Organisation introuvable ou accès refusé » pour `GET /api/v1/organizations/{org_id}` (même réponse qu'un identifiant inconnu). Cela vaut aussi pour les routes IA (spec 17). Être super-admin ne dispense pas de l'appartenance sur ces routes.
- Exception, le super-admin (`users.is_platform_admin`), par les routes d'administration réservées à `require_platform_admin`, sans appartenance : `GET /api/admin/ai/usage` (consommation d'IA sur 30 jours, avec le nom des 5 organisations les plus consommatrices) et `GET /api/admin/ai/usage/{org_id}` (consommation d'IA de l'organisation désignée, quelle qu'elle soit). `POST /api/v1/config/enrich-orgs`, réservée elle aussi au super-admin, relance l'enrichissement de toutes les organisations sans en renvoyer les données.
- Comment on devient super-admin : seulement par l'assistant d'une installation neuve (`POST /setup/api/finalize`, jeton vérifié, un seul super-admin désigné, puis l'assistant répond 404 ; spec 07, « Premier démarrage »), ou par une écriture manuelle en base. `require_platform_admin` ne promeut personne : un compte sans `is_platform_admin` reçoit 403 « Accès réservé aux administrateurs plateforme », même quand aucun super-admin n'existe. Aucune route ne nomme ni ne révoque un super-admin. Déploiement : au 2026-12-11, ce comportement est sur la branche `setup-securite` (`67aa12b`), relu et vert, non déployé ; le serveur de test garde l'ancien assistant ouvert à tous tant que l'`api` n'est pas reconstruite (`docs/usine/TABLEAU.md`).
- Risque connu : faute de limitation de débit, un tiers peut tester un à un des SIREN publics pour savoir lesquels sont clients de Kerpta (au tableau de l'usine).

**Ce qu'un membre peut atteindre d'une autre organisation par un identifiant** (règles I1 à I3 de `docs/usine/isolation-situations/spec.md`, étendues aux factures, avoirs, profils de facturation et comptes bancaires par les règles F1 à F4 de `docs/usine/isolation-factures/spec.md`). Un membre d'une organisation A qui passe l'identifiant d'un objet d'une organisation B n'obtient rien de B et n'écrit rien chez B :
- **I1. Identifiant reçu = inexistant.** Sur les routes des documents d'exécution, des contrats, des devis, des factures et des profils de facturation, tout identifiant du chemin ou du corps qui désigne un objet d'une autre organisation reçoit exactement la réponse d'un identifiant qui n'existe nulle part : 404, `{"detail": "<message>"}`, rien d'écrit, aucun numéro consommé, refus avant tout calcul (pas de 422 de montant avant le 404). Messages : `Client introuvable` (`client_id`), `Devis introuvable` (`source_quote_id`, `bpu_quote_id`, `bpu_source_id`, `source_quote_id` d'une ligne, `quote_id` d'une facture), `Contrat introuvable` (`contract_id`), `Profil introuvable` (`billing_profile_id`), `Article introuvable` (`product_id` d'une ligne d'exécution ou de facture), `Document d'execution introuvable` (identifiant du chemin, `execution_b_id` d'un lien, `execution_document_id` d'une facture), `Compte bancaire introuvable` (`bank_account_id` d'un profil de facturation). Routes : `POST` et `PATCH /executions`, `POST` et `GET /executions/{id}/links`, `POST` et `PATCH /contracts`, `POST` et `PATCH /quotes`, `POST` et `PATCH /invoices`, `POST` et `PATCH /billing/profiles` ; les autres routes de ces domaines qui prennent un identifiant dans le chemin le lisaient déjà avec le filtre d'organisation (même 404 ou 409 qu'un inexistant). Un identifiant vide (`null` ou `""`) n'est pas contrôlé ; un identifiant mal formé (pas un UUID) garde sa réponse (erreur serveur) ; `bank_details` d'une facture est un texte saisi, pas un identifiant, et n'est pas contrôlé. Contrôle unique : `assert_owned` de `services/ownership.py`.
- **Factures et IBAN.** Une facture ne reçoit l'IBAN, le BIC et la banque que d'un compte bancaire de son organisation (profil donné, profil par défaut, ou repli du PDF sur le profil) ; un profil dont le compte enregistré est d'une autre organisation se comporte comme un profil sans compte, et `GET /billing/profiles` en rend les champs `bank_account_*` à `null`. Ordre des refus : `POST /invoices` contrôle client, devis, contrat, document d'exécution, profil, puis l'article de chaque ligne, avant tout calcul et avant le numéro PF ; `PATCH /invoices/{id}`, après le 404 de la facture et les 409 de statut et de champs figés : client, profil, articles ; `PATCH /billing/profiles/{id}`, après le 422 « Aucun champ à mettre à jour » et avant le 404 du profil. Validation et envoi d'un brouillon (`/validate`, `/send`), avoir (`/credit-note`) : client enregistré d'une autre organisation, 404 `Client introuvable` après le 409 de statut et avant le motif de TVA et tout numéro (rien d'écrit, facture d'origine non annulée) ; un brouillon sans client se valide comme avant ; un profil d'une autre organisation est ignoré (ses mentions légales ne sont pas figées). Lectures de facture : `client_name` (s'il n'est pas recopié), `quote_id`, `contract_id` et `product_id` des lignes à `null` pour un lien vers une autre organisation ; `client_id` et `billing_profile_id` rendus tels qu'enregistrés (seul l'identifiant, D4 et D13 du sujet). Un avoir ne recopie ni le contrat ni les articles d'une autre organisation. Les factures déjà validées ne sont pas modifiées, même si elles portent l'IBAN ou l'identité d'une autre organisation.
- **I2. Lien déjà enregistré vers une autre organisation = absent.** Un document qui porte en base l'identifiant d'un objet de B (écrit avant ces règles, ou à la main) se lit comme si l'objet n'existait pas, sans erreur : identifiant, nom, numéro, référence, totaux à `null` dans `GET /executions`, `GET /executions/{id}`, `/links`, `/chain` ; lien vers un document de B invisible ; un BPU de B vaut « pas de BPU », les avenants, situations et BL de B ne comptent pas ; une création dérivée ou une facturation ne recopie jamais un tel identifiant (il devient `null`), sauf le client, obligatoire : 404 `Client introuvable`, rien d'écrit. Aucune donnée n'est corrigée en base.
- **I3. Aucune écriture chez une autre organisation.** Budget et facturé d'un contrat, `situation_number`, statut `invoiced`, numéro d'avenant : calculés et écrits sur la seule organisation.
- Détail par route : spec 18 (« Isolation entre organisations ») et spec 15 (« Isolation entre organisations ») ; factures et profils : `docs/usine/isolation-factures/spec.md`. Tests : `backend/tests/test_isolation_executions.py`, `test_isolation_rules.py`, `test_isolation_invoices.py`, `test_isolation_invoice_rules.py`.
- **Pas encore couvert** (tableau de l'usine) : lignes de devis (`product_id`, `client_product_variant_id`), lectures de devis et de contrats sur des liens déjà en base, `DELETE /contracts/{id}` (un contrat d'une autre organisation avec factures répond 409, un inexistant 404), `DELETE /billing/bank-accounts/{id}` (compte d'une autre organisation utilisé par un profil : 409, inexistant : 404), `GET /clients/{id}` (comptes et sommes de documents sans filtre), `clients.billing_profile_id`, `parent_id` des pièces jointes, clients, catalogue, imports, autres réglages. Aucune `require_permission` sur `/executions` et `/contracts` : tout membre, quel que soit son rôle, crée, valide et facture.
- **RLS PostgreSQL : ne protège rien.** Activée par la migration `0001` sur 20 tables seulement (politique `org_isolation` fondée sur `auth.uid()`), aucune sur `execution_documents`, `execution_lines`, `execution_links`, `contracts`, `quote_lines`, `billing_profiles`, `bank_accounts` ; l'application ne règle jamais `request.jwt.claim.sub` ; en test, la connexion se fait avec un superutilisateur propriétaire des tables, qui contourne toute RLS (déduit du workflow, non exécuté) ; sur le serveur, relevé « RLS contournée » non revérifié. L'isolation repose entièrement sur les filtres `organization_id` du code. La rendre effective est un sujet séparé, à décider.

---

## Flux utilisateur

### Inscription en libre-service (nouvel utilisateur sans invitation)
```
/login (pas de page /signup distincte)
→ "Continuer avec {fournisseur}" (un bouton par fournisseur actif)
→ OAuth → /callback : compte créé ou retrouvé dans GoTrue, session ouverte → /app
→ Aucune organization_membership : seul l'onboarding s'affiche, quel que soit le chemin
  (exception : un super-admin garde /app/config/api-keys et /app/config/ai)

Onboarding - choix :
  [Créer mon entreprise]
    → SIREN ou SIRET, puis Nom (prérempli, modifiable), régime TVA, email, téléphone
    → Organisation créée → membership owner ajouté → organisation active → tableau de bord

  [Rejoindre une structure]
    → Saisie du SIREN (9 chiffres) ou du SIRET (14 chiffres), espaces ignorés ; « Rechercher »
      désactivé tant que la saisie n'est pas exactement l'un des deux
    → Résultats : structures Kerpta de ce SIREN exact (nom et SIREN), 10 au plus ;
      aucune : "Aucune structure trouvée pour cette recherche"
    → Sélection de l'organisation + message facultatif (500 caractères maximum)
    → organization_join_requests {status: pending} créé
    → Écran "Demande envoyée" (aucune notification ni email envoyé ; état non conservé
      au rechargement)
```

### Inscription via invitation (collaborateur invité)
```
Lien /invite/{jeton} (aucune route ni écran ne crée encore d'invitation)
→ Sans session : jeton conforme mis de côté (sessionStorage.pending_invite_token) → /login
  → OAuth → /callback → retour sur /invite/{jeton} (le jeton mis de côté est effacé après
  ouverture de la session, conservé si la connexion échoue)
→ Aperçu : organisation, rôle, expiration, adresse attendue si nominative
→ [Accepter l'invitation] → organization_membership créé avec le rôle prévu
  → l'organisation rejointe devient active → tableau de bord
→ [Plus tard] → /app, l'invitation reste valable
→ Jeton inconnu, utilisé, révoqué, expiré, autre adresse, déjà membre, ou jeton d'adresse
  non conforme : "Invitation invalide"
```

### Demande de rattachement à une organisation supplémentaire (utilisateur existant)
```
Sélecteur d'organisation → "Rejoindre une structure" (/app/onboarding?action=join)
→ Recherche par SIREN ou SIRET exact (même écran et même règle que ci-dessus)
→ Sélection + message facultatif
→ organization_join_requests {status: pending} créé
→ L'utilisateur continue à travailler dans ses organisations existantes
```
Le menu « Mes organisations » du compte n'existe pas.

Cas d'usage : un owner peut être aussi salarié d'une autre entreprise. Un comptable peut gérer plusieurs clients/structures.

### Traitement d'une demande de rattachement (owner / membre avec `members:manage`)
Prévu, non construit côté interface (les routes `GET /organizations/{id}/join-requests` et
`POST …/review` existent, aucun écran ne les appelle, aucun email n'est envoyé) :
```
Paramètres → Membres → onglet "Demandes en attente"
→ Voir le profil du demandeur + son message
→ [Accepter] → choisir le rôle attribué → membership créé → email au demandeur
→ [Refuser] → email de refus au demandeur (nouvelle demande possible après 30j)
```

### Invitation d'un collaborateur
```
Paramètres → Membres → [+ Inviter]
→ Choisir le rôle (owner / accountant / commercial / employee / custom)
→ Si custom : cocher les permissions parmi les 12 tokens
→ Option A : email nominatif → invitation par email
→ Option B : lien générique → partager librement
→ Lien valable 7 jours
→ Destinataire clique le lien :
    Redirigé vers "Connexion avec Google / Microsoft / Apple"
    OAuth callback → compte créé ou récupéré → rejoint l'organisation
```

### Sélecteur d'organisation (multi-société)
```
Sidebar (en haut) : [Logo] [Nom de l'org active ▾]
→ Clic → liste déroulante de toutes les organisations du compte
→ Clic sur une org → switch immédiat, contexte de données changé
→ [+ Rejoindre une autre structure] en bas de la liste
```

### Transfert de propriété
```
Paramètres → Membres → [···] sur un membre → "Transférer la propriété"
→ Confirmation en 2 étapes
→ L'ancien owner devient accountant
```

---

## Sécurité des invitations

- Token : `secrets.token_urlsafe(32)` Python — jamais stocké en clair
- Stocké : `SHA-256(token)` dans `invitations.token_hash`
- Usage unique : invalidé dès acceptation
- Révocable avant utilisation
- Si email ciblé : vérification que l'email correspond au compte connecté
- Format URL : `https://kerpta.fr/invite/{token_32_chars}`

---

## Super Admin plateforme

État réel : création par l'assistant d'une installation neuve ou à la main en base, jamais
automatique (voir « Ce qu'un compte connecté non membre peut obtenir »). Ce qui suit est la cible,
non construite (pas de back-office `admin.kerpta.fr`, pas de route pour nommer ou révoquer).

Accès uniquement via `admin.kerpta.fr` (domaine séparé, jamais exposé dans l'app).

**Peut faire :**
- Voir les métadonnées de toutes les organisations (pas les données comptables)
- Suspendre / réactiver un compte
- Gérer les abonnements
- Impersonner un utilisateur pour support → journalisé dans `platform_admin_log`
- Nommer / révoquer d'autres super admins

**Ne peut PAS faire** sans impersonation explicite : modifier des données comptables.
**Chaque impersonation** est journalisée : who, when, which org, reason, IP.

---

## Interface — Page Membres

```
┌────────────────────────────────────────────────────────────────┐
│  Membres de SARL Dupont             [+ Inviter]  [Demandes (2)]│
├────────────────────────────────────────────────────────────────┤
│  Jean Dupont       jean@dupont.fr   Owner        —             │
│  Marie Martin      marie@m.fr       Accountant   [···]         │
│  Sophie Bernard    sophie@m.fr      Commercial   [···]         │
│  Paul Durand       paul@m.fr        Employee     [···]         │
│  Claire RH         claire@m.fr      Custom ✦     [···]         │
├────────────────────────────────────────────────────────────────┤
│  INVITATIONS EN ATTENTE                                        │
│  thomas@ex.fr      Commercial  Expire dans 5j   [Annuler]      │
│  Lien générique    Employee    Expire dans 2j   [Annuler]      │
├────────────────────────────────────────────────────────────────┤
│  DEMANDES DE RATTACHEMENT                                      │
│  Alice Durand      alice@d.fr   "Comptable indép. — 3 clients" │
│                    [Accepter ▾]  [Refuser]                     │
│  Marc Petit        marc@p.fr    "Nouveau salarié confirmé"     │
│                    [Accepter ▾]  [Refuser]                     │
└────────────────────────────────────────────────────────────────┘
```

- ✦ `Custom` affiche un tooltip avec la liste des tokens actifs au hover
- Menu `···` : Modifier les permissions / Changer le rôle / Retirer de l'organisation
- `[Accepter ▾]` ouvre un sélecteur de rôle avant de confirmer
- Badge `[Demandes (2)]` visible uniquement pour les membres avec `members:manage`
