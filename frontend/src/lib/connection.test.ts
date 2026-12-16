// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecriture sur la version du serveur, actions immediates et hors connexion
// (docs/usine/fluidite/spec.md, CA2.3, CA2.6, CA2.13 a CA2.15).

import { describe, expect, it } from 'vitest'
import {
  OFFLINE_EMPTY,
  OFFLINE_NOTICE,
  WRITE_ACTIONS,
  actionAllowed,
  canEditDocument,
  connectionMention,
  formatDataDate,
  isOffline,
  loadState,
  nextConnection,
  sendDecision,
  type ConnectionState,
  type WriteAction,
} from './connection'
import { isConfirmed, withItemPatch, withPatch, withoutRows } from './queryCache'

const ONLINE: ConnectionState = { navigatorOnline: true, reachable: true }

describe('CA2.3 - modifiable seulement sur la version du serveur', () => {
  it('canEditDocument sur la table complete', () => {
    for (const isNew of [true, false]) {
      for (const editableStatus of [true, false]) {
        for (const confirmed of [true, false]) {
          for (const offline of [true, false]) {
            const expected = !offline && (isNew || (editableStatus && confirmed))
            expect(canEditDocument({ isNew, editableStatus, confirmed, offline })).toBe(expected)
          }
        }
      }
    }
  })

  it('isConfirmed : remplacement ou copie anterieure a l onglet -> faux', () => {
    const tabStartedAt = 1_000
    expect(isConfirmed({ updatedAt: 2_000, tabStartedAt, isPlaceholder: true })).toBe(false)
    expect(isConfirmed({ updatedAt: 999, tabStartedAt, isPlaceholder: false })).toBe(false)
    expect(isConfirmed({ updatedAt: 1_000, tabStartedAt, isPlaceholder: false })).toBe(true)
    expect(isConfirmed({ updatedAt: 1_001, tabStartedAt, isPlaceholder: false })).toBe(true)
  })
})

describe('CA2.6 - actions immediates et remise sur refus', () => {
  it('withoutRows retire Q1 et Q2 sans toucher la liste d origine', () => {
    const list = { items: [{ id: 'Q1' }, { id: 'Q2' }, { id: 'Q3' }], total: 3, page: 1 }
    const before = structuredClone(list)
    const after = withoutRows(list, ['Q1', 'Q2'])
    expect(after).toEqual({ items: [{ id: 'Q3' }], total: 1, page: 1 })
    expect(list).toEqual(before)
    expect(withoutRows(undefined, ['Q1'])).toBeUndefined()
    expect(withoutRows(list, ['Q9'])?.total).toBe(3)
  })

  it('withPatch puis remise de la copie : valeur enregistree', () => {
    const saved = { id: 'C1', name: 'Dupont', email: 'a@b.fr' }
    const kept = structuredClone(saved)
    const patched = withPatch(saved, { email: 'x@y.fr' })
    expect(patched).toEqual({ id: 'C1', name: 'Dupont', email: 'x@y.fr' })
    expect(saved).toEqual(kept)
    expect(withPatch(undefined, { email: 'x' })).toBeUndefined()
  })

  it('withItemPatch ne modifie que l element vise', () => {
    const contacts = [{ id: 'K1', name: 'A' }, { id: 'K2', name: 'B' }]
    expect(withItemPatch(contacts, 'K2', { name: 'Z' })).toEqual([{ id: 'K1', name: 'A' }, { id: 'K2', name: 'Z' }])
    expect(contacts[1].name).toBe('B')
    expect(withItemPatch(undefined, 'K1', {})).toBeUndefined()
  })

  it('WRITE_ACTIONS : immediates exactement archive, client-field, contact', () => {
    const immediate = Object.entries(WRITE_ACTIONS).filter(([, v]) => v.immediate).map(([k]) => k).sort()
    expect(immediate).toEqual(['archive', 'client-field', 'contact'])
    expect(Object.keys(WRITE_ACTIONS).sort()).toEqual([
      'accept', 'archive', 'client-field', 'contact', 'create', 'credit-note', 'delete',
      'duplicate', 'import', 'invoice', 'mark-paid', 'pdf', 'save', 'send', 'validate',
    ])
  })
})

describe('CA2.13 - etat de connexion', () => {
  it('navigateur hors ligne -> hors connexion', () => {
    expect(isOffline(nextConnection(ONLINE, 'browser-offline'))).toBe(true)
  })

  it('erreur reseau -> hors connexion jusqu a la prochaine reponse, 4xx ou 5xx compris', () => {
    const lost = nextConnection(ONLINE, 'network-error')
    expect(isOffline(lost)).toBe(true)
    // l'appelant signale une reponse 404 puis une 503 : le serveur repond
    expect(isOffline(nextConnection(lost, 'server-response'))).toBe(false)
    expect(isOffline(nextConnection(nextConnection(lost, 'server-response'), 'server-response'))).toBe(false)
  })

  it('retour du navigateur seul apres une erreur reseau : toujours hors connexion', () => {
    const lost = nextConnection(nextConnection(ONLINE, 'browser-offline'), 'network-error')
    expect(isOffline(nextConnection(lost, 'browser-online'))).toBe(true)
  })
})

describe('CA2.14 - ecritures desactivees hors connexion', () => {
  it('chaque action : autorisee en ligne, refusee hors connexion ; lecture toujours', () => {
    for (const action of Object.keys(WRITE_ACTIONS) as WriteAction[]) {
      expect(actionAllowed(action, false)).toBe(true)
      expect(actionAllowed(action, true)).toBe(false)
    }
    expect(actionAllowed('read', true)).toBe(true)
    expect(actionAllowed('read', false)).toBe(true)
  })

  it('message exact', () => {
    expect(OFFLINE_NOTICE).toBe('Hors connexion : consultation seule. Les modifications redeviennent possibles au retour du réseau.')
  })

  it('sendDecision : lecture envoyee, ecriture refusee aussitot hors connexion', () => {
    expect(sendDecision('GET', true)).toBe('send')
    expect(sendDecision('GET', false)).toBe('send')
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      expect(sendDecision(method, true)).toBe('refuse')
      expect(sendDecision(method, false)).toBe('send')
    }
  })
})

describe('CA2.15 - mentions', () => {
  const at = new Date(2026, 11, 16, 14, 32).getTime()

  it('formatDataDate en heure locale', () => {
    expect(formatDataDate(at)).toBe('16/12/2026 à 14:32')
  })

  it('connectionMention', () => {
    expect(connectionMention({ offline: true, updatedAt: at, confirmed: false, waitedMs: 0 }))
      .toBe('Hors connexion - données du 16/12/2026 à 14:32')
    expect(connectionMention({ offline: false, updatedAt: at, confirmed: false, waitedMs: 1_999 })).toBeNull()
    expect(connectionMention({ offline: false, updatedAt: at, confirmed: false, waitedMs: 2_000 }))
      .toBe('Données du 16/12/2026 à 14:32')
    expect(connectionMention({ offline: false, updatedAt: at, confirmed: true, waitedMs: 5_000 })).toBeNull()
  })

  it('loadState et message sans donnee gardee', () => {
    expect(loadState({ hasData: false, isError: false, offline: true })).toBe('offline-empty')
    expect(loadState({ hasData: true, isError: false, offline: true })).toBe('ready')
    expect(loadState({ hasData: false, isError: true, offline: false })).toBe('error')
    expect(loadState({ hasData: false, isError: false, offline: false })).toBe('loading')
    expect(OFFLINE_EMPTY).toBe('Pas de connexion. Cet écran n’a pas été gardé sur cet appareil.')
  })
})
