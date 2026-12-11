// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Classes partagees par les blocs : tons semantiques et graisses @fluid.
// Seul endroit ou un ton devient des classes Tailwind.

import type { CSSProperties } from 'react'
import { fontWeights } from '@/lib/font-weight'
import type { Tone } from '@/lib/status'

export const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-neutral-bg text-neutral-fg border-neutral-border',
  info: 'bg-info-bg text-info-fg border-info-border',
  success: 'bg-success-bg text-success-fg border-success-border',
  warning: 'bg-warning-bg text-warning-fg border-warning-border',
  danger: 'bg-danger-bg text-danger-fg border-danger-border',
  brand: 'bg-brand-bg text-brand-fg border-brand-border',
}

/** Ton neutre attenue (statut annule) : sans fond, texte secondaire. */
export const MUTED_TONE_CLASSES = 'bg-transparent text-muted-foreground border-border'

/** Les trois graisses @fluid (axe wght + opsz d'Inter). */
export const WEIGHT: Record<'normal' | 'semibold' | 'bold', CSSProperties> = {
  normal: { fontVariationSettings: fontWeights.normal },
  semibold: { fontVariationSettings: fontWeights.semibold },
  bold: { fontVariationSettings: fontWeights.bold },
}

/** Largeur maximale d'une page : seule ecriture de la valeur. */
export const PAGE_MAX_WIDTH = 'max-w-6xl'

/** Largeur et marges laterales d'une page : bloc Page et barre du haut de la vitrine. */
export const PAGE_FRAME = `mx-auto w-full ${PAGE_MAX_WIDTH} px-4 md:px-6`

/** Contour de focus de tous les blocs : celui des listes deroulantes @fluid
 *  (1 px, --focus-ring = token ring). Seule definition de l'anneau de focus.
 *  S'affiche au clavier seulement, sauf sur les champs texte, nombre, montant
 *  et zone de texte : les navigateurs y considerent tout focus comme
 *  :focus-visible, l'anneau y apparait donc aussi au clic. */
export const FOCUS_RING = 'focus-visible:ring-1 focus-visible:ring-ring'

/** Champs a bordure : le bord reste au repos pendant le focus pour ne pas
 *  doubler l'anneau. */
export const FIELD_FOCUS_RING = `${FOCUS_RING} focus-visible:border-border aria-invalid:focus-visible:border-border`
