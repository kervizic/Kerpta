// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Pied d'actions commun aux documents : en fenetre, « Annuler » ou « Fermer »
// a gauche ; puis les actions secondaires, l'action principale en dernier.
// Une action en cours bloque toutes les autres.

import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/blocks'
import { useOffline } from '@/stores/connectionStore'

export interface DocumentAction {
  key: string
  label: string
  icon?: LucideIcon
  /** secondary par defaut ; une seule action primary, placee en dernier. */
  variant?: 'primary' | 'secondary' | 'danger'
  disabled?: boolean
  onClick: () => void
}

export interface DocumentFooterProps {
  /** Libelle du bouton de fermeture (« Annuler » en saisie, « Fermer » en consultation) ; absent en ecran (Retour le remplace). */
  closeLabel?: string
  onClose?: () => void
  actions: readonly (DocumentAction | false | null | undefined)[]
  /** Cle de l'action en cours (bouton en chargement, les autres desactives). */
  pending: string | null
}

export function DocumentFooter({ closeLabel, onClose, actions, pending }: DocumentFooterProps) {
  const shown = actions.filter((a): a is DocumentAction => Boolean(a))
  // Hors connexion : toute action ecrit ou demande le serveur (B2.7) ; fermer reste possible.
  const offline = useOffline()
  return (
    <>
      {closeLabel && onClose && (
        <Button variant="ghost" className="mr-auto" onClick={onClose}>
          {closeLabel}
        </Button>
      )}
      {shown.map((a) => (
        <Button
          key={a.key}
          variant={a.variant ?? 'secondary'}
          leadingIcon={a.icon}
          loading={pending === a.key}
          disabled={pending !== null || a.disabled || offline}
          onClick={a.onClick}
        >
          {a.label}
        </Button>
      ))}
    </>
  )
}
