// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes de la liste des contrats et de la liste des devis d'un contrat.

import { DateText, Money, StatusBadge, type DataColumn, type FilterValues } from '@/components/blocks'
import { CONTRACT_TYPE_FILTER, contractTypeLabel, type Contract, type ContractFilters, type ContractQuote } from '@/lib/contracts'
import { toAmount } from '@/lib/money'
import { quoteTypeLabel } from '@/lib/quotes'
import { statusOptions } from '@/lib/status'

export const CONTRACT_COLUMNS: DataColumn<Contract>[] = [
  {
    key: 'reference',
    header: 'Réf.',
    cell: (c) => c.reference,
    filter: { type: 'text', placeholder: 'Rechercher une référence...' },
    mobile: 'title',
    className: 'whitespace-nowrap',
  },
  {
    key: 'client',
    header: 'Client',
    cell: (c) => c.client_name || '—',
    filter: { type: 'text', placeholder: 'Rechercher un client...' },
    mobile: 'subtitle',
  },
  {
    key: 'type',
    header: 'Type',
    cell: (c) => contractTypeLabel(c.contract_type),
    filter: { type: 'select', options: CONTRACT_TYPE_FILTER },
    mobile: 'meta',
  },
  { key: 'budget', header: 'Budget', align: 'right', cell: (c) => <Money value={toAmount(c.total_budget)} />, mobile: 'amount' },
  { key: 'invoiced', header: 'Facturé', align: 'right', cell: (c) => <Money value={toAmount(c.total_invoiced)} />, mobile: 'hidden' },
  {
    key: 'status',
    header: 'Statut',
    cell: (c) => <StatusBadge kind="contract" status={c.status} />,
    filter: { type: 'multi-select', options: statusOptions('contract') },
    mobile: 'badge',
  },
]

export function toContractFilters(values: FilterValues): ContractFilters {
  const text = (k: string) => (typeof values[k] === 'string' ? (values[k] as string) : '')
  const list = (k: string) => (Array.isArray(values[k]) ? (values[k] as string[]) : [])
  return { reference: text('reference'), client: text('client'), type: text('type'), status: list('status') }
}

/** Devis lies a un contrat : statut au registre des devis (l'ancien ecran prenait celui des contrats). */
export function contractQuoteColumns(typeLabels: Record<string, string>): DataColumn<ContractQuote>[] {
  return [
    { key: 'number', header: 'N°', cell: (q) => q.number, mobile: 'title', className: 'whitespace-nowrap' },
    { key: 'type', header: 'Type', cell: (q) => quoteTypeLabel(q, typeLabels), mobile: 'meta' },
    { key: 'date', header: 'Date', cell: (q) => <DateText value={q.issue_date} />, mobile: 'meta' },
    { key: 'total', header: 'Total HT', align: 'right', cell: (q) => <Money value={toAmount(q.subtotal_ht)} />, mobile: 'amount' },
    { key: 'status', header: 'Statut', cell: (q) => <StatusBadge kind="quote" status={q.status} />, mobile: 'badge' },
  ]
}
