// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Entree dans l'application : fournisseurs de connexion (route publique,
// independante de l'organisation).

import { useQuery } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import type { ProvidersResponse } from '@/lib/session'

export function useAuthProviders(enabled: boolean) {
  const api = useApi()
  return useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => api.get<ProvidersResponse>('/config/providers'),
    enabled,
  })
}
