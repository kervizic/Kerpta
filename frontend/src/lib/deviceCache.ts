// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Copie de l'appareil (docs/usine/fluidite/spec.md, B2) : restauration avant le
// premier rendu et a chaque changement de (jeton, utilisateur, societe active),
// ecriture au plus une fois par seconde et au passage de l'onglet en arriere-plan,
// echeance verifiee a l'ouverture, au retour sur l'onglet et a chaque ecriture.

import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query'
import { hasSession } from '@/lib/api'
import { TOKEN_KEY, useAuthStore } from '@/stores/authStore'
import { useConnectionStore } from '@/stores/connectionStore'
import { useModuleStore } from '@/stores/moduleStore'
import {
  buildSnapshot,
  clearDeviceData,
  dataKey,
  eraseThreshold,
  isExpired,
  isReceivedSince,
  ownerPair,
  readRetention,
  readSnapshot,
  seenKey,
  settingKey,
  type Retention,
} from './deviceData'

const WRITE_DELAY_MS = 1_000

let client: QueryClient | null = null
let timer: ReturnType<typeof setTimeout> | null = null
/** Apres un effacement ou un passage sur 'off', seule une donnee relue depuis le serveur est gardee de nouveau (B2.5). */
let erasedAt = 0

function currentPair(): { userId: string; orgId: string } | null {
  return ownerPair(useAuthStore.getState(), localStorage.getItem(TOKEN_KEY))
}

function lastResponseAt(userId: string): number | null {
  const raw = localStorage.getItem(seenKey(userId))
  return raw === null ? null : Number(raw) || null
}

/** Echeance (B2.4) : vrai si la copie de l'utilisateur peut rester ; echue, elle est effacee (toutes ses societes). */
function keepUntilExpiry(userId: string, retention: Retention): boolean {
  if (retention === 'off') return false
  if (!isExpired(lastResponseAt(userId), retention, Date.now())) return true
  const prefix = dataKey(userId, '')
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
  for (const k of keys) if (k?.startsWith(prefix)) localStorage.removeItem(k)
  localStorage.removeItem(seenKey(userId))
  erasedAt = Date.now()
  return false
}

function restore() {
  const pair = currentPair()
  if (!client || !pair) return
  const retention = getRetention(pair.userId)
  if (!keepUntilExpiry(pair.userId, retention)) return
  const snap = readSnapshot(localStorage.getItem(dataKey(pair.userId, pair.orgId)), {
    ...pair,
    hasSession: hasSession(),
    retention,
    lastResponseAt: lastResponseAt(pair.userId),
    now: Date.now(),
  })
  if (!snap) return
  // Une donnee deja en memoire de l'onglet n'est jamais remplacee par la copie.
  const cache = client.getQueryCache()
  hydrate(client, {
    mutations: [],
    queries: snap.queries.queries.filter((q) => cache.find({ queryKey: q.queryKey, exact: true })?.state.data === undefined),
  })
  if (snap.orgs && useAuthStore.getState().orgs === null) {
    const active = snap.orgs.find((o) => o.org_id === pair.orgId)
    useAuthStore.setState({ orgs: snap.orgs, permissions: active?.permissions ?? null })
  }
  if (snap.modules && useModuleStore.getState().orgId !== pair.orgId) {
    useModuleStore.setState({ config: snap.modules, orgId: pair.orgId, loading: false })
  }
}

function save() {
  if (timer) clearTimeout(timer)
  timer = null
  const pair = currentPair()
  if (!client || !pair) return
  const retention = getRetention(pair.userId)
  if (retention === 'off') return
  const okAt = useConnectionStore.getState().lastOkAt
  if (okAt !== null) localStorage.setItem(seenKey(pair.userId), String(okAt))
  if (!keepUntilExpiry(pair.userId, retention)) return
  const modules = useModuleStore.getState()
  const snapshot = buildSnapshot({
    ...pair,
    now: Date.now(),
    queries: dehydrate(client, {
      shouldDehydrateQuery: (q) => isReceivedSince(q.state, erasedAt),
    }),
    orgs: useAuthStore.getState().orgs,
    modules: modules.orgId === pair.orgId && !modules.loading ? modules.config : null,
  })
  const key = dataKey(pair.userId, pair.orgId)
  try {
    localStorage.setItem(key, JSON.stringify(snapshot))
  } catch {
    // Quota depasse : rien n'est garde pour cette paire.
    localStorage.removeItem(key)
  }
}

export function startDeviceCache(qc: QueryClient): void {
  client = qc
  restore()
  const pairOf = () => {
    const { token, user, activeOrgId } = useAuthStore.getState()
    return `${token}|${user?.id}|${activeOrgId}`
  }
  let pair = pairOf()
  useAuthStore.subscribe(() => {
    const next = pairOf()
    if (next === pair) return
    pair = next
    // Ecriture en attente de l'ancienne paire abandonnee (deconnexion : rien n'est reecrit).
    if (timer) clearTimeout(timer)
    timer = null
    restore()
  })
  qc.getQueryCache().subscribe(() => {
    timer ??= setTimeout(save, WRITE_DELAY_MS)
  })
  document.addEventListener('visibilitychange', () => {
    const p = currentPair()
    if (document.visibilityState === 'hidden') save()
    else if (p) keepUntilExpiry(p.userId, getRetention(p.userId))
  })
}

export function getRetention(userId: string): Retention {
  return readRetention(localStorage.getItem(settingKey(userId)))
}

/** 'off' efface toutes les donnees gardees ; une autre duree s'applique aussitot (B2.4, B2.5). */
export function setRetention(userId: string, r: Retention): void {
  localStorage.setItem(settingKey(userId), r)
  erasedAt = eraseThreshold(erasedAt, r, Date.now())
  if (r === 'off') clearDeviceData(localStorage)
  else save()
}

/** « Effacer les donnees de cet appareil » : le reglage ne change pas. */
export function clearAllDeviceData(): void {
  clearDeviceData(localStorage)
  erasedAt = Date.now()
}
