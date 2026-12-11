// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete de page unique (titre, sous-titre, actions) et largeur unique.

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { PAGE_FRAME, WEIGHT } from './tokens'

export interface PageProps {
  title: string
  subtitle?: ReactNode
  /** Actions de la page (bouton principal a droite). */
  actions?: ReactNode
  children: ReactNode
}

export function Page({ title, subtitle, actions, children }: PageProps) {
  return (
    <div className={cn(PAGE_FRAME, 'flex flex-col gap-6 py-6 md:py-8')}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <PageTitle>{title}</PageTitle>
          {subtitle && <p className="mt-1 text-body text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  )
}

/** Titre d'ecran unique : bloc Page et ecrans d'entree. */
export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-display text-foreground" style={WEIGHT.bold}>
      {children}
    </h1>
  )
}
