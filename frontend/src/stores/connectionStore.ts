// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etat de connexion (docs/usine/fluidite/spec.md, B2.7) : navigateur et derniere
// requete, alimente par lib/api.ts ; date de la donnee principale de l'ecran.

import { create } from 'zustand'
import { isOffline, nextConnection, type ConnectionEvent, type ConnectionState } from '@/lib/connection'

export interface ScreenData { updatedAt: number; confirmed: boolean }

interface ConnectionStore {
  state: ConnectionState
  /** Derniere reponse reussie du serveur. */
  lastOkAt: number | null
  screen: ScreenData | null
  report: (e: ConnectionEvent, ok?: boolean) => void
  setScreen: (screen: ScreenData | null) => void
}

export const useConnectionStore = create<ConnectionStore>()((set) => ({
  state: { navigatorOnline: navigator.onLine, reachable: true },
  lastOkAt: null,
  screen: null,
  report: (e, ok) =>
    set((s) => ({ state: nextConnection(s.state, e), ...(ok ? { lastOkAt: Date.now() } : {}) })),
  setScreen: (screen) => set({ screen }),
}))

window.addEventListener('online', () => useConnectionStore.getState().report('browser-online'))
window.addEventListener('offline', () => useConnectionStore.getState().report('browser-offline'))

export function useOffline(): boolean {
  return useConnectionStore((s) => isOffline(s.state))
}
