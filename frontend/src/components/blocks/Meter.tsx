// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Jauge d'avancement (budget consomme...) : piste neutre, remplissage accent,
// pourcentage lisible a cote. Valeur bornee entre 0 et 100 pour le dessin.

import { useShape } from '@/lib/shape-context'
import { formatRate } from '@/lib/money'
import { cn } from '@/lib/utils'

export interface MeterProps {
  /** Pourcentage (peut depasser 100 : affiche tel quel, dessin plafonne). */
  value: number
  label: string
  className?: string
}

export function Meter({ value, label, className }: MeterProps) {
  const shape = useShape()
  const safe = Number.isFinite(value) ? value : 0
  const width = Math.min(Math.max(safe, 0), 100)
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(safe * 10) / 10}
        className={cn('h-2 flex-1 overflow-hidden bg-muted', shape.item)}
      >
        <div className={cn('h-full origin-left bg-primary', shape.item)} style={{ transform: `scaleX(${width / 100})` }} />
      </div>
      <span className="w-16 text-right text-body tabular-nums text-muted-foreground">{formatRate(Math.round(safe * 10) / 10)}</span>
    </div>
  )
}
