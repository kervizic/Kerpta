# Roadmap

Règle : une feature n'entre dans un sprint que si elle peut être utilisée de A à Z sans dépendre d'un module manquant.

État vérifié dans le code au 2026-12-10 (branche `beta`, Alembic `0030`). Une case cochée = présent
dans le code et branché (route + écran) ; « partiel » = une partie seulement. L'application est en
beta privée, pas en service.

Décisions qui priment sur les anciennes versions de ce document :
- Authentification **OAuth uniquement** (Google, Microsoft, Apple) via Supabase Auth auto-hébergé :
  pas d'inscription ni de mot de passe par email.
- OCR et extraction IA : **PaddleOCR-VL** (PaddleX Serving distant) et modèle vision (rôle VL) via
  **LiteLLM**. Pas de Mindee (paquet `mindee` et `MINDEE_API_KEY` présents mais jamais utilisés).
- Pas de Resend : aucun envoi d'email n'est codé (paquet `resend` et `RESEND_API_KEY` inutilisés).
- PDF : **WeasyPrint** + Jinja2 (pas Playwright), Factur-X EN 16931 par la lib `factur-x`.
- Signature électronique : DocuSeal (pas YouSign).

---

## Refonte UI (spec 19) : terminée sur le serveur de test

Le frontend est réécrit à neuf (`docs/Agent/19 - Refonte UI.md`). Toutes les étapes sont
livrées sur `beta` et déployées sur le serveur de test ; les parcours connectés restent à
essayer.

- [x] Étape 0 : assainir (code mort, dépôt, état du VPS)
- [x] Étape 1 : stack (Tailwind v4, shadcn Radix, motion, Inter, tokens)
- [x] Étape 2 : kit de blocs, `lib/status.ts`, `lib/money.ts` et tests, page `/kit`
- [x] Étape 3 : coque + écran Devis (validée d'avance le 2026-12-10)
- [x] Étape 4 : 4a Factures, Suivi, Contrats (formule de TVA unique, `muted-foreground`
      `#6b6b6b`, raccordements Suivi / Contrats / Factures) ; 4b Clients, Catalogue, Import IA
- [x] Étape 5 : réglages (Ma structure, Documents, Vente, Stockage, Modules, Clés API, IA)
- [x] Étape 6 : entrée et vitrine (connexion, invitation, onboarding, tableau de bord sans montant
      agrégé, vitrine en texte écrit dans le front), livrée sur `beta` le 2026-12-10 ; parcours
      connectés à vérifier
- [x] Étape 7 : clôture, livrée et déployée sur le serveur de test le 2026-12-11 (commits
      `1375374` à `f7c47aa`, corrections `c8cc99d` à `2f549d9` : ancien code et 9 dépendances
      supprimés, cohérence des titres, largeurs, focus et noms accessibles, un seul anneau de
      focus, valeur absente, règles de saisie `lib/validation.ts`, « Attachement » retiré de la
      saisie des devis) ; vérifiée à l'écran sans session, parcours connectés à vérifier
- [ ] À décider : retrait du type `attachement` de la configuration des organisations, du schéma
      backend et des données (le front ne le propose plus à la saisie)

---

## Phase 1 : MVP
*Objectif : un freelance peut remplacer son générateur de factures Word/Excel.*

### Fondations
- [x] Auth OAuth (Google, Microsoft, Apple) via Supabase Auth, assistant de premier démarrage `/setup`
- [x] Multi-organisation : création, invitations, demandes d'adhésion, rôles, modules activables
- [x] Onboarding organisation (recherche SIREN / SIRET par recherche-entreprises.api.gouv.fr et RNE INPI, logo)
- [x] CRUD clients (recherche SIREN, VIES pour l'UE, contacts)
- [x] Catalogue produits / services (variantes client, coefficients, liens achats, remises quantitatives)
- [x] API REST + migrations Alembic (30 migrations)
- [ ] Synchronisation SIRENE planifiée (tables `companies` / `establishments` présentes, aucune tâche planifiée)

### Facturation cœur
- [x] Création de factures
- [x] Numérotation : `PF-YYYY-NNNN` (proforma), `FA-YYYY-NNNN` (validation), `AV-YYYY-NNNN` (avoir)
- [x] Génération PDF (WeasyPrint) avec **Factur-X EN 16931** embarqué
- [ ] Envoi email avec Factur-X en pièce jointe (`/send` ne fait que passer le statut à « envoyé »)
- [ ] Enregistrement des paiements : partiel. « Marquer payée » (`/mark-paid`, depuis `sent`,
      `partial` ou `overdue`) fonctionne ; pas de paiement partiel ni de rapprochement
- [x] Statuts « Expiré » (devis), « En retard » et « Partiel » (factures) : calculés à la lecture par
      le serveur à la date du jour à Paris, sans tâche planifiée ni écriture en base (spec 01) ;
      « Partiel » reste sans effet tant qu'aucun paiement partiel ne peut être saisi
- [x] Liste factures avec filtres et recherche, archivage et PDF groupés
- [x] Colonnes PDP en base (nullables)

### Devis, engagement et exécution
- [x] Devis (`DV-YYYY-NNNN`), intitulé configurable (Devis / Attachement / BPU), envoi, acceptation, refus, duplication
- [x] Conversion devis -> facture, devis -> contrat
- [x] Avoirs (`AV-YYYY-NNNN`, liés à la facture d'origine)
- [x] Contrats (`CT-YYYY-NNNN`), budget, devis liés
- [x] Documents d'exécution unifiés (BC / BL / AT / SA), liens, chaîne documentaire, facturation depuis exécution
- [x] Import IA de documents (OCR, mapping des lignes vers devis / catalogue) : partiel. LiteLLM
      n'est pas démarré sur le VPS ; la validation d'un import en « commande » écrit encore dans la
      table `orders` supprimée
- [x] Pièces jointes de documents (stockage S3 de plateforme)
- [x] Tableau de bord minimal : factures à encaisser, devis en attente, documents à finaliser
      (étape 6 de la refonte, sans montant agrégé)
- [ ] Tableau de bord : 4 KPIs + graphique CA 12 mois (demande une route d'indicateurs côté backend)
- [ ] Alertes : impayés, devis expirant < 3 j
- [ ] Export liste factures CSV
- [ ] Factures récurrentes : tâche écrite mais elle lit les tables `orders` / `order_invoices`
      supprimées et aucun Beat ne la lance

**Livrable MVP :** production. Cible bêta : 50 utilisateurs.

---

## Ce qui reste : modules métier

Les modèles existent pour la plupart, mais aucune route ni écran (le menu affiche « module en
cours de développement ») :

- [ ] **Achats** : fournisseurs, devis, commandes et factures fournisseur (modèles `suppliers`,
      `supplier_quotes`, `supplier_orders`, `supplier_invoices` et lignes)
- [ ] **Notes de frais** : saisie, justificatif + OCR (PaddleOCR-VL / modèle VL), catégorisation PCG,
      validation, remboursements (modèle `expenses`)
- [ ] **RH / paie** : fiches employés, conventions collectives, moteur de cotisations, bulletins
      PDF, DSN v3, absences et congés, heures supplémentaires, archivage légal (modèles `employees`, `payslips`)
- [ ] **Comptabilité** : journal automatique (factures + dépenses), grand livre, balance, export
      FEC, déclaration TVA CA3 / CA12 (modèles `journal_entries`, `journal_entry_lines`, `tax_declarations`)
- [ ] **Rapprochement bancaire** : import CSV puis agrégateur (Powens / Bridge), voir spec 10
- [ ] **Signature électronique** : DocuSeal (colonnes de signature sur `quotes` seulement), voir spec 11
- [ ] **Messagerie entrante** : modèles `mail_*` et `services/mail_service.py` présents, non branchés
- [ ] **Stockage par organisation** : seuls les identifiants sont enregistrés ; l'envoi passe par
      le S3 de plateforme, adaptateurs FTP / SFTP / Drive / OneDrive / Dropbox à écrire

---

## Bilan & Déclarations fiscales

- [ ] Bilan simplifié automatique (2033-A)
- [ ] Compte de résultat automatique
- [ ] Processus guidé de clôture d'exercice
- [ ] Liasse fiscale 2033 (BIC simplifié)
- [ ] Liasse fiscale 2035 (BNC)
- [ ] Export PDF bilan + compte de résultat
- [ ] Mode accès comptable (rôle `accountant` read-only)

---

## Polish & Croissance

- [ ] Application mobile (React Native)
- [ ] Intégrations bancaires (Powens / Bridge, import transactions auto)
- [ ] Multi-devises (USD, GBP, CHF)
- [ ] API publique pour intégrations tierces
- [ ] **Connexion PDP agréée DGFIP** (réception obligatoire depuis sept. 2026)
- [ ] **Gestion statuts PDP** (reçue / acceptée / refusée)
- [ ] **E-reporting** B2C et international vers DGFIP
- [ ] Chorus Pro UBL (marchés publics)
- [x] IA : configuration super-admin (providers, modèles, rôles VL / Instruct / Thinking, suivi d'usage via LiteLLM)
- [ ] IA : catégorisation auto des dépenses, détection d'anomalies (route `/ai/categorize` présente, pas d'écran)

---

## Exploitation (avant mise en service)

- [ ] Service Celery Beat dans le compose
- [ ] Sauvegarde automatique de PostgreSQL (aucune en place) et test de restauration
- [ ] Configuration de production de l'api (sans `--reload`, sans montage du code, `KERPTA_DEV_RESET_CONTENT` à false)
- [ ] Workflows GitHub Actions réparés (`workflow_call`, `docker-compose.prod.yml` absent, utilisateur SSH)
- [ ] Chiffrement des identifiants de stockage (`STORAGE_ENCRYPTION_KEY` inutilisée)
- [ ] Couverture de tests backend >= 80 % sur `services/` (2 fichiers de tests aujourd'hui)

---

## Métriques cibles

| Phase | Utilisateurs | MRR cible |
|---|---|---|
| MVP | 100 bêta gratuits | 0 |
| Notes de frais + compta | 300 utilisateurs, 10% payants | 500 € |
| Paie | 1 000 utilisateurs, 20% payants | 3 000 € |
| Bilan | 2 500 utilisateurs, 25% payants | 10 000 € |
| Phase 5+ | 10 000 utilisateurs | 50 000 € |

---

## Points d'attention

**Facturation électronique :** Factur-X EN 16931 est en place sur les factures générées. La
réception par PDP est obligatoire depuis septembre 2026 et l'émission le sera pour les TPE en
septembre 2027 : la connexion PDP n'est pas commencée.

**Sécurité données :** hébergement France OVH (RGPD), TLS. Restent à faire : sauvegardes
quotidiennes, chiffrement des identifiants de stockage, journal d'audit, RLS effective (l'API se
connecte en superutilisateur). Détail : spec 07.
