// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Retours d'etat homogenes : vide, erreur, chargement (lignes, ou section
// titree en squelette a la forme de son contenu).

import type { ReactNode } from 'react'
import { CircleAlert, Inbox, RotateCcw, type LucideIcon } from 'lucide-react'
import { Skeleton as SkeletonBar } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { Button } from './Button'
import { Section } from './Section'
import { WEIGHT } from './tokens'

export interface EmptyStateProps {
  title: string
  description?: ReactNode
  icon?: LucideIcon
  /** Action qui cree le premier element. */
  action?: ReactNode
  className?: string
}

export function EmptyState({ title, description, icon: Icon = Inbox, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-1 px-4 py-10 text-center', className)}>
      <Icon className="mb-2 size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
      <p className="text-body text-foreground" style={WEIGHT.semibold}>
        {title}
      </p>
      {description && <p className="max-w-sm text-body text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export interface ErrorStateProps {
  title?: string
  description?: ReactNode
  onRetry?: () => void
  className?: string
}

export function ErrorState({
  title = 'Impossible de charger les données',
  description = 'Vérifiez votre connexion puis réessayez.',
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center gap-1 px-4 py-10 text-center', className)}>
      <CircleAlert className="mb-2 size-6 text-danger-fg" strokeWidth={1.5} aria-hidden />
      <p className="text-body text-foreground" style={WEIGHT.semibold}>
        {title}
      </p>
      {description && <p className="max-w-sm text-body text-muted-foreground">{description}</p>}
      {onRetry && (
        <div className="mt-3">
          <Button variant="tertiary" leadingIcon={RotateCcw} onClick={onRetry}>
            Réessayer
          </Button>
        </div>
      )}
    </div>
  )
}

export interface SkeletonProps {
  /** Nombre de lignes. */
  rows?: number
  className?: string
}

/** Lignes de chargement (annoncees aux lecteurs d'ecran). */
export function Skeleton({ rows = 3, className }: SkeletonProps) {
  return (
    <div role="status" aria-label="Chargement" className={cn('flex flex-col gap-3', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonBar key={i} className={cn('h-4', i % 3 === 2 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  )
}

export interface SectionSkeletonProps {
  title: string
  /** Forme du contenu attendu : grille de champs, tableau (en-tete puis trois lignes), totaux a droite. */
  shape: 'fields' | 'table' | 'totals'
  /** Faits deja connus, affiches au-dessus du squelette (client, montant TTC). */
  children?: ReactNode
}

const bars = (n: number, className: string) =>
  Array.from({ length: n }, (_, i) => <SkeletonBar key={i} className={className} />)

/** Section titree dont le contenu est un squelette a sa taille (docs/usine/fluidite/spec.md, B1.2, B1.10). */
export function SectionSkeleton({ title, shape, children }: SectionSkeletonProps) {
  return (
    <Section title={title}>
      <div className="flex flex-col gap-4">
        {children}
        <div role="status" aria-label="Chargement">
          {shape === 'fields' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <SkeletonBar className="h-4 w-1/3" />
                  <SkeletonBar className="h-9 w-full" />
                </div>
              ))}
            </div>
          )}
          {shape === 'table' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-6 gap-3">{bars(6, 'h-4')}</div>
              {bars(3, 'h-9 w-full')}
            </div>
          )}
          {shape === 'totals' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="flex flex-col gap-3">{bars(2, 'h-9 w-full')}</div>
              <div className="flex flex-col items-end gap-3">{bars(4, 'h-4 w-1/2')}</div>
            </div>
          )}
        </div>
      </div>
    </Section>
  )
}
