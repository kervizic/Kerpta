// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes des listes du tableau de bord : factures a encaisser et devis en
// attente. Montant affiche : le total TTC enregistre du document, rien d'autre.

import { DateText, Money, StatusBadge, ToneBadge, type DataColumn } from '@/components/blocks'
import { isPastDate } from '@/lib/dashboard'
import { invoiceNumber, type Invoice } from '@/lib/invoices'
import { toAmount } from '@/lib/money'
import type { Quote } from '@/lib/quotes'
import type { Tone } from '@/lib/status'

/** Date suivie d'une marque si elle est passee (comparee a today 'YYYY-MM-DD'). */
function DateWithFlag({ date, today, flag, tone }: { date: string | null | undefined; today: string; flag: string; tone: Tone }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <DateText value={date} />
      {isPastDate(date, today) && <ToneBadge tone={tone}>{flag}</ToneBadge>}
    </span>
  )
}

export function receivableColumns(today: string): DataColumn<Invoice>[] {
  return [
    { key: 'number', header: 'N°', cell: invoiceNumber, mobile: 'title', className: 'whitespace-nowrap' },
    { key: 'client', header: 'Client', cell: (inv) => inv.client_name || '—', mobile: 'subtitle' },
    {
      key: 'due',
      header: 'Échéance',
      cell: (inv) => <DateWithFlag date={inv.due_date} today={today} flag="Échéance dépassée" tone="danger" />,
    },
    { key: 'total', header: 'Total TTC', align: 'right', cell: (inv) => <Money value={toAmount(inv.total_ttc)} />, mobile: 'amount' },
    { key: 'status', header: 'Statut', cell: (inv) => <StatusBadge kind="invoice" status={inv.status} />, mobile: 'badge' },
  ]
}

export function pendingQuoteColumns(today: string): DataColumn<Quote>[] {
  return [
    { key: 'number', header: 'N°', cell: (q) => q.number, mobile: 'title', className: 'whitespace-nowrap' },
    { key: 'client', header: 'Client', cell: (q) => q.client_name || '—', mobile: 'subtitle' },
    {
      key: 'expiry',
      header: 'Validité',
      cell: (q) => <DateWithFlag date={q.expiry_date} today={today} flag="Validité dépassée" tone="warning" />,
    },
    { key: 'total', header: 'Total TTC', align: 'right', cell: (q) => <Money value={q.total_ttc} />, mobile: 'amount' },
  ]
}
