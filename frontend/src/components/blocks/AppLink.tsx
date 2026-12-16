// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Lien vers un autre ecran de l'application (N4) : vrai lien (nouvel onglet par le geste
// habituel du navigateur), clic simple = nouvelle etape de l'historique. Texte ou bouton icone.

import type { MouseEvent, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Tooltip } from '@/components/ui/tooltip'
import { useAppNavigation } from '@/lib/navigationContext'
import { useSizeVariant } from '@/lib/size-context'
import { cn } from '@/lib/utils'
import { Button } from './Button'
import { TEXT_LINK } from './TextLink'

export type AppLinkProps =
  | { to: string; children: ReactNode; className?: string; icon?: never; label?: never }
  /** Bouton icone : label = aria-label et info-bulle (memes mots). */
  | { to: string; icon: LucideIcon; label: string; children?: never; className?: never }

export function AppLink(props: AppLinkProps) {
  const nav = useAppNavigation()
  const compact = useSizeVariant() === 'compact'
  const href = nav.hrefFor(props.to)
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // Modificateur ou autre bouton : laisse au navigateur (nouvel onglet, nouvelle fenetre).
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    nav.go(props.to)
  }

  if (props.icon) {
    const Icon = props.icon
    return (
      <Tooltip content={props.label}>
        <Button asChild variant="ghost" size={compact ? 'icon-compact' : 'icon'} aria-label={props.label}>
          <a href={href} onClick={onClick}>
            <Icon strokeWidth={1.5} aria-hidden />
          </a>
        </Button>
      </Tooltip>
    )
  }
  return (
    <a href={href} onClick={onClick} className={cn(TEXT_LINK, props.className)}>
      {props.children}
    </a>
  )
}
