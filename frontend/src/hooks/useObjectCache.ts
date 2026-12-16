// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ouverture immediate d'un objet (docs/usine/fluidite/spec.md, B1.4, B1.8) :
// ce que les listes en cache savaient de lui, et preparation de son detail
// au survol, au focus ou au toucher d'une ligne ou d'un lien ; ecritures
// immediates (B1.9).

import { useState } from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { detailKey, findListed, PREFETCH_FRESH_MS, shouldPrefetch, type DetailRoot } from '@/lib/queryCache'
import { useOffline } from '@/stores/connectionStore'
import { useOrgScope } from './useOrgScope'

/** Objet lu une fois a l'ouverture dans les listes en cache de la societe active (findListed). */
export function useListed<T extends { id: string }>(root: DetailRoot, id: string | null): T | null {
  const qc = useQueryClient()
  const org = useOrgScope()
  const [listed] = useState(() => (id ? findListed<T>(qc.getQueriesData({ queryKey: [root, org] }), root, org, id) : null))
  return listed
}

/** Preparation : lecture du detail sous la cle de l'ecran, si elle n'est pas fraiche (moins de 30 s). */
export function usePrefetchDetail(root: DetailRoot, url: (id: string) => string): (id: string) => void {
  const qc = useQueryClient()
  const api = useApi()
  const org = useOrgScope()
  const offline = useOffline()
  return (id: string) => {
    const queryKey = detailKey(root, org, id)
    const updatedAt = qc.getQueryState(queryKey)?.dataUpdatedAt
    if (!shouldPrefetch({ offline, updatedAt, now: Date.now() })) return
    void qc.prefetchQuery({ queryKey, queryFn: () => api.get(url(id)), staleTime: PREFETCH_FRESH_MS })
  }
}

/**
 * Ecriture immediate (archiver, fiche client, contacts ; B1.9) : lectures de `queryKey`
 * annulees, donnees modifiees aussitot, remises a l'identique sur refus, puis relecture
 * de `refetchKey`. Les autres ecritures attendent le serveur et ne s'en servent pas.
 */
export function immediateWrite<V, D>(
  qc: QueryClient,
  queryKey: QueryKey,
  apply: (data: D | undefined, vars: V) => D | undefined,
  refetchKey: QueryKey = queryKey,
) {
  return {
    onMutate: async (vars: V) => {
      await qc.cancelQueries({ queryKey })
      const previous = qc.getQueriesData<D>({ queryKey })
      qc.setQueriesData<D>({ queryKey }, (data) => apply(data, vars))
      return { previous }
    },
    onError: (_err: unknown, _vars: V, context: { previous: [QueryKey, D | undefined][] } | undefined) =>
      context?.previous.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: refetchKey }),
  }
}
