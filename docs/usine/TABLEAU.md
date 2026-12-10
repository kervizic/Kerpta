# Tableau de l'usine - Kerpta

Une seule fonctionnalité en cours à la fois.

## À faire

- Défauts backend relevés par l'analyste (inventaire 19e) : statuts expiré/en retard/partiel jamais posés, aucune route de création d'invitation, demandes de rattachement non traitables, liste des organisations visible par tout compte connecté, inscription ouverte (`GOTRUE_DISABLE_SIGNUP=false`), `total_pages` absent des listes, remise globale non déduite des totaux
- Faire tourner l'intégration continue sur `beta` et régler `verification_cmd` (fiche, point 1) - demande une instruction explicite d'Emmanuel

## En cours

- **Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine** (`docs/usine/refonte-ui-etape6/`) - spec écrite, en attente de validation

## En attente du propriétaire

- Valider la spec `docs/usine/refonte-ui-etape6/spec.md` (inventaire : `docs/Agent/19e - Inventaire fonctionnel Entree et vitrine.md`) et répondre à Q1 (contenu du tableau de bord) et Q2 (source du texte de la vitrine)
- Petite correction backend « Marquer payée » (cassé, relevé par l'analyste) - à lancer si Q1 = A
- Confirmer les zones critiques de la fiche (`.claude/usine/fiche.md`, section 5)

## Fait

