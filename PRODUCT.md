# Product
<!-- impeccable:product-schema 1 -->

> Rédigé le 2026-12-09 sans entretien, à partir du brief d'Emmanuel (« je te laisse avancer »),
> de `docs/Agent/19 - Refonte UI.md` et de `docs/Agent/01 - Vision & Modules.md`.
> Les points marqués *(inféré)* sont à confirmer par Emmanuel.

## Platform
web

## Users
Dirigeants de TPE, indépendants, artisans et auto-entrepreneurs français (1 à 10 salariés),
souvent sans formation comptable. Ils font eux-mêmes leurs devis, factures et le suivi des
chantiers ou commandes, au bureau comme sur mobile entre deux interventions *(inféré pour le mobile)*.
Rôles secondaires : comptable de l'entreprise, commercial (voit « ses » documents).

## Product Purpose
Kerpta est un SaaS de facturation et de comptabilité français : devis, suivi d'exécution
(commandes, bons de livraison, attachements, situations), contrats, factures et avoirs
Factur-X, achats, notes de frais, paie, comptabilité (journal, TVA, FEC). Réussir, c'est
qu'un artisan émette un devis puis une facture conforme sans aide ni ressaisie.

## Positioning
Interface « aussi simple que Google Search ou un iPhone » (une action, un écran, rien de
superflu) au-dessus de normes comptables françaises complètes (PCG, TVA, Factur-X EN 16931,
FEC). Logiciel libre AGPL-3.0, hébergé en France.

## Operating Context
- Chaîne documentaire : Engagement (devis, BPU, contrats) -> Exécution -> Facture.
- Numérotation légale DV-, FA-, AV-, BC-, BL-, AT-, SA-, CT-YYYY-NNNN.
- Montants en euros, TVA 0 / 2,1 / 5,5 / 10 / 20 %, saisie HT ou TTC, remises ligne et globale.
- Modules activables par organisation ; multi-organisation par utilisateur.

## Capabilities and Constraints
- Outil métier quotidien (mode Operate) : densité « juste ce qu'il faut », lisibilité des montants.
- Frontend React 19, Tailwind v4, shadcn (Radix) et composants @fluid ; kit de blocs unique
  (`frontend/src/components/blocks/`), spec 19 = référence de la refonte.
- Le montant qui fait foi est calculé par le backend (Decimal, ROUND_HALF_UP).
- Français uniquement, formats fr-FR.

## Brand Commitments
- Nom : KERPTA, logo en Sarpanch (réservée au logo). Police d'interface : Inter variable (opsz).
- Orange Kerpta #ff9900 en accent uniquement (action principale, élément actif) ; le reste neutre.
- Gris neutres standard shadcn (décision Emmanuel du 2026-12-09). Icônes : lucide-react uniquement.
- Clair et sombre obligatoires.

## Evidence on Hand
Aucun témoignage, client nommé ni chiffre d'usage : ne rien inventer. Données de
démonstration fictives uniquement (page `/kit`).

## Product Principles
1. Simplicité : un seul exemplaire de chaque chose (bouton, champ, tableau, overlay, badge).
2. Une page = un assemblage de blocs, sans style propre.
3. Le mouvement sert à comprendre, jamais à décorer.
4. Exactitude comptable avant tout : aucun calcul ne change sans décision explicite.
5. Aucune fonction retirée sans accord.

## Accessibility & Inclusion
Contrastes AA en clair et en sombre, navigation clavier complète, focus visible, `aria-label`
et info-bulle sur tout bouton icône, respect de « réduire les animations ». Taille de texte
minimale 12 px.
