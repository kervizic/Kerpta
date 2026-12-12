// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Tableau de bord : regles pures. Aucun montant n'est calcule ici, le tableau
// de bord n'affiche que des documents et leur nombre.

/** Nombre de documents listes par section. */
export const DASHBOARD_LIST_SIZE = 5

/** Statuts affiches (calcules par le serveur) d'une facture a encaisser. */
export const RECEIVABLE_STATUSES = ['sent', 'partial', 'overdue'] as const

/** Statuts affiches d'un devis en attente de reponse : un devis expire peut encore etre accepte. */
export const PENDING_QUOTE_STATUSES = ['sent', 'expired'] as const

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

/** Resultat d'une requete de liste par statut (forme rendue par useQueries). */
export interface StatusListResult<T> {
  data?: { items: T[]; total: number }
  isLoading: boolean
  isError: boolean
  refetch: () => unknown
}

/** Fusion des requetes d'une section : size documents les plus recents, nombre = somme des total. */
export function mergeStatusLists<T extends { created_at: string | null }>(results: readonly StatusListResult<T>[], size: number) {
  return {
    rows: mostRecent(results.map((r) => r.data?.items ?? []), size),
    count: results.reduce((n, r) => n + (r.data?.total ?? 0), 0),
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
    refetch: () => results.forEach((r) => void r.refetch()),
  }
}

/** '1 devis en brouillon', '2 factures validées' (0 et 1 au singulier). */
export function countLabel(n: number, singular: string, plural: string): string {
  return `${n} ${n > 1 ? plural : singular}`
}
