// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Barre du haut de la vitrine, fixee au defilement : logo, liens d'ancre et
// GitHub (masques sous 640 px), bascule clair / sombre, connexion.

import { Github, Moon, Sun } from 'lucide-react'
import { Button, IconButton, ToneBadge } from '@/components/blocks'
import { PAGE_FRAME } from '@/components/blocks/tokens'
import { Logo } from '@/components/app/shell/Logo'
import { navigate } from '@/hooks/useRoute'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/stores/themeStore'
import { GITHUB_URL } from './content'

const ANCHORS = [
  { label: 'Fonctionnalités', href: '#features' },
  { label: 'Installation', href: '#open-source' },
]

export function SiteHeader() {
  const { theme, toggle } = useThemeStore()
  const dark = theme === 'dark'
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background">
      {/* Meme largeur que le bloc Page qui suit. */}
      <div className={cn(PAGE_FRAME, 'flex h-14 items-center justify-between gap-3')}>
        <div className="flex items-center gap-3">
          <Logo />
          <ToneBadge tone="brand" className="hidden sm:inline-flex">
            AGPL-3.0
          </ToneBadge>
        </div>
        <nav aria-label="Navigation du site" className="flex items-center gap-1">
          {ANCHORS.map((a) => (
            <Button key={a.href} variant="ghost" asChild className="hidden sm:inline-flex">
              <a href={a.href}>{a.label}</a>
            </Button>
          ))}
          <Button variant="ghost" asChild leadingIcon={Github} className="hidden sm:inline-flex">
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          </Button>
          <ToneBadge tone="warning" className="hidden sm:inline-flex">
            Bêta
          </ToneBadge>
          <IconButton
            label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
            icon={dark ? Sun : Moon}
            tooltipSide="bottom"
            onClick={toggle}
          />
          <Button
            variant="primary"
            onClick={() => navigate(localStorage.getItem('supabase_access_token') ? '/app' : '/login')}
          >
            Se connecter
          </Button>
        </nav>
      </div>
    </header>
  )
}
