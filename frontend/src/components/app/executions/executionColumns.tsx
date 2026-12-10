// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes des listes de documents d'execution (page Suivi et section Suivi
// d'un contrat) : memes colonnes, memes cartes mobiles.

import { DateText, Money, StatusBadge, ToneBadge, type DataColumn } from '@/components/blocks'
import { execTypeLabel, type Execution } from '@/lib/executions'
import { toAmount } from '@/lib/money'
import { statusOptions } from '@/lib/status'

export function executionColumns(withFilters: boolean): DataColumn<Execution>[] {
  return [
    {
      key: 'number',
      header: 'N°',
      cell: (e) => e.number,
      filter: withFilters ? { type: 'text', placeholder: 'Numéro ou client...' } : undefined,
      mobile: 'title',
      className: 'whitespace-nowrap',
    },
    { key: 'client', header: 'Client', cell: (e) => e.client_name || '—', mobile: 'subtitle' },
    { key: 'type', header: 'Type', cell: (e) => <ToneBadge tone="neutral">{execTypeLabel(e.exec_type)}</ToneBadge>, mobile: 'meta' },
    { key: 'period', header: 'Période', cell: (e) => e.period_label || '—', mobile: 'hidden' },
    { key: 'date', header: 'Date', cell: (e) => <DateText value={e.created_at} />, mobile: 'meta' },
    { key: 'total', header: 'Montant HT', align: 'right', cell: (e) => <Money value={toAmount(e.subtotal_ht)} />, mobile: 'amount' },
    {
      key: 'status',
      header: 'Statut',
      cell: (e) => <StatusBadge kind="execution" status={e.status} />,
      filter: withFilters ? { type: 'select', options: statusOptions('execution') } : undefined,
      mobile: 'badge',
    },
  ]
}
