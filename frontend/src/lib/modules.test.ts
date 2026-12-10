// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { MODULE_DEFINITIONS } from '@/stores/moduleStore'
import { isModuleEnabled, moduleSwitches, toggleModule } from './modules'

describe('modules', () => {
  it('test_cle_absente_module_actif', () => {
    expect(isModuleEnabled({}, 'ventes')).toBe(true)
    expect(isModuleEnabled({ ventes: false }, 'ventes')).toBe(false)
  })

  it('test_bascule_envoie_la_configuration_complete', () => {
    expect(toggleModule({ rh: false }, 'ventes.devis', false)).toEqual({ rh: false, 'ventes.devis': false })
  })

  it('test_sous_modules_desactives_quand_la_section_est_coupee', () => {
    const ventes = MODULE_DEFINITIONS[0]
    const off = moduleSwitches(ventes, { ventes: false })
    expect(off[0]).toMatchObject({ key: 'ventes', checked: false })
    expect(off.slice(1).every((o) => o.disabled && o.child)).toBe(true)
    const on = moduleSwitches(ventes, { 'ventes.devis': false })
    expect(on.find((o) => o.key === 'ventes.devis')).toMatchObject({ checked: false, disabled: false })
    expect(on).toHaveLength(ventes.children.length + 1)
  })
})
