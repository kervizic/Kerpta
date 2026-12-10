// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cadre centre des ecrans hors coque (connexion, retour de connexion,
// invitation) : le logo de la coque, un titre, une seule carte.

import type { ReactNode } from 'react'
import { Section } from '@/components/blocks'
import { WEIGHT } from '@/components/blocks/tokens'
import { Logo } from '@/components/app/shell/Logo'

export function EntryFrame({ title, children, footer }: { title?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Logo />
          {title && (
            <h1 className="text-title text-foreground" style={WEIGHT.semibold}>
              {title}
            </h1>
          )}
        </div>
        <Section>{children}</Section>
        {footer && <div className="flex justify-center">{footer}</div>}
      </div>
    </main>
  )
}
