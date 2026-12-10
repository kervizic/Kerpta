// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { buildOAuthPayload, inpiErrors, oauthForm, oauthHint, oauthProviders, s3Errors, s3Form, type ApiKeysData } from './apiKeys'

const DATA: ApiKeysData = {
  auth_url: 'https://auth.exemple.test',
  oauth_config: { google: { enabled: true, client_id: 'id-fictif', client_secret: '••••abcd' } },
  api_keys: { s3: { endpoint: 'https://s3.exemple.test', access_key: 'CLE-FICTIVE', secret_key: '••••wxyz', bucket: 'b', region: '', base_path: '' } },
}

describe('cles API', () => {
  it('test_fournisseurs_absents_desactives', () => {
    const p = oauthProviders(DATA)
    expect(p.google.enabled).toBe(true)
    expect(p.github).toEqual({ enabled: false, client_id: '', client_secret: '' })
  })

  it('test_secret_masque_jamais_recopie_dans_le_formulaire', () => {
    expect(oauthForm(oauthProviders(DATA).google).client_secret).toBe('')
    expect(s3Form(DATA).secret_key).toBe('')
    expect(s3Form(DATA).access_key).toBe('CLE-FICTIVE')
  })

  it('test_secret_masque_jamais_renvoye', () => {
    const p = oauthProviders(DATA)
    const payload = buildOAuthPayload(p, 'github', { enabled: true, client_id: ' gh ', client_secret: 'nouveau' })
    expect(payload.providers.google).toEqual({ enabled: true, client_id: 'id-fictif', client_secret: '' })
    expect(payload.providers.github).toEqual({ enabled: true, client_id: 'gh', client_secret: 'nouveau' })
    expect(Object.keys(payload.providers)).toHaveLength(9)
    expect(JSON.stringify(payload)).not.toContain('••••')
  })

  it('test_aide_avec_adresse_gotrue', () => {
    expect(oauthHint('github', 'https://auth.exemple.test')).toContain('https://auth.exemple.test/auth/v1/callback')
    expect(oauthHint('github', '')).toContain('…/auth/v1/callback')
  })

  it('test_champs_obligatoires_inpi_et_s3', () => {
    expect(Object.keys(inpiErrors({ username: '', password: '' }))).toEqual(['username', 'password'])
    expect(Object.keys(s3Errors(s3Form(undefined))).sort()).toEqual(['access_key', 'bucket', 'endpoint'])
  })
})
