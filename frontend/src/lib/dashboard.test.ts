// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { countLabel, DASHBOARD_LIST_SIZE, isPastDate, mostRecent } from './dashboard'

const TODAY = '2026-12-10'

describe('isPastDate', () => {
  it('hier est passe', () => expect(isPastDate('2026-12-09', TODAY)).toBe(true))
  it("aujourd'hui n'est pas passe", () => expect(isPastDate(TODAY, TODAY)).toBe(false))
  it("demain n'est pas passe", () => expect(isPastDate('2026-12-11', TODAY)).toBe(false))
  it('date absente : jamais passee', () => {
    expect(isPastDate(null, TODAY)).toBe(false)
    expect(isPastDate(undefined, TODAY)).toBe(false)
  })
  it('changement de mois et d annee', () => expect(isPastDate('2025-12-31', '2026-01-01')).toBe(true))

  it('3 factures envoyees dont une echue hier : une seule marquee', () => {
    const dues = ['2026-12-09', TODAY, '2026-12-20']
    expect(dues.filter((d) => isPastDate(d, TODAY))).toEqual(['2026-12-09'])
  })
})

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

describe('countLabel', () => {
  it('0 au singulier', () => expect(countLabel(0, 'facture en brouillon', 'factures en brouillon')).toBe('0 facture en brouillon'))
  it('1 au singulier', () => expect(countLabel(1, 'devis en brouillon', 'devis en brouillon')).toBe('1 devis en brouillon'))
  it('2 au pluriel', () => expect(countLabel(2, 'facture validée', 'factures validées')).toBe('2 factures validées'))
})
