// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Import IA : envoi d'un fichier (l'extraction tourne en tache de fond,
// Celery), liste et detail des imports, sauvegarde automatique, validation,
// rejet, suppression, import des lignes dans le catalogue, fichier source et
// recherches du mapping de lignes (articles, lignes de devis, devis complets).
// Memes routes et memes charges utiles que l'ancienne ImportsPage / LineMapper.

import { useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import {
  bestSuggestions,
  buildCatalogImportPayload,
  buildImportListParams,
  buildImportPatch,
  buildValidatePayload,
  filterImportsByStatus,
  isExtracting,
  type CatalogSuggestionEntry,
  type ImportForm,
  type ImportItem,
  type ImportListQuery,
  type ImportListResponse,
  type LineAction,
  type MappedLine,
  type MapperProduct,
  type QuoteDetailLine,
  type QuoteLineResult,
  type QuoteWithLines,
} from '@/lib/imports'
import { useOrgScope } from './useOrgScope'

const IMPORTS = 'imports'
/** Rafraichissement de la liste tant qu'une extraction est en cours. */
const EXTRACTING_REFRESH_MS = 5000
/** Delai de saisie avant les recherches du mapping. */
const SEARCH_DEBOUNCE_MS = 300
/** Statuts des devis proposes au mapping. */
const QUOTE_STATUSES = 'draft,sent,accepted'

export function useExtractDocument() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.post('/ai/extract-document', form)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['imports'] }),
  })
}

export function useImportList(query: ImportListQuery) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [IMPORTS, org, 'list', query],
    queryFn: () => api.get<ImportListResponse>('/imports', buildImportListParams(query)),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => ((q.state.data?.items ?? []).some(isExtracting) ? EXTRACTING_REFRESH_MS : false),
  })
  return {
    ...result,
    rows: filterImportsByStatus(result.data?.items ?? [], query.statuses),
    total: result.data?.total ?? 0,
  }
}

export function useImport(id: string) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: [IMPORTS, org, 'detail', id],
    queryFn: () => api.get<ImportItem>(`/imports/${id}`),
    staleTime: 0,
  })
}

export interface ValidateImportInput {
  form: ImportForm
  detail: ImportItem
  mapped: readonly MappedLine[] | null
}

export function useImportMutations(id: string) {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  const onSuccess = () => qc.invalidateQueries({ queryKey: [IMPORTS, org] })
  return {
    /** Sauvegarde automatique : pas de relecture du detail (la saisie en cours ne doit pas bouger). */
    save: useMutation({
      mutationFn: ({ form, mapped }: { form: ImportForm; mapped: readonly MappedLine[] | null }) =>
        api.patch(`/imports/${id}`, buildImportPatch(form, mapped)),
      onSuccess: () => qc.invalidateQueries({ queryKey: [IMPORTS, org, 'list'] }),
    }),
    validate: useMutation({
      mutationFn: ({ form, detail, mapped }: ValidateImportInput) => api.post(`/imports/${id}/validate`, buildValidatePayload(form, detail, mapped)),
      onSuccess,
    }),
    reject: useMutation({ mutationFn: () => api.post(`/imports/${id}/reject`, {}), onSuccess }),
    remove: useMutation({ mutationFn: () => api.delete(`/imports/${id}`), onSuccess }),
    toCatalog: useMutation({
      mutationFn: ({ clientId, actions }: { clientId: string; actions: readonly LineAction[] }) =>
        api.post(`/imports/${id}/catalog`, buildCatalogImportPayload(clientId, actions)),
      onSuccess: () => {
        void onSuccess()
        void qc.invalidateQueries({ queryKey: ['catalog', org] })
      },
    }),
  }
}

/** Suggestions d'articles par ligne (section « Importer dans le catalogue » ouverte, client choisi). */
export function useCatalogSuggestions(importId: string, clientId: string, enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const query = useQuery({
    queryKey: [IMPORTS, org, 'suggestions', importId, clientId],
    queryFn: () => api.get<CatalogSuggestionEntry[]>(`/imports/${importId}/catalog-suggestions`, { client_id: clientId }),
    enabled: enabled && Boolean(clientId),
  })
  return { ...query, byLine: bestSuggestions(Array.isArray(query.data) ? query.data : []) }
}

/** Fichier source en URL locale (blob), charge a la demande et libere au demontage. */
export function useImportFile(importId: string, enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const query = useQuery({
    queryKey: [IMPORTS, org, 'file', importId],
    queryFn: () => api.blob(`/imports/${importId}/file`),
    enabled,
    staleTime: Infinity,
  })
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!query.data) return
    const objectUrl = URL.createObjectURL(query.data)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [query.data])
  return { url, isLoading: query.isLoading && enabled, isError: query.isError }
}

function useDebounced(value: string): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [value])
  return debounced
}

/**
 * Recherche d'une ligne IA : catalogue general et articles du client (des
 * 1 caractere, 10 resultats) et lignes de devis du client (toujours chargees, 20).
 */
export function useLineSearch(query: string, clientId: string | null, enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const q = useDebounced(query.trim())
  const catalog = useQuery({
    queryKey: ['catalog', org, 'mapper', q],
    queryFn: async () => (await api.get<{ items: MapperProduct[] }>('/catalog/products', { search: q, page_size: 10 })).items ?? [],
    enabled: enabled && q.length >= 1,
  })
  const client = useQuery({
    queryKey: ['catalog', org, 'mapper', q, clientId],
    queryFn: async () =>
      (await api.get<{ items: MapperProduct[] }>('/catalog/products', { search: q, client_id: clientId, page_size: 10 })).items ?? [],
    enabled: enabled && q.length >= 1 && Boolean(clientId),
  })
  const quoteLines = useQuery({
    queryKey: ['quotes', org, 'lines', q, clientId],
    queryFn: async () => {
      const params: Record<string, string> = { client_id: clientId as string, status: QUOTE_STATUSES, page_size: '20' }
      if (q) params.search = q
      return (await api.get<{ items: QuoteLineResult[] }>('/quotes/lines', params)).items ?? []
    },
    enabled: enabled && Boolean(clientId),
  })
  return {
    catalog: q.length >= 1 ? (catalog.data ?? []) : [],
    client: q.length >= 1 && clientId ? (client.data ?? []) : [],
    quoteLines: clientId ? (quoteLines.data ?? []) : [],
    loading: catalog.isFetching || client.isFetching || quoteLines.isFetching,
  }
}

/** « Importer un devis » : 10 devis du client (recherche), chacun avec ses lignes. */
export function useQuotesWithLines(search: string, clientId: string | null, enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const q = useDebounced(search.trim())
  return useQuery({
    queryKey: ['quotes', org, 'mapper', q, clientId],
    queryFn: async (): Promise<QuoteWithLines[]> => {
      const params: Record<string, string> = { page_size: '10', status: QUOTE_STATUSES }
      if (clientId) params.client_id = clientId
      if (q) params.search = q
      const res = await api.get<{ items: Omit<QuoteWithLines, 'lines'>[] }>('/quotes', params)
      return Promise.all(
        (res.items ?? []).map(async (quote) => {
          try {
            const detail = await api.get<{ lines: QuoteDetailLine[] }>(`/quotes/${quote.id}`)
            return { ...quote, lines: detail.lines ?? [] }
          } catch {
            return { ...quote, lines: [] }
          }
        }),
      )
    },
    enabled,
  })
}
