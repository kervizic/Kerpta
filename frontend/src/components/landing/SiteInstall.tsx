// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Installation de la vitrine : prerequis, code source et licence, puis les
// etapes et leurs commandes copiables (bouton toujours visible).

import { CodeBlock, Section, TextLink } from '@/components/blocks'
import { GITHUB_URL, INSTALL } from './content'

export function SiteInstall() {
  return (
    <div id="open-source" className="scroll-mt-16">
      <Section title={INSTALL.title} description={INSTALL.description}>
        <div className="flex flex-col gap-5">
          <Section title="Prérequis">
            <ul className="flex flex-col gap-2">
              {INSTALL.requirements.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2 text-body text-foreground">
                  <Icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
                  {label}
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Code source">
            <div className="flex flex-col items-start gap-1">
              <TextLink href={GITHUB_URL}>{INSTALL.sourceLabel}</TextLink>
              <p className="text-body text-muted-foreground">{INSTALL.license}</p>
            </div>
          </Section>
          <Section title="Étapes">
            <ol className="flex flex-col gap-4">
              {INSTALL.steps.map((step, i) => (
                <li key={step.title}>
                  <CodeBlock label={`${i + 1}. ${step.title}`} copyable>
                    {step.code}
                  </CodeBlock>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </Section>
    </div>
  )
}
