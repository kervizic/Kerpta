// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Badges : StatusBadge (branche sur lib/status.ts) et ToneBadge (libre).
// Gabarit du Badge @fluid (hauteur du ladder, rayon de la forme), couleurs
// par tons semantiques.

import type { ReactNode } from 'react'
import { useShape } from '@/lib/shape-context'
import { useSizeVariant } from '@/lib/size-context'
import { getStatus, type DocumentKind, type Tone } from '@/lib/status'
import { cn } from '@/lib/utils'
import { MUTED_TONE_CLASSES, TONE_CLASSES } from './tokens'

export interface ToneBadgeProps {
  tone: Tone
  muted?: boolean
  children: ReactNode
  className?: string
}

export function ToneBadge({ tone, muted = false, children, className }: ToneBadgeProps) {
  const shape = useShape()
  const compact = useSizeVariant() === 'compact'
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap border text-caption',
        compact ? 'h-5 px-2' : 'h-6 px-2.5',
        shape.item,
        muted ? MUTED_TONE_CLASSES : TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export interface StatusBadgeProps {
  kind: DocumentKind
  status: string
  className?: string
}

/** Badge de statut d'un document : libelle et ton viennent du registre unique. */
export function StatusBadge({ kind, status, className }: StatusBadgeProps) {
  const info = getStatus(kind, status)
  return (
    <ToneBadge tone={info.tone} muted={info.muted} className={className}>
      {info.label}
    </ToneBadge>
  )
}
