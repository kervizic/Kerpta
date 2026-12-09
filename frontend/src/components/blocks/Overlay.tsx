// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Panneau unique pour creer, voir, modifier : en-tete (titre, statut,
// actions), corps defilant, pied collant. Focus piege, Echap et empilement
// fournis par le Dialog @fluid (Radix) : un Overlay ouvert depuis un autre
// se pose au-dessus et Echap ne ferme que le plus haut.

import { createContext, useContext, useRef, type ReactNode } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { Button, IconButton } from './Button'

export type OverlaySize = 'sm' | 'md' | 'lg' | 'full'

const InOverlayContext = createContext(false)

/** Vrai a l'interieur d'un Overlay : les Sections s'y rendent a plat (pas de carte dans le panneau). */
export function useInOverlay(): boolean {
  return useContext(InOverlayContext)
}

export interface OverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** Badge de statut a cote du titre. */
  status?: ReactNode
  /** Actions d'en-tete (boutons icone : PDF, dupliquer...). */
  actions?: ReactNode
  /** Pied collant (boutons Annuler / Enregistrer). */
  footer?: ReactNode
  /** sm 400 px, md 540 px, lg 880 px, full 1152 px. */
  size?: OverlaySize
  children: ReactNode
}

export function Overlay({
  open,
  onOpenChange,
  title,
  description,
  status,
  actions,
  footer,
  size = 'lg',
  children,
}: OverlayProps) {
  const bodyRef = useRef<HTMLDivElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size={size === 'sm' ? 'sm' : size === 'md' ? 'lg' : 'xl'}
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          // Le focus va au corps (Tab mene au premier champ), pas a un bouton
          // d'en-tete dont l'info-bulle s'ouvrirait aussitot.
          e.preventDefault()
          bodyRef.current?.focus()
        }}
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-0',
          size === 'full' && 'max-w-6xl',
        )}
      >
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="min-w-0 truncate">{title}</DialogTitle>
              {status}
            </div>
            {description && <DialogDescription className="mt-0.5">{description}</DialogDescription>}
          </div>
          <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1">
            {actions}
            <IconButton label="Fermer" icon={X} shortcut="Esc" onClick={() => onOpenChange(false)} />
          </div>
        </header>
        <div ref={bodyRef} tabIndex={-1} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5 outline-none">
          <InOverlayContext.Provider value>{children}</InOverlayContext.Provider>
        </div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
            {footer}
          </footer>
        )}
      </DialogContent>
    </Dialog>
  )
}

export interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** Action destructive : bouton de confirmation en rouge. */
  destructive?: boolean
  /** Confirmation en cours (bouton en chargement, fermeture bloquee). */
  pending?: boolean
  onConfirm: () => void
  /** Champs complementaires (ex. reference de commande du client). */
  children?: ReactNode
}

/** Confirmation des actions destructives (remplace confirm() natif). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  destructive = false,
  pending = false,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent size="sm" showCloseButton={false} role="alertdialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children && <div className="flex flex-col gap-4 pt-4">{children}</div>}
        <DialogFooter>
          <Button variant="tertiary" disabled={pending} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Hote TEMPORAIRE d'un ancien panneau (fiche client, fiche article...) ouvert
 * par-dessus un Overlay : il le place dans une couche de dialogue au-dessus
 * (focus, Echap et clics restent a l'ancien panneau). A supprimer quand ces
 * panneaux seront reecrits avec le kit (etape 4 de la spec 19).
 */
export function LegacyLayer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(next) => !next && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onPointerDownOutside={(e) => e.preventDefault()}
          className="fixed inset-0 z-(--z-modal) outline-none"
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
