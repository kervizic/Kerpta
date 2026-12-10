// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Documents d'execution (Suivi) : lecture (liste, detail, documents d'un
// contrat) et ecritures (creation, modification d'un brouillon, validation,
// facturation, duplication, archivage, suppression) en TanStack Query.
// Chemins du routeur backend (l'ancienne page doublait le prefixe /api/v1).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import {
  buildExecutionListParams,
  buildExecutionPayload,
  type ExecutionDetail,
  type ExecutionForm,
  type ExecutionListQuery,
  type ExecutionListResponse,
} from '@/lib/executions'
import { useOrgScope } from './useOrgScope'

const EXECUTIONS = 'executions'

export function useExecutionList(query: ExecutionListQuery) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [EXECUTIONS, org, 'list', query],
    queryFn: () => api.get<ExecutionListResponse>('/executions', buildExecutionListParams(query)),
    placeholderData: keepPreviousData,
  })
  return { ...result, rows: result.data?.items ?? [], total: result.data?.total ?? 0, totalPages: result.data?.total_pages ?? 0 }
}

/** Documents d'execution d'un contrat (section Suivi du contrat). */
export function useContractExecutions(contractId: string | null, page: number) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [EXECUTIONS, org, 'contract', contractId, page],
    queryFn: () =>
      api.get<ExecutionListResponse>(`/contracts/${contractId}/executions`, { page, page_size: 25 }),
    enabled: Boolean(contractId),
    placeholderData: keepPreviousData,
  })
  return { ...result, rows: result.data?.items ?? [], total: result.data?.total ?? 0, totalPages: result.data?.total_pages ?? 0 }
}

export function useExecution(id: string | null | undefined) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: [EXECUTIONS, org, 'detail', id],
    queryFn: () => api.get<ExecutionDetail>(`/executions/${id}`),
    enabled: Boolean(id),
    staleTime: 0,
  })
}

/** L'enregistrement a reussi mais la validation qui suivait a echoue. */
export class ExecutionFollowUpError extends Error {
  readonly original: unknown
  constructor(original: unknown) {
    super('follow-up failed')
    this.original = original
  }
}

function useInvalidate() {
  const qc = useQueryClient()
  // Le contrat (budget, compteurs) depend aussi des documents d'execution.
  return () => Promise.all([qc.invalidateQueries({ queryKey: [EXECUTIONS] }), qc.invalidateQueries({ queryKey: ['contracts'] })])
}

export function useSaveExecution() {
  const api = useApi()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, form, validate }: { id: string | null; form: ExecutionForm; validate: boolean }) => {
      const payload = buildExecutionPayload(form, id === null)
      let savedId: string
      if (id) {
        await api.patch(`/executions/${id}`, payload)
        savedId = id
      } else {
        savedId = (await api.post<{ id: string }>('/executions', payload)).id
      }
      if (validate) {
        try {
          await api.post(`/executions/${savedId}/validate`, {})
        } catch (err) {
          throw new ExecutionFollowUpError(err)
        }
      }
      return { id: savedId }
    },
    onSettled: invalidate,
  })
}

export interface ExecutionInvoiceResult {
  invoices?: { invoice_id: string; invoice_number: string | null }[]
}

/** Actions d'un document : facturer, dupliquer, archiver, supprimer. */
export function useExecutionActions() {
  const api = useApi()
  const invalidate = useInvalidate()
  const options = { onSettled: invalidate }
  return {
    invoice: useMutation({ mutationFn: (id: string) => api.post<ExecutionInvoiceResult>(`/executions/${id}/invoice`, {}), ...options }),
    duplicate: useMutation({ mutationFn: (id: string) => api.post(`/executions/${id}/duplicate`, {}), ...options }),
    archive: useMutation({ mutationFn: (ids: string[]) => api.post('/executions/batch/archive', { ids, archive: true }), ...options }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/executions/${id}`), ...options }),
  }
}

/** Nouvelle situation d'un contrat a l'avancement (remplace l'ancienne route /situations). */
export function useCreateFromContract() {
  const api = useApi()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ contractId, periodLabel }: { contractId: string; periodLabel: string }) =>
      api.post<{ id: string; number: string }>(`/executions/from-contract/${contractId}`, {
        exec_type: 'progress',
        period_label: periodLabel || null,
      }),
    onSettled: invalidate,
  })
}
