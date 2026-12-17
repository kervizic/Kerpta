// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees gardees sur l'appareil (docs/usine/fluidite/spec.md, CA2.7 a CA2.12) :
// reglage par utilisateur, echeance, effacement, separation par utilisateur et
// societe, rien de secret, restauration. Stockage en memoire, QueryClient reel.

import { describe, expect, it } from 'vitest'
import { QueryClient, dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query'
import type { OrgMembership } from '@/stores/authStore'
import {
  DATA_PREFIX,
  MAX_DETAILS,
  SEEN_PREFIX,
  SETTING_PREFIX,
  buildSnapshot,
  clearDeviceData,
  dataKey,
  isExpired,
  isKeptQuery,
  readRetention,
  readSnapshot,
  retentionMs,
  scrub,
  seenKey,
  settingKey,
} from './deviceData'

const U1 = '00000000-0000-4000-8000-0000000000u1'
const U2 = '00000000-0000-4000-8000-0000000000u2'
const O1 = '00000000-0000-4000-8000-0000000000o1'
const O2 = '00000000-0000-4000-8000-0000000000o2'
const Q1 = '00000000-0000-4000-8000-0000000000q1'
const F1 = '00000000-0000-4000-8000-0000000000f1'
const C1 = '00000000-0000-4000-8000-0000000000c1'
const IBAN = 'FR7630006000011234567890189'
const DAY = 24 * 60 * 60_000

/** Stockage du navigateur en memoire. */
function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    keys: () => [...map.keys()],
  }
}

const ORGS: OrgMembership[] = [
  { org_id: O1, org_name: 'Societe 1', org_siret: null, org_siren: null, org_logo_url: null, org_logo_thumb: null, role: 'owner', joined_at: null },
]

/** Toutes les requetes du cache, y compris en erreur et en cours : le tri est celui de buildSnapshot. */
const everything = (qc: QueryClient): DehydratedState => dehydrate(qc, { shouldDehydrateQuery: () => true })

const snapshotOf = (qc: QueryClient, now = 1_000) =>
  buildSnapshot({ userId: U1, orgId: O1, now, queries: everything(qc), orgs: ORGS, modules: { quotes: true } })

const readOk = (raw: string | null, over: Partial<Parameters<typeof readSnapshot>[1]> = {}) =>
  readSnapshot(raw, { userId: U1, orgId: O1, hasSession: true, retention: '7', lastResponseAt: 1_000, now: 2_000, ...over })

describe('CA2.7 - reglage par appareil et par utilisateur', () => {
  it('valeurs lues off, 1, 7, 30 ; toute autre valeur ou absence -> off', () => {
    expect(readRetention('off')).toBe('off')
    expect(readRetention('1')).toBe('1')
    expect(readRetention('7')).toBe('7')
    expect(readRetention('30')).toBe('30')
    expect(readRetention('14')).toBe('off')
    expect(readRetention('')).toBe('off')
    expect(readRetention(null)).toBe('off')
  })

  it('le reglage de U1 ne s applique pas a U2', () => {
    expect(settingKey(U1)).not.toBe(settingKey(U2))
    expect(settingKey(U1).startsWith(SETTING_PREFIX)).toBe(true)
    const storage = memoryStorage()
    storage.setItem(settingKey(U1), '7')
    expect(readRetention(storage.getItem(settingKey(U1)))).toBe('7')
    expect(readRetention(storage.getItem(settingKey(U2)))).toBe('off')
  })

  it('durees en millisecondes', () => {
    expect(retentionMs('off')).toBe(0)
    expect(retentionMs('1')).toBe(DAY)
    expect(retentionMs('7')).toBe(7 * DAY)
    expect(retentionMs('30')).toBe(30 * DAY)
  })
})

describe('CA2.8 - echeance comptee depuis la derniere reponse du serveur', () => {
  const last = new Date(2026, 11, 9, 10, 0).getTime()

  it('7 jours : gardees a 09:59 le 16, effacees a 10:00', () => {
    expect(isExpired(last, '7', new Date(2026, 11, 16, 9, 59).getTime())).toBe(false)
    expect(isExpired(last, '7', new Date(2026, 11, 16, 10, 0).getTime())).toBe(true)
  })

  it('1 jour et 30 jours de meme', () => {
    expect(isExpired(last, '1', new Date(2026, 11, 10, 9, 59).getTime())).toBe(false)
    expect(isExpired(last, '1', new Date(2026, 11, 10, 10, 0).getTime())).toBe(true)
    expect(isExpired(last, '30', new Date(2027, 0, 8, 9, 59).getTime())).toBe(false)
    expect(isExpired(last, '30', new Date(2027, 0, 8, 10, 0).getTime())).toBe(true)
  })

  it('aucune reponse enregistree ou reglage off -> echu', () => {
    expect(isExpired(null, '30', last)).toBe(true)
    expect(isExpired(last, 'off', last)).toBe(true)
  })

  it('passage de 30 a 1 jour avec une reponse il y a 2 jours -> echu aussitot', () => {
    const now = last + 2 * DAY
    expect(isExpired(last, '30', now)).toBe(false)
    expect(isExpired(last, '1', now)).toBe(true)
  })

  it('aucune reponse enregistree : rien n est rendu', () => {
    const raw = JSON.stringify(snapshotOf(new QueryClient()))
    expect(readOk(raw, { lastResponseAt: null })).toBeNull()
  })
})

describe('CA2.9 - effacement de toutes les donnees gardees', () => {
  it('plus aucune donnee ni date de reponse, reglages et session gardes', () => {
    const storage = memoryStorage({
      [dataKey(U1, O1)]: '{}',
      [dataKey(U1, O2)]: '{}',
      [dataKey(U2, O1)]: '{}',
      [seenKey(U1)]: '1000',
      [seenKey(U2)]: '2000',
      [settingKey(U1)]: '7',
      [settingKey(U2)]: '30',
      supabase_access_token: 'jeton',
      kerpta_user: '{}',
      kerpta_active_org: O1,
      kerpta_theme: 'dark',
    })
    clearDeviceData(storage)
    const keys = storage.keys()
    expect(keys.filter((k) => k.startsWith(DATA_PREFIX) || k.startsWith(SEEN_PREFIX))).toEqual([])
    expect(keys.sort()).toEqual(
      [settingKey(U1), settingKey(U2), 'supabase_access_token', 'kerpta_user', 'kerpta_active_org', 'kerpta_theme'].sort(),
    )
    expect(storage.getItem(settingKey(U1))).toBe('7')
  })
})

describe('CA2.10 - separation par utilisateur et par societe', () => {
  it('cles differentes par paire', () => {
    expect(dataKey(U1, O1)).not.toBe(dataKey(U2, O1))
    expect(dataKey(U1, O1)).not.toBe(dataKey(U1, O2))
    expect(dataKey(U1, O1).startsWith(DATA_PREFIX)).toBe(true)
    expect(seenKey(U1)).not.toBe(seenKey(U2))
  })

  it('ecrit pour (U1, O1), relu pour une autre paire ou sans session -> rien', () => {
    const qc = new QueryClient()
    qc.setQueryData(['quotes', O1, 'detail', Q1], { id: Q1, number: 'DV-2026-0012' })
    const raw = JSON.stringify(snapshotOf(qc))
    expect(readOk(raw)).not.toBeNull()
    expect(readOk(raw, { userId: U2 })).toBeNull()
    expect(readOk(raw, { orgId: O2 })).toBeNull()
    expect(readOk(raw, { hasSession: false })).toBeNull()
  })

  it('isKeptQuery exige la racine gardee et la societe', () => {
    expect(isKeptQuery(['quotes', O1, 'list', {}], O1)).toBe(true)
    expect(isKeptQuery(['quotes', O2, 'list', {}], O1)).toBe(false)
    expect(isKeptQuery(['bank-accounts', O1], O1)).toBe(false)
    expect(isKeptQuery(['ai-config'], O1)).toBe(false)
  })
})

describe('CA2.11 - rien de secret dans ce qui est garde', () => {
  async function filledCache() {
    const qc = new QueryClient()
    qc.setQueryData(['quotes', O1, 'list', { page: 1 }], {
      items: [{ id: Q1, number: 'DV-2026-0012', client_name: 'Dupont SA', refresh_token: 'rt-123' }],
      total: 1,
    })
    qc.setQueryData(['invoices', O1, 'detail', F1], {
      id: F1,
      number: 'FA-2026-0001',
      total_ttc: '120.00',
      bank_details: { iban: IBAN, bic: 'AGRIFRPP', bank_name: 'Banque' },
    })
    qc.setQueryData(['billing-profiles', O1], [
      {
        id: 'P1',
        name: 'Principal',
        payment_terms: 30,
        bank_account_id: 'B1',
        bank_account_label: 'Compte principal',
        bank_account_iban: IBAN,
        bank_account_bic: 'AGRIFRPP',
        bank_account_bank_name: 'Banque',
      },
    ])
    qc.setQueryData(['clients', O1, 'detail', C1], { id: C1, name: 'Dupont SA' })
    qc.setQueryData(['bank-accounts', O1], [{ id: 'B1', iban: IBAN, bic: 'AGRIFRPP' }])
    qc.setQueryData(['platform-api-keys'], [{ id: 'K1', api_key: 'sk-cle' }])
    qc.setQueryData(['ai-config'], { model: 'vl', secret: 'secret-ia' })
    qc.setQueryData(['storage-connections', O1], [{ id: 'S1', password: 'mdp' }])
    qc.setQueryData(['imports', O1, 'file', 'I1'], { content: 'JVBERi0xLjQK' })
    qc.setQueryData(['catalog', O1, 'list', {}], { items: [{ id: 'A1' }], total: 1 })
    qc.setQueryData(['contracts', O1, 'list', 1, {}], { items: [{ id: 'CT1' }], total: 1 })
    qc.setQueryData(['executions', O1, 'list', {}], { items: [{ id: 'E1' }], total: 1 })
    await qc.prefetchQuery({
      queryKey: ['invoices', O1, 'detail', 'F-erreur'],
      queryFn: () => Promise.reject(new Error('refus')),
      retry: false,
    })
    void qc.prefetchQuery({ queryKey: ['quotes', O1, 'detail', 'Q-en-cours'], queryFn: () => new Promise(() => {}) })
    return qc
  }

  it('garde devis, factures sans bank_details, profils sans champs bancaires, et rien d autre', async () => {
    const snap = snapshotOf(await filledCache())
    const byRoot = Object.fromEntries(snap.queries.queries.map((q) => [JSON.stringify(q.queryKey), q.state.data]))
    expect(Object.keys(byRoot).sort()).toEqual(
      [
        JSON.stringify(['quotes', O1, 'list', { page: 1 }]),
        JSON.stringify(['invoices', O1, 'detail', F1]),
        JSON.stringify(['billing-profiles', O1]),
        JSON.stringify(['clients', O1, 'detail', C1]),
      ].sort(),
    )
    expect(byRoot[JSON.stringify(['quotes', O1, 'list', { page: 1 }])]).toEqual({
      items: [{ id: Q1, number: 'DV-2026-0012', client_name: 'Dupont SA' }],
      total: 1,
    })
    expect(byRoot[JSON.stringify(['invoices', O1, 'detail', F1])]).toEqual({ id: F1, number: 'FA-2026-0001', total_ttc: '120.00' })
    expect(byRoot[JSON.stringify(['billing-profiles', O1])]).toEqual([{ id: 'P1', name: 'Principal', payment_terms: 30 }])
    expect(snap.queries.mutations).toEqual([])
  })

  it('le texte garde ne contient aucune chaine sensible ni l IBAN', async () => {
    const text = JSON.stringify(snapshotOf(await filledCache()))
    for (const word of ['iban', 'bic', 'token', 'secret', 'password', 'api_key']) {
      expect(text.toLowerCase()).not.toContain(word)
    }
    expect(text).not.toContain(IBAN)
    expect(text).not.toContain('JVBERi0')
  })

  it('scrub retire bank_details et les noms sensibles a toute profondeur, sans toucher l original', () => {
    const value = { a: [{ b: { Access_Token: 'x', name: 'n' } }], bank_details: { iban: IBAN }, client_bic: 'X', label: 'ok' }
    const before = structuredClone(value)
    expect(scrub(value)).toEqual({ a: [{ b: { name: 'n' } }], label: 'ok' })
    expect(value).toEqual(before)
  })

  it(`au plus ${MAX_DETAILS} details, les plus recents`, () => {
    const qc = new QueryClient()
    const total = MAX_DETAILS + 5
    for (let i = 0; i < total; i++) {
      qc.setQueryData(['quotes', O1, 'detail', `Q${i}`], { id: `Q${i}` }, { updatedAt: 10_000 + i })
    }
    qc.setQueryData(['quotes', O1, 'list', {}], { items: [], total: 0 }, { updatedAt: 1 })
    const kept = snapshotOf(qc).queries.queries
    const details = kept.filter((q) => q.queryKey[2] === 'detail').map((q) => q.queryKey[3])
    expect(details).toHaveLength(MAX_DETAILS)
    expect(details).not.toContain('Q0')
    expect(details).not.toContain('Q4')
    expect(details).toContain('Q5')
    expect(details).toContain(`Q${total - 1}`)
    expect(kept.some((q) => q.queryKey[2] === 'list')).toBe(true)
  })
})

describe('CA2.12 - restauration', () => {
  const RECEIVED_AT = new Date(2026, 11, 16, 14, 32).getTime()

  function savedRaw() {
    const qc = new QueryClient()
    qc.setQueryData(['quotes', O1, 'detail', Q1], { id: Q1, number: 'DV-2026-0012' }, { updatedAt: RECEIVED_AT })
    qc.setQueryData(['vat-rates', O1], [{ rate: '20.00' }], { updatedAt: RECEIVED_AT })
    return JSON.stringify(snapshotOf(qc, RECEIVED_AT + 1_000))
  }

  it('off, echeance passee, autre utilisateur, autre societe, JSON faux, autre version -> rien', () => {
    const raw = savedRaw()
    const base = { lastResponseAt: RECEIVED_AT, now: RECEIVED_AT + DAY }
    expect(readOk(raw, { ...base, retention: 'off' })).toBeNull()
    expect(readOk(raw, { ...base, retention: '1' })).toBeNull()
    expect(readOk(raw, { ...base, userId: U2 })).toBeNull()
    expect(readOk(raw, { ...base, orgId: O2 })).toBeNull()
    expect(readOk('{pas du json', base)).toBeNull()
    expect(readOk(null, base)).toBeNull()
    expect(readOk(JSON.stringify({ ...JSON.parse(raw), v: 2 }), base)).toBeNull()
  })

  it('rend les donnees de (U1, O1) avec leur date de reception, hydratees sous les memes cles', () => {
    const snap = readOk(savedRaw(), { lastResponseAt: RECEIVED_AT, now: RECEIVED_AT + DAY })
    expect(snap).not.toBeNull()
    expect(snap!.orgs).toEqual(ORGS)
    expect(snap!.modules).toEqual({ quotes: true })
    const fresh = new QueryClient()
    hydrate(fresh, snap!.queries)
    expect(fresh.getQueryData(['quotes', O1, 'detail', Q1])).toEqual({ id: Q1, number: 'DV-2026-0012' })
    expect(fresh.getQueryData(['vat-rates', O1])).toEqual([{ rate: '20.00' }])
    expect(fresh.getQueryState(['quotes', O1, 'detail', Q1])?.dataUpdatedAt).toBe(RECEIVED_AT)
  })

  it('une requete d une autre societe glissee dans la copie est retiree', () => {
    const parsed = JSON.parse(savedRaw())
    const foreign = { ...parsed.queries.queries[0], queryKey: ['quotes', O2, 'detail', Q1], queryHash: JSON.stringify(['quotes', O2, 'detail', Q1]) }
    parsed.queries.queries.push(foreign)
    const snap = readOk(JSON.stringify(parsed), { lastResponseAt: RECEIVED_AT, now: RECEIVED_AT + DAY })
    expect(snap!.queries.queries.every((q) => q.queryKey[1] === O1)).toBe(true)
  })
})
