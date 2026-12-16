// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Devis : lecture (liste, detail) et ecritures (enregistrement, envoi,
// acceptation, facturation, duplication, actions groupees) en TanStack Query.
// Memes routes et memes charges utiles que l'ancienne QuotesPage.

import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { DASHBOARD_LIST_SIZE, mergeStatusLists, PENDING_QUOTE_STATUSES } from '@/lib/dashboard'
import {
  batchPdfFilename,
  buildQuoteListParams,
  buildQuotePayload,
  filterByStatuses,
  type Quote,
  type QuoteDetail,
  type QuoteForm,
  type QuoteListQuery,
  type QuoteListResponse,
} from '@/lib/quotes'
import { quoteStart } from '@/lib/objectStart'
import { detailKey, withoutRows } from '@/lib/queryCache'
import { immediateWrite, useListed, usePrefetchDetail } from './useObjectCache'
import { useOrgScope } from './useOrgScope'
import { createMissingProducts } from './useProducts'

const QUOTES = 'quotes' as const

export function useQuoteList(query: QuoteListQuery) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [QUOTES, org, 'list', query],
    queryFn: () => api.get<QuoteListResponse>('/quotes', buildQuoteListParams(query)),
    placeholderData: keepPreviousData,
  })
  return {
    ...result,
    rows: filterByStatuses(result.data?.items ?? [], query.filters.status),
    total: result.data?.total ?? 0,
  }
}

export function useQuote(id: string | null) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: detailKey(QUOTES, org, id ?? ''),
    queryFn: () => api.get<QuoteDetail>(`/quotes/${id}`),
    enabled: Boolean(id),
    staleTime: 0,
  })
}

/** Donnee de depart d'un devis ouvert : ce que les listes en cache savaient de lui. */
export function useQuoteStart(id: string | null) {
  return quoteStart(useListed<Quote>(QUOTES, id))
}

/** Preparation du detail d'un devis (survol, focus, toucher d'une ligne). */
export function usePrefetchQuote() {
  return usePrefetchDetail(QUOTES, (id) => `/quotes/${id}`)
}

/**
 * Tableau de bord : devis en attente de reponse (envoyes ou expires), une requete par statut.
 * Cle sous 'quotes' : toute mutation de devis la rafraichit.
 */
export function usePendingQuotes(enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const results = useQueries({
    queries: PENDING_QUOTE_STATUSES.map((status) => ({
      queryKey: [QUOTES, org, 'summary', 'pending', status],
      queryFn: () => api.get<QuoteListResponse>('/quotes', { status, page_size: DASHBOARD_LIST_SIZE }),
      enabled,
    })),
  })
  return { ...mergeStatusLists(results, DASHBOARD_LIST_SIZE), results }
}

/** Tableau de bord : nombre de devis d'un statut. */
export function useQuoteCount(status: 'draft', enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [QUOTES, org, 'summary', 'count', status],
    queryFn: () => api.get<QuoteListResponse>('/quotes', { status, page_size: 1 }),
    enabled,
  })
  return { count: result.data?.total, isLoading: result.isLoading, isError: result.isError, refetch: result.refetch }
}

/** Suite donnee a l'enregistrement. */
export type QuoteFollowUp =
  | { kind: 'none' }
  | { kind: 'send' }
  | { kind: 'pdf' }
  | { kind: 'accept'; clientReference: string }
  | { kind: 'invoice'; clientReference: string }

/** Le devis est enregistre (id connu) mais l'action qui suivait a echoue. */
export class QuoteFollowUpError extends Error {
  readonly quoteId: string
  readonly original: unknown
  constructor(quoteId: string, original: unknown) {
    super('follow-up failed')
    this.quoteId = quoteId
    this.original = original
  }
}

export interface SaveQuoteInput {
  quoteId: string | null
  form: QuoteForm
  followUp: QuoteFollowUp
}

export function useSaveQuote() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ quoteId, form, followUp }: SaveQuoteInput) => {
      const withProducts = { ...form, lines: await createMissingProducts(api, form.lines) }
      const payload = buildQuotePayload(withProducts)
      let savedId: string
      if (quoteId) {
        await api.patch(`/quotes/${quoteId}`, payload)
        savedId = quoteId
      } else {
        savedId = (await api.post<{ id: string; number: string }>('/quotes', payload)).id
      }

      const body = 'clientReference' in followUp ? { client_reference: followUp.clientReference || null } : undefined
      let invoiceId: string | undefined
      try {
        switch (followUp.kind) {
          case 'send':
            await api.post(`/quotes/${savedId}/send`)
            break
          case 'pdf':
            await api.download(`/quotes/${savedId}/pdf?download=1`, 'devis.pdf')
            break
          case 'accept':
            await api.post(`/quotes/${savedId}/accept`, body)
            break
          case 'invoice': {
            invoiceId = (await api.post<{ invoice_id?: string }>(`/quotes/${savedId}/invoice`, body))?.invoice_id
            break
          }
        }
      } catch (err) {
        throw new QuoteFollowUpError(savedId, err)
      }
      // Facturer : la facture creee, que l'ecran ouvre.
      return { id: savedId, form: withProducts, invoiceId }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [QUOTES] }),
  })
}

export function useDuplicateQuote() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.post(`/quotes/${id}/duplicate`, {}),
    onSettled: () => qc.invalidateQueries({ queryKey: [QUOTES] }),
  })
}

/** Actions groupees de la liste. */
export function useQuoteBatch() {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  const archive = useMutation({
    mutationFn: ({ ids, archive }: { ids: string[]; archive: boolean }) =>
      api.post('/quotes/batch/archive', { ids, archive }),
    // Les lignes quittent les listes aussitot ; elles reviennent si le serveur refuse (B1.9).
    ...immediateWrite<{ ids: string[]; archive: boolean }, QuoteListResponse>(qc, [QUOTES, org, 'list'], (data, { ids }) => withoutRows(data, ids), [QUOTES]),
  })
  const pdf = useMutation({
    mutationFn: (ids: string[]) => api.postDownload('/quotes/batch/pdf', { ids }, batchPdfFilename),
  })
  return { archive, pdf, pending: archive.isPending || pdf.isPending }
}

/** PDF d'un devis, nomme d'apres son numero. */
export function useQuotePdf() {
  const api = useApi()
  return (id: string, filename: string) => api.download(`/quotes/${id}/pdf?download=1`, filename)
}

/** Rechargement de la liste (apres un import IA). */
export function useInvalidateQuotes() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: [QUOTES] })
}
