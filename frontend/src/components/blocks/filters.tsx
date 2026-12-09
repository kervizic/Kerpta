// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Filtres par colonne de DataList : definitions, controles, popover desktop.

import { useEffect, useState, type ReactNode } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { ListFilter } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { useShape } from '@/lib/shape-context'
import { surfaceClasses } from '@/lib/surface-classes'
import { cn } from '@/lib/utils'
import { Button } from './Button'
import { DateInput, SelectInput, TextInput, type Option } from './controls'

export type FilterDef =
  | { type: 'text'; placeholder?: string }
  | { type: 'select'; options: readonly Option[] }
  | { type: 'multi-select'; options: readonly Option[] }
  | { type: 'date-range' }

/** text / select : chaine ('' = aucun) ; multi-select : liste ; date-range : [du, au] ISO. */
export type FilterValue = string | string[]
export type FilterValues = Record<string, FilterValue>

const ALL = '__all__'

export function isFilterActive(value: FilterValue | undefined): boolean {
  if (value === undefined) return false
  if (Array.isArray(value)) return value.some((v) => v !== '')
  return value !== ''
}

export function countActiveFilters(values: FilterValues): number {
  return Object.values(values).filter(isFilterActive).length
}

export function emptyFilterValue(def: FilterDef): FilterValue {
  if (def.type === 'multi-select') return []
  if (def.type === 'date-range') return ['', '']
  return ''
}

interface FilterControlProps {
  label: string
  def: FilterDef
  value: FilterValue | undefined
  onChange: (value: FilterValue) => void
  /** Texte : delai avant application (ms). 0 = immediat. */
  debounceMs?: number
}

/** Controle d'un filtre, partage par le popover desktop et le panneau mobile. */
export function FilterControl({ label, def, value, onChange, debounceMs = 300 }: FilterControlProps) {
  switch (def.type) {
    case 'text':
      return (
        <TextFilter
          label={label}
          placeholder={def.placeholder}
          value={typeof value === 'string' ? value : ''}
          onChange={onChange}
          debounceMs={debounceMs}
        />
      )
    case 'select':
      return (
        <SelectInput
          aria-label={label}
          options={[{ value: ALL, label: 'Tous' }, ...def.options]}
          value={typeof value === 'string' && value !== '' ? value : ALL}
          onValueChange={(v) => onChange(v === ALL ? '' : v)}
        />
      )
    case 'multi-select': {
      const selected = Array.isArray(value) ? value : []
      return (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">{label}</legend>
          {def.options.map((o) => {
            const id = `filter-${label}-${o.value}`
            return (
              <label key={o.value} htmlFor={id} className="flex cursor-pointer items-center gap-2 text-body text-foreground">
                <Checkbox
                  id={id}
                  checked={selected.includes(o.value)}
                  onCheckedChange={(on) =>
                    onChange(on ? [...selected, o.value] : selected.filter((v) => v !== o.value))
                  }
                />
                {o.label}
              </label>
            )
          })}
        </fieldset>
      )
    }
    case 'date-range': {
      const [from, to] = Array.isArray(value) ? value : ['', '']
      return (
        <div className="flex flex-col gap-2">
          <DateInput clearable aria-label={`${label} : du`} placeholder="Du" value={from ?? ''} onValueChange={(v) => onChange([v, to ?? ''])} />
          <DateInput clearable aria-label={`${label} : au`} placeholder="Au" value={to ?? ''} onValueChange={(v) => onChange([from ?? '', v])} />
        </div>
      )
    }
  }
}

function TextFilter({
  label,
  placeholder,
  value,
  onChange,
  debounceMs,
}: {
  label: string
  placeholder?: string
  value: string
  onChange: (v: string) => void
  debounceMs: number
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  useEffect(() => {
    if (draft === value || debounceMs === 0) return
    const t = setTimeout(() => onChange(draft), debounceMs)
    return () => clearTimeout(t)
  }, [draft, value, debounceMs, onChange])
  return (
    <TextInput
      aria-label={label}
      placeholder={placeholder ?? 'Rechercher...'}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value)
        if (debounceMs === 0) onChange(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onChange(draft)
      }}
    />
  )
}

interface FilterPopoverProps {
  label: string
  def: FilterDef
  value: FilterValue | undefined
  onChange: (value: FilterValue) => void
}

/** Bouton filtre d'un en-tete de colonne + son popover. */
export function FilterPopover({ label, def, value, onChange }: FilterPopoverProps) {
  const shape = useShape()
  const active = isFilterActive(value)
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={active ? `Filtre actif : ${label}` : `Filtrer : ${label}`}
        className={cn(
          'inline-flex size-6 items-center justify-center transition-colors hover:bg-hover',
          shape.item,
          active ? 'text-brand-fg' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <ListFilter className="size-3.5" strokeWidth={active ? 2 : 1.5} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className={cn('z-(--z-popover) flex w-64 flex-col gap-3 p-3 outline-none', surfaceClasses(5), shape.container)}
        >
          <FilterControl label={label} def={def} value={value} onChange={onChange} />
          {active && (
            <Button variant="ghost" size="compact" className="self-start" onClick={() => onChange(emptyFilterValue(def))}>
              Effacer le filtre
            </Button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Libelle + controle, pour le panneau de filtres mobile. */
export function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-body text-foreground">{label}</span>
      {children}
    </div>
  )
}
