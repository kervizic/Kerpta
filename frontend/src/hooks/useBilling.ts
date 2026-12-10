// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees de reference de la facturation (profils, TVA, unites, colonnes,
// types de documents de devis). Memes routes et memes cles de cache que les
// pages de reglages : une modification la-bas rafraichit les devis.

import { useQuery } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { VAT_RATES } from '@/lib/money'
import { useOrgScope } from './useOrgScope'

export interface BillingProfile {
  id: string
  name: string
  is_default: boolean
  footer: string | null
  /** Champs utilises par les factures (reglement, coordonnees bancaires). */
  payment_terms?: number | null
  payment_term_type?: string | null
  payment_term_day?: number | null
  payment_method?: string | null
  bank_account_iban?: string | null
  bank_account_bic?: string | null
  bank_account_bank_name?: string | null
}

export interface PaymentMethod {
  id: string
  label: string
  position: number
}

export interface QuoteDocumentType {
  key: string
  title: string
  columns: Record<string, boolean>
}

export interface UnitOption {
  id: string
  label: string
}

/** Types proposes quand /billing/quote-document-types ne repond pas. */
export const FALLBACK_QUOTE_TYPES: readonly QuoteDocumentType[] = [
  { key: 'devis', title: 'Devis', columns: {} },
  { key: 'bpu', title: 'BPU', columns: {} },
  { key: 'attachement', title: 'Attachement', columns: {} },
]

export function useQuoteDocumentTypes() {
  const api = useApi()
  const org = useOrgScope()
  const query = useQuery({
    queryKey: ['quote-document-types', org],
    queryFn: () => api.get<QuoteDocumentType[]>('/billing/quote-document-types'),
  })
  const types = query.data && query.data.length > 0 ? query.data : FALLBACK_QUOTE_TYPES
  return { types, loaded: query.isSuccess }
}

export function useBillingProfiles() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['billing-profiles', org],
    queryFn: () => api.get<BillingProfile[]>('/billing/profiles'),
  })
}

/** Taux de TVA de l'organisation, en nombres ; repli sur les taux francais. */
export function useVatRates(): readonly number[] {
  const api = useApi()
  const org = useOrgScope()
  const query = useQuery({
    queryKey: ['vat-rates', org],
    queryFn: () => api.get<{ rate: string; label: string }[]>('/billing/vat-rates'),
  })
  if (!query.data || query.data.length === 0) return VAT_RATES
  return query.data.map((r) => parseFloat(r.rate) || 0)
}

export function useUnits(): readonly string[] {
  const api = useApi()
  const org = useOrgScope()
  const query = useQuery({
    queryKey: ['units', org],
    queryFn: () => api.get<UnitOption[]>('/billing/units'),
  })
  return (query.data ?? []).map((u) => u.label)
}

export function useDocumentColumns() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['document-columns', org],
    queryFn: () => api.get<Record<string, boolean>>('/billing/document-columns'),
  })
}

/** Modes de reglement de l'organisation (factures). */
export function usePaymentMethods() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['payment-methods', org],
    queryFn: () => api.get<PaymentMethod[]>('/billing/payment-methods'),
  })
}
