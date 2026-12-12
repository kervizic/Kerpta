// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes des listes du tableau de bord : factures a encaisser et devis en
// attente. Montant affiche : le total TTC enregistre du document, rien d'autre.

import { DateText, Money, StatusBadge, type DataColumn } from '@/components/blocks'
import { invoiceNumber, type Invoice } from '@/lib/invoices'
import { toAmount } from '@/lib/money'
import type { Quote } from '@/lib/quotes'

// Statuts affiches tels que le serveur les rend (« En retard », « Expiré ») :
// aucune comparaison de date dans le navigateur.

export function receivableColumns(): DataColumn<Invoice>[] {
  return [
    { key: 'number', header: 'N°', cell: invoiceNumber, mobile: 'title', className: 'whitespace-nowrap' },
    { key: 'client', header: 'Client', cell: (inv) => inv.client_name, mobile: 'subtitle' },
    { key: 'due', header: 'Échéance', cell: (inv) => <DateText value={inv.due_date} /> },
    { key: 'total', header: 'Total TTC', align: 'right', cell: (inv) => <Money value={toAmount(inv.total_ttc)} />, mobile: 'amount' },
    { key: 'status', header: 'Statut', cell: (inv) => <StatusBadge kind="invoice" status={inv.status} />, mobile: 'badge' },
  ]
}

export function pendingQuoteColumns(): DataColumn<Quote>[] {
  return [
    { key: 'number', header: 'N°', cell: (q) => q.number, mobile: 'title', className: 'whitespace-nowrap' },
    { key: 'client', header: 'Client', cell: (q) => q.client_name, mobile: 'subtitle' },
    { key: 'expiry', header: 'Validité', cell: (q) => <DateText value={q.expiry_date} /> },
    { key: 'total', header: 'Total TTC', align: 'right', cell: (q) => <Money value={q.total_ttc} />, mobile: 'amount' },
    { key: 'status', header: 'Statut', cell: (q) => <StatusBadge kind="quote" status={q.status} />, mobile: 'badge' },
  ]
}
