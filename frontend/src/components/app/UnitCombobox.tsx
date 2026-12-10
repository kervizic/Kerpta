// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Unite d'un article : unites de l'organisation (GET /billing/units) ou saisie
// libre (« Utiliser « m3 » »), comme la cellule Unite de l'editeur de lignes.

import { ComboboxInput, type Option } from '@/components/blocks'
import { useUnits } from '@/hooks/useBilling'

export interface UnitComboboxProps {
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
  id?: string
  'aria-label'?: string
}

export function UnitCombobox({ value, onValueChange, ...props }: UnitComboboxProps) {
  const units = useUnits()
  const options: Option[] = units.map((u) => ({ value: u, label: u }))
  if (value && !units.includes(value)) options.unshift({ value, label: value })
  return (
    <ComboboxInput
      placeholder="Unité"
      options={options}
      value={value}
      createLabel={(q) => `Utiliser « ${q} »`}
      onCreate={(q) => {
        onValueChange(q)
        return { value: q, label: q }
      }}
      onValueChange={onValueChange}
      {...props}
    />
  )
}
