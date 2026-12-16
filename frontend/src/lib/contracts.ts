// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Contrats : types de l'API et transformations pures (parametres de liste,
// filtres locaux, libelles). Routes : backend/app/api/routes/contracts.py.

import { toAmount } from './money'

type ApiAmount = number | string

export const CONTRACT_TYPES: Record<string, string> = {
  purchase_order: 'Bon de commande',
  fixed_price: 'Prix fixe',
  progress_billing: 'Avancement',
  recurring: 'Récurrent',
  employment: 'Travail',
  nda: 'NDA',
  other: 'Autre',
}

/** Types proposes au filtre (ceux de l'ancien ecran). */
export const CONTRACT_TYPE_FILTER = ['purchase_order', 'fixed_price', 'progress_billing', 'recurring'].map((value) => ({
  value,
  label: CONTRACT_TYPES[value],
}))

export function contractTypeLabel(type: string): string {
  return CONTRACT_TYPES[type] ?? type
}

export interface Contract {
  id: string
  reference: string
  client_name: string | null
  contract_type: string
  status: string
  title: string | null
  total_budget: ApiAmount
  total_invoiced: ApiAmount
  start_date: string | null
  end_date: string | null
  created_at: string | null
}

export interface ContractDetail extends Contract {
  client_id: string | null
  auto_renew: boolean
  renewal_notice_days: number
  bpu_quote_id: string | null
  remaining: ApiAmount
  progress_percent: ApiAmount
  quote_count: number
  execution_count: number
  invoice_count: number
  notes: string | null
}

export interface ContractQuote {
  id: string
  number: string
  document_type: string
  is_avenant: boolean
  avenant_number: number | null
  status: string
  subtotal_ht: ApiAmount
  total_ttc: ApiAmount
  issue_date: string
}

export interface ContractListResponse {
  items: Contract[]
  total: number
}

export const CONTRACT_PAGE_SIZE = 25

export interface ContractFilters {
  reference?: string
  client?: string
  /** Filtre client de l'adresse (`?client=`). */
  clientId?: string
  type?: string
  status?: string[]
}

/** Parametres de GET /contracts : type, statut s'il est seul, client de l'adresse. */
export function buildContractListParams(page: number, filters: ContractFilters): Record<string, string | number> {
  const params: Record<string, string | number> = { page }
  if (filters.type) params.contract_type = filters.type
  if (filters.status?.length === 1) params.status = filters.status[0]
  if (filters.clientId) params.client_id = filters.clientId
  return params
}

/** Reference, client et plusieurs statuts : filtres de la page recue (pas de parametre serveur). */
export function filterContracts(items: readonly Contract[], filters: ContractFilters): Contract[] {
  const ref = (filters.reference ?? '').toLowerCase()
  const client = (filters.client ?? '').toLowerCase()
  const statuses = filters.status ?? []
  return items.filter(
    (c) =>
      (!ref || c.reference.toLowerCase().includes(ref)) &&
      (!client || (c.client_name ?? '').toLowerCase().includes(client)) &&
      (statuses.length <= 1 || statuses.includes(c.status)),
  )
}

/** « Auto (30 j de préavis) » ou « Non ». */
export function renewalLabel(c: Pick<ContractDetail, 'auto_renew' | 'renewal_notice_days'>): string {
  return c.auto_renew ? `Auto (${c.renewal_notice_days} j de préavis)` : 'Non'
}

/** Nouvelle situation : contrat a l'avancement et actif (regle de l'ancien ecran). */
export function canCreateSituation(c: Pick<ContractDetail, 'contract_type' | 'status'>): boolean {
  return c.contract_type === 'progress_billing' && c.status === 'active'
}

export function contractProgress(c: Pick<ContractDetail, 'progress_percent'>): number {
  return toAmount(c.progress_percent)
}
