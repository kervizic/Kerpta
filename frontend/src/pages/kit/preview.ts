// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Outils communs des apercus /kit?ecran=... : sans import de page, pour que
// les apercus d'entree ne chargent pas les pages de la coque.

import { toISODate } from '@/components/blocks'
import { toCents } from '@/lib/money'

/** Seul chemin autorise : un apercu ne s'active jamais dans /app. */
export const PREVIEW_PATH = '/kit'

/** Etat demande par &etat=, ou le premier de la table si absent ou inconnu. */
export function pickState<T>(states: Record<string, T>, etat: string | null): T {
  return etat !== null && Object.hasOwn(states, etat) ? states[etat] : Object.values(states)[0]
}

/** Date 'YYYY-MM-DD' a `days` jours d'aujourd'hui (echeances et validites fictives). */
export function fromToday(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return toISODate(date)
}

// Statut affiche calcule comme le serveur (services/display_status.py, spec
// statuts-derives), pour l'adaptateur factice seulement : l'application, elle,
// affiche le statut rendu par l'API sans jamais le deriver. `today` : 'YYYY-MM-DD'.

export function previewQuoteStatus(q: { status: string; expiry_date?: string | null }, today: string): string {
  if (q.status !== 'sent' && q.status !== 'expired') return q.status
  return q.expiry_date && q.expiry_date < today ? 'expired' : 'sent'
}

export function previewInvoiceStatus(
  inv: { status: string; is_credit_note: boolean; due_date: string | null; total_ttc: number | string; amount_paid: number | string },
  today: string,
): string {
  if (inv.is_credit_note || !['sent', 'partial', 'overdue'].includes(inv.status)) return inv.status
  const total = toCents(inv.total_ttc)
  const paid = toCents(inv.amount_paid)
  if (total > 0n && paid < total && inv.due_date && inv.due_date < today) return 'overdue'
  if (paid > 0n && paid < total) return 'partial'
  return 'sent'
}
