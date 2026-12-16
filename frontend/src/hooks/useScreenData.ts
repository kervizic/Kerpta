// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnee principale de l'ecran (docs/usine/fluidite/spec.md, B2.7) : la plus
// ancienne date de reception de ses requetes, publiee pour la mention de la
// barre du haut et retiree au demontage.

import { useEffect } from 'react'
import { loadState, OFFLINE_EMPTY } from '@/lib/connection'
import { TAB_STARTED_AT } from '@/lib/query'
import { isConfirmed } from '@/lib/queryCache'
import { useConnectionStore, useOffline } from '@/stores/connectionStore'

interface ScreenQuery { data: unknown; dataUpdatedAt: number; isError: boolean; isPlaceholderData?: boolean }

export function useScreenData(queries: readonly { dataUpdatedAt: number; data: unknown }[]): void {
  const setScreen = useConnectionStore((s) => s.setScreen)
  const dates = queries.filter((q) => q.data !== undefined).map((q) => q.dataUpdatedAt)
  const updatedAt = dates.length ? Math.min(...dates) : null
  useEffect(() => {
    setScreen(updatedAt === null ? null : { updatedAt, confirmed: isConfirmed({ updatedAt, tabStartedAt: TAB_STARTED_AT, isPlaceholder: false }) })
    return () => setScreen(null)
  }, [updatedAt, setScreen])
}

/** Etat d'affichage d'une donnee (B2.7) ; `error` : texte de DataList ou d'ErrorState. */
export function loadView(hasData: boolean, isError: boolean, offline: boolean, errorText: string) {
  const state = loadState({ hasData, isError, offline })
  return { state, loading: state === 'loading', error: state === 'offline-empty' ? OFFLINE_EMPTY : state === 'error' ? errorText : null }
}

/** Donnee principale d'un ecran (liste ou objet) : publiee pour la mention, version confirmee dans l'onglet (B1.7), etat d'affichage. */
export function useScreenLoad(q: ScreenQuery, errorText: string) {
  const offline = useOffline()
  useScreenData([q])
  return {
    offline,
    confirmed: q.data !== undefined && isConfirmed({ updatedAt: q.dataUpdatedAt, tabStartedAt: TAB_STARTED_AT, isPlaceholder: Boolean(q.isPlaceholderData) }),
    ...loadView(q.data !== undefined, q.isError, offline, errorText),
  }
}
