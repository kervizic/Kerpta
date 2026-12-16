// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ouverture immediate d'un objet (docs/usine/fluidite/spec.md, B1.4, B1.8) :
// ce que les listes en cache savaient de lui, et preparation de son detail
// au survol, au focus ou au toucher d'une ligne ou d'un lien.

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { detailKey, findListed, PREFETCH_FRESH_MS, shouldPrefetch, type DetailRoot } from '@/lib/queryCache'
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
  return (id: string) => {
    const queryKey = detailKey(root, org, id)
    const updatedAt = qc.getQueryState(queryKey)?.dataUpdatedAt
    // T1 : l'etat du navigateur ; l'etat de connexion de l'application arrive en T2.
    if (!shouldPrefetch({ offline: !navigator.onLine, updatedAt, now: Date.now() })) return
    void qc.prefetchQuery({ queryKey, queryFn: () => api.get(url(id)), staleTime: PREFETCH_FRESH_MS })
  }
}
