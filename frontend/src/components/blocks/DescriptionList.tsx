// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Informations en lecture seule (libelle au-dessus, valeur dessous), en
// grille : une colonne en mobile, deux a quatre en desktop.

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface DescriptionItem {
  label: string
  value: ReactNode
  /** Occupe toute la largeur (notes...). */
  wide?: boolean
}

export interface DescriptionListProps {
  items: readonly (DescriptionItem | false | null | undefined)[]
  columns?: 2 | 3 | 4
  className?: string
}

const COLUMNS = { 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4' } as const

/** Valeur absente dans une fiche ou un champ en lecture. */
export const NOT_PROVIDED = 'Non renseigné'

export function DescriptionList({ items, columns = 3, className }: DescriptionListProps) {
  const shown = items.filter((i): i is DescriptionItem => Boolean(i))
  return (
    <dl className={cn('grid grid-cols-1 gap-x-6 gap-y-4', COLUMNS[columns], className)}>
      {shown.map((item) => (
        <div key={item.label} className={cn('flex min-w-0 flex-col gap-0.5', item.wide && 'md:col-span-full')}>
          <dt className="text-caption text-muted-foreground">{item.label}</dt>
          <dd className={cn('text-body text-foreground', item.wide ? 'whitespace-pre-wrap' : 'truncate')}>
            {item.value === null || item.value === undefined || item.value === '' ? NOT_PROVIDED : item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
