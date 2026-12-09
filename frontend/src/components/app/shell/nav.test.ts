// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { configSections, isActivePath, visibleSections, type NavRules } from './nav'

const ALL: NavRules = { isEnabled: () => true, hasPermission: () => true, role: 'member', isPlatformAdmin: false }

describe('navigation - entree active', () => {
  it('test_tableau_de_bord_exact_seulement', () => {
    expect(isActivePath('/app', '/app')).toBe(true)
    expect(isActivePath('/app', '/app/devis')).toBe(false)
  })

  it('test_sous_chemins_actifs', () => {
    expect(isActivePath('/app/catalogue', '/app/catalogue/p1')).toBe(true)
    expect(isActivePath('/app/devis', '/app/devis-fournisseur')).toBe(false)
  })
})

describe('navigation - visibilite', () => {
  it('test_toutes_les_sections_par_defaut', () => {
    expect(visibleSections(ALL).map((s) => s.label)).toEqual(['Ventes', 'Achats', 'RH', 'Comptabilité'])
    expect(visibleSections(ALL)[0].items.map((i) => i.label)).toEqual(['Clients', 'Catalogue', 'Devis', 'Suivi', 'Contrats', 'Factures', 'Import IA'])
  })

  it('test_module_de_section_desactive_masque_la_section', () => {
    const rules = { ...ALL, isEnabled: (k: string) => k !== 'achats' }
    expect(visibleSections(rules).map((s) => s.key)).not.toContain('achats')
  })

  it('test_entrees_filtrees_par_module_et_permission', () => {
    const rules = { ...ALL, isEnabled: (k: string) => k !== 'ventes.devis', hasPermission: (p: string) => p !== 'invoices:read' }
    const ventes = visibleSections(rules).find((s) => s.key === 'ventes')!
    expect(ventes.items.map((i) => i.label)).toEqual(['Clients', 'Catalogue', 'Suivi', 'Contrats', 'Import IA'])
  })

  it('test_section_vide_retiree', () => {
    const rules = { ...ALL, hasPermission: (p: string) => p !== 'accounting:read' }
    expect(visibleSections(rules).map((s) => s.key)).not.toContain('compta')
  })

  it('test_configuration_selon_le_role', () => {
    expect(configSections(ALL)).toHaveLength(0)
    expect(configSections({ ...ALL, role: 'admin' })[0].items.map((i) => i.label)).toEqual(['Ma structure', 'Documents', 'Vente', 'Stockage'])
    expect(configSections({ ...ALL, role: 'owner' })[0].items.map((i) => i.label)).toContain('Modules')
  })

  it('test_config_kerpta_super_admin', () => {
    const sections = configSections({ ...ALL, isPlatformAdmin: true })
    expect(sections.map((s) => s.label)).toEqual(['Config Kerpta'])
    expect(sections[0].items.map((i) => i.label)).toEqual(['Clés API', 'Intelligence Artificielle'])
  })
})
