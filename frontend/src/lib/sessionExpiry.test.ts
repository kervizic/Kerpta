// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Session expiree (docs/usine/navigation/spec.md, N6 et D20) : apres un 401, la session
// n'existe plus, donc l'avertissement du navigateur au depart ne s'affiche pas.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient, hasSession } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('navigation - session expiree sans question (N6, D20)', () => {
  it('test_session_ouverte_avec_jeton', () => {
    localStorage.setItem('supabase_access_token', 'jeton')
    expect(hasSession()).toBe(true)
  })

  it('test_pas_de_session_sans_jeton', () => {
    expect(hasSession()).toBe(false)
  })

  it('test_reponse_401_ferme_la_session', async () => {
    localStorage.setItem('supabase_access_token', 'jeton')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
    await expect(apiClient.get('/clients')).rejects.toMatchObject({ status: 401 })
    expect(hasSession()).toBe(false)
  })
})
