// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Tableau de bord : regles pures. Aucun montant n'est calcule ici, le tableau
// de bord n'affiche que des documents et leur nombre.

/** Nombre de documents listes par section. */
export const DASHBOARD_LIST_SIZE = 5

/** Statuts d'une facture a encaisser. */
export const RECEIVABLE_STATUSES = ['sent', 'partial', 'overdue'] as const

/** Date 'YYYY-MM-DD' strictement anterieure a today 'YYYY-MM-DD' ; null -> false. */
export function isPastDate(date: string | null | undefined, today: string): boolean {
  return !!date && date < today
}

/** Fusion de listes, tri created_at decroissant (null en dernier), size premiers. */
export function mostRecent<T extends { created_at: string | null }>(lists: readonly (readonly T[])[], size: number): T[] {
  return lists
    .flat()
    .sort((a, b) => {
      if (a.created_at === b.created_at) return 0
      if (a.created_at === null) return 1
      if (b.created_at === null) return -1
      return a.created_at < b.created_at ? 1 : -1
    })
    .slice(0, size)
}

/** '1 devis en brouillon', '2 factures validées' (0 et 1 au singulier). */
export function countLabel(n: number, singular: string, plural: string): string {
  return `${n} ${n > 1 ? plural : singular}`
}
