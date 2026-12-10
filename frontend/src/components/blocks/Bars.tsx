// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Histogramme minimal (usage quotidien) : une barre par valeur, hauteur
// relative au maximum, info-bulle native, resume pour les lecteurs d'ecran.

import { cn } from '@/lib/utils'

export interface BarPoint {
  key: string
  value: number
  /** Texte de l'info-bulle ("2026-12-01 : 12 appels"). */
  title: string
}

export interface BarsProps {
  label: string
  points: readonly BarPoint[]
  className?: string
}

export function Bars({ label, points, className }: BarsProps) {
  const max = Math.max(1, ...points.map((p) => p.value))
  return (
    <figure className={cn('flex flex-col gap-1', className)}>
      <figcaption className="text-caption text-muted-foreground">{label}</figcaption>
      <div role="img" aria-label={`${label} : ${points.length} jours`} className="flex h-24 items-end gap-0.5">
        {points.map((p) => (
          <div key={p.key} title={p.title} className="flex h-full min-w-0 flex-1 items-end">
            <div className="w-full rounded-t-sm bg-primary" style={{ height: `${Math.max((p.value / max) * 100, 2)}%` }} />
          </div>
        ))}
      </div>
    </figure>
  )
}
