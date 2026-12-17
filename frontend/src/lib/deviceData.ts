// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees gardees sur l'appareil (docs/usine/fluidite/spec.md, B2) : reglage,
// echeance, separation par (utilisateur, societe), liste fermee de ce qui est
// garde et retrait des champs bancaires et secrets. Fonctions pures.

import type { DehydratedState, QueryKey } from '@tanstack/react-query'
import type { OrgMembership } from '@/stores/authStore'

export type Retention = 'off' | '1' | '7' | '30'

export const SETTING_PREFIX = 'kerpta_device_setting:'
export const SEEN_PREFIX = 'kerpta_device_seen:'
export const DATA_PREFIX = 'kerpta_device_data:'
/** Details gardes au plus par societe, les plus recents. */
export const MAX_DETAILS = 200

/** Lot 1 et donnees de reference necessaires a son affichage (B2.6). */
export const KEPT_ROOTS: readonly string[] = [
  'quotes',
  'invoices',
  'clients',
  'quote-document-types',
  'billing-profiles',
  'vat-rates',
  'units',
  'document-columns',
  'org-vat-regime',
  'payment-methods',
]

const DAY_MS = 24 * 60 * 60_000
const RETENTIONS: readonly Retention[] = ['off', '1', '7', '30']
const SECRET_NAME = /iban|bic|token|secret|password|api_key/i

export const settingKey = (userId: string) => SETTING_PREFIX + userId
export const seenKey = (userId: string) => SEEN_PREFIX + userId
export const dataKey = (userId: string, orgId: string) => `${DATA_PREFIX}${userId}:${orgId}`

export function readRetention(raw: string | null): Retention {
  return RETENTIONS.find((r) => r === raw) ?? 'off'
}

export function retentionMs(r: Retention): number {
  return r === 'off' ? 0 : Number(r) * DAY_MS
}

/** Vrai si 'off', aucune reponse enregistree, ou duree ecoulee depuis la derniere reponse du serveur (B2.4). */
export function isExpired(lastResponseAt: number | null, r: Retention, now: number): boolean {
  return r === 'off' || lastResponseAt === null || now - lastResponseAt >= retentionMs(r)
}

/** Cles de l'Import IA rangees sous la racine `quotes` (B2.6 exclut l'Import IA). */
const IMPORT_SUBKEYS: readonly unknown[] = ['lines', 'mapper']

/**
 * Date a partir de laquelle une donnee recue peut de nouveau etre gardee : le passage sur
 * 'off' la deplace, comme « Effacer » ou une echeance ; une autre duree la laisse (B2.5).
 */
export function eraseThreshold(previous: number, r: Retention, now: number): number {
  return r === 'off' ? now : previous
}

/** Requete reussie et recue depuis le dernier effacement de l'onglet (B2.5). */
export function isReceivedSince(state: { status: string; dataUpdatedAt: number }, threshold: number): boolean {
  return state.status === 'success' && state.dataUpdatedAt >= threshold
}

export function isKeptQuery(key: QueryKey, orgId: string): boolean {
  return KEPT_ROOTS.includes(key[0] as string) && key[1] === orgId && !IMPORT_SUBKEYS.includes(key[2])
}

/**
 * Paire (utilisateur, societe) sous laquelle l'onglet peut lire et ecrire, seulement si son
 * jeton est encore celui du stockage : un onglet reste ouvert apres une deconnexion ou une
 * connexion d'un autre compte ailleurs n'ecrit rien (B2.5, B2.6).
 */
export function ownerPair(
  state: { token: string | null; user: { id: string } | null; activeOrgId: string | null },
  storedToken: string | null,
): { userId: string; orgId: string } | null {
  const { token, user, activeOrgId } = state
  return token && token === storedToken && user && activeOrgId ? { userId: user.id, orgId: activeOrgId } : null
}

/** Copie sans coordonnees bancaires (`bank_details`, `bank_account_*`) ni champ au nom sensible, a toute profondeur. */
export function scrub<T>(value: T): T {
  if (Array.isArray(value)) return value.map(scrub) as T
  if (value === null || typeof value !== 'object') return value
  const kept = Object.entries(value).filter(
    ([k]) => k !== 'bank_details' && !k.startsWith('bank_account') && !SECRET_NAME.test(k),
  )
  return Object.fromEntries(kept.map(([k, v]) => [k, scrub(v)])) as T
}

export interface DeviceSnapshot {
  v: 1
  userId: string
  orgId: string
  savedAt: number
  /** Requetes reussies gardees, nettoyees. */
  queries: DehydratedState
  orgs: OrgMembership[] | null
  modules: Record<string, boolean> | null
}

type DehydratedQuery = DehydratedState['queries'][number]

/** Requetes reussies de la liste fermee et de la societe ; details limites aux plus recents. */
function keptQueries(queries: readonly DehydratedQuery[], orgId: string): DehydratedQuery[] {
  const ok = queries.filter((q) => isKeptQuery(q.queryKey, orgId) && q.state.status === 'success' && q.state.data !== undefined)
  const recentDetails = new Set(
    ok
      .filter((q) => q.queryKey[2] === 'detail')
      .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
      .slice(0, MAX_DETAILS),
  )
  return ok
    .filter((q) => q.queryKey[2] !== 'detail' || recentDetails.has(q))
    .map((q) => ({ ...q, state: { ...q.state, data: scrub(q.state.data) } }))
}

export function buildSnapshot(i: {
  userId: string
  orgId: string
  now: number
  queries: DehydratedState
  orgs: OrgMembership[] | null
  modules: Record<string, boolean> | null
}): DeviceSnapshot {
  return {
    v: 1,
    userId: i.userId,
    orgId: i.orgId,
    savedAt: i.now,
    queries: { mutations: [], queries: keptQueries(i.queries.queries, i.orgId) },
    orgs: scrub(i.orgs),
    modules: i.modules,
  }
}

/** Copie de (utilisateur, societe) si elle peut s'afficher (B2.3, B2.4) ; requetes d'une autre societe retirees. */
export function readSnapshot(
  raw: string | null,
  expect: { userId: string; orgId: string; hasSession: boolean; retention: Retention; lastResponseAt: number | null; now: number },
): DeviceSnapshot | null {
  if (raw === null || !expect.hasSession || isExpired(expect.lastResponseAt, expect.retention, expect.now)) return null
  let snap: DeviceSnapshot
  try {
    snap = JSON.parse(raw) as DeviceSnapshot
  } catch {
    return null
  }
  if (snap?.v !== 1 || snap.userId !== expect.userId || snap.orgId !== expect.orgId || !Array.isArray(snap.queries?.queries)) {
    return null
  }
  return { ...snap, queries: { mutations: [], queries: snap.queries.queries.filter((q) => isKeptQuery(q.queryKey, expect.orgId)) } }
}

/** Efface les copies et dates de reponse de tous les utilisateurs ; jamais les reglages (B2.5). */
export function clearDeviceData(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): void {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key && (key.startsWith(DATA_PREFIX) || key.startsWith(SEEN_PREFIX))) keys.push(key)
  }
  keys.forEach((k) => storage.removeItem(k))
}
