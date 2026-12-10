// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu /kit : routes des pages de reglages simulees en memoire. Donnees
// fictives uniquement : aucune cle, aucun identifiant, aucun secret reel
// (les champs secrets sont renvoyes masques, comme le ferait le serveur).

import type { AiConfig, AiModel, AiProvider, AiUsage } from '@/lib/ai'
import type { StorageConnection } from '@/lib/storage'

type Body = Record<string, unknown>
type Notice = (title: string) => void

export function createSettingsPreview(notice: Notice) {
  const storage: StorageConnection[] = [
    { id: 'st1', provider: 'dropbox', label: 'Dropbox', connected_at: '2026-10-14 09:12:00+00:00', account_email: 'compta@exemple.fr' },
  ]

  const apiKeys = {
    auth_url: 'https://auth.exemple.test',
    oauth_config: {
      google: { enabled: true, client_id: 'demo-google-client.apps.exemple.test', client_secret: '••••' },
      microsoft: { enabled: true, client_id: 'demo-microsoft-client', client_secret: '••••' },
      apple: { enabled: false, client_id: '', client_secret: '' },
    },
    api_keys: {
      inpi: { username: 'compte-demo@exemple.fr', password: '••••' },
      s3: { endpoint: 'https://s3.exemple.test', access_key: 'DEMO-ACCESS-KEY', secret_key: '••••', bucket: 'kerpta-demo', region: 'gra', base_path: 'kerpta/' },
    },
  }

  function get(url: string, _params?: Record<string, unknown>): unknown {
    if (url === '/storage/connections') return storage
    if (url === '/config/api-keys') return apiKeys
    return undefined
  }

  function post(url: string, body?: unknown): unknown {
    if (url === '/storage/connect') {
      const b = (body ?? {}) as Body
      if (b.provider !== 'ftp') throw new Error('OAuth indisponible dans l’aperçu')
      storage.push({ id: `st${Date.now()}`, provider: 'ftp', label: `FTP (${String(b.host)})`, connected_at: new Date().toISOString() })
      notice('Connexion FTP simulée')
      return { id: 'st-new', status: 'created' }
    }
    return undefined
  }

  function patch(url: string, _body?: unknown): unknown {
    if (/^\/organizations\/[^/]+\/modules$/.test(url)) return {}
    return undefined
  }

  function put(url: string, _body?: unknown): unknown {
    if (url === '/config/oauth' || url === '/config/external-keys') return saved('Enregistrement simulé')
    return undefined
  }

  function remove(url: string): unknown {
    const conn = /^\/storage\/connections\/([^/]+)$/.exec(url)
    if (conn) {
      const i = storage.findIndex((c) => c.id === conn[1])
      if (i >= 0) storage.splice(i, 1)
      return { status: 'deleted' }
    }
    return undefined
  }

  const aiProviders: AiProvider[] = [
    { id: 'ap1', name: 'Ollama du bureau', type: 'ollama', base_url: 'http://ollama.exemple.test:11434', is_active: true, last_check_at: '2026-12-09T08:00:00Z', last_check_ok: true, model_count: 3 },
    { id: 'ap2', name: 'Mistral', type: 'mistral', base_url: null, is_active: true, last_check_at: '2026-12-08T08:00:00Z', last_check_ok: false, model_count: 1 },
  ]
  const aiModel = (id: string, provider: AiProvider, name: string, caps: string[], active = true): AiModel => ({
    id, provider_id: provider.id, provider_name: provider.name, provider_type: provider.type, model_id: name, display_name: name, capabilities: caps, context_window: 32768, is_active: active,
  })
  const aiModels: AiModel[] = [
    aiModel('am1', aiProviders[0], 'qwen2.5-vl:7b', ['vision', 'chat']),
    aiModel('am2', aiProviders[0], 'llama3.1:8b', ['chat']),
    aiModel('am3', aiProviders[0], 'deepseek-r1:14b', ['reasoning'], false),
    aiModel('am4', aiProviders[1], 'mistral-small-latest', ['chat']),
  ]
  const aiConfig: AiConfig = {
    ai_enabled: true, ai_litellm_base_url: 'http://litellm:4000', has_master_key: true, ai_paddlex_url: 'http://ocr.exemple.test:12321',
    ai_features: { chat: false }, ai_extraction_prompt: null,
    roles: { vl: aiModels[0], instruct: aiModels[1], thinking: null },
  }
  const aiUsage: AiUsage = {
    total_tokens_in: 1_284_300, total_tokens_out: 312_800, total_calls: 1426,
    calls_by_role: { vl: 812, instruct: 614 },
    daily_stats: Array.from({ length: 30 }, (_, i) => {
      const date = `2026-11-${String(i + 1).padStart(2, '0')}`
      const calls = 20 + ((i * 37) % 60)
      return { date, calls, tokens_in: calls * 900, tokens_out: calls * 220 }
    }),
    top_organizations: [
      { name: 'Atelier Martin Rénovation', tokens: 742_000 },
      { name: 'SCI Les Tilleuls', tokens: 391_500 },
    ],
  }
  const saved = (title: string) => {
    notice(title)
    return { ok: true }
  }

  const admin = {
    get: (url: string, _params?: Record<string, unknown>): unknown => {
      if (url === '/ai/config') return aiConfig
      if (url === '/ai/providers') return aiProviders
      if (url === '/ai/models') return aiModels
      if (url === '/ai/usage') return aiUsage
      return undefined
    },
    post: (url: string, _body?: unknown): unknown => {
      if (url === '/ai/config/test') return { ok: true, message: 'LiteLLM répond (simulation)' }
      if (url === '/ai/config/test-paddlex') return { ok: false, message: 'PaddleX injoignable (simulation)' }
      if (/^\/ai\/providers\/[^/]+\/sync$/.test(url)) return { message: 'Modèles synchronisés (simulation)' }
      if (url === '/ai/providers') return { id: 'ap-new', test: { success: true, message: '' }, synced: 0 }
      return undefined
    },
    put: (url: string, body?: unknown): unknown => {
      const b = (body ?? {}) as Body
      if (url === '/ai/config') {
        if ('ai_features' in b) aiConfig.ai_features = b.ai_features as Record<string, boolean>
        if ('ai_extraction_prompt' in b) aiConfig.ai_extraction_prompt = (b.ai_extraction_prompt as string | null) ?? null
        return saved('Enregistrement simulé')
      }
      if (url === '/ai/roles') {
        for (const role of ['vl', 'instruct', 'thinking'] as const) aiConfig.roles[role] = aiModels.find((m) => m.id === b[role]) ?? null
        return { ok: true }
      }
      const model = /^\/ai\/models\/([^/]+)$/.exec(url)
      if (model) {
        const m = aiModels.find((x) => x.id === model[1])
        if (m) m.is_active = Boolean(b.is_active)
        return { ok: true }
      }
      if (/^\/ai\/providers\/[^/]+$/.test(url)) return { ok: true, test: { success: true, message: '' }, synced: 3 }
      return undefined
    },
    patch: (_url: string, _body?: unknown): unknown => undefined,
    remove: (url: string): unknown => {
      const provider = /^\/ai\/providers\/([^/]+)$/.exec(url)
      if (provider) {
        const i = aiProviders.findIndex((p) => p.id === provider[1])
        if (i >= 0) aiProviders.splice(i, 1)
        return { ok: true }
      }
      const model = /^\/ai\/models\/([^/]+)$/.exec(url)
      if (model) {
        const i = aiModels.findIndex((m) => m.id === model[1])
        if (i >= 0) aiModels.splice(i, 1)
        return { ok: true }
      }
      return undefined
    },
  }

  return { get, post, patch, put, remove, admin }
}
