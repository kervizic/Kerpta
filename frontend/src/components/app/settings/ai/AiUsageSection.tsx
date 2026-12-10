// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Section « Usage (30 jours) » : appels, jetons, appels par role, histogramme
// quotidien et organisations les plus consommatrices.

import { Bars, DescriptionList, Section } from '@/components/blocks'
import { formatThousands, type AiUsage } from '@/lib/ai'

export function AiUsageSection({ usage }: { usage: AiUsage | null }) {
  if (!usage) return null
  const byRole = Object.entries(usage.calls_by_role)
  const daily = usage.daily_stats ?? []
  const top = usage.top_organizations ?? []
  return (
    <Section title="Usage (30 jours)">
      <div className="flex flex-col gap-5">
        <DescriptionList
          items={[
            { label: 'Appels', value: usage.total_calls.toLocaleString('fr-FR') },
            { label: 'Jetons en entrée', value: formatThousands(usage.total_tokens_in) },
            { label: 'Jetons en sortie', value: formatThousands(usage.total_tokens_out) },
          ]}
        />
        {byRole.length > 0 && (
          <DescriptionList columns={4} items={byRole.map(([role, count]) => ({ label: `Appels ${role.toUpperCase()}`, value: count.toLocaleString('fr-FR') }))} />
        )}
        {daily.length > 0 && (
          <Bars
            label="Jetons par jour"
            points={daily.map((d) => ({ key: d.date, value: d.tokens_in + d.tokens_out, title: `${d.date} : ${d.calls} appels` }))}
          />
        )}
        {top.length > 0 && (
          <DescriptionList
            columns={2}
            items={top.map((o, i) => ({ label: `${i + 1}. ${o.name}`, value: `${formatThousands(o.tokens)} jetons` }))}
          />
        )}
      </div>
    </Section>
  )
}
