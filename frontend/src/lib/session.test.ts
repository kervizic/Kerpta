// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { atLeast, authorizeUrl, inviteErrorMessage, parseCallbackHash, pickActiveOrg, postLoginDestination, providerLabel } from './session'

function fakeJwt(payload: Record<string, unknown>): string {
  const b64url = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `e30.${b64url}.signature`
}

const INVITE = 'abcDEF0123456789_-xyz'

describe('parseCallbackHash', () => {
  it('test_erreur_avec_description_encodee', () => {
    expect(parseCallbackHash('error=access_denied&error_description=Acc%C3%A8s%20refus%C3%A9')).toEqual({
      kind: 'error',
      message: 'Accès refusé',
    })
  })

  it('test_erreur_sans_description_donne_le_code', () => {
    expect(parseCallbackHash('error=access_denied')).toEqual({ kind: 'error', message: 'access_denied' })
  })

  it('test_jeton_absent', () => {
    expect(parseCallbackHash('')).toEqual({ kind: 'error', message: 'Jeton de connexion absent.' })
    expect(parseCallbackHash('token_type=bearer')).toEqual({ kind: 'error', message: 'Jeton de connexion absent.' })
  })

  it('test_jeton_valide_lit_l_utilisateur', () => {
    const token = fakeJwt({
      sub: 'u-1',
      email: 'jean@exemple.fr',
      user_metadata: { full_name: 'Jean Test', avatar_url: 'https://exemple.fr/a.png' },
    })
    expect(parseCallbackHash(`access_token=${token}&token_type=bearer`)).toEqual({
      kind: 'session',
      token,
      user: { id: 'u-1', email: 'jean@exemple.fr', name: 'Jean Test', avatar: 'https://exemple.fr/a.png' },
    })
  })

  it('test_jeton_valide_replis_nom_email_avatar', () => {
    const token = fakeJwt({ sub: 'u-2', user_metadata: { email: 'meta@exemple.fr', name: 'Nom', picture: 'p.png' } })
    const result = parseCallbackHash(`access_token=${token}`)
    expect(result).toMatchObject({ kind: 'session', user: { email: 'meta@exemple.fr', name: 'Nom', avatar: 'p.png' } })

    const sansNom = fakeJwt({ sub: 'u-3', email: 'seul@exemple.fr' })
    expect(parseCallbackHash(`access_token=${sansNom}`)).toMatchObject({
      kind: 'session',
      user: { id: 'u-3', email: 'seul@exemple.fr', name: 'seul@exemple.fr', avatar: undefined },
    })
  })

  it('test_jeton_malforme_utilisateur_vide_sans_exception', () => {
    expect(parseCallbackHash('access_token=pas-un-jwt')).toEqual({
      kind: 'session',
      token: 'pas-un-jwt',
      user: { id: '', email: '', name: '', avatar: undefined },
    })
    expect(parseCallbackHash('access_token=a.%%%.c')).toMatchObject({ kind: 'session', user: { id: '' } })
  })
})

describe('postLoginDestination', () => {
  it('test_sans_invitation_vers_app', () => {
    expect(postLoginDestination(null)).toBe('/app')
  })

  it('test_invitation_conforme_vers_invite', () => {
    expect(postLoginDestination(INVITE)).toBe(`/invite/${INVITE}`)
  })

  it('test_bornes_16_et_128_caracteres_acceptees', () => {
    for (const value of ['a'.repeat(16), 'a'.repeat(128)]) {
      expect(postLoginDestination(value)).toBe(`/invite/${value}`)
    }
  })

  it('test_valeurs_refusees_vers_app', () => {
    for (const value of [
      'abc',
      'https://exemple.fr',
      '../x',
      '//evil.example',
      'a b',
      '',
      'a'.repeat(15),
      'a'.repeat(129),
      'a'.repeat(200),
      `${INVITE}/../admin`,
    ]) {
      expect(postLoginDestination(value)).toBe('/app')
    }
  })
})

describe('authorizeUrl', () => {
  it('test_url_d_autorisation_avec_retour_encode', () => {
    expect(authorizeUrl('https://auth.exemple.fr', 'google', 'https://app.exemple.fr')).toBe(
      'https://auth.exemple.fr/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fapp.exemple.fr%2Fcallback',
    )
  })

  it('test_sans_auth_url_aucune_redirection', () => {
    expect(authorizeUrl('', 'google', 'https://app.exemple.fr')).toBeNull()
  })
})

describe('providerLabel', () => {
  it('test_libelle_fournisseur_connu_ou_cle_brute', () => {
    expect(providerLabel('google')).toBe('Google')
    expect(providerLabel('twitter')).toBe('X (Twitter)')
    expect(providerLabel('keycloak')).toBe('keycloak')
  })
})

describe('pickActiveOrg', () => {
  const ids = ['o1', 'o2', 'o3']

  it('test_preferee_presente_devient_active', () => {
    expect(pickActiveOrg(ids, 'o1', 'o3')).toBe('o3')
  })

  it('test_preferee_absente_garde_la_courante', () => {
    expect(pickActiveOrg(ids, 'o2', 'inconnue')).toBe('o2')
    expect(pickActiveOrg(ids, 'o2')).toBe('o2')
  })

  it('test_courante_invalide_prend_la_premiere', () => {
    expect(pickActiveOrg(ids, 'supprimee')).toBe('o1')
    expect(pickActiveOrg(ids, null)).toBe('o1')
  })

  it('test_liste_vide_aucune_organisation', () => {
    expect(pickActiveOrg([], 'o1', 'o2')).toBeNull()
  })
})

describe('inviteErrorMessage', () => {
  it('test_message_du_serveur_affiche', () => {
    expect(inviteErrorMessage(new ApiError(410, { detail: 'Cette invitation a expiré' }), 'Repli')).toBe('Cette invitation a expiré')
    expect(inviteErrorMessage(new ApiError(403, { detail: 'Autre adresse' }), 'Repli')).toBe('Autre adresse')
  })

  it('test_reponse_sans_detail_donne_le_repli', () => {
    expect(inviteErrorMessage(new ApiError(500, null), "Erreur lors de l'acceptation")).toBe("Erreur lors de l'acceptation")
  })

  it('test_erreur_reseau_donne_erreur_de_connexion', () => {
    expect(inviteErrorMessage(new TypeError('Failed to fetch'), 'Repli')).toBe('Erreur de connexion')
  })
})

describe('atLeast', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function track(resolveAfter: number) {
    const state = { done: false }
    const promise = atLeast(new Promise<string>((r) => setTimeout(() => r('ok'), resolveAfter)), 2000).then((v) => {
      state.done = true
      return v
    })
    return { state, promise }
  }

  it('test_promesse_rapide_attend_le_delai_minimal', async () => {
    vi.useFakeTimers()
    const { state, promise } = track(500)
    await vi.advanceTimersByTimeAsync(1999)
    expect(state.done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(promise).resolves.toBe('ok')
  })

  it('test_promesse_lente_attend_sa_fin', async () => {
    vi.useFakeTimers()
    const { state, promise } = track(3000)
    await vi.advanceTimersByTimeAsync(2999)
    expect(state.done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(promise).resolves.toBe('ok')
  })
})
