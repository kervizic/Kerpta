// Kerpta - Configuration TanStack Query + hooks centralises
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { QueryClient } from '@tanstack/react-query'

/** Demarrage de l'onglet : une donnee recue avant vient d'une copie, pas du serveur (fluidite, B1.7). */
export const TAB_STARTED_AT = Date.now()

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,        // 30s avant refetch en arriere-plan
      gcTime: 24 * 60 * 60_000, // 24 h de memoire de l'onglet (docs/usine/fluidite/spec.md, B1.3)
      refetchOnWindowFocus: true,
      retry: 1,
    },
    // Une ecriture n'est jamais mise en pause pour partir au retour du reseau (B2.7).
    mutations: { networkMode: 'always' },
  },
})
