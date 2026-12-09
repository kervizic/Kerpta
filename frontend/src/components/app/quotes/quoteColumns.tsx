// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes et filtres de la liste des devis (desktop et cartes mobiles).

import { DateText, Money, StatusBadge, type DataColumn, type FilterValues } from '@/components/blocks'
import { statusOptions } from '@/lib/status'
import { quoteTypeLabel, type Quote, type QuoteFilters } from '@/lib/quotes'
import type { QuoteDocumentType } from '@/hooks/useBilling'

/** Filtres de type proposes : ceux de l'ancienne page (devis, BPU, attachement). */
const TYPE_FILTER_OPTIONS = [
  { value: 'devis', label: 'Devis' },
  { value: 'bpu', label: 'BPU' },
  { value: 'attachement', label: 'Attachement' },
]

export function quoteColumns(types: readonly QuoteDocumentType[]): DataColumn<Quote>[] {
  const labels = Object.fromEntries(types.map((t) => [t.key, t.title]))
  return [
    {
      key: 'number',
      header: 'N°',
      cell: (q) => q.number,
      filter: { type: 'text', placeholder: 'Rechercher un numéro...' },
      mobile: 'title',
      className: 'whitespace-nowrap',
    },
    {
      key: 'type',
      header: 'Type',
      cell: (q) => quoteTypeLabel(q, labels),
      filter: { type: 'select', options: TYPE_FILTER_OPTIONS },
    },
    {
      key: 'client',
      header: 'Client',
      cell: (q) => q.client_name || '—',
      filter: { type: 'text', placeholder: 'Rechercher un client...' },
      mobile: 'subtitle',
    },
    {
      key: 'date',
      header: 'Date',
      cell: (q) => <DateText value={q.issue_date} />,
      filter: { type: 'date-range' },
    },
    {
      key: 'total',
      header: 'Total HT',
      align: 'right',
      cell: (q) => <Money value={q.subtotal_ht} />,
      mobile: 'amount',
    },
    {
      key: 'status',
      header: 'Statut',
      cell: (q) => <StatusBadge kind="quote" status={q.status} />,
      filter: { type: 'multi-select', options: statusOptions('quote') },
      mobile: 'badge',
    },
  ]
}

/** Valeurs de DataList -> filtres types de lib/quotes. */
export function toQuoteFilters(values: FilterValues): QuoteFilters {
  const text = (k: string) => (typeof values[k] === 'string' ? (values[k] as string) : '')
  const list = (k: string) => (Array.isArray(values[k]) ? (values[k] as string[]) : [])
  return { number: text('number'), type: text('type'), client: text('client'), date: list('date'), status: list('status') }
}
