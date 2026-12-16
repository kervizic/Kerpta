// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Clients : liste, fiche, contacts, creation, donnees entreprise (INSEE) et
// suggestions d'adresse, en TanStack Query. Memes routes et charges utiles
// que l'ancienne ClientsPage / ClientPanel / CompanyInfoCard.

import { useCallback, useEffect, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import {
  ADDRESS_MIN_QUERY,
  addressSearchUrl,
  buildClientListParams,
  buildCreateClientPayload,
  buildPrimaryContactPayload,
  parseAddressFeatures,
  type ClientDetail,
  type ClientListQuery,
  type ClientListResponse,
  type CompanyDetails,
  type CompanySearchResult,
  type Contact,
  type CreateClientForm,
} from '@/lib/clients'
import { clientStart } from '@/lib/objectStart'
import { detailKey, withItemPatch, withPatch } from '@/lib/queryCache'
import { immediateWrite, useListed, usePrefetchDetail } from './useObjectCache'
import { useOrgScope } from './useOrgScope'

const CLIENTS = 'clients' as const

export interface ClientOption {
  id: string
  name: string
  billing_profile_id?: string | null
}

/** Clients proposes dans les documents (100 premiers, comme l'ancien combobox). */
export function useClientOptions() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: [CLIENTS, org, 'options'],
    queryFn: async () => (await api.get<{ items: ClientOption[] }>('/clients', { page_size: 100 })).items,
  })
}

export function useClientList(query: ClientListQuery) {
  const api = useApi()
  const org = useOrgScope()
  const result = useQuery({
    queryKey: [CLIENTS, org, 'list', query],
    queryFn: () => api.get<ClientListResponse>('/clients', buildClientListParams(query)),
    placeholderData: keepPreviousData,
  })
  return { ...result, rows: result.data?.items ?? [], total: result.data?.total ?? 0 }
}

export function useClient(id: string | null) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: detailKey(CLIENTS, org, id ?? ''),
    queryFn: () => api.get<ClientDetail>(`/clients/${id}`),
    enabled: Boolean(id),
    staleTime: 0,
  })
}

/** Donnee de depart d'une fiche client ouverte : son nom, s'il est dans une liste en cache. */
export function useClientStart(id: string | null) {
  return clientStart(useListed<{ id: string; name: string }>(CLIENTS, id))
}

/** Preparation de la fiche d'un client (survol, focus, toucher d'une ligne ou d'un lien). */
export function usePrefetchClient() {
  return usePrefetchDetail(CLIENTS, (id) => `/clients/${id}`)
}

/** PATCH /clients/{id} (sauvegarde automatique d'un champ) : valeur affichee aussitot, remise sur refus, puis relecture. */
export function useUpdateClient(id: string) {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  return useMutation({
    mutationFn: (patch: Record<string, unknown>) => api.patch(`/clients/${id}`, patch),
    ...immediateWrite<Record<string, unknown>, ClientDetail>(qc, detailKey(CLIENTS, org, id), withPatch, [CLIENTS, org]),
  })
}

export function useCreateClient() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (form: CreateClientForm) => {
      const created = await api.post<{ id: string }>('/clients', buildCreateClientPayload(form))
      const contact = buildPrimaryContactPayload(form)
      if (contact) await api.post(`/clients/${created.id}/contacts`, contact)
      return created
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [CLIENTS] }),
  })
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export function useClientContacts(clientId: string) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: [CLIENTS, org, 'contacts', clientId],
    queryFn: () => api.get<Contact[]>(`/clients/${clientId}/contacts`),
  })
}

export function useContactMutations(clientId: string) {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  const refresh = () => qc.invalidateQueries({ queryKey: [CLIENTS, org, 'contacts', clientId] })
  const base = `/clients/${clientId}/contacts`
  return {
    /** Contact vide cree aussitot (principal s'il est le premier), puis complete champ par champ. */
    add: useMutation({
      mutationFn: (isPrimary: boolean) => api.post<Contact>(base, { first_name: '', last_name: '', is_primary: isPrimary }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`${base}/${id}`, patch),
      ...immediateWrite<{ id: string; patch: Record<string, unknown> }, Contact[]>(
        qc,
        [CLIENTS, org, 'contacts', clientId],
        (contacts, { id, patch }) => withItemPatch(contacts, id, patch),
      ),
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.delete(`${base}/${id}`),
      onSuccess: refresh,
    }),
  }
}

// ── Entreprises (SIRENE / VIES) ──────────────────────────────────────────────

/** Fiche INSEE enrichie d'un SIREN (etablissements, dirigeants, finances...). */
export function useCompany(siren: string | null | undefined) {
  const api = useApi()
  return useQuery({
    queryKey: ['companies', siren],
    queryFn: () => api.get<CompanyDetails>(`/companies/${siren}`),
    enabled: Boolean(siren),
    staleTime: 5 * 60_000,
  })
}

/** Recherche SIRENE / VIES (SIREN, SIRET ou TVA) puis, pour un SIREN francais, ses etablissements. */
export function useCompanyLookup() {
  const api = useApi()
  return useCallback(
    async (query: string): Promise<{ results: CompanySearchResult[]; details: CompanyDetails | null }> => {
      const results = await api.get<CompanySearchResult[]>('/companies/search', { q: query.replace(/\s/g, '') })
      const first = results[0]
      const details = first?.siren?.length === 9 ? await api.get<CompanyDetails>(`/companies/${first.siren}`) : null
      return { results, details }
    },
    [api],
  )
}

const ADDRESS_DEBOUNCE_MS = 300

/** Suggestions de la Base adresse nationale (3 caracteres au moins, 300 ms apres la frappe). */
export function useAddressSuggestions(query: string, enabled: boolean) {
  const api = useApi()
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), ADDRESS_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [query])
  const active = enabled && debounced.length >= ADDRESS_MIN_QUERY
  const result = useQuery({
    queryKey: ['address-search', debounced],
    queryFn: async () => parseAddressFeatures(await api.external<unknown>(addressSearchUrl(debounced))),
    enabled: active,
    staleTime: 5 * 60_000,
  })
  return active ? (result.data ?? []) : []
}
