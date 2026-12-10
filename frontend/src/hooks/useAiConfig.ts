// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Configuration IA (super-admin, /api/admin/ai) : configuration, fournisseurs,
// modeles et usage charges ensemble (cle ['ai-config'], comme avant) ;
// chaque mutation recharge l'ensemble.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { providerPayload, type AiConfig, type AiModel, type AiProvider, type AiProviderForm, type AiRole, type AiUsage } from '@/lib/ai'

export interface AiTestResult {
  ok: boolean
  message: string
}

export interface AiProviderSaveResult {
  test?: { success: boolean; message: string }
  synced: number
}

export function useAiConfig(enabled: boolean) {
  const api = useApi()
  return useQuery({
    queryKey: ['ai-config'],
    queryFn: async () => {
      const [config, providers, models, usage] = await Promise.all([
        api.admin.get<AiConfig>('/ai/config'),
        api.admin.get<AiProvider[]>('/ai/providers'),
        api.admin.get<AiModel[]>('/ai/models'),
        api.admin.get<AiUsage>('/ai/usage'),
      ])
      return { config, providers, models, usage }
    },
    enabled,
  })
}

export function useAiMutations() {
  const api = useApi()
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ['ai-config'] })
  return {
    updateConfig: useMutation({
      mutationFn: (payload: Record<string, unknown>) => api.admin.put('/ai/config', payload),
      onSuccess: invalidate,
    }),
    updateRoles: useMutation({
      mutationFn: (payload: Record<AiRole, string | null>) => api.admin.put('/ai/roles', payload),
      onSuccess: invalidate,
    }),
    test: useMutation({
      mutationFn: (target: 'litellm' | 'paddlex') =>
        api.admin.post<AiTestResult>(target === 'litellm' ? '/ai/config/test' : '/ai/config/test-paddlex'),
    }),
    syncProvider: useMutation({
      mutationFn: (id: string) => api.admin.post<{ message: string }>(`/ai/providers/${id}/sync`),
      onSuccess: invalidate,
    }),
    saveProvider: useMutation({
      mutationFn: ({ id, form }: { id: string | null; form: AiProviderForm }) =>
        id
          ? api.admin.put<AiProviderSaveResult>(`/ai/providers/${id}`, providerPayload(form, true))
          : api.admin.post<AiProviderSaveResult>('/ai/providers', providerPayload(form, false)),
      onSuccess: invalidate,
    }),
    deleteProvider: useMutation({
      mutationFn: (id: string) => api.admin.delete(`/ai/providers/${id}`),
      onSuccess: invalidate,
    }),
    toggleModel: useMutation({
      mutationFn: (m: AiModel) => api.admin.put(`/ai/models/${m.id}`, { is_active: !m.is_active }),
      onSuccess: invalidate,
    }),
    deleteModel: useMutation({
      mutationFn: (id: string) => api.admin.delete(`/ai/models/${id}`),
      onSuccess: invalidate,
    }),
  }
}
