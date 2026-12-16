// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Retour du reseau quand le navigateur se dit en ligne mais que le serveur etait
// injoignable (docs/usine/fluidite/spec.md, B2.7 dernier point).

import { describe, expect, it } from 'vitest'
import { shouldProbe } from './connection'

describe('shouldProbe', () => {
  it('navigateur en ligne et serveur injoignable : sonder', () => {
    expect(shouldProbe({ navigatorOnline: true, reachable: false })).toBe(true)
  })

  it('autres cas : ne pas sonder', () => {
    expect(shouldProbe({ navigatorOnline: true, reachable: true })).toBe(false)
    expect(shouldProbe({ navigatorOnline: false, reachable: false })).toBe(false)
    expect(shouldProbe({ navigatorOnline: false, reachable: true })).toBe(false)
  })
})
