// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Carte de contenu avec titre de section : un seul style de section.

import type { ReactNode } from 'react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { WEIGHT } from './tokens'

export interface SectionProps {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** Sans marge interieure (tableau pleine largeur). */
  flush?: boolean
  className?: string
  children: ReactNode
}

export function Section({ title, description, actions, flush = false, className, children }: SectionProps) {
  const shape = useShape()
  const hasHeader = Boolean(title || actions)
  return (
    <section className={cn('bg-card text-card-foreground shadow-surface-2', shape.container, className)}>
      {hasHeader && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 md:px-5">
          <div className="min-w-0">
            {title && (
              <h2 className="text-subtitle text-foreground" style={WEIGHT.semibold}>
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-body text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!flush && 'px-4 pb-4 md:px-5', !flush && (hasHeader ? 'pt-3' : 'pt-4'), flush && hasHeader && 'pt-3')}>
        {children}
      </div>
    </section>
  )
}
