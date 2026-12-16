// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etat de connexion, ecritures permises et mentions (docs/usine/fluidite/spec.md,
// B1.7, B1.9, B2.7 ; plan, contrat 6). Fonctions pures.

export interface ConnectionState { navigatorOnline: boolean; reachable: boolean }
export type ConnectionEvent = 'browser-online' | 'browser-offline' | 'network-error' | 'server-response'

/** 'browser-online' ne rend pas le serveur joignable ; toute reponse HTTP (4xx, 5xx compris) le rend. */
export function nextConnection(s: ConnectionState, e: ConnectionEvent): ConnectionState {
  switch (e) {
    case 'browser-online': return { ...s, navigatorOnline: true }
    case 'browser-offline': return { ...s, navigatorOnline: false }
    case 'network-error': return { ...s, reachable: false }
    case 'server-response': return { navigatorOnline: true, reachable: true }
  }
}

export function isOffline(s: ConnectionState): boolean {
  return !s.navigatorOnline || !s.reachable
}

/** Navigateur en ligne mais serveur injoignable : relancer les lectures pour constater son retour (B2.7). */
export function shouldProbe(s: ConnectionState): boolean {
  return s.navigatorOnline && !s.reachable
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Lecture toujours envoyee ; ecriture hors connexion refusee aussitot, jamais mise en attente. */
export function sendDecision(method: HttpMethod, offline: boolean): 'send' | 'refuse' {
  return method !== 'GET' && offline ? 'refuse' : 'send'
}

export type WriteAction =
  | 'create' | 'save' | 'send' | 'validate' | 'accept' | 'invoice' | 'duplicate' | 'archive'
  | 'mark-paid' | 'credit-note' | 'delete' | 'import' | 'client-field' | 'contact' | 'pdf'

/** immediate vrai : archive, client-field, contact (B1.9) ; les autres ne touchent pas le cache avant la reponse. */
export const WRITE_ACTIONS: Record<WriteAction, { immediate: boolean }> = {
  create: { immediate: false },
  save: { immediate: false },
  send: { immediate: false },
  validate: { immediate: false },
  accept: { immediate: false },
  invoice: { immediate: false },
  duplicate: { immediate: false },
  archive: { immediate: true },
  'mark-paid': { immediate: false },
  'credit-note': { immediate: false },
  delete: { immediate: false },
  import: { immediate: false },
  'client-field': { immediate: true },
  contact: { immediate: true },
  pdf: { immediate: false },
}

export function actionAllowed(action: WriteAction | 'read', offline: boolean): boolean {
  return action === 'read' || !offline
}

export const OFFLINE_NOTICE = 'Hors connexion : consultation seule. Les modifications redeviennent possibles au retour du réseau.'
export const OFFLINE_EMPTY = 'Pas de connexion. Cet écran n’a pas été gardé sur cet appareil.'
export const MENTION_DELAY_MS = 2_000

const pad = (n: number) => String(n).padStart(2, '0')

/** « 16/12/2026 à 14:32 », heure de l'appareil. */
export function formatDataDate(ms: number): string {
  const d = new Date(ms)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} à ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function connectionMention({ offline, updatedAt, confirmed, waitedMs }: {
  offline: boolean; updatedAt: number | null; confirmed: boolean; waitedMs: number
}): string | null {
  if (updatedAt === null) return null
  if (offline) return `Hors connexion - données du ${formatDataDate(updatedAt)}`
  if (!confirmed && waitedMs >= MENTION_DELAY_MS) return `Données du ${formatDataDate(updatedAt)}`
  return null
}

export function loadState({ hasData, isError, offline }: {
  hasData: boolean; isError: boolean; offline: boolean
}): 'ready' | 'loading' | 'offline-empty' | 'error' {
  if (hasData) return 'ready'
  if (offline) return 'offline-empty'
  return isError ? 'error' : 'loading'
}

/** B1.7 : modifiable seulement en ligne, sur la version du serveur de l'onglet, statut modifiable ; creation : en ligne. */
export function canEditDocument({ isNew, editableStatus, confirmed, offline }: {
  isNew: boolean; editableStatus: boolean; confirmed: boolean; offline: boolean
}): boolean {
  if (offline) return false
  return isNew || (editableStatus && confirmed)
}
