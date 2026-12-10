// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { configSections, isActivePath, isNavItemVisible, needsOnboarding, visibleSections, type NavRules } from './nav'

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

describe('navigation - entree visible', () => {
  it('test_entree_visible_par_defaut', () => {
    expect(isNavItemVisible(ALL, '/app/factures')).toBe(true)
    expect(isNavItemVisible(ALL, '/app/devis')).toBe(true)
  })

  it('test_module_factures_coupe', () => {
    const rules = { ...ALL, isEnabled: (k: string) => k !== 'ventes.factures' }
    expect(isNavItemVisible(rules, '/app/factures')).toBe(false)
    expect(isNavItemVisible(rules, '/app/devis')).toBe(true)
  })

  it('test_permission_factures_absente', () => {
    const rules = { ...ALL, hasPermission: (p: string) => p !== 'invoices:read' }
    expect(isNavItemVisible(rules, '/app/factures')).toBe(false)
  })

  it('test_role_employee_sans_ventes', () => {
    const employee = ['payroll:self', 'expenses:submit', 'documents:read']
    const rules = { ...ALL, role: 'employee', hasPermission: (p: string) => employee.includes(p) }
    expect(isNavItemVisible(rules, '/app/factures')).toBe(false)
    expect(isNavItemVisible(rules, '/app/devis')).toBe(false)
  })
})

describe('navigation - garde sans organisation', () => {
  it('test_sans_organisation_seul_onboarding', () => {
    for (const path of ['/app', '/app/devis', '/app/factures', '/app/clients', '/app/catalogue/p1', '/app/onboarding']) {
      expect(needsOnboarding(path, false, false)).toBe(true)
    }
  })

  it('test_avec_organisation_aucune_garde', () => {
    expect(needsOnboarding('/app/onboarding', true, false)).toBe(false)
    expect(needsOnboarding('/app/devis', true, false)).toBe(false)
  })

  it('test_super_admin_sans_organisation_garde_config_kerpta', () => {
    expect(needsOnboarding('/app/config/api-keys', false, true)).toBe(false)
    expect(needsOnboarding('/app/config/ai', false, true)).toBe(false)
    expect(needsOnboarding('/app/devis', false, true)).toBe(true)
    expect(needsOnboarding('/app/config/stockage', false, true)).toBe(true)
  })

  it('test_config_kerpta_refusee_sans_super_admin', () => {
    expect(needsOnboarding('/app/config/ai', false, false)).toBe(true)
    expect(needsOnboarding('/app/config/ai', false, null)).toBe(true)
  })
})
