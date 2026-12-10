// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cles API de la plateforme (super-admin) : GET /config/api-keys (secrets
// masques par le serveur), PUT /config/oauth (redemarre GoTrue),
// PUT /config/external-keys (INPI, S3).

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import type { ApiKeysData, InpiForm, OAuthProviderConfig, S3Form } from '@/lib/apiKeys'

export function useApiKeys(enabled: boolean) {
  const api = useApi()
  return useQuery({
    queryKey: ['platform-api-keys'],
    queryFn: () => api.get<ApiKeysData>('/config/api-keys'),
    enabled,
  })
}

export function useApiKeysMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['platform-api-keys'] })
  return {
    saveOAuth: useMutation({
      mutationFn: (payload: { providers: Record<string, OAuthProviderConfig> }) => api.put('/config/oauth', payload),
      onSuccess: invalidate,
    }),
    saveInpi: useMutation({
      mutationFn: (form: InpiForm) => api.put('/config/external-keys', { inpi: { username: form.username, password: form.password } }),
      onSuccess: invalidate,
    }),
    saveS3: useMutation({
      mutationFn: (form: S3Form) => api.put('/config/external-keys', { s3: form }),
      onSuccess: invalidate,
    }),
  }
}
