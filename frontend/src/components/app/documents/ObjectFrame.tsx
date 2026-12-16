// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cadre d'un objet (client, devis, facture) : ecran (Page avec Retour et barre d'actions)
// depuis les pages du lot 1, fenetre (Overlay) depuis les ecrans du lot 2 qui l'ouvrent
// encore ainsi (docs/usine/navigation/spec.md, D11). Le mode fenetre part au lot 2.

import type { ReactNode } from 'react'
import { Overlay, Page, type OverlaySize } from '@/components/blocks'

export type ObjectFrameMode =
  | { kind: 'screen'; onBack: () => void }
  | { kind: 'window'; open: boolean; onOpenChange: (open: boolean) => void; size?: OverlaySize }

export interface ObjectFrameProps {
  mode: ObjectFrameMode
  title: string
  description?: ReactNode
  status?: ReactNode
  actions?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

export function ObjectFrame({ mode, title, description, status, actions, footer, children }: ObjectFrameProps) {
  if (mode.kind === 'window')
    return (
      <Overlay
        open={mode.open}
        onOpenChange={mode.onOpenChange}
        size={mode.size}
        title={title}
        description={description}
        status={status}
        actions={actions}
        footer={footer}
      >
        {children}
      </Overlay>
    )
  return (
    <Page title={title} subtitle={description} status={status} actions={actions} footer={footer} onBack={mode.onBack} backOnEscape>
      {children}
    </Page>
  )
}
