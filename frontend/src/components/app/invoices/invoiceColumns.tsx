// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes et filtres de la liste des factures (desktop et cartes mobiles).

import { DateText, Money, StatusBadge, type DataColumn, type FilterValues } from '@/components/blocks'
import { invoiceNumber, invoiceTypeLabel, type Invoice, type InvoiceFilters } from '@/lib/invoices'
import { toAmount } from '@/lib/money'
import { statusOptions } from '@/lib/status'

export const INVOICE_COLUMNS: DataColumn<Invoice>[] = [
  {
    key: 'number',
    header: 'N°',
    cell: invoiceNumber,
    filter: { type: 'text', placeholder: 'Rechercher un numéro...' },
    mobile: 'title',
    className: 'whitespace-nowrap',
  },
  {
    key: 'type',
    header: 'Type',
    cell: invoiceTypeLabel,
    filter: {
      type: 'select',
      options: [
        { value: 'false', label: 'Facture' },
        { value: 'true', label: 'Avoir' },
      ],
    },
    mobile: 'meta',
  },
  {
    key: 'client',
    header: 'Client',
    cell: (inv) => inv.client_name || '—',
    filter: { type: 'text', placeholder: 'Rechercher un client...' },
    mobile: 'subtitle',
  },
  {
    key: 'date',
    header: 'Date',
    cell: (inv) => <DateText value={inv.issue_date} />,
    filter: { type: 'date-range' },
    mobile: 'meta',
  },
  { key: 'due', header: 'Échéance', cell: (inv) => <DateText value={inv.due_date} />, mobile: 'hidden' },
  { key: 'total', header: 'Total TTC', align: 'right', cell: (inv) => <Money value={toAmount(inv.total_ttc)} />, mobile: 'amount' },
  {
    key: 'payment',
    header: 'Payé',
    align: 'right',
    cell: (inv) => <Money value={toAmount(inv.amount_paid)} />,
    filter: {
      type: 'select',
      options: [
        { value: 'no', label: 'Non' },
        { value: 'partial', label: 'Partiellement' },
        { value: 'yes', label: 'Oui' },
      ],
    },
    mobile: 'hidden',
  },
  {
    key: 'status',
    header: 'Statut',
    cell: (inv) => <StatusBadge kind="invoice" status={inv.status} />,
    filter: { type: 'multi-select', options: statusOptions('invoice') },
    mobile: 'badge',
  },
]

/** Valeurs de DataList -> filtres types de lib/invoices. */
export function toInvoiceFilters(values: FilterValues): InvoiceFilters {
  const text = (k: string) => (typeof values[k] === 'string' ? (values[k] as string) : '')
  const list = (k: string) => (Array.isArray(values[k]) ? (values[k] as string[]) : [])
  return {
    number: text('number'),
    type: text('type'),
    client: text('client'),
    date: list('date'),
    payment: text('payment'),
    status: list('status'),
  }
}
