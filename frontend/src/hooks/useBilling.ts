// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees de reference de la facturation (profils, TVA, unites, colonnes,
// types de documents de devis). Memes routes et memes cles de cache que les
// pages de reglages : une modification la-bas rafraichit les devis.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccess } from '@/components/app/shell/access'
import { useApi } from '@/lib/apiContext'
import {
  bankAccountPayload,
  cleanVatRates,
  type BankAccount,
  type BankAccountForm,
  type BillingProfileData,
  type RoundingConfig,
  type VatRateItem,
  type billingProfilePayload,
} from '@/lib/billing'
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

// ── Reglages de vente (page Vente, profil de facturation) ────────────────────

/** Comptes bancaires de l'organisation. */
export function useBankAccounts() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['bank-accounts', org],
    queryFn: () => api.get<BankAccount[]>('/billing/bank-accounts'),
  })
}

export function useBankAccountMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['bank-accounts'] })
  return {
    save: useMutation({
      mutationFn: ({ id, form }: { id: string | null; form: BankAccountForm }) =>
        id ? api.patch(`/billing/bank-accounts/${id}`, bankAccountPayload(form)) : api.post('/billing/bank-accounts', bankAccountPayload(form)),
      onSuccess: () => {
        void invalidate()
        // Le libelle du compte apparait dans les profils.
        void qc.invalidateQueries({ queryKey: ['billing-profiles'] })
      },
    }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/billing/bank-accounts/${id}`), onSuccess: invalidate }),
    uploadRib: useMutation({
      mutationFn: ({ id, file }: { id: string; file: File }) => {
        const data = new FormData()
        data.append('file', file)
        return api.post(`/billing/bank-accounts/${id}/rib`, data)
      },
      onSuccess: invalidate,
    }),
    removeRib: useMutation({ mutationFn: (id: string) => api.delete(`/billing/bank-accounts/${id}/rib`), onSuccess: invalidate }),
  }
}

/** Profils complets (reglages) : meme route et meme cle que `useBillingProfiles`. */
export function useBillingProfileList() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['billing-profiles', org],
    queryFn: () => api.get<BillingProfileData[]>('/billing/profiles'),
  })
}

export function useBillingProfileMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['billing-profiles'] })
  return {
    save: useMutation({
      mutationFn: ({ id, payload }: { id: string | null; payload: ReturnType<typeof billingProfilePayload> }) =>
        id ? api.patch(`/billing/profiles/${id}`, payload) : api.post('/billing/profiles', payload),
      onSuccess: invalidate,
    }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/billing/profiles/${id}`), onSuccess: invalidate }),
  }
}

/** Regime de TVA de l'organisation (mentions legales des profils). */
export function useOrgVatRegime() {
  const api = useApi()
  const org = useOrgScope()
  const { orgId } = useAccess()
  return useQuery({
    queryKey: ['org-vat-regime', org],
    queryFn: () => api.get<{ vat_regime: string | null; vat_exigibility: string | null }>(`/organizations/${orgId}`),
    enabled: Boolean(orgId),
  })
}

/** Unites (objets complets, avec position). */
export function useUnitList() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['units', org],
    queryFn: () => api.get<(UnitOption & { position: number })[]>('/billing/units'),
  })
}

/**
 * Listes de libelles (unites, modes de reglement) : ajout, renommage,
 * suppression, chacun enregistre aussitot.
 */
export function useLabelListMutations(kind: 'units' | 'payment-methods') {
  const api = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: [kind] })
  const base = `/billing/${kind}`
  return {
    create: useMutation({
      mutationFn: ({ label, position }: { label: string; position: number }) =>
        api.post(base, kind === 'units' ? { label, position } : { label }),
      onSuccess: invalidate,
    }),
    rename: useMutation({ mutationFn: ({ id, label }: { id: string; label: string }) => api.patch(`${base}/${id}`, { label }), onSuccess: invalidate }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`${base}/${id}`), onSuccess: invalidate }),
  }
}

/** Taux de TVA (objets complets) et enregistrement de la liste entiere. */
export function useVatRateList() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['vat-rates', org],
    queryFn: () => api.get<VatRateItem[]>('/billing/vat-rates'),
  })
}

export function useSaveVatRates() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (rates: VatRateItem[]) => api.patch<VatRateItem[]>('/billing/vat-rates', cleanVatRates(rates)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vat-rates'] }),
  })
}

export function useRounding() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['rounding', org],
    queryFn: () => api.get<RoundingConfig>('/billing/rounding'),
  })
}

export function useSaveRounding() {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  return useMutation({
    mutationFn: (config: RoundingConfig) => api.patch('/billing/rounding', config),
    // Optimiste : la valeur choisie s'affiche aussitot.
    onMutate: (config) => qc.setQueryData(['rounding', org], config),
    onError: () => qc.invalidateQueries({ queryKey: ['rounding'] }),
  })
}
