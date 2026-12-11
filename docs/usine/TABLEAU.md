# Tableau de l'usine - Kerpta

Une seule fonctionnalité en cours à la fois.

## À faire

- Défauts backend relevés par l'analyste (inventaire 19e) : statuts expiré/en retard/partiel jamais posés, aucune route de création d'invitation, demandes de rattachement non traitables, liste des organisations visible par tout compte connecté, inscription ouverte (`GOTRUE_DISABLE_SIGNUP=false`), `total_pages` absent des listes, remise globale non déduite des totaux
- Faire tourner l'intégration continue sur `beta` et régler `verification_cmd` (fiche, point 1) - demande une instruction explicite d'Emmanuel
- Relevés pendant l'étape 6 de la refonte UI, à traiter à l'étape 7 ou en voie courte :
  - Retirer `react-hook-form`, `@hookform/resolvers` et `zod` du `package.json` (plus importés dans `src/`) ; décider du sort de la règle « Zod (frontend) pour toute entrée utilisateur » de `CLAUDE.md`, que le code ne suit plus (décision d'Emmanuel)
  - `formStyles.ts` n'est plus importé nulle part : sa suppression peut être avancée
  - Libellés de régime de TVA en double (`lib/onboarding.ts` `ONBOARDING_VAT_REGIMES`, `lib/organization.ts` `VAT_REGIMES`)
  - `Section` n'affiche pas sa description quand elle n'a ni titre ni actions
  - Constante `'__none__'` (option vide d'un `SelectInput`) recopiée dans 9 fichiers
  - Largeur du bloc `Page` (`max-w-6xl`) recopiée à la main dans `SiteHeader`
  - Double clic possible sur « Créer ma structure » pendant le rechargement des organisations (`fetchOrgs`) qui suit la création
  - Acceptation d'invitation : la redirection de 2 s part après le rechargement des organisations, le délai total peut dépasser les 3 s du critère
  - Session expirée (jeton présent mais refusé) sur `/invite/{jeton}` : le jeton n'est pas mis de côté, l'invitation est perdue après reconnexion
  - Course de `moduleStore.loadModules` au changement rapide d'organisation
  - Titres des écrans d'entrée (h1 de `EntryFrame`, `text-title`) d'un autre style que le h1 du bloc `Page` : contraire à la règle « le moins de styles de titre différents »
  - Valeur vide affichée « — » (tiret cadratin) par `Money`, `DescriptionList` et les colonnes de liste : contraire à la règle du projet
  - Aperçu : après Échap sur une fenêtre ouverte depuis le tableau de bord, la barre latérale apparaît rétrécie (constaté sur capture, cause non analysée)
  - Coque : « Switch workspace » et les entrées de la barre latérale sans contour de focus détecté au clavier (mesure T14, cause non analysée)
  - Libellé anglais « Switch workspace » (nom accessible) dans `components/sidebar-app/workspace-header.tsx`
  - Lien « Documentation » du pied de la vitrine vers le wiki GitHub, probablement vide

## En cours

- **Refonte UI étape 7 : clôture** (`docs/usine/refonte-ui-etape7/`) - voie complète, avancée sans validation préalable de la spec à la demande d'Emmanuel du 2026-12-11 (« Fini tout on fera les tests après !! »)

## En attente du propriétaire

- Relire le texte de la vitrine sur `/` (serveur de test) ; en particulier le titre « La comptabilité française, enfin open source » alors que le module comptable est « à venir »
- Backend `app/platform/` (route `/api/v1/platform/content`, `seed.py`) et table `platform_content` devenus inutilisés depuis l'étape 6 : les supprimer demande une migration, à décider
- Confirmer les zones critiques de la fiche (`.claude/usine/fiche.md`, section 5)

## Fait

- **Refonte UI étape 6 : connexion, invitation, onboarding, tableau de bord, vitrine** (`docs/usine/refonte-ui-etape6/`) - commits `ba07063` à `e555cc9`, relus (acceptés), déployés sur le serveur de test (`beta`) le 2026-12-10, rien sur `main`. Specs clôturées (spec de l'étape, 00, 01, 03, 05, 07, 08, 19, 19e, `docs/Humain/`, `CLAUDE.md`), clôture corrigée après refus du relecteur : chaque `[x]` cite sa preuve réelle. **Reste à vérifier connecté** (critères `[ ]` de la spec) : retour de connexion avec ouverture de session et reprise d'une invitation ; `/login` avec session ; parcours d'invitation réel (acceptation, réponses 403/404/409/410 ; demande un jeton créé à la main en base, aucune route ne les crée) ; `/invite/abc` avec et sans session ; garde sans organisation avec un compte neuf et super-admin sans organisation ; `/app/onboarding?action=create|join` ; création d'organisation réelle (organisation active même avec une autre) ; erreur 429 à l'envoi d'une demande ; tableau de bord sur données réelles (nombres, avoirs dans « À finaliser », liens de « À finaliser », ligne ouverte puis modifiée : section à jour à la fermeture sans recharger, « Marquer payée » qui sort la facture, devis créé puis envoyé, module Factures coupé, rôle employee, changement d'organisation) ; « Se connecter » de la vitrine avec un jeton. **Reste à vérifier sans session** (essais non faits en T14) : détecteur `impeccable` ; clavier complet (Entrée et Espace, contenu de l'onboarding et du tableau de bord, Entrée sur une ligne du tableau de bord) ; `/callback` réel (sans jeton et avec `#error`, « Réessayer », clé `pending_invite_token` conservée) et `curl` 200 sur `/callback` ; « Réessayer » de la connexion qui relance l'appel ; « Plus tard » ; onboarding : SIREN à 8 chiffres, Nom vidé, Email « abc », Rejoindre (bouton à un caractère, 501e caractère, aucune mention de notification) ; « Se connecter » de la vitrine sans session ; bouton « Copier » (clic et copie, tous les boutons) ; liens internes neutralisés dans les 4 autres aperçus ; stockage local et de session des aperçus après chaque action
- **Correction de défaut « Marquer payée »** - commit 7bbf560, relu (accepté), déployé sur le serveur de test le 2026-12-10, test `test_marquer_payee_ne_touche_que_la_facture` passé sur le VPS (suite : 36 passés, 14 désactivés). Non vérifié : marquage de bout en bout sur une vraie facture
