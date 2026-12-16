// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnee de depart d'un objet ouvert (docs/usine/fluidite/spec.md, B1.4, B1.5) :
// ce que la liste savait du meme objet (titre, statut, client, TTC), jamais
// rien d'autre. Sans objet connu : titre provisoire, le reste vide.

import { invoiceTitle, type Invoice } from './invoices'
import { quoteTitle, type Quote } from './quotes'

export interface ObjectStart {
  title: string
  status: string | null
  clientName: string | null
  totalTtc: Quote['total_ttc'] | Invoice['total_ttc'] | null
}

const start = (title: string, listed?: { status: string; client_name: string | null; total_ttc: ObjectStart['totalTtc'] }): ObjectStart => ({
  title,
  status: listed?.status ?? null,
  clientName: listed?.client_name ?? null,
  totalTtc: listed?.total_ttc ?? null,
})

export function quoteStart(listed: Quote | null): ObjectStart {
  return listed ? start(quoteTitle(listed), listed) : start('Devis')
}

export function invoiceStart(listed: Invoice | null): ObjectStart {
  return listed ? start(invoiceTitle(listed), listed) : start('Facture')
}

export function clientStart(listed: { id: string; name: string } | null): ObjectStart {
  return start(listed?.name || 'Client')
}
