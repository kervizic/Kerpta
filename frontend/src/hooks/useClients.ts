// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Clients proposes dans les formulaires de documents (100 premiers, comme
// l'ancien ClientCombobox ; la recherche se fait dans la liste chargee).

import { useQuery } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { useOrgScope } from './useOrgScope'

export interface ClientOption {
  id: string
  name: string
  billing_profile_id?: string | null
}

export function useClientOptions() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['clients', org, 'options'],
    queryFn: async () => (await api.get<{ items: ClientOption[] }>('/clients', { page_size: 100 })).items,
  })
}
