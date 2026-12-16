// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Lien vers un autre ecran de l'application (N4) : vrai lien (nouvel onglet par le geste
// habituel du navigateur), clic simple = nouvelle etape de l'historique. Texte ou bouton icone.

import type { MouseEvent, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useAppNavigation } from '@/lib/navigationContext'
import { cn } from '@/lib/utils'
import { IconButton } from './Button'
import { TEXT_LINK } from './TextLink'

export type AppLinkProps = (
  | { to: string; children: ReactNode; className?: string; icon?: never; label?: never }
  /** Bouton icone : label = aria-label et info-bulle (memes mots). */
  | { to: string; icon: LucideIcon; label: string; children?: never; className?: never }
) & {
  /** Survol, toucher ou focus : preparation de l'objet vise (docs/usine/fluidite/spec.md, B1.8). */
  onIntent?: () => void
}

export function AppLink(props: AppLinkProps) {
  const nav = useAppNavigation()
  const href = nav.hrefFor(props.to)
  const onClick = (e: MouseEvent) => {
    // Modificateur ou autre bouton : laisse au navigateur (nouvel onglet, nouvelle fenetre).
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    nav.go(props.to)
  }
  const intent = props.onIntent ? { onPointerEnter: props.onIntent, onFocus: props.onIntent } : {}

  if (props.icon) return <IconButton href={href} onClick={onClick} icon={props.icon} label={props.label} {...intent} />
  return (
    <a href={href} onClick={onClick} className={cn(TEXT_LINK, props.className)} {...intent}>
      {props.children}
    </a>
  )
}
