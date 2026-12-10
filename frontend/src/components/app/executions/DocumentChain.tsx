// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Chaine documentaire d'un document d'execution : devis source -> document
// -> documents lies -> facture. Le document courant est mis en avant.

import { Fragment } from 'react'
import { ArrowRight } from 'lucide-react'
import { ToneBadge } from '@/components/blocks'
import type { ChainStep } from '@/lib/executions'

export function DocumentChain({ steps }: { steps: readonly ChainStep[] }) {
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="Chaîne documentaire">
      {steps.map((s, i) => (
        <Fragment key={s.key}>
          {i > 0 && <ArrowRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />}
          <li aria-current={s.current ? 'step' : undefined}>
            <ToneBadge tone={s.current ? 'brand' : 'neutral'}>{s.label}</ToneBadge>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}
