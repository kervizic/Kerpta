// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Outils communs des apercus /kit?ecran=... : sans import de page, pour que
// les apercus d'entree ne chargent pas les pages de la coque.

import { toISODate } from '@/components/blocks'
import { toCents } from '@/lib/money'

/** Seul chemin autorise : un apercu ne s'active jamais dans /app. */
export const PREVIEW_PATH = '/kit'

/** Ecrans d'apercu de la navigation du lot 1 -> chemin affiche dans la coque. */
export const PREVIEW_PATHS: Record<'tableau-de-bord' | 'clients' | 'devis' | 'factures' | 'suivi' | 'contrats', string> = {
  'tableau-de-bord': '/app',
  clients: '/app/clients',
  devis: '/app/devis',
  factures: '/app/factures',
  suivi: '/app/suivi',
  contrats: '/app/contrats',
}

type NavScreen = keyof typeof PREVIEW_PATHS

/** Ecran d'apercu qui sait afficher cette adresse applicative, ou null. */
function previewScreenOf(appHref: string): NavScreen | null {
  const path = appHref.split('?')[0]
  const screens = Object.keys(PREVIEW_PATHS) as NavScreen[]
  return screens.find((s) => path === PREVIEW_PATHS[s] || (s !== 'tableau-de-bord' && path.startsWith(PREVIEW_PATHS[s] + '/'))) ?? null
}

/** /kit?ecran=<ecran>&adresse=<adresse encodee>, adresse omise si c'est le chemin de l'ecran ; null sans apercu. */
export function previewHref(appHref: string): string | null {
  const screen = previewScreenOf(appHref)
  if (screen === null) return null
  const base = `${PREVIEW_PATH}?ecran=${screen}`
  return appHref === PREVIEW_PATHS[screen] ? base : `${base}&adresse=${encodeURIComponent(appHref)}`
}

/** Adresse applicative d'un apercu : &adresse= si elle appartient a l'ecran, sinon le chemin de l'ecran. */
export function previewAppHref(search: string): string {
  const query = new URLSearchParams(search)
  const screen = query.get('ecran') ?? ''
  const adresse = query.get('adresse')
  if (adresse && previewScreenOf(adresse) === screen) return adresse
  return Object.hasOwn(PREVIEW_PATHS, screen) ? PREVIEW_PATHS[screen as NavScreen] : PREVIEW_PATHS['tableau-de-bord']
}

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
