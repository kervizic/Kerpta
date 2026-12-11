// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Sauvegarde automatique : champs valides a la sortie (ou Entree) quand la
// valeur a change, et indicateur « Sauvegarde... / Sauvegardé / Erreur »
// (efface apres 1,5 s, ou 3 s pour une erreur), comme les anciennes fiches.

import { forwardRef, useCallback, useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react'
import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MoneyInput, TextInput, TextareaInput } from './controls'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

const SAVED_MS = 1500
const ERROR_MS = 3000

/** Etat de sauvegarde partage par une fiche : `track(promesse)` le fait evoluer. */
export function useSaveStatus() {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const track = useCallback(async <T,>(promise: Promise<T>): Promise<T | undefined> => {
    clearTimeout(timer.current)
    setStatus('saving')
    try {
      const value = await promise
      setStatus('saved')
      timer.current = setTimeout(() => setStatus('idle'), SAVED_MS)
      return value
    } catch {
      setStatus('error')
      timer.current = setTimeout(() => setStatus('idle'), ERROR_MS)
      return undefined
    }
  }, [])
  return { status, track }
}

const STATUS = {
  saving: { icon: Loader2, label: 'Sauvegarde…', className: 'text-muted-foreground', spin: true },
  saved: { icon: Check, label: 'Sauvegardé', className: 'text-success-fg', spin: false },
  error: { icon: AlertTriangle, label: 'Erreur de sauvegarde', className: 'text-danger-fg', spin: false },
} as const

/** Indicateur discret, annonce aux lecteurs d'ecran. */
export function SaveIndicator({ status }: { status: SaveStatus }) {
  const s = status === 'idle' ? null : STATUS[status]
  return (
    <span role="status" aria-live="polite" className={cn('inline-flex items-center gap-1 text-caption', s?.className)}>
      {s && (
        <>
          <s.icon className={cn('size-3.5', s.spin && 'animate-spin motion-reduce:animate-none')} strokeWidth={1.5} aria-hidden />
          {s.label}
        </>
      )}
    </span>
  )
}

/** Champ enregistre a la sortie : valeur refusee ni enregistree ni envoyee, message sous le champ. */
export function useCheckedCommit(rule: (value: string) => string | null, onValid: (value: string) => void) {
  const [error, setError] = useState<string>()
  const onCommit = (value: string) => {
    const message = rule(value)
    setError(message ?? undefined)
    if (!message) onValid(value)
  }
  return { error, onCommit }
}

/** Valeur locale resynchronisee quand la valeur enregistree change. */
function useCommitValue(value: string, onCommit: (value: string) => void) {
  const [draft, setDraft] = useState(value)
  const saved = useRef(value)
  useEffect(() => {
    setDraft(value)
    saved.current = value
  }, [value])
  const commit = () => {
    if (draft === saved.current) return
    saved.current = draft
    onCommit(draft)
  }
  return { draft, setDraft, commit }
}

type CommitInputProps = Omit<ComponentPropsWithoutRef<typeof TextInput>, 'value' | 'onChange' | 'onBlur'> & {
  value: string
  /** Appele a la sortie du champ (ou Entree) si la valeur a change. */
  onCommit: (value: string) => void
}

export const CommitInput = forwardRef<HTMLInputElement, CommitInputProps>(({ value, onCommit, onKeyDown, ...props }, ref) => {
  const { draft, setDraft, commit } = useCommitValue(value, onCommit)
  return (
    <TextInput
      ref={ref}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        onKeyDown?.(e)
      }}
      {...props}
    />
  )
})
CommitInput.displayName = 'CommitInput'

type CommitTextareaProps = Omit<ComponentPropsWithoutRef<typeof TextareaInput>, 'value' | 'onChange' | 'onBlur'> & {
  value: string
  onCommit: (value: string) => void
}

export const CommitTextarea = forwardRef<HTMLTextAreaElement, CommitTextareaProps>(({ value, onCommit, ...props }, ref) => {
  const { draft, setDraft, commit } = useCommitValue(value, onCommit)
  return <TextareaInput ref={ref} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} {...props} />
})
CommitTextarea.displayName = 'CommitTextarea'

type CommitMoneyInputProps = Omit<ComponentPropsWithoutRef<typeof MoneyInput>, 'value' | 'onValueChange' | 'onBlur'> & {
  value: string
  onCommit: (value: string) => void
}

/** Montant (ou taux avec `suffix="%"`) enregistre a la sortie du champ ou sur Entree. */
export const CommitMoneyInput = forwardRef<HTMLInputElement, CommitMoneyInputProps>(({ value, onCommit, onKeyDown, ...props }, ref) => {
  const { draft, setDraft, commit } = useCommitValue(value, onCommit)
  return (
    <MoneyInput
      ref={ref}
      value={draft}
      onValueChange={setDraft}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        onKeyDown?.(e)
      }}
      {...props}
    />
  )
})
CommitMoneyInput.displayName = 'CommitMoneyInput'
