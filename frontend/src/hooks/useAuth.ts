// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Entree dans l'application : fournisseurs de connexion, invitation (routes
// independantes de l'organisation).

import { useMutation, useQuery } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import type { InviteAccepted, InvitePreview, ProvidersResponse } from '@/lib/session'

export function useAuthProviders(enabled: boolean) {
  const api = useApi()
  return useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => api.get<ProvidersResponse>('/config/providers'),
    enabled,
  })
}

export function useInvitation(token: string, enabled: boolean) {
  const api = useApi()
  return useQuery({
    queryKey: ['invitation', token],
    queryFn: () => api.get<InvitePreview>(`/invitations/${token}`),
    enabled,
    retry: false,
  })
}

export function useAcceptInvitation() {
  const api = useApi()
  return useMutation({
    mutationFn: (token: string) => api.post<InviteAccepted>(`/invitations/${token}/accept`),
  })
}
