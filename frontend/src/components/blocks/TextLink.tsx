// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Lien texte vers un site externe (Legifrance, Pappers...) : nouvel onglet,
// icone et mention pour les lecteurs d'ecran.

import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FOCUS_RING } from './tokens'

/** Apparence d'un lien texte, partagee avec le lien interne AppLink. */
export const TEXT_LINK = cn(
  'inline-flex items-center gap-1 rounded-sm text-body text-brand-fg underline-offset-2 hover:underline',
  'outline-none',
  FOCUS_RING,
)

export function TextLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn(TEXT_LINK, className)}>
      {children}
      <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden />
      <span className="sr-only">(nouvel onglet)</span>
    </a>
  )
}
