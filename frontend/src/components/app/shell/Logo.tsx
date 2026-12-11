// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Logotype KERPTA (police Sarpanch, reservee au logo).

import { FOCUS_RING } from '@/components/blocks/tokens'
import { cn } from '@/lib/utils'

export function Logo() {
  return (
    <a href="/" aria-label="Kerpta, accueil" className={cn('inline-flex rounded-sm font-sarpanch text-display leading-none outline-none', FOCUS_RING)}>
      <span className="text-muted-foreground">KER</span>
      <span className="text-primary">PTA</span>
    </a>
  )
}
