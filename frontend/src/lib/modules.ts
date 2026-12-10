// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Modules de l'organisation : regle « cle absente = module actif » et
// options d'interrupteurs d'une section (la section, puis ses sous-modules,
// desactives quand la section est coupee).

import type { SwitchOption } from '@/components/blocks'
import type { ModuleSection } from '@/stores/moduleStore'

export type ModuleConfig = Record<string, boolean>

export function isModuleEnabled(config: ModuleConfig, key: string): boolean {
  return config[key] ?? true
}

/** Configuration envoyee au serveur apres bascule d'un module (configuration complete). */
export function toggleModule(config: ModuleConfig, key: string, enabled: boolean): ModuleConfig {
  return { ...config, [key]: enabled }
}

export function moduleSwitches(section: ModuleSection, config: ModuleConfig): SwitchOption[] {
  const sectionOn = isModuleEnabled(config, section.key)
  return [
    { key: section.key, label: `Section ${section.label}`, description: 'Affiche la section dans la navigation.', checked: sectionOn },
    ...section.children.map((c) => ({
      key: c.key,
      label: c.label,
      checked: isModuleEnabled(config, c.key),
      disabled: !sectionOn,
      child: true,
    })),
  ]
}
