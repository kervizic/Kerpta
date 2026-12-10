// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages des documents PDF. Chaque option est enregistree aussitot (PATCH)
// avec mise a jour optimiste du cache ; la reponse du serveur fait foi quand
// il renvoie l'objet complet (types de devis, colonnes, style detaille).

import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useAccess } from '@/components/app/shell/access'
import { useApi } from '@/lib/apiContext'
import { applyStylingPatch, type DocType, type DocumentStyling, type OrgFooterInfo } from '@/lib/documentSettings'
import { useOrgScope } from './useOrgScope'

function useSetting<T>(name: string, url: string) {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({ queryKey: [name, org], queryFn: () => api.get<T>(url) })
}

/** PATCH optimiste : `apply` calcule la valeur locale, `fromServer` garde la reponse si elle est complete. */
function usePatchSetting<T, P>(key: QueryKey, url: string, apply: (current: T | undefined, payload: P) => T, fromServer = false) {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: P) => api.patch<T>(url, payload),
    onMutate: (payload) => {
      const previous = qc.getQueryData<T>(key)
      qc.setQueryData<T>(key, apply(previous, payload))
      return { previous }
    },
    onSuccess: (result) => {
      if (fromServer && result) qc.setQueryData<T>(key, result)
    },
    onError: (_err, _payload, ctx) => qc.setQueryData<T>(key, ctx?.previous),
  })
}

export function usePrintStyle() {
  return useSetting<{ style: string }>('print-style', '/billing/print-style')
}

export function useSavePrintStyle() {
  const org = useOrgScope()
  return usePatchSetting<{ style: string }, { style: string }>(['print-style', org], '/billing/print-style', (_c, p) => p)
}

type Flags = Record<string, boolean>

export function useDocumentHeader() {
  return useSetting<Flags>('document-header', '/billing/document-header')
}

export function useSaveDocumentHeader() {
  const org = useOrgScope()
  return usePatchSetting<Flags, Flags>(['document-header', org], '/billing/document-header', (c, p) => ({ ...c, ...p }))
}

export function usePageFooterOptions() {
  return useSetting<Flags>('page-footer-options', '/billing/page-footer-options')
}

export function useSavePageFooterOptions() {
  const org = useOrgScope()
  return usePatchSetting<Flags, Flags>(['page-footer-options', org], '/billing/page-footer-options', (c, p) => ({ ...c, ...p }))
}

/** Informations de l'organisation et logo (apercu du pied de page). */
export function useOrgFooterInfo() {
  const api = useApi()
  const org = useOrgScope()
  const { orgId } = useAccess()
  const info = useQuery({
    queryKey: ['org-footer-info', org],
    queryFn: () => api.get<OrgFooterInfo>(`/organizations/${orgId}`),
    enabled: Boolean(orgId),
  })
  const logo = useQuery({
    queryKey: ['org-logo-b64', org],
    queryFn: () => api.get<{ logo_b64: string | null }>(`/organizations/${orgId}/logo`).then((d) => d?.logo_b64 || null).catch(() => null),
    enabled: Boolean(orgId),
  })
  return { info: info.data ?? null, logo: logo.data ?? null }
}

/** Types de documents de devis (liste complete, meme cle que les devis). */
export function useQuoteDocTypeList() {
  return useSetting<DocType[]>('quote-document-types', '/billing/quote-document-types')
}

export function useSaveQuoteDocTypes() {
  const org = useOrgScope()
  return usePatchSetting<DocType[], DocType[]>(['quote-document-types', org], '/billing/quote-document-types', (_c, p) => p, true)
}

export function useInvoiceColumnsSetting() {
  return useSetting<Flags>('invoice-columns', '/billing/invoice-columns')
}

export function useSaveInvoiceColumns() {
  const org = useOrgScope()
  return usePatchSetting<Flags, Flags>(['invoice-columns', org], '/billing/invoice-columns', (_c, p) => p, true)
}

export function useDocumentStyling() {
  return useSetting<DocumentStyling>('document-styling', '/billing/document-styling')
}

export function useSaveDocumentStyling() {
  const org = useOrgScope()
  return usePatchSetting<DocumentStyling, Partial<Record<keyof DocumentStyling, unknown>>>(
    ['document-styling', org],
    '/billing/document-styling',
    (c, p) => (c ? applyStylingPatch(c, p) : (c as unknown as DocumentStyling)),
    true,
  )
}
