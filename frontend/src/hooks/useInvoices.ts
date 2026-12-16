// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Factures : lecture (liste, detail) et ecritures (enregistrement, validation,
// envoi, paiement, avoir, actions groupees) en TanStack Query.
// Memes routes et memes charges utiles que l'ancienne InvoicesPage.

import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { DASHBOARD_LIST_SIZE, mergeStatusLists, RECEIVABLE_STATUSES } from '@/lib/dashboard'
import {
  buildInvoiceListParams,
  buildInvoicePayload,
  filterInvoices,
  invoiceBatchPdfFilename,
  type Invoice,
  type InvoiceDetail,
  type InvoiceForm,
  type InvoiceListQuery,
  type InvoiceListResponse,
} from '@/lib/invoices'
import { invoiceStart } from '@/lib/objectStart'
import { detailKey, withoutRows } from '@/lib/queryCache'
import { immediateWrite, useListed, usePrefetchDetail } from './useObjectCache'
import { useOrgScope } from './useOrgScope'
import { createMissingProducts } from './useProducts'

const INVOICES = 'invoices' as const

export function useInvoiceList(query: InvoiceListQuery) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [INVOICES, org, 'list', query],
    queryFn: () => api.get<InvoiceListResponse>('/invoices', buildInvoiceListParams(query)),
    placeholderData: keepPreviousData,
  })
  return {
    ...result,
    rows: filterInvoices(result.data?.items ?? [], query.filters),
    total: result.data?.total ?? 0,
  }
}

export function useInvoice(id: string | null) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: detailKey(INVOICES, org, id ?? ''),
    queryFn: () => api.get<InvoiceDetail>(`/invoices/${id}`),
    enabled: Boolean(id),
    staleTime: 0,
  })
}

/** Donnee de depart d'une facture ou d'un avoir ouvert : ce que les listes en cache savaient de lui. */
export function useInvoiceStart(id: string | null) {
  return invoiceStart(useListed<Invoice>(INVOICES, id))
}

/** Preparation du detail d'une facture (survol, focus, toucher d'une ligne). */
export function usePrefetchInvoice() {
  return usePrefetchDetail(INVOICES, (id) => `/invoices/${id}`)
}

/**
 * Tableau de bord : factures a encaisser (hors avoirs), une requete par statut.
 * Cle sous 'invoices' : toute mutation de facture la rafraichit.
 */
export function useReceivables(enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const results = useQueries({
    queries: RECEIVABLE_STATUSES.map((status) => ({
      queryKey: [INVOICES, org, 'summary', 'receivable', status],
      queryFn: () =>
        api.get<InvoiceListResponse>('/invoices', { status, is_credit_note: false, page_size: DASHBOARD_LIST_SIZE }),
      enabled,
    })),
  })
  return { ...mergeStatusLists(results, DASHBOARD_LIST_SIZE), results }
}

/** Tableau de bord : nombre de factures d'un statut, avoirs compris (comme la page Factures). */
export function useInvoiceCount(status: 'draft' | 'validated', enabled: boolean) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [INVOICES, org, 'summary', 'count', status],
    queryFn: () => api.get<InvoiceListResponse>('/invoices', { status, page_size: 1 }),
    enabled,
  })
  return { count: result.data?.total, isLoading: result.isLoading, isError: result.isError, refetch: result.refetch }
}

/** La facture est enregistree mais la validation qui suivait a echoue. */
export class InvoiceFollowUpError extends Error {
  readonly original: unknown
  constructor(original: unknown) {
    super('follow-up failed')
    this.original = original
  }
}

export interface SaveInvoiceInput {
  invoiceId: string | null
  form: InvoiceForm
  /** Valider apres l'enregistrement (bouton « Valider »). */
  validate: boolean
}

export function useSaveInvoice() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ invoiceId, form, validate }: SaveInvoiceInput) => {
      const lines = await createMissingProducts(api, form.lines)
      const payload = buildInvoicePayload({ ...form, lines })
      let id: string
      if (invoiceId) {
        await api.patch(`/invoices/${invoiceId}`, payload)
        id = invoiceId
      } else {
        id = (await api.post<{ id: string }>('/invoices', payload)).id
      }
      if (validate) {
        try {
          await api.post(`/invoices/${id}/validate`)
        } catch (err) {
          throw new InvoiceFollowUpError(err)
        }
      }
      return { id }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [INVOICES] }),
  })
}

export type InvoiceAction = 'send' | 'mark-paid' | 'credit-note'

/** Suivi d'une facture emise : envoyer, marquer payee, creer un avoir (rend l'`id` de l'avoir cree). */
export function useInvoiceAction() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: InvoiceAction }) => api.post<{ id?: string } | undefined>(`/invoices/${id}/${action}`),
    onSettled: () => qc.invalidateQueries({ queryKey: [INVOICES] }),
  })
}

/** Actions groupees de la liste. */
export function useInvoiceBatch() {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  const archive = useMutation({
    mutationFn: ({ ids, archive }: { ids: string[]; archive: boolean }) => api.post('/invoices/batch/archive', { ids, archive }),
    // Les lignes quittent les listes aussitot ; elles reviennent si le serveur refuse (B1.9).
    ...immediateWrite<{ ids: string[]; archive: boolean }, InvoiceListResponse>(qc, [INVOICES, org, 'list'], (data, { ids }) => withoutRows(data, ids), [INVOICES]),
  })
  const pdf = useMutation({
    mutationFn: (ids: string[]) => api.postDownload('/invoices/batch/pdf', { ids }, invoiceBatchPdfFilename),
  })
  return { archive, pdf }
}

/** PDF d'une facture (definitive, ou proforma tant qu'elle est en brouillon). */
export function useInvoicePdf() {
  const api = useApi()
  return (id: string, filename: string, proforma = false) =>
    api.download(`/invoices/${id}/pdf?${proforma ? 'proforma=true&' : ''}download=1`, filename)
}

/** Rechargement de la liste (apres un import IA). */
export function useInvalidateInvoices() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: [INVOICES] })
}
