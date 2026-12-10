// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Pied de la vitrine : logo et slogan, lien Trustpilot, liens du projet
// (icone seule, nommee, sous 640 px), mention de licence.

import { Star } from 'lucide-react'
import { Button } from '@/components/blocks'
import { Logo } from '@/components/app/shell/Logo'
import { FOOTER } from './content'

export function SiteFooter() {
  return (
    <footer className="flex flex-col gap-6 border-t border-border pt-6">
      <div className="flex flex-col items-center justify-between gap-4 md:flex-row">
        <div className="flex flex-col items-center gap-2 md:items-start">
          <Logo />
          <p className="text-body text-muted-foreground">{FOOTER.tagline}</p>
        </div>
        <Button asChild leadingIcon={Star}>
          <a href={FOOTER.trustpilot.href} target="_blank" rel="noopener noreferrer">
            {FOOTER.trustpilot.label}
          </a>
        </Button>
        <nav aria-label="Liens du projet" className="flex items-center gap-1">
          {FOOTER.links.map(({ icon, label, href }) => (
            <Button key={href} variant="ghost" asChild leadingIcon={icon}>
              <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
                <span className="hidden sm:inline">{label}</span>
              </a>
            </Button>
          ))}
        </nav>
      </div>
      <p className="text-center text-caption text-muted-foreground">{FOOTER.license}</p>
    </footer>
  )
}
