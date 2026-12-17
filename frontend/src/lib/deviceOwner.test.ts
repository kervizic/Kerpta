// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees gardees sur l'appareil (docs/usine/fluidite/spec.md, B2.5, B2.6, CA2.9) :
// un onglet n'ecrit que si son jeton est encore celui du stockage (deconnexion ou
// autre compte dans un autre onglet) ; les requetes de l'Import IA ne sont pas gardees.

import { describe, expect, it } from 'vitest'
import { isKeptQuery, ownerPair } from './deviceData'

const U1 = '00000000-0000-4000-8000-0000000000u1'
const O1 = '00000000-0000-4000-8000-0000000000o1'
const state = { token: 'jeton-u1', user: { id: U1 }, activeOrgId: O1 }

describe('ownerPair', () => {
  it('meme jeton que le stockage : la paire (utilisateur, societe)', () => {
    expect(ownerPair(state, 'jeton-u1')).toEqual({ userId: U1, orgId: O1 })
  })

  it('jeton retire du stockage (deconnexion dans un autre onglet) : aucune paire', () => {
    expect(ownerPair(state, null)).toBeNull()
  })

  it('autre jeton dans le stockage (autre compte connecte ailleurs) : aucune paire', () => {
    expect(ownerPair(state, 'jeton-u2')).toBeNull()
  })

  it("jeton absent de l'onglet : aucune paire", () => {
    expect(ownerPair({ ...state, token: null }, null)).toBeNull()
  })

  it('utilisateur ou societe absents : aucune paire', () => {
    expect(ownerPair({ ...state, user: null }, 'jeton-u1')).toBeNull()
    expect(ownerPair({ ...state, activeOrgId: null }, 'jeton-u1')).toBeNull()
  })
})

describe('Import IA non garde (B2.6)', () => {
  it("les cles de l'Import IA sous la racine quotes ne sont pas gardees", () => {
    expect(isKeptQuery(['quotes', O1, 'lines', 'q', null], O1)).toBe(false)
    expect(isKeptQuery(['quotes', O1, 'mapper', 'q', null], O1)).toBe(false)
  })

  it('les autres cles des devis restent gardees', () => {
    expect(isKeptQuery(['quotes', O1, 'list', {}], O1)).toBe(true)
    expect(isKeptQuery(['quotes', O1, 'detail', 'Q1'], O1)).toBe(true)
  })
})
