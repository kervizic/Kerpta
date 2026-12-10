// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onglets segmentes @fluid pilotes par valeur.

import type { LucideIcon } from 'lucide-react'
import { Tabs as FluidTabs, TabsItem } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

export interface TabOption<V extends string = string> {
  value: V
  label: string
  icon?: LucideIcon
}

export interface TabsProps<V extends string = string> {
  items: readonly TabOption<V>[]
  value: V
  onValueChange: (value: V) => void
  /** Nom du groupe d'onglets pour les lecteurs d'ecran. */
  label: string
  className?: string
}

export function Tabs<V extends string = string>({ items, value, onValueChange, label, className }: TabsProps<V>) {
  const selected = Math.max(0, items.findIndex((t) => t.value === value))
  // Trop d'onglets pour la largeur (mobile) : defilement horizontal plutot que coupure.
  return (
    <div className={cn('max-w-full overflow-x-auto', className)}>
      <FluidTabs selectedIndex={selected} onSelect={(i) => onValueChange(items[i].value)} aria-label={label} className="w-max">
        {items.map((t, i) => (
          <TabsItem key={t.value} index={i} label={t.label} icon={t.icon} />
        ))}
      </FluidTabs>
    </div>
  )
}
