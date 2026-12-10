// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Outils communs des apercus /kit?ecran=... : sans import de page, pour que
// les apercus d'entree ne chargent pas les pages de la coque.

import { toISODate } from '@/components/blocks'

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
