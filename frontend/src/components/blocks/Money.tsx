// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Affichages formates fr-FR : montants et dates.

import { formatEuro } from '@/lib/money'
import { cn } from '@/lib/utils'

export interface MoneyProps {
  value: number | null | undefined
  className?: string
}

/** Montant en euros, chiffres tabulaires. Valeur absente : rien. */
export function Money({ value, className }: MoneyProps) {
  if (value == null || Number.isNaN(value)) return null
  return <span className={cn('tabular-nums whitespace-nowrap', className)}>{formatEuro(value)}</span>
}

const DATE_FORMATS = {
  short: new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
  long: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
  medium: new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }),
  /** Date et heure (horodatage complet ISO). */
  datetime: new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
} as const

/** "2026-12-09" -> Date locale (sans decalage de fuseau). */
export function parseISODate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

/** Date locale -> "2026-12-09". */
export function toISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export interface DateTextProps {
  /** Date ISO ("2026-12-09") ou objet Date. */
  value: string | Date | null | undefined
  format?: keyof typeof DATE_FORMATS
  className?: string
}

/** Date formatee. Valeur absente ou invalide : rien. */
export function DateText({ value, format = 'short', className }: DateTextProps) {
  const date =
    value instanceof Date ? value : !value ? null : format === 'datetime' ? new Date(value) : parseISODate(value)
  if (!date || Number.isNaN(date.getTime())) return null
  return (
    <time dateTime={format === 'datetime' ? date.toISOString() : toISODate(date)} className={cn('tabular-nums whitespace-nowrap', className)}>
      {DATE_FORMATS[format].format(date)}
    </time>
  )
}
