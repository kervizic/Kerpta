// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Stockage externe : connexions de l'organisation (GET /storage/connections,
// liste vide si la route echoue, comme avant), connexion, deconnexion.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import type { FtpForm, StorageConnection, StorageProviderKey } from '@/lib/storage'
import { ftpPayload } from '@/lib/storage'
import { useOrgScope } from './useOrgScope'

export function useStorageConnections() {
  const api = useApi()
  const org = useOrgScope()
  return useQuery({
    queryKey: ['storage-connections', org],
    queryFn: () => api.get<StorageConnection[]>('/storage/connections').catch(() => [] as StorageConnection[]),
  })
}

export function useStorageMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['storage-connections'] })
  return {
    /** Service OAuth : le serveur renvoie l'adresse d'autorisation, on y part. */
    connectOAuth: useMutation({
      mutationFn: async (provider: StorageProviderKey) => {
        const { auth_url } = await api.post<{ auth_url?: string }>('/storage/connect', { provider })
        if (!auth_url) throw new Error('auth_url absente')
        api.openPage(auth_url)
      },
    }),
    connectFtp: useMutation({
      mutationFn: (form: FtpForm) => api.post('/storage/connect', ftpPayload(form)),
      onSuccess: invalidate,
    }),
    disconnect: useMutation({
      mutationFn: (id: string) => api.delete(`/storage/connections/${id}`),
      onSuccess: invalidate,
    }),
  }
}
