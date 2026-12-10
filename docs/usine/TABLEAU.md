# Tableau de l'usine - Kerpta

Une seule fonctionnalité en cours à la fois.

## À faire

- Défauts backend relevés par l'analyste (inventaire 19e) : statuts expiré/en retard/partiel jamais posés, aucune route de création d'invitation, demandes de rattachement non traitables, liste des organisations visible par tout compte connecté, inscription ouverte (`GOTRUE_DISABLE_SIGNUP=false`), `total_pages` absent des listes, remise globale non déduite des totaux
- Faire tourner l'intégration continue sur `beta` et régler `verification_cmd` (fiche, point 1) - demande une instruction explicite d'Emmanuel

## En cours

1. **Correction de défaut : « Marquer payée »** (voie courte, à faire en premier) - `POST /invoices/{id}/mark-paid` lit la colonne supprimée `invoices.situation_id` et échoue. Comportement attendu : `docs/Agent/01 - Vision & Modules.md`, section Factures. Zone critique (`services/invoices.py`) : test obligatoire. Livraison sur `beta` uniquement
2. **Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine** (`docs/usine/refonte-ui-etape6/`) - spec prête (validée le 2026-12-10 par décision déléguée à l'orchestrateur : Q1 = A, Q2 = défaut), démarre après la livraison de la correction ci-dessus. Livraison sur `beta` uniquement

## En attente du propriétaire

- Relire le texte de la vitrine sur `/` après la livraison de l'étape 6 sur le serveur de test
- Confirmer les zones critiques de la fiche (`.claude/usine/fiche.md`, section 5)

## Fait

