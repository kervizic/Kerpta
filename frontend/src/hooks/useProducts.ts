// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Articles du catalogue pour l'editeur de lignes : recherche (2 caracteres
// minimum, 300 ms, 8 resultats, prix du client) et relecture d'un article.

import { useCallback, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ProductOption } from '@/components/blocks'
import { useApi, type ApiAdapter } from '@/lib/apiContext'
import { newProductPayload, type EditorLine } from '@/lib/documentLines'
import { useOrgScope } from './useOrgScope'

/** Article tel que renvoye par /catalog/products (prix parfois absent). */
export interface CatalogProduct {
  id: string
  reference: string | null
  name: string
  description: string | null
  unit: string | null
  unit_price: number | null
  vat_rate: number
}

/** Prix absent -> 0, comme l'ancien formulaire. */
export function toProductOption(p: CatalogProduct): ProductOption {
  return { ...p, unit_price: p.unit_price ?? 0 }
}

const MIN_QUERY = 2
const DEBOUNCE_MS = 300

export function useProductSearch(clientId: string | null) {
  const api = useApi()
  const org = useOrgScope()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [query])

  const result = useQuery({
    queryKey: ['catalog', org, 'search', debounced, clientId],
    queryFn: async () => {
      const params: Record<string, unknown> = { search: debounced, page_size: 8 }
      if (clientId) params.client_id = clientId
      return (await api.get<{ items: CatalogProduct[] }>('/catalog/products', params)).items
    },
    enabled: debounced.length >= MIN_QUERY,
  })
  const products = debounced.length >= MIN_QUERY ? (result.data ?? []).map(toProductOption) : []
  return { products, onQuery: setQuery }
}

/** Relecture d'un article (bouton « Actualiser depuis le catalogue »). */
export function useFetchProduct() {
  const api = useApi()
  return useCallback((id: string) => api.get<CatalogProduct>(`/catalog/products/${id}`), [api])
}

/**
 * Enregistrement d'un document : cree un article hors catalogue pour chaque
 * ligne decrite sans article, l'une apres l'autre ; un echec laisse la ligne
 * libre et n'empeche pas l'enregistrement (comportement d'origine).
 */
export async function createMissingProducts(api: ApiAdapter, lines: readonly EditorLine[]): Promise<EditorLine[]> {
  const result = [...lines]
  for (let i = 0; i < result.length; i++) {
    const l = result[i]
    if (l.product_id || !l.description.trim()) continue
    try {
      const created = await api.post<{ id: string }>('/catalog/products', newProductPayload(l))
      result[i] = { ...l, product_id: created.id }
    } catch {
      // On continue : le document est enregistre avec une ligne libre.
    }
  }
  return result
}
