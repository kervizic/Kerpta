// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Fiche de l'organisation active (Reglages > Ma structure) : lecture,
// sauvegarde champ par champ, actualisation SIRENE / INPI, logo, associes
// et representants. Memes routes que l'ancien ecran. Onboarding : recherche
// d'entreprise et de structure, creation, demande pour rejoindre (sans
// organisation active : aucune cle de cache, des mutations seulement).

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccess } from '@/components/app/shell/access'
import { useApi } from '@/lib/apiContext'
import type { CompanySearchResult } from '@/lib/clients'
import type { CreateOrgPayload, OrgSearchResult } from '@/lib/onboarding'
import { applyOrgPatch, type OrgDetail, type OrgLogo, type Shareholder, type ShareholderRepresentative } from '@/lib/organization'
import { useOrgScope } from './useOrgScope'

export function useOrganization() {
  const api = useApi()
  const org = useOrgScope()
  const { orgId } = useAccess()
  return useQuery({
    queryKey: ['organization', org],
    queryFn: () => api.get<OrgDetail>(`/organizations/${orgId}`),
    enabled: Boolean(orgId),
  })
}

export function useOrgLogo(hasLogo: boolean | undefined) {
  const api = useApi()
  const org = useOrgScope()
  const { orgId } = useAccess()
  return useQuery({
    queryKey: ['organization-logo', org],
    queryFn: () => api.get<OrgLogo>(`/organizations/${orgId}/logo`).catch(() => null),
    enabled: Boolean(orgId && hasLogo),
  })
}

export function useOrganizationMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  const { orgId } = useAccess()
  const base = `/organizations/${orgId}`
  const refreshDerived = () => {
    // Regime de TVA et pied de page des documents lisent aussi la fiche.
    void qc.invalidateQueries({ queryKey: ['org-vat-regime'] })
    void qc.invalidateQueries({ queryKey: ['org-footer-info'] })
  }
  return {
    /** PATCH d'un ou plusieurs champs ; la fiche locale suit la reponse positive. */
    update: useMutation({
      mutationFn: (payload: Record<string, unknown>) => api.patch(base, payload),
      onSuccess: (_r, payload) => {
        qc.setQueryData<OrgDetail>(['organization', org], (current) => (current ? applyOrgPatch(current, payload) : current))
        refreshDerived()
      },
    }),
    /** Actualisation data.gouv + INPI puis relecture de la fiche et du registre. */
    enrich: useMutation({
      mutationFn: () => api.post(`${base}/enrich`),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: ['organization', org] })
        void qc.invalidateQueries({ queryKey: ['companies'] })
        refreshDerived()
      },
    }),
    uploadLogo: useMutation({
      mutationFn: (file: File) => {
        const data = new FormData()
        data.append('file', file)
        return api.post<OrgLogo>(`${base}/logo`, data)
      },
      onSuccess: (logo) => {
        qc.setQueryData(['organization-logo', org], logo)
        qc.setQueryData<OrgDetail>(['organization', org], (c) => (c ? { ...c, has_logo: true } : c))
        void qc.invalidateQueries({ queryKey: ['org-logo-b64'] })
      },
    }),
    deleteLogo: useMutation({
      mutationFn: () => api.delete(`${base}/logo`),
      onSuccess: () => {
        qc.setQueryData(['organization-logo', org], null)
        qc.setQueryData<OrgDetail>(['organization', org], (c) => (c ? { ...c, has_logo: false } : c))
        void qc.invalidateQueries({ queryKey: ['org-logo-b64'] })
      },
    }),
  }
}

export function useShareholders() {
  const api = useApi()
  const org = useOrgScope()
  const { orgId } = useAccess()
  return useQuery({
    queryKey: ['shareholders', org],
    queryFn: () => api.get<Shareholder[]>(`/organizations/${orgId}/shareholders`).catch(() => [] as Shareholder[]),
    enabled: Boolean(orgId),
  })
}

export function useShareholderMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const org = useOrgScope()
  const { orgId } = useAccess()
  const base = `/organizations/${orgId}/shareholders`
  const key = ['shareholders', org]
  const replace = (sh: Shareholder) => qc.setQueryData<Shareholder[]>(key, (list) => list?.map((s) => (s.id === sh.id ? sh : s)))
  const setReps = (shId: string, fn: (reps: ShareholderRepresentative[]) => ShareholderRepresentative[]) =>
    qc.setQueryData<Shareholder[]>(key, (list) => list?.map((s) => (s.id === shId ? { ...s, representatives: fn(s.representatives) } : s)))
  return {
    add: useMutation({
      mutationFn: () => api.post<Shareholder>(base, { type: 'physical' }),
      onSuccess: (sh) => qc.setQueryData<Shareholder[]>(key, (list) => [...(list ?? []), sh]),
    }),
    update: useMutation({
      mutationFn: ({ id, field, value }: { id: string; field: string; value: unknown }) => api.patch<Shareholder>(`${base}/${id}`, { [field]: value || null }),
      onSuccess: replace,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api.delete(`${base}/${id}`),
      onSuccess: (_r, id) => qc.setQueryData<Shareholder[]>(key, (list) => list?.filter((s) => s.id !== id)),
    }),
    addRep: useMutation({
      mutationFn: (shId: string) => api.post<ShareholderRepresentative>(`${base}/${shId}/representatives`, { first_name: '', last_name: '' }),
      onSuccess: (rep, shId) => setReps(shId, (reps) => [...reps, rep]),
    }),
    updateRep: useMutation({
      mutationFn: ({ shId, repId, field, value }: { shId: string; repId: string; field: string; value: string }) =>
        api.patch<ShareholderRepresentative>(`${base}/${shId}/representatives/${repId}`, { [field]: value || null }),
      onSuccess: (rep, v) => setReps(v.shId, (reps) => reps.map((r) => (r.id === rep.id ? rep : r))),
    }),
    removeRep: useMutation({
      mutationFn: ({ shId, repId }: { shId: string; repId: string }) => api.delete(`${base}/${shId}/representatives/${repId}`),
      onSuccess: (_r, v) => setReps(v.shId, (reps) => reps.filter((r) => r.id !== v.repId)),
    }),
  }
}

// ── Onboarding ───────────────────────────────────────────────────────────────

/** Un seul appel, comme l'ancien onboarding (pas de /companies/{siren}). */
export function useCompanySearch() {
  const api = useApi()
  return useMutation({
    mutationFn: (q: string) => api.get<CompanySearchResult[]>('/companies/search', { q: q.replace(/\s/g, '') }),
  })
}

export function useOrganizationSearch() {
  const api = useApi()
  return useMutation({
    mutationFn: (q: string) => api.get<OrgSearchResult[]>('/organizations/search', { q: q.trim() }),
  })
}

export function useCreateOrganization() {
  const api = useApi()
  return useMutation({
    mutationFn: (payload: CreateOrgPayload) =>
      api.post<{ org_id: string; org_name: string; role: string }>('/organizations', payload),
  })
}

export function useJoinRequest() {
  const api = useApi()
  return useMutation({
    mutationFn: ({ orgId, message }: { orgId: string; message: string }) =>
      api.post(`/organizations/${orgId}/join-requests`, { message: message.trim() || null }),
  })
}
