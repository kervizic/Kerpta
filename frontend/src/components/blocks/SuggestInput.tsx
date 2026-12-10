// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Saisie libre avec suggestions (adresse...) : la valeur reste le texte tape,
// une suggestion choisie (clic, fleches + Entree) est remontee au parent.
// Echap ferme la liste sans fermer l'overlay.

import { useId, useState } from 'react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import type { Option } from './controls'
import { TextInput } from './controls'

export interface SuggestInputProps {
  value: string
  onValueChange: (value: string) => void
  suggestions: readonly Option[]
  onPick: (option: Option) => void
  placeholder?: string
  disabled?: boolean
  id?: string
  'aria-label'?: string
}

export function SuggestInput({ value, onValueChange, suggestions, onPick, placeholder, disabled, id, ...aria }: SuggestInputProps) {
  const shape = useShape()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const shown = open && suggestions.length > 0

  const pick = (o: Option) => {
    onPick(o)
    setOpen(false)
    setActive(-1)
  }

  return (
    <div className="relative">
      <TextInput
        id={id}
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => {
          onValueChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!shown) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            setActive((i) => (i + step + suggestions.length) % suggestions.length)
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault()
            pick(suggestions[active])
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            setOpen(false)
          }
        }}
        {...aria}
      />
      {shown && (
        <ul
          id={listId}
          role="listbox"
          className={cn('absolute inset-x-0 top-full z-50 mt-1 max-h-48 overflow-y-auto border border-border bg-popover p-1 shadow-md', shape.container)}
        >
          {suggestions.map((s, i) => (
            <li
              key={s.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(s)
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('cursor-pointer px-2 py-1.5 text-body text-popover-foreground', shape.item, i === active && 'bg-muted')}
            >
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
