# Tableau de l'usine - Kerpta

Une seule fonctionnalité en cours à la fois.

## À faire

- **`users.last_login_at` pas mis à jour à chaque connexion** (constaté en base le 2026-12-10 ; Emmanuel demande la correction). Seul l'upsert de `core/security.py` `get_current_user_info` l'écrit, et il ne sert qu'à la création d'organisation, à l'acceptation d'invitation et à la demande de rattachement. Zone critique « isolation et droits » : test obligatoire
- **Sauvegarde automatique vers S3** - plus tard, **sur accord d'Emmanuel** (demande du 2026-12-11, spec seulement, aucun code). Besoin, périmètre et critères proposés : `docs/Agent/07 - Infrastructure & DevOps.md`, section « Sauvegarde automatique vers S3 ». À sauvegarder : base `kerpta` (application et comptes GoTrue, schéma `auth`, vérifié dans le compose), base `litellm`, rôles PostgreSQL ; `.env` à trancher. Les fichiers (PDF, pièces jointes, imports) sont sur le S3 de plateforme, pas sur le VPS. Questions ouvertes pour Emmanuel : quel S3 (plateforme ou espace séparé, par exemple OVH Object Storage) ; conservation (proposition 7 jours, 4 semaines, 12 mois) ; où garder la clé de chiffrement ; le `.env` en fait-il partie ; protection propre des fichiers du S3 de plateforme. Aujourd'hui : aucune sauvegarde automatique, Celery Beat ne tourne pas, moyen de planification à choisir par l'architecte
- Rendre bloquants sur `beta` ruff, mypy `--strict` et la couverture à 80 % (écartés du vert par la décision D1 de `docs/usine/integration-continue/spec.md`) ; `ci.yml` et `verification.yml` convergeront alors (versions de Python, Node, PostgreSQL)
- Relevés de l'intégration continue (2026-12-11, hors périmètre) :
  - Activer les 14 tests désactivés de `backend/tests/test_executions.py` (classe `TestWorkflowsIntegration`, « Necessite une session BDD async ») sur la base PostgreSQL jetable du job `backend` : fixture de session et schéma (migrations Alembic sur base neuve) à écrire. Aujourd'hui aucun test actif ne se connecte à cette base (fiche, chantier 5)
  - Ajouter au job `backend` une vérification qui importe toute l'application (`python -c "import app.main"`), pour attraper les imports cassés des 16 services sans test ; demande les bibliothèques système de WeasyPrint (pango, cairo). Proposé par l'architecte
  - Actions GitHub sur Node 20, dépréciées : `actions/checkout@v4`, `actions/setup-node@v4`, `actions/setup-python@v5`, dans `verification.yml` et `ci.yml` (modifier les workflows demande une instruction explicite d'Emmanuel)
  - `verification.yml` : `--health-cmd pg_isready` sans `-U` produit du bruit « role root » dans le journal du service PostgreSQL (sans effet sur le résultat)
  - `scripts/ci_status.py` : ne compare pas `total_count` au nombre de contrôles lus (au-delà de 100 contrôles sur un SHA, les suivants seraient ignorés) ; lèverait `KeyError` (trace Python, code non nul, donc refus) sur un contrôle sans champ `name`
  - `.claude/usine/config.json` : `motifs_tests` ne couvre pas `scripts/test_*.py` (modification de la configuration : accord d'Emmanuel requis)
  - Build frontend : avertissement Vite, un morceau de plus de 500 kB après minification
  - pytest : avertissement de `pytest-asyncio`, `asyncio_default_fixture_loop_scope` non réglé
  - ESLint 9 : version qui n'est plus maintenue (en plus de `npm run lint` inutilisable, ci-dessous)
  - 117 fichiers backend portent un tiret cadratin dans leur en-tête de licence (règle du projet : jamais de tiret cadratin)
- Décisions d'Emmanuel du 2026-12-11, à réaliser (chacune passe d'abord par l'analyste, elles changent un comportement) :
  - Remise globale : déduite des totaux enregistrés, du PDF et du Factur-X (zones critiques montants et facture électronique)
  - Import IA : bloquer « Valider et créer » tant qu'aucune ligne n'est mappée
  - Stockage : masquer Google Drive, OneDrive et Dropbox tant qu'ils ne fonctionnent pas
  - Garder le parcours « Rejoindre une structure » (les demandes de rattachement restent donc à rendre traitables, pas à retirer)
- Défauts backend (aucun corrigé par la refonte UI) :
  - Relevés de l'inventaire 19e : statuts expiré/en retard/partiel jamais posés, aucune route de création d'invitation, demandes de rattachement non traitables, liste des organisations visible par tout compte connecté, `total_pages` absent des listes, remise globale non déduite des totaux (décision du 2026-12-11 ci-dessus). L'inscription ouverte (`GOTRUE_DISABLE_SIGNUP=false`) n'est pas un défaut : c'est un choix d'Emmanuel (2026-12-11)
  - Situations : `total_vat` enregistré à 0 (`executions.py`, `_calc_document_totals`), TTC = HT dans la liste du Suivi et les exports, alors que la facture issue applique la TVA
  - Situations : un `PATCH` des lignes perdrait « % précédent » et « déjà facturé » (`ExecutionLineIn`) ; les lignes d'une situation existante sont en lecture seule côté front
  - Import IA : valider en « commande » appelle `import_as_order`, qui écrit dans la table `orders` supprimée en 0030 ; même constat pour les factures récurrentes (à revérifier)
  - Import IA : sans ligne mappée, le document est créé sans lignes (`corrected_json` seul) ; averti à l'écran (décision du 2026-12-11 : bloquer, voir ci-dessus)
  - Factures : `InvoiceOut` n'expose pas `execution_document_id` (point 110 de `19b`)
  - Stockage : `POST /storage/connect` ne renvoie jamais `auth_url` (Google Drive, OneDrive, Dropbox) et enregistre une connexion vide ; `use_sftp` ignoré (décision du 2026-12-11 : masquer ces trois fournisseurs, voir ci-dessus)
  - Clés API : `PUT /config/external-keys` remplace toute la configuration S3, un secret vide l'efface
  - IA : `PUT /ai/providers/{id}` écrit `api_key` même vide (contourné côté front)
  - Devis (Z13) : le schéma limite `document_type` à `devis`, `bpu`, `attachement`, alors que les Réglages permettent de créer d'autres types (422 à l'enregistrement ; lu dans le code, non essayé)
  - Devis : « Dupliquer » un devis `attachement` (`POST /quotes/{id}/duplicate`) recrée un devis `attachement`, alors que le front ne le propose plus à la saisie
  - Validation serveur absente : format des emails (clients, contacts, organisation) et de l'adresse web, bornes de `discount_percent` et `discount_value`, taux de TVA de l'organisation (`update_vat_rates`), ordre des dates (le front contrôle Z1 à Z10 depuis l'étape 7)
  - Relevés du `CHECKPOINT.md` du 2026-12-09, à revérifier avant d'agir : pas de Celery Beat ; stockage S3 de plateforme unique, identifiants en clair ; RLS contournée (connexion superutilisateur) ; tables `mail_*` sans migration
- Saisies renvoyées par l'étape 7 : Z11 email d'un contact client (n'apparaît sur aucun document généré) ; Z12 associés, parts, détention, ordre des dates (aucun PV généré depuis l'interface) ; texte de `ShareholdersSection` qui annonce des PV d'assemblée générale qu'aucun écran ne génère
- Relevés des revues de l'étape 7 (frontend, voie courte, après la vérification à l'écran) :
  - Message inexact « ne peut pas être négatif » pour une saisie non numérique (montant de remise globale, pénalités, escompte, capital, y compris « 1e5 »)
  - Import : fermer la fenêtre avec une échéance en erreur perd les modifications faites depuis l'erreur
  - Colonne Remise de `LineEditor` (`w-20`) étroite pour le message d'erreur
  - Devis : si la colonne Remise est masquée par le type de devis après une saisie fautive, le devis reste bloqué sans message visible
  - Profil de facturation en « mentions manuelles » : taux masqués mais envoyés, un taux négatif ancien bloque l'enregistrement sans message visible
  - `ContractOverlay` / `contractQuoteColumns` : afficheraient la clé brute `attachement` avec la liste de repli du front
  - `LineMapper` (recherche d'un devis dans l'import) : séparateur « · » final quand `issue_date` manque
  - `buildQuotePayload` lit la remise globale par `parseFloat` (sans effet tant que `MoneyInput` normalise la virgule)
  - Variables `--fs-*-compact` / `--lh-*-compact` du bloc @fluid d'`index.css` devenues inutiles
  - `npm run lint` inutilisable (ESLint 9 sans `eslint.config.*`) : `eslint` et `@typescript-eslint/*` ne servent à rien aujourd'hui
  - Noms accessibles anglais portés par `components/ui/` (rail « Resize or collapse sidebar », titre masqué « Sidebar » du tiroir mobile, infobulles « Expand » / « Collapse », « Toggle Sidebar ») : à signaler au registre @fluid
  - `CHECKPOINT.md` et la mémoire de l'orchestrateur (`MEMORY.md`) parlent encore de `formStyles.ts` comme s'il existait

## En cours

- **Recherche d'organisations réservée au strict nécessaire de « Rejoindre une structure »** (`docs/usine/recherche-organisations/`, demande du 2026-12-11, voie complète, zone critique isolation et droits) - branche `recherche-organisations`, fusion vers `beta`, pas de déploiement (pas de marqueur)

## En attente du propriétaire

- **Refonte UI étape 7 : clôture** (`docs/usine/refonte-ui-etape7/`) - commits `1375374` à `f7c47aa` sur `beta`, chacun relu et accepté ; specs clôturées le 2026-12-11. **Compilé, testé et construit chez GitHub, pas déployé** : sur `c7d2e6a`, qui contient tout le code de l'étape, exécution 48749575077 verte (`tsc --noEmit`, vitest 24 fichiers / 300 tests, `npm run build`), aucune erreur révélée ; B9, B11, D2, E3 cochés. L'exploitant refuse le déploiement faute du marqueur `AUTORISATION-HORS-PERIMETRE` dans la demande d'Emmanuel ; https://kerpta.fr sert toujours `e555cc9`. Attendu d'Emmanuel : (1) l'autorisation de déploiement (build Docker compris) du service frontend sur le serveur de test, avec le marqueur `AUTORISATION-HORS-PERIMETRE: serveur de test kerpta.fr (/opt/kerpta, service frontend)` dans sa demande ; (2) puis la vérification à l'écran T11 du plan (critères `[ ]` de la spec : titres, focus et noms accessibles de la coque, largeur après Échap, liens de la vitrine, valeur absente, saisies refusées, type attachement, clavier, contrastes, 390 px, clair et sombre, `impeccable` sur le rendu, console, réseau, captures). Si le build Docker échoue, correction en voie courte avant tout déploiement

- Relire le texte de la vitrine sur `/` (serveur de test) ; en particulier le titre « La comptabilité française, enfin open source » alors que le module comptable est « à venir »
- Backend `app/platform/` (route `/api/v1/platform/content`, `seed.py`) et table `platform_content` devenus inutilisés depuis l'étape 6 : les supprimer demande une migration, à décider
- Confirmer les zones critiques de la fiche (`.claude/usine/fiche.md`, section 5)

## Fait

- **Intégration continue sur `beta`** (`docs/usine/integration-continue/`, statut : livrée) - commits `2c3aa88` (T1 : `scripts/ci_status.py` et ses 12 tests, `verification_cmd` = `python3 scripts/ci_status.py`) et `c7d2e6a` (T2 : `.github/workflows/verification.yml`), relus (acceptés), sur `beta` ; rien sur `main`, `ci.yml` et `deploy.yml` intacts, serveur de test non touché. Preuves chez GitHub : exécution `beta` 48749575077 verte en 59 s sur `c7d2e6a` (vitest 24 fichiers / 300 tests, `tsc`, build ; pytest 36 passés, 14 désactivés, 0 échec ; `scripts/` 12 passés) ; branche jetable `ci-essai-20261211` rouge (48750270086, `f6ad8f8`) puis verte (48750543112, `409939f`), supprimée. `usine.py verif` refuse sur rouge, en cours, commit non envoyé, jeton invalide ; passe sur `c7d2e6a`. Aucune erreur révélée dans le code de l'étape 7 (T3, T4 sans objet). Specs de référence à jour (`CLAUDE.md`, `.claude/rules/testing.md` et `git.md`, 00, 03, 07, 08, 19, `docs/Humain/` 00, 03, 07, 08, fiche). **Non prouvé** : CA3.6 seulement en partie (garde simulée : refus code 2 sur le rouge, passage code 0 sur `c7d2e6a`, mais le refus rouge n'est pas isolé du motif « pas de revue ») ; CA4.1 : la base jetable existe, mais aucun test ne s'y connecte. Prouvés aussi : le journal rouge nomme les deux tests en échec (CA2.1), aucune valeur du serveur, du poste ni aucun jeton en clair dans les journaux des trois exécutions (CA5.2)

- **Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine** (`docs/usine/refonte-ui-etape6/`) - commits `ba07063` à `e555cc9`, relus (acceptés), déployés sur le serveur de test (`beta`) le 2026-12-10, rien sur `main`. Specs clôturées (spec de l'étape, 00, 01, 03, 05, 07, 08, 19, 19e, `docs/Humain/`, `CLAUDE.md`), clôture corrigée après refus du relecteur : chaque `[x]` cite sa preuve réelle. **Reste à vérifier connecté** (critères `[ ]` de la spec) : retour de connexion avec ouverture de session et reprise d'une invitation ; `/login` avec session ; parcours d'invitation réel (acceptation, réponses 403/404/409/410 ; demande un jeton créé à la main en base, aucune route ne les crée) ; `/invite/abc` avec et sans session ; garde sans organisation avec un compte neuf et super-admin sans organisation ; `/app/onboarding?action=create|join` ; création d'organisation réelle (organisation active même avec une autre) ; erreur 429 à l'envoi d'une demande ; tableau de bord sur données réelles (nombres, avoirs dans « À finaliser », liens de « À finaliser », ligne ouverte puis modifiée : section à jour à la fermeture sans recharger, « Marquer payée » qui sort la facture, devis créé puis envoyé, module Factures coupé, rôle employee, changement d'organisation) ; « Se connecter » de la vitrine avec un jeton. **Reste à vérifier sans session** (essais non faits en T14) : détecteur `impeccable` ; clavier complet (Entrée et Espace, contenu de l'onboarding et du tableau de bord, Entrée sur une ligne du tableau de bord) ; `/callback` réel (sans jeton et avec `#error`, « Réessayer », clé `pending_invite_token` conservée) et `curl` 200 sur `/callback` ; « Réessayer » de la connexion qui relance l'appel ; « Plus tard » ; onboarding : SIREN à 8 chiffres, Nom vidé, Email « abc », Rejoindre (bouton à un caractère, 501e caractère, aucune mention de notification) ; « Se connecter » de la vitrine sans session ; bouton « Copier » (clic et copie, tous les boutons) ; liens internes neutralisés dans les 4 autres aperçus ; stockage local et de session des aperçus après chaque action
- **Correction de défaut « Marquer payée »** - commit 7bbf560, relu (accepté), déployé sur le serveur de test le 2026-12-10, test `test_marquer_payee_ne_touche_que_la_facture` passé sur le VPS (suite : 36 passés, 14 désactivés). Non vérifié : marquage de bout en bout sur une vraie facture
