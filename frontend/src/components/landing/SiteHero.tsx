// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Heros de la vitrine : titre et sous-titre portes par le bloc Page, ici ses
// deux actions (installation, GitHub) et le bandeau de beta privee.

import { ArrowDown, Construction, Github } from 'lucide-react'
import { Button, Notice } from '@/components/blocks'
import { GITHUB_URL, HERO } from './content'

export function SiteHeroActions() {
  return (
    <>
      <Button variant="primary" asChild leadingIcon={ArrowDown}>
        <a href="#open-source">{HERO.installLabel}</a>
      </Button>
      <Button asChild leadingIcon={Github}>
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          {HERO.githubLabel}
        </a>
      </Button>
    </>
  )
}

export function SiteBetaNotice() {
  return (
    <Notice tone="warning" icon={Construction} title={HERO.betaTitle}>
      {HERO.betaText}
    </Notice>
  )
}
