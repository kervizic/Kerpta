// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages > Modules : sections et sous-modules visibles dans la navigation
// (proprietaire uniquement). Chaque bascule est enregistree aussitot.

import { Section, SwitchList } from '@/components/blocks'
import { SettingsPage } from '@/components/app/settings'
import { useAccess } from '@/components/app/shell/access'
import { useModuleToggle } from '@/hooks/useModules'
import { moduleSwitches } from '@/lib/modules'
import { MODULE_DEFINITIONS, useModuleStore } from '@/stores/moduleStore'

export default function ModulesPage() {
  const access = useAccess()
  const config = useModuleStore((s) => s.config)
  const loading = useModuleStore((s) => s.loading)
  const toggle = useModuleToggle()

  return (
    <SettingsPage
      title="Modules"
      subtitle="Activez ou désactivez les modules visibles dans la navigation."
      allowed={access.role === 'owner'}
      deniedMessage="Seul le propriétaire peut gérer les modules."
      loading={loading}
    >
      {MODULE_DEFINITIONS.map((section) => (
        <Section key={section.key} title={section.label}>
          <SwitchList
            options={moduleSwitches(section, config)}
            onToggle={(key, enabled) => toggle.mutate({ key, enabled })}
          />
        </Section>
      ))}
    </SettingsPage>
  )
}
