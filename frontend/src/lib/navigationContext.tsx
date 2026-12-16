// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Navigation par adresse (docs/usine/navigation/spec.md) : l'historique vient d'un hote,
// le vrai historique du navigateur (useBrowserHost), sous des adresses /kit?ecran=...&adresse=...
// dans les apercus. La garde de modification (N6) est rendue ici, une seule fois.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useBlocker, useRouter } from '@tanstack/react-router'
import { ConfirmDialog } from '@/components/blocks/Overlay'
import { hasSession } from './api'
import { useAuthStore } from '@/stores/authStore'
import {
  backIntent,
  cleanHref,
  draftFor,
  draftGuardDirty,
  dropDraft,
  leaveDecision,
  markClientCreated,
  newHref,
  parseRoute,
  pendingDraft,
  writeDraft,
  type AppRoute,
  type DocumentDraft,
  type DraftKind,
  type DraftOwner,
  type DraftStorage,
  type EntryState,
  type LeaveAnswer,
  type LeaveMove,
} from './navigation'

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
  /** Jeton de la saisie mise de cote (N9), pose d'abord sur l'entree courante. */
  draft?: string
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

/** Modifie ; fonction : selon le depart (saisie mise de cote, N9). */
export type GuardDirty = boolean | ((move: LeaveMove) => boolean)

const modifiedFor = (dirty: GuardDirty, move: LeaveMove) => (typeof dirty === 'function' ? dirty(move) : dirty)

interface NavigationContextValue {
  navigation: AppNavigation
  setGuard: (dirty: GuardDirty, onAsk?: () => void, onLeave?: (move: LeaveMove) => void) => void
  confirmLeave: (move?: LeaveMove) => Promise<boolean>
}

const NavigationContext = createContext<NavigationContextValue | null>(null)

/** Exportee pour les tests. Une instance par adresse : le drapeau de Retour repart a zero a l'adresse suivante. */
export function navigationOf(host: NavigationHost, confirmLeave: (move?: LeaveMove) => Promise<boolean>): AppNavigation {
  const here = host.pathname + host.search
  let leaving = false
  return {
    pathname: host.pathname,
    search: host.search,
    state: host.state,
    route: parseRoute(host.pathname, host.search),
    go(appHref, { replace, focus, fresh, force, draft } = {}) {
      if (focus || draft) host.replace(here, { ...host.state, ...(focus ? { kpFocus: focus } : {}), ...(draft ? { kpDraft: draft } : {}) }, true)
      // Meme adresse (barre laterale sur l'ecran ouvert) : pas de nouvelle etape.
      if (replace || appHref === here) host.replace(appHref, fresh ? {} : { kpFrom: host.state.kpFrom }, force)
      else host.push(appHref, fresh ? {} : { kpFrom: here }, force)
    },
    // Double appui ou double clic : un seul pas en arriere ; question de N6 posee ici, puis sans garde.
    async back({ force } = {}) {
      if (leaving) return
      leaving = true
      if (!force && !(await confirmLeave('back'))) {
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
  const [dirty, setDirty] = useState<GuardDirty>(false)
  const onAskRef = useRef<(() => void) | undefined>(undefined)
  const onLeaveRef = useRef<((move: LeaveMove) => void) | undefined>(undefined)
  const [reply, setReply] = useState<((answer: LeaveAnswer) => void) | null>(null)

  const confirmLeave = useCallback(
    async (move: LeaveMove = 'other') => {
      const modified = modifiedFor(dirty, move)
      let decision = leaveDecision(modified)
      if (decision === 'ask') {
        onAskRef.current?.()
        const answer = await new Promise<LeaveAnswer>((resolve) => setReply(() => resolve))
        setReply(null)
        decision = leaveDecision(modified, answer)
      }
      if (decision !== 'leave') return false
      onLeaveRef.current?.(move)
      return true
    },
    [dirty],
  )

  // Toute navigation d'historique (Retour du navigateur compris) ; rechargement : avertissement du navigateur,
  // sauf session expiree (un 401 a retire le jeton avant de rediriger vers /login : D20).
  useBlocker({
    shouldBlockFn: async ({ action }) => !(await confirmLeave(action === 'BACK' ? 'back' : 'other')),
    enableBeforeUnload: () => hasSession() && modifiedFor(dirty, 'reload'),
    disabled: dirty === false,
  })

  // Lecture qui a ignore quelque chose : adresse reecrite propre, sans nouvelle etape (une seule fois ici).
  useEffect(() => {
    const clean = cleanHref(host.pathname, host.search)
    if (clean !== null) host.replace(clean, host.state, true)
  }, [host])

  const setGuard = useCallback((next: GuardDirty, onAsk?: () => void, onLeave?: (move: LeaveMove) => void) => {
    onAskRef.current = onAsk
    onLeaveRef.current = onLeave
    setDirty(() => next)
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

/** N6 : l'ecran modifie demande avant d'etre quitte ; onAsk ferme d'abord ses couches ; onLeave : depart accepte.
 * Fonction de garde et onLeave stables (sinon la garde est reposee a chaque rendu). */
export function useLeaveGuard(dirty: GuardDirty, onAsk?: () => void, onLeave?: (move: LeaveMove) => void): void {
  const { setGuard } = useNavigationContext()
  useEffect(() => {
    setGuard(dirty, onAsk, onLeave)
    return () => setGuard(false)
  }, [setGuard, dirty, onAsk, onLeave])
}

/** Garde d'un ecran rendue seulement en mode ecran (jamais par une couche ou une fenetre : un seul indicateur). */
export function LeaveGuard({ dirty, onAsk, onLeave }: { dirty: GuardDirty; onAsk?: () => void; onLeave?: (move: LeaveMove) => void }) {
  useLeaveGuard(dirty, onAsk, onLeave)
  return null
}

/** Changement d'organisation : vrai si l'on peut quitter l'ecran (question posee s'il est modifie). */
export function useConfirmLeave(): () => Promise<boolean> {
  return useNavigationContext().confirmLeave
}

function entryState(raw: unknown): EntryState {
  const state = (raw ?? {}) as Record<string, unknown>
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
  return { kpFrom: text(state.kpFrom), kpFocus: text(state.kpFocus), kpDraft: text(state.kpDraft) }
}

/** '/app/devis?page=2' -> ['/app/devis', '?page=2']. */
function splitHref(href: string): [string, string] {
  const query = href.indexOf('?')
  return query < 0 ? [href, ''] : [href.slice(0, query), href.slice(query)]
}

/** Adresses d'un hote hors de la coque (apercus /kit) : adresse applicative <-> adresse reelle. Valeur stable. */
export interface HrefMapping {
  /** Adresse applicative affichee pour la partie `?...` de l'adresse reelle. */
  appHref(realSearch: string): string
  /** null : adresse que cet hote ne sait pas afficher. */
  realHref(appHref: string): string | null
  unavailable(appHref: string): void
}

/** Hote sur l'historique du navigateur par TanStack Router, adresse lue brute (sans re-encodage) ; coque sans `mapping`. */
export function useBrowserHost(mapping?: HrefMapping): NavigationHost {
  const { history } = useRouter()
  const location = useSyncExternalStore(
    (onChange) => history.subscribe(onChange),
    () => history.location,
  )
  return useMemo(() => {
    const real = (appHref: string) => (mapping ? mapping.realHref(appHref) : appHref)
    const move = (kind: 'push' | 'replace') => (appHref: string, state: EntryState, force?: boolean) => {
      const to = real(appHref)
      if (to === null) mapping?.unavailable(appHref)
      else history[kind](to, state, { ignoreBlocker: force })
    }
    const [pathname, search] = mapping ? splitHref(mapping.appHref(location.search)) : [location.pathname, location.search]
    return {
      pathname,
      search,
      state: entryState(location.state),
      push: move('push'),
      replace: move('replace'),
      back: (force) => history.back({ ignoreBlocker: force }),
      hrefFor: (appHref) => history.createHref(real(appHref) ?? appHref),
    }
  }, [history, location, mapping])
}

// Saisie mise de cote (N9, section D) : memoire de session de l'onglet. Lecture et effacement
// sans erreur si elle est refusee ; une ecriture refusee est rendue par writeDraft (false).
const sessionDraftStorage: DraftStorage = {
  getItem(key) {
    try {
      return window.sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem: (key, value) => window.sessionStorage.setItem(key, value),
  removeItem(key) {
    try {
      window.sessionStorage.removeItem(key)
    } catch {
      // Memoire de session refusee : rien n'a pu y etre ecrit.
    }
  },
}

function useDraftOwner(): DraftOwner {
  const userId = useAuthStore((s) => s.user?.id ?? '')
  const orgId = useAuthStore((s) => s.activeOrgId ?? '')
  return useMemo(() => ({ userId, orgId }), [userId, orgId])
}

/** Ecran de devis ou de facture : saisie retrouvee au retour de « Nouveau client » (lue une fois, puis effacee),
 * et depart vers « Nouveau client » sans question, saisie mise de cote. */
export function useDocumentDraft<T extends { clientId: string }>(kind: DraftKind, docId: string | null) {
  const nav = useAppNavigation()
  const owner = useDraftOwner()
  const [draft] = useState(() => draftFor<T>(sessionDraftStorage, owner, { token: nav.state.kpDraft, kind, docId }))
  useEffect(() => {
    if (draft) dropDraft(sessionDraftStorage)
  }, [draft])

  const createClient = (form: T, baseline: T, dirty: boolean) => {
    const token = crypto.randomUUID()
    const href = nav.pathname + nav.search
    const saved = writeDraft(sessionDraftStorage, { v: 1, token, kind, docId, href, ...owner, form, baseline, dirty })
    // Memoire refusee : depart ordinaire, la question de N6 est posee (rien n'est perdu en silence).
    nav.go(newHref('clients'), saved ? { force: true, draft: token } : undefined)
  }
  return { draft, createClient }
}

/** Ecran « Nouveau client » : garde du document mis de cote (D.3, D.4) et client cree note pour lui (D.2, D.7). */
export function usePendingDraft() {
  const nav = useAppNavigation()
  const owner = useDraftOwner()
  const [draft] = useState<DocumentDraft<unknown> | null>(() => pendingDraft(sessionDraftStorage, owner, nav.state.kpFrom))
  const pendingDirty = Boolean(draft?.dirty)
  const guard = useCallback(
    (formDirty: boolean) => (move: LeaveMove) => draftGuardDirty({ formDirty, pendingDirty, move }),
    [pendingDirty],
  )
  // Depart par un autre chemin : les deux saisies sont abandonnees (D.4).
  const onLeave = useCallback((move: LeaveMove) => {
    if (move === 'other') dropDraft(sessionDraftStorage)
  }, [])
  const created = (clientId: string) => {
    if (draft) markClientCreated(sessionDraftStorage, clientId)
  }
  return { guard, onLeave, created }
}
