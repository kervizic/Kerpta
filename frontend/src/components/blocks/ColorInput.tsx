// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Couleur saisie au selecteur natif ou en hexadecimal. La valeur est une
// DONNEE (couleur d'un PDF), jamais un style d'interface. Enregistrement a la
// fermeture du selecteur, a la sortie du champ texte ou sur Entree.

import { useEffect, useState } from 'react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { TextInput } from './controls'
import { FOCUS_RING } from './tokens'

export interface ColorInputProps {
  /** "#rrggbb" ou "" (valeur par defaut du theme). */
  value: string
  onCommit: (value: string) => void
  /** Couleur montree par le selecteur quand la valeur est vide. */
  fallback: string
  placeholder?: string
  label: string
}

export function ColorInput({ value, onCommit, fallback, placeholder, label }: ColorInputProps) {
  const shape = useShape()
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = (next: string) => {
    if (next !== value) onCommit(next)
  }
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${label} : sélecteur`}
        value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : fallback}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        className={cn('h-9 w-11 shrink-0 cursor-pointer border border-border bg-card p-1 outline-none', FOCUS_RING, shape.item)}
      />
      <TextInput
        aria-label={`${label} : code`}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit(draft.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </div>
  )
}
