// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ligne de reglage fin (taille de texte, couleur, marge...) : libelle et aide
// a gauche, controles a droite, bouton « Réinitialiser » actif si la valeur
// differe de celle par defaut. Une colonne en mobile.

import type { ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { IconButton } from './Button'

export interface SettingRowProps {
  label: string
  description?: ReactNode
  /** Remet la valeur par defaut ; absent = pas de bouton. */
  onReset?: () => void
  modified?: boolean
  /** Bouton icone propre a la ligne (bascule auto / manuel...), pose apres les controles. */
  action?: ReactNode
  children: ReactNode
}

export function SettingRow({ label, description, onReset, modified = false, action, children }: SettingRowProps) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2 py-2 md:flex-row md:items-center md:gap-4">
      <div className="min-w-0 md:w-64 md:shrink-0">
        <p className="text-body text-foreground">{label}</p>
        {description && <p className="text-caption text-pretty text-muted-foreground">{description}</p>}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 md:max-w-md">
        <div className="flex min-w-0 flex-1 gap-2 *:min-w-0 *:flex-1">{children}</div>
        {action}
        {onReset && <IconButton label={`Réinitialiser : ${label}`} icon={RotateCcw} disabled={!modified} onClick={onReset} />}
      </div>
    </div>
  )
}
