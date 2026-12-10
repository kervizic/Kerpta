# Tableau de l'usine - Kerpta

Une seule fonctionnalité en cours à la fois.

## À faire

- Défauts backend relevés par l'analyste (inventaire 19e) : statuts expiré/en retard/partiel jamais posés, aucune route de création d'invitation, demandes de rattachement non traitables, liste des organisations visible par tout compte connecté, inscription ouverte (`GOTRUE_DISABLE_SIGNUP=false`), `total_pages` absent des listes, remise globale non déduite des totaux
- Étape 7 : retirer react-hook-form, @hookform/resolvers et zod s'ils ne sont plus utilisés après l'onboarding (relevé par l'architecte)
- Faire tourner l'intégration continue sur `beta` et régler `verification_cmd` (fiche, point 1) - demande une instruction explicite d'Emmanuel

## En cours

1. **Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine** (`docs/usine/refonte-ui-etape6/`) - spec prête (validée le 2026-12-10 par décision déléguée à l'orchestrateur : Q1 = A, Q2 = défaut), démarre après la livraison de la correction ci-dessus. Livraison sur `beta` uniquement

## En attente du propriétaire

- Relire le texte de la vitrine sur `/` après la livraison de l'étape 6 sur le serveur de test
- Confirmer les zones critiques de la fiche (`.claude/usine/fiche.md`, section 5)

## Fait

- **Correction de défaut « Marquer payée »** - commit 7bbf560, relu (accepté), déployé sur le serveur de test le 2026-12-10, test `test_marquer_payee_ne_touche_que_la_facture` passé sur le VPS (suite : 36 passés, 14 désactivés). Non vérifié : marquage de bout en bout sur une vraie facture
