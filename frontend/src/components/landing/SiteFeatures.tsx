// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Fonctionnalites de la vitrine : ce qui existe, puis ce qui est a venir.

import { Section } from '@/components/blocks'
import { WEIGHT } from '@/components/blocks/tokens'
import { FEATURES, FEATURES_DESCRIPTION, FEATURES_TITLE, UPCOMING } from './content'

export function SiteFeatures() {
  return (
    <div id="features" className="scroll-mt-16">
      <Section title={FEATURES_TITLE} description={FEATURES_DESCRIPTION}>
        <ul className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={1.5} aria-hidden />
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className="text-body text-foreground" style={WEIGHT.semibold}>
                  {title}
                </h3>
                <p className="text-body text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t border-border pt-4 text-body text-muted-foreground">
          <span className="text-foreground" style={WEIGHT.semibold}>
            À venir :
          </span>{' '}
          {UPCOMING}
        </p>
      </Section>
    </div>
  )
}
