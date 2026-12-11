// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Champ synchronise (SIRENE, INPI) : lecture seule en mode auto, saisie libre
// en mode manuel. Le bouton bascule le mode (enregistre aussitot).

import type { ReactNode } from 'react'
import { PenLine, RefreshCw } from 'lucide-react'
import { IconButton, NOT_PROVIDED, SettingRow } from '@/components/blocks'

export interface SyncRowProps {
  label: string
  manual: boolean
  /** Source restauree en mode auto (« SIRENE », « INPI »). */
  source?: string
  onToggle?: () => void
  /** Valeur affichee en mode auto. */
  value: ReactNode
  /** Editeur en mode manuel. */
  editor: ReactNode
}

export function SyncRow({ label, manual, source = 'SIRENE', onToggle, value, editor }: SyncRowProps) {
  return (
    <SettingRow
      label={label}
      description={manual ? 'Saisie manuelle' : `Synchronisé depuis ${source}`}
      action={
        onToggle && (
          <IconButton
            label={manual ? `Restaurer depuis ${source} : ${label}` : `Modifier manuellement : ${label}`}
            icon={manual ? RefreshCw : PenLine}
            onClick={onToggle}
          />
        )
      }
    >
      {manual ? editor : <p className="text-body text-foreground">{value || NOT_PROVIDED}</p>}
    </SettingRow>
  )
}
