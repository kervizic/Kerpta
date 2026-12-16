// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Navigation par adresse (docs/usine/navigation/spec.md) : l'historique vient d'un hote,
// le vrai historique du navigateur dans la coque (useBrowserHost), un historique simule
// dans les apercus /kit. La garde de modification (N6) est rendue ici, une seule fois.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useBlocker, useRouter } from '@tanstack/react-router'
import { ConfirmDialog } from '@/components/blocks/Overlay'
import { hasSession } from './api'
import { backIntent, cleanHref, leaveDecision, parseRoute, type AppRoute, type EntryState, type LeaveAnswer } from './navigation'

export interface NavigationHost {
  pathname: string
  search: string
  state: EntryState
  /** force : sans garde (apres un enregistrement). */
  push(appHref: string, state: EntryState, force?: boolean): void
  replace(appHref: string, state: EntryState, force?: boolean): void
  back(force?: boolean): void
  /** Adresse reelle d'un lien (nouvel onglet). */
  hrefFor(appHref: string): string
}

export interface GoOptions {
  /** Remplace l'entree courante (filtres) au lieu d'ajouter une etape. */
  replace?: boolean
  /** Ligne a refocaliser au retour, posee d'abord sur l'entree courante. */
  focus?: string
  /** Nouveau chemin, sans Retour (barre laterale, N8). */
  fresh?: boolean
  force?: boolean
}

export interface AppNavigation {
  pathname: string
  search: string
  state: EntryState
  route: AppRoute | null
  go(appHref: string, opts?: GoOptions): void
  /** Entree precedente si l'application y a mene, sinon la liste de la section. */
  back(opts?: { force?: boolean }): Promise<void>
  hrefFor(appHref: string): string
}

interface NavigationContextValue {
  navigation: AppNavigation
  setGuard: (dirty: boolean, onAsk?: () => void) => void
  confirmLeave: () => Promise<boolean>
}

const NavigationContext = createContext<NavigationContextValue | null>(null)

/** Exportee pour les tests. Une instance par adresse : le drapeau de Retour repart a zero a l'adresse suivante. */
export function navigationOf(host: NavigationHost, confirmLeave: () => Promise<boolean>): AppNavigation {
  const here = host.pathname + host.search
  let leaving = false
  return {
    pathname: host.pathname,
    search: host.search,
    state: host.state,
    route: parseRoute(host.pathname, host.search),
    go(appHref, { replace, focus, fresh, force } = {}) {
      if (focus) host.replace(here, { ...host.state, kpFocus: focus }, true)
      // Meme adresse (barre laterale sur l'ecran ouvert) : pas de nouvelle etape.
      if (replace || appHref === here) host.replace(appHref, fresh ? {} : { kpFrom: host.state.kpFrom }, force)
      else host.push(appHref, fresh ? {} : { kpFrom: here }, force)
    },
    // Double appui ou double clic : un seul pas en arriere ; question de N6 posee ici, puis sans garde.
    async back({ force } = {}) {
      if (leaving) return
      leaving = true
      if (!force && !(await confirmLeave())) {
        leaving = false
        return
      }
      const intent = backIntent(host.pathname, host.state)
      if (intent.kind === 'pop') host.back(true)
      else host.replace(intent.href, {}, true)
    },
    hrefFor: (appHref) => host.hrefFor(appHref),
  }
}

export function NavigationProvider({ host, children }: { host: NavigationHost; children: ReactNode }) {
  const [dirty, setDirty] = useState(false)
  const onAskRef = useRef<(() => void) | undefined>(undefined)
  const [reply, setReply] = useState<((answer: LeaveAnswer) => void) | null>(null)

  const confirmLeave = useCallback(async () => {
    if (leaveDecision(dirty) === 'leave') return true
    onAskRef.current?.()
    const answer = await new Promise<LeaveAnswer>((resolve) => setReply(() => resolve))
    setReply(null)
    return leaveDecision(dirty, answer) === 'leave'
  }, [dirty])

  // Toute navigation d'historique (Retour du navigateur compris) ; rechargement : avertissement du navigateur,
  // sauf session expiree (un 401 a retire le jeton avant de rediriger vers /login : D20).
  useBlocker({ shouldBlockFn: async () => !(await confirmLeave()), enableBeforeUnload: hasSession, disabled: !dirty })

  // Lecture qui a ignore quelque chose : adresse reecrite propre, sans nouvelle etape (une seule fois ici).
  useEffect(() => {
    const clean = cleanHref(host.pathname, host.search)
    if (clean !== null) host.replace(clean, host.state, true)
  }, [host])

  const setGuard = useCallback((next: boolean, onAsk?: () => void) => {
    onAskRef.current = onAsk
    setDirty(next)
  }, [])

  const value = useMemo<NavigationContextValue>(
    () => ({ navigation: navigationOf(host, confirmLeave), setGuard, confirmLeave }),
    [host, confirmLeave, setGuard],
  )

  return (
    <NavigationContext.Provider value={value}>
      {children}
      <ConfirmDialog
        open={reply !== null}
        onOpenChange={(open) => !open && reply?.('rester')}
        title="Quitter sans enregistrer ?"
        description="Les modifications de cet écran seront perdues."
        cancelLabel="Rester"
        confirmLabel="Quitter sans enregistrer"
        destructive
        onConfirm={() => reply?.('quitter')}
      />
    </NavigationContext.Provider>
  )
}

function useNavigationContext(): NavigationContextValue {
  const value = useContext(NavigationContext)
  if (!value) throw new Error('NavigationProvider absent')
  return value
}

/** Ecran de l'application (sous la coque ou un apercu qui la simule) ; faux pour la vitrine et /kit. Ne leve pas d'erreur. */
export function useInApp(): boolean {
  return useContext(NavigationContext) !== null
}

export function useAppNavigation(): AppNavigation {
  return useNavigationContext().navigation
}

/** N6 : l'ecran modifie demande avant d'etre quitte ; onAsk ferme d'abord ses couches. */
export function useLeaveGuard(dirty: boolean, onAsk?: () => void): void {
  const { setGuard } = useNavigationContext()
  useEffect(() => {
    setGuard(dirty, onAsk)
    return () => setGuard(false)
  }, [setGuard, dirty, onAsk])
}

/** Garde d'un ecran rendue seulement en mode ecran (jamais par une couche ou une fenetre : un seul indicateur). */
export function LeaveGuard({ dirty, onAsk }: { dirty: boolean; onAsk?: () => void }) {
  useLeaveGuard(dirty, onAsk)
  return null
}

/** Changement d'organisation : vrai si l'on peut quitter l'ecran (question posee s'il est modifie). */
export function useConfirmLeave(): () => Promise<boolean> {
  return useNavigationContext().confirmLeave
}

function entryState(raw: unknown): EntryState {
  const state = (raw ?? {}) as Record<string, unknown>
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
  return { kpFrom: text(state.kpFrom), kpFocus: text(state.kpFocus) }
}

/** Hote de la coque : historique du navigateur par TanStack Router, adresse lue brute (sans re-encodage). */
export function useBrowserHost(): NavigationHost {
  const { history } = useRouter()
  const location = useSyncExternalStore(
    (onChange) => history.subscribe(onChange),
    () => history.location,
  )
  return useMemo(
    () => ({
      pathname: location.pathname,
      search: location.search,
      state: entryState(location.state),
      push: (appHref, state, force) => history.push(appHref, state, { ignoreBlocker: force }),
      replace: (appHref, state, force) => history.replace(appHref, state, { ignoreBlocker: force }),
      back: (force) => history.back({ ignoreBlocker: force }),
      hrefFor: (appHref) => history.createHref(appHref),
    }),
    [history, location],
  )
}
