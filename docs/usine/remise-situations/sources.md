# Remise en montant sur un chantier facturé par situations - sources

Rédigé le 2026-12-15 par l'analyste. Aucun accès au web pendant ce travail : les textes cités viennent des
sources déjà lues et archivées dans `docs/usine/facturx-tva-zero/sources.md` (S1 à S8, mêmes sigles) et dans
`docs/usine/remise-globale/spec.md` (section « Conformité de la règle »). Rien n'a été relu aujourd'hui sur la
source elle-même.

Convention :
- **[lu S..]** : lu sur la source citée lors du sujet `facturx-tva-zero` (2026-12-15), repris tel quel.
- **[repris RG]** : affirmation de la spec `remise-globale` (2026-12-14), non relue aujourd'hui.
- **[déduit]** : déduction de l'analyste, à confirmer.
- **[non vérifié]** : texte non lu, ou point qu'aucune source lue ne tranche.

## 1. Ligne à quantité négative et prix unitaire positif (EN 16931, syntaxe CII)

| Point | Constat | Statut |
|---|---|---|
| BR-27 « The Item net price (BT-146) shall NOT be negative » | Le prix net de la ligne Remise est positif (150,00) : conforme | [lu S1] |
| Quantité facturée BT-129 négative | Aucune règle du schematron CEN n'interdit une quantité négative | [lu S1, via facturx-tva-zero A.4] |
| Montant net de ligne BT-131 négatif | Aucune règle du schematron CEN n'interdit un total de ligne négatif ; BR-CO-10 : BT-106 = somme des BT-131, négatifs compris | [lu S1] ; texte sémantique EN 16931-1 (payant) [non vérifié] |
| Forme « quantité négative, prix positif » | Peppol BIS 3.0 § 5.6.2 (facture à montant négatif) : « Price amount must always be positive » ; c'est la forme que suit la ligne Remise | [lu, Peppol et non EN 16931-1] |
| BR-S-08 | Base du taux BT-116 = somme des BT-131 du taux (Remise comprise) - BG-20 + BG-21 : la ligne Remise réduit la base de son taux | [lu S1] |
| BR-CO-17 | BT-117 = BT-116 x BT-119 / 100 arrondi à 2 décimales. Kerpta déclare pour un document sans remise globale la somme des TVA de ligne arrondies (question Q4 du tableau). Écart d'un centime possible dès que deux lignes partagent un taux, ce que la ligne Remise rend fréquent (exemple à trois taux, situation 2). Tolérance exacte du test CII : [non vérifié]. D'où le critère CA0 (passage au validateur avant tout code) | [lu S1 pour le texte de la règle] |
| BR-FR-DEC-03 (FNFE) | « prix net strictement positif » : une ligne à prix 0,00 le violerait. Mustang ne contrôle pas les règles BR-FR en profil EN 16931 | [lu S3, S8] |
| Autre règle BR-FR ou DGFiP sur une quantité négative | Aucune trouvée dans les extraits lus ; annexe 7 DGFiP non relue sur ce point | [non vérifié] |

## 2. Remise de document par taux (BG-20) : autre forme admise

- BG-20 (remise au niveau du document), une par taux : BT-92 montant (BR-31), BT-95 catégorie (BR-32), BT-96
  taux, BT-97 motif (BR-33) ; BR-CO-11 : BT-107 = somme des BT-92 ; BR-CO-13 : BT-109 = BT-106 - BT-107
  [repris RG, règles lues dans S1 pour le sujet remise-globale]. Kerpta l'utilise déjà pour la remise globale
  d'un document, et ce XML passe le validateur (facture de référence R3) [lu S8, constat du sujet
  facturx-tva-zero].
- Conclusion [déduit] : les deux formes sont admises par EN 16931 ; aucune n'est la seule permise. Le choix de la
  ligne à quantité négative est celui d'Emmanuel (2026-12-15). La BG-20 ne convient pas ici pour une raison de
  calcul, pas de norme : la remise globale d'une facture se répartit au prorata des bases de cette facture
  (règle 5 de remise-globale), alors que la remise d'une situation suit l'avancement choisi pour chaque taux.

## 3. Droit français

| Point | Constat | Statut |
|---|---|---|
| Base d'imposition, CGI art. 267 II 2° | Les remises, rabais, ristournes consentis directement au client ne sont pas compris dans la base : la ligne Remise réduit la base de son taux, la TVA de la facture est calculée sur le HT après remise | [repris RG] |
| Mentions, CGI annexe II art. 242 nonies A, I | Mention des rabais, remises, ristournes acquis et chiffrables lors de l'opération et directement liés ; par taux, total HT et taxe correspondante (I-11°) | I-11° [lu S5] ; numéro exact du point « rabais, remises » [non vérifié] |
| Moment de la déduction d'une remise de marché sur des factures de situation (au prorata, d'un coup, à la fin) | Aucun texte lu ne l'impose. Chaque facture porte une TVA juste pour son propre HT ; la somme des HT facturés égale le HT du marché remisé | [non vérifié dans le BOFiP] |
| Facture de situation à total négatif (dernière situation qui déduit une remise gardée pour la fin) | Aucun texte lu ne l'interdit ni ne l'encadre ; EN 16931 n'impose pas de signe au total (BT-112) | [non vérifié] (question 2 de la spec) |
| Arrondi par ligne ou par taux | Aucun texte n'impose l'un ou l'autre | [repris RG] |

## 4. Points de norme non vérifiés (à reprendre si un accès aux textes est donné)

1. Tolérance du test BR-CO-17 en syntaxe CII (schematron CEN 1.3.17 dans Mustang 2.27.0) : réglée par le critère
   CA0, par l'essai et non par la lecture.
2. Texte sémantique EN 16931-1 sur BT-129 et BT-131 (norme payante).
3. Règles DGFiP (annexe 7) et FNFE sur les quantités négatives et les factures à total négatif.
4. Doctrine (BOFiP) sur la répartition d'une remise de marché entre factures de situation.
