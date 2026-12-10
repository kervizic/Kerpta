// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Contrats : liste, detail et devis lies, en TanStack Query (lecture seule,
// comme l'ancien ecran). Les documents d'execution du contrat : useExecutions.

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import {
  buildContractListParams,
  filterContracts,
  type ContractDetail,
  type ContractFilters,
  type ContractListResponse,
  type ContractQuote,
} from '@/lib/contracts'
import { useOrgScope } from './useOrgScope'

const CONTRACTS = 'contracts'

export function useContractList(page: number, filters: ContractFilters) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [CONTRACTS, org, 'list', page, filters],
    queryFn: () => api.get<ContractListResponse>('/contracts', buildContractListParams(page, filters)),
    placeholderData: keepPreviousData,
  })
  return { ...result, rows: filterContracts(result.data?.items ?? [], filters), total: result.data?.total ?? 0 }
}

export function useContract(id: string | null) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: [CONTRACTS, org, 'detail', id],
    queryFn: () => api.get<ContractDetail>(`/contracts/${id}`),
    enabled: Boolean(id),
    staleTime: 0,
  })
}

export function useContractQuotes(id: string | null) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: [CONTRACTS, org, 'quotes', id],
    queryFn: () => api.get<ContractQuote[]>(`/contracts/${id}/quotes`),
    enabled: Boolean(id),
  })
}
