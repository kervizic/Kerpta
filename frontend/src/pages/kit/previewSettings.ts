// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu /kit : routes des pages de reglages simulees en memoire. Donnees
// fictives uniquement : aucune cle, aucun identifiant, aucun secret reel
// (les champs secrets sont renvoyes masques, comme le ferait le serveur).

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
    if (url === '/config/oauth' || url === '/config/external-keys') {
      notice('Enregistrement simulé')
      return { ok: true }
    }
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

  const admin = {
    get: (_url: string, _params?: Record<string, unknown>): unknown => undefined,
    post: (_url: string, _body?: unknown): unknown => undefined,
    put: (_url: string, _body?: unknown): unknown => undefined,
    patch: (_url: string, _body?: unknown): unknown => undefined,
    remove: (_url: string): unknown => undefined,
  }

  return { get, post, patch, put, remove, admin }
}
