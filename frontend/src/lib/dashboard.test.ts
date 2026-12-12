// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  countLabel,
  DASHBOARD_LIST_SIZE,
  mergeStatusLists,
  mostRecent,
  PENDING_QUOTE_STATUSES,
  RECEIVABLE_STATUSES,
  type StatusListResult,
} from './dashboard'

describe('mostRecent', () => {
  const doc = (id: string, created_at: string | null) => ({ id, created_at })

  it('fusionne 3 listes, trie par creation decroissante et garde 5 sur 7', () => {
    const sent = [doc('s1', '2026-12-08T10:00:00Z'), doc('s2', '2026-12-01T10:00:00Z'), doc('s3', '2026-11-20T10:00:00Z')]
    const partial = [doc('p1', '2026-12-09T10:00:00Z'), doc('p2', '2026-11-01T10:00:00Z')]
    const overdue = [doc('o1', '2026-12-05T10:00:00Z'), doc('o2', '2026-10-01T10:00:00Z')]
    expect(mostRecent([sent, partial, overdue], DASHBOARD_LIST_SIZE).map((d) => d.id)).toEqual(['p1', 's1', 'o1', 's2', 's3'])
  })

  it('created_at null en dernier', () => {
    const rows = mostRecent([[doc('a', null), doc('b', '2026-01-01T00:00:00Z')], [doc('c', '2026-02-01T00:00:00Z')]], 5)
    expect(rows.map((d) => d.id)).toEqual(['c', 'b', 'a'])
  })

  it('ordre stable a egalite', () => {
    const same = '2026-12-01T00:00:00Z'
    const rows = mostRecent([[doc('a', same), doc('b', null)], [doc('c', same), doc('d', null)]], 5)
    expect(rows.map((d) => d.id)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('listes vides', () => expect(mostRecent([[], [], []], 5)).toEqual([]))

  it('ne modifie pas les listes recues', () => {
    const list = [doc('a', '2026-01-01T00:00:00Z'), doc('b', '2026-02-01T00:00:00Z')]
    mostRecent([list], 5)
    expect(list.map((d) => d.id)).toEqual(['a', 'b'])
  })
})

describe('statuts des sections', () => {
  it('factures a encaisser : envoyees, partielles, en retard', () =>
    expect(RECEIVABLE_STATUSES).toEqual(['sent', 'partial', 'overdue']))
  it('devis en attente de reponse : envoyes et expires', () => expect(PENDING_QUOTE_STATUSES).toEqual(['sent', 'expired']))
})

describe('mergeStatusLists', () => {
  const doc = (id: string, created_at: string | null) => ({ id, created_at })
  const ok = (items: ReturnType<typeof doc>[], total: number): StatusListResult<ReturnType<typeof doc>> => ({
    data: { items, total },
    isLoading: false,
    isError: false,
    refetch: () => undefined,
  })

  it('nombre = somme des total, pas des lignes recues', () => {
    const merged = mergeStatusLists([ok([doc('s1', '2026-12-01T00:00:00Z')], 12), ok([doc('e1', '2026-12-02T00:00:00Z')], 3)], 5)
    expect(merged.count).toBe(15)
    expect(merged.rows.map((d) => d.id)).toEqual(['e1', 's1'])
  })

  it('garde les size plus recents de toutes les listes', () => {
    const a = ok([doc('a1', '2026-12-05T00:00:00Z'), doc('a2', '2026-12-01T00:00:00Z')], 2)
    const b = ok([doc('b1', '2026-12-04T00:00:00Z'), doc('b2', '2026-12-03T00:00:00Z')], 2)
    expect(mergeStatusLists([a, b], 3).rows.map((d) => d.id)).toEqual(['a1', 'b1', 'b2'])
  })

  it('chargement ou erreur si une seule requete l est, sans donnees : 0', () => {
    const loading: StatusListResult<ReturnType<typeof doc>> = { isLoading: true, isError: false, refetch: () => undefined }
    const failed: StatusListResult<ReturnType<typeof doc>> = { isLoading: false, isError: true, refetch: () => undefined }
    const merged = mergeStatusLists([ok([], 4), loading, failed], 5)
    expect(merged.isLoading).toBe(true)
    expect(merged.isError).toBe(true)
    expect(merged.count).toBe(4)
    expect(merged.rows).toEqual([])
    expect(mergeStatusLists([ok([], 0), ok([], 0)], 5)).toMatchObject({ isLoading: false, isError: false, count: 0 })
  })

  it('refetch relance toutes les requetes', () => {
    const calls: string[] = []
    const r = (name: string): StatusListResult<ReturnType<typeof doc>> => ({ ...ok([], 0), refetch: () => calls.push(name) })
    mergeStatusLists([r('sent'), r('expired')], 5).refetch()
    expect(calls).toEqual(['sent', 'expired'])
  })
})

describe('countLabel', () => {
  it('0 au singulier', () => expect(countLabel(0, 'facture en brouillon', 'factures en brouillon')).toBe('0 facture en brouillon'))
  it('1 au singulier', () => expect(countLabel(1, 'devis en brouillon', 'devis en brouillon')).toBe('1 devis en brouillon'))
  it('2 au pluriel', () => expect(countLabel(2, 'facture validée', 'factures validées')).toBe('2 factures validées'))
})
