// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete de page unique (titre, sous-titre, actions) et largeur unique.
// Ecran d'objet (docs/usine/navigation/spec.md, D1) : la meme page, avec « Retour »
// en haut et la barre d'actions collee en bas.

import { forwardRef, useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { OFFLINE_NOTICE } from '@/lib/connection'
import { escapeAction } from '@/lib/navigation'
import { useInApp } from '@/lib/navigationContext'
import { cn } from '@/lib/utils'
import { useOffline } from '@/stores/connectionStore'
import { Button } from './Button'
import { Notice } from './Notice'
import { PAGE_FRAME, WEIGHT } from './tokens'

export interface PageProps {
  title: string
  subtitle?: ReactNode
  /** Actions de la page (bouton principal a droite). */
  actions?: ReactNode
  /** Bouton « Retour », seul sur sa ligne au-dessus du titre. */
  onBack?: () => void
  /** Badge de statut a cote du titre. */
  status?: ReactNode
  /** Barre d'actions collee au bas de l'ecran : actions a droite, principale en dernier. */
  footer?: ReactNode
  /** Echap fait Retour, hors champ de saisie et sans couche ouverte (ecran d'objet). */
  backOnEscape?: boolean
  children: ReactNode
}

const FIELD = 'input, textarea, select, [contenteditable="true"], [role="combobox"]'
const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'

export function Page({ title, subtitle, actions, onBack, status, footer, backOnEscape = false, children }: PageProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const inApp = useInApp()
  // Hors connexion dans l'application : consultation seule, actions et pied desactives (B2.7).
  const readOnly = useOffline() && inApp

  // Focus sur le titre a l'ouverture d'un ecran de l'application (D19), sauf s'il est deja dans la page (ligne refocalisee par DataList).
  useEffect(() => {
    if (inApp && !rootRef.current?.contains(document.activeElement)) titleRef.current?.focus({ preventScroll: true })
  }, [inApp])

  useEffect(() => {
    if (!backOnEscape || !onBack) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const inField = e.target instanceof Element && e.target.closest(FIELD) !== null
      const layerOpen = document.querySelector(LAYER) !== null
      if (escapeAction({ objectScreen: true, inField, layerOpen, repeat: e.repeat, handled: e.defaultPrevented }) === 'back') onBack()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [backOnEscape, onBack])

  return (
    <div ref={rootRef} className={cn(PAGE_FRAME, 'flex flex-col gap-6 py-6 md:py-8')}>
      {onBack && (
        <div>
          <Button variant="ghost" leadingIcon={ArrowLeft} onClick={onBack}>
            Retour
          </Button>
        </div>
      )}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <PageTitle ref={titleRef}>{title}</PageTitle>
            {status}
          </div>
          {subtitle && <p className="mt-1 text-body text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && (
          <fieldset disabled={readOnly} className="flex min-w-0 flex-wrap items-center gap-2">
            {actions}
          </fieldset>
        )}
      </header>
      {readOnly && <Notice tone="warning">{OFFLINE_NOTICE}</Notice>}
      {children}
      {footer && (
        <footer className="sticky bottom-0 border-t border-border bg-background py-3">
          <fieldset disabled={readOnly} className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {footer}
          </fieldset>
        </footer>
      )}
    </div>
  )
}

/** Titre d'ecran unique : bloc Page et ecrans d'entree. Focalisable par programme seulement. */
export const PageTitle = forwardRef<HTMLHeadingElement, { children: ReactNode }>(({ children }, ref) => (
  <h1 ref={ref} tabIndex={-1} className="text-display text-foreground outline-none" style={WEIGHT.bold}>
    {children}
  </h1>
))
PageTitle.displayName = 'PageTitle'
