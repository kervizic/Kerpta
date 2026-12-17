// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// T3 bis (docs/usine/fluidite/spec.md, B2.5, B2.6, CA2.9, CA2.11) : apres « Desactive »
// puis reactivation dans le meme onglet, seule une donnee relue ensuite est gardee ;
// modes de reglement gardes, sans champ bancaire.

import { describe, expect, it } from 'vitest'
import { QueryClient, dehydrate } from '@tanstack/react-query'
import { buildSnapshot, eraseThreshold, isReceivedSince } from './deviceData'

const U1 = '00000000-0000-4000-8000-0000000000u1'
const O1 = '00000000-0000-4000-8000-0000000000o1'
const IBAN = 'FR7630006000011234567890189'

describe('CA2.9 - passage sur off puis reactivation dans le meme onglet', () => {
  it('off deplace le seuil ; une autre duree le laisse en place', () => {
    expect(eraseThreshold(0, 'off', 5_000)).toBe(5_000)
    expect(eraseThreshold(5_000, '7', 9_000)).toBe(5_000)
    expect(eraseThreshold(5_000, '1', 9_000)).toBe(5_000)
    expect(eraseThreshold(5_000, '30', 9_000)).toBe(5_000)
    expect(eraseThreshold(5_000, 'off', 12_000)).toBe(12_000)
  })

  it('seule la donnee recue apres off est gardee apres reactivation', () => {
    const qc = new QueryClient()
    qc.setQueryData(['quotes', O1, 'list', { page: 1 }], { items: [], total: 0 }, { updatedAt: 4_000 })
    const offAt = 5_000
    let threshold = eraseThreshold(0, 'off', offAt)
    threshold = eraseThreshold(threshold, '7', 6_000)
    qc.setQueryData(['invoices', O1, 'list', { page: 1 }], { items: [], total: 0 }, { updatedAt: 7_000 })
    qc.setQueryData(['clients', O1, 'list', {}], { items: [], total: 0 }, { updatedAt: offAt })

    const kept = dehydrate(qc, { shouldDehydrateQuery: (q) => isReceivedSince(q.state, threshold) }).queries.map((q) => q.queryKey[0])
    expect(kept.sort()).toEqual(['clients', 'invoices'])
  })

  it('une requete en erreur ou en cours n est jamais gardee', () => {
    expect(isReceivedSince({ status: 'error', dataUpdatedAt: 9_000 }, 0)).toBe(false)
    expect(isReceivedSince({ status: 'pending', dataUpdatedAt: 9_000 }, 0)).toBe(false)
    expect(isReceivedSince({ status: 'success', dataUpdatedAt: 4_999 }, 5_000)).toBe(false)
    expect(isReceivedSince({ status: 'success', dataUpdatedAt: 5_000 }, 5_000)).toBe(true)
  })
})

describe('CA2.11 - modes de reglement gardes, sans champ bancaire', () => {
  it('la requete payment-methods est gardee, le texte garde ne contient rien de secret', () => {
    const qc = new QueryClient()
    qc.setQueryData(['payment-methods', O1], [
      { id: 'M1', label: 'Virement', position: 0, bank_account_iban: IBAN, bic: 'AGRIFRPP', api_key: 'sk-cle' },
      { id: 'M2', label: 'Cheque', position: 1 },
    ])
    qc.setQueryData(['payment-methods', 'autre-societe'], [{ id: 'M9', label: 'Especes', position: 0 }])
    const snap = buildSnapshot({
      userId: U1,
      orgId: O1,
      now: 1_000,
      queries: dehydrate(qc, { shouldDehydrateQuery: () => true }),
      orgs: null,
      modules: null,
    })

    expect(snap.queries.queries.map((q) => q.queryKey)).toEqual([['payment-methods', O1]])
    expect(snap.queries.queries[0].state.data).toEqual([
      { id: 'M1', label: 'Virement', position: 0 },
      { id: 'M2', label: 'Cheque', position: 1 },
    ])
    const text = JSON.stringify(snap)
    expect(text).not.toMatch(/iban|bic|token|secret|password|api_key/i)
    expect(text).not.toContain(IBAN)
  })
})
