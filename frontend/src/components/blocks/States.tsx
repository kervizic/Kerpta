// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Retours d'etat homogenes : vide, erreur, chargement.

import type { ReactNode } from 'react'
import { CircleAlert, Inbox, RotateCcw, type LucideIcon } from 'lucide-react'
import { Skeleton as SkeletonBar } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { Button } from './Button'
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
