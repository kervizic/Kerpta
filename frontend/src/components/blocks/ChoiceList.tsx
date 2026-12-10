// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Choix unique parmi des cartes (etablissement a facturer, correspondance...) :
// titre, details, badges. Groupe radio accessible : les fleches deplacent le
// focus, Espace ou Entree choisit (le choix peut declencher une sauvegarde).

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Check, type LucideIcon } from 'lucide-react'
import type { Tone } from '@/lib/status'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { ToneBadge } from './StatusBadge'
import { WEIGHT } from './tokens'

export interface Choice {
  value: string
  title: ReactNode
  description?: ReactNode
  meta?: ReactNode
  icon?: LucideIcon
  badges?: readonly { label: string; tone: Tone }[]
  /** Option secondaire (ex. « Saisie libre ») : bordure en pointilles. */
  secondary?: boolean
  /** Choix impossible (etablissement ferme...) ; `disabledReason` explique pourquoi. */
  disabled?: boolean
  disabledReason?: string
}

export interface ChoiceListProps {
  /** Nom du groupe (lecteurs d'ecran ; affiche si `showLabel`). */
  label: string
  showLabel?: boolean
  choices: readonly Choice[]
  value: string | null
  onValueChange: (value: string) => void
  disabled?: boolean
}

export function ChoiceList({ label, showLabel = false, choices, value, onValueChange, disabled }: ChoiceListProps) {
  const shape = useShape()
  const labelId = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const current = Math.max(0, choices.findIndex((c) => c.value === value))

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + choices.length) % choices.length
    refs.current[next]?.focus()
  }

  return (
    <div role="radiogroup" aria-labelledby={labelId} className="flex flex-col gap-2">
      <p id={labelId} className={cn('text-caption text-muted-foreground', !showLabel && 'sr-only')}>
        {label}
      </p>
      {choices.map((c, i) => {
        const selected = c.value === value
        const Icon = c.icon
        return (
          <button
            key={c.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={i === current ? 0 : -1}
            disabled={disabled || c.disabled}
            title={c.disabled ? c.disabledReason : undefined}
            onClick={() => onValueChange(c.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'flex w-full items-start gap-3 border bg-card px-3 py-2.5 text-left transition-colors',
              'outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
              shape.container,
              selected ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-ring',
              c.secondary && !selected && 'border-dashed',
            )}
          >
            {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-body text-foreground tabular-nums" style={WEIGHT.semibold}>
                  {c.title}
                </span>
                {c.badges?.map((b) => (
                  <ToneBadge key={b.label} tone={b.tone}>
                    {b.label}
                  </ToneBadge>
                ))}
              </span>
              {c.description && <span className="text-body text-muted-foreground">{c.description}</span>}
              {c.meta && <span className="text-caption text-muted-foreground">{c.meta}</span>}
            </span>
            {selected && <Check className="mt-0.5 size-4 shrink-0 text-brand-fg" strokeWidth={2} aria-hidden />}
          </button>
        )
      })}
    </div>
  )
}
