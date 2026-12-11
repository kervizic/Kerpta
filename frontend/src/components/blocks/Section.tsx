// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Carte de contenu avec titre de section : un seul style de section.

import { createContext, useContext, type ReactNode } from 'react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { useInOverlay } from './Overlay'
import { WEIGHT } from './tokens'

/** Description bornee a ~75 caracteres en text-body (13 px) : 65ch en logeait ~88 en Inter. */
const DESCRIPTION = 'mt-0.5 max-w-md text-body text-muted-foreground'

/** Vrai dans une Section : une Section imbriquee se rend a plat (pas de carte dans la carte). */
const InSectionContext = createContext(false)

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
  const nested = useContext(InSectionContext)
  const flat = useInOverlay() || nested
  const hasHeader = Boolean(title || description || actions)
  if (flat) {
    // Dans un Overlay : meme titre de section, sans carte ; un filet separe les sections.
    return (
      <section className={cn('flex flex-col gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0', className)}>
        {hasHeader && (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              {title && (
                <h2 className="text-subtitle text-foreground" style={WEIGHT.semibold}>
                  {title}
                </h2>
              )}
              {description && <p className={DESCRIPTION}>{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}
        <InSectionContext.Provider value>{children}</InSectionContext.Provider>
      </section>
    )
  }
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
            {description && <p className={DESCRIPTION}>{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!flush && 'px-4 pb-4 md:px-5', !flush && (hasHeader ? 'pt-3' : 'pt-4'), flush && hasHeader && 'pt-3')}>
        <InSectionContext.Provider value>{children}</InSectionContext.Provider>
      </div>
    </section>
  )
}
