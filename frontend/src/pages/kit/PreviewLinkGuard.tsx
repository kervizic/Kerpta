// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Enveloppe des apercus : intercepte en phase de capture les clics sur les liens.
// Lien interne (logo compris) : un message, l'adresse reste sur /kit.
// Lien externe : nouvel onglet.

import type { MouseEvent, ReactNode } from 'react'
import { toast } from '@/components/blocks'

export function PreviewLinkGuard({ children }: { children: ReactNode }) {
  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const href = (event.target as Element).closest('a[href]')?.getAttribute('href')
    if (!href || href.startsWith('#')) return
    event.preventDefault()
    if (href.startsWith('/')) toast.info(`Lien vers ${href} : indisponible dans l’aperçu`)
    else window.open(href, '_blank', 'noopener,noreferrer')
  }

  return <div onClickCapture={handleClick}>{children}</div>
}
