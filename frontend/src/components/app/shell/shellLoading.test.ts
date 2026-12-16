// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cadre sans rond de chargement (docs/usine/fluidite/spec.md, B1.1 et B1.11) :
// titre du gabarit d'attente, pages prechargees, coque montee sans attendre
// la liste des societes.

import { describe, expect, it } from 'vitest'
import { pageTitleFor, shellContent, sidebarHrefs, type NavRules } from './nav'

const ALL: NavRules = { isEnabled: () => true, hasPermission: () => true, role: 'member', isPlatformAdmin: false }

describe('gabarit d attente - titre de la section', () => {
  it('test_titre_d_un_objet_ouvert', () => {
    expect(pageTitleFor('/app/devis/xyz')).toBe('Devis')
    expect(pageTitleFor('/app/factures/nouveau')).toBe('Factures')
    expect(pageTitleFor('/app/clients')).toBe('Clients')
  })

  it('test_titre_d_une_section_annoncee', () => {
    expect(pageTitleFor('/app/journal')).toBe('Journal')
    expect(pageTitleFor('/app/devis-fournisseur')).toBe('Devis fournisseur')
  })

  it('test_titre_par_defaut', () => {
    expect(pageTitleFor('/app')).toBe('Tableau de bord')
    expect(pageTitleFor('/app/inconnu')).toBe('Tableau de bord')
  })
})

describe('coque - contenu avant la liste des societes', () => {
  it('test_societe_active_connue_de_l_appareil', () => {
    expect(shellContent(null, 'o1')).toBe('routes')
  })

  it('test_aucune_societe_connue', () => {
    expect(shellContent(null, null)).toBe('waiting')
  })

  it('test_liste_arrivee', () => {
    expect(shellContent([], null)).toBe('routes')
    expect(shellContent([{ id: 'o1' }], 'o1')).toBe('routes')
  })
})

describe('prechargement - pages de la barre laterale', () => {
  it('test_toutes_les_pages_visibles', () => {
    const hrefs = sidebarHrefs(ALL)
    expect(hrefs[0]).toBe('/app')
    expect(hrefs).toContain('/app/devis')
    expect(hrefs).toContain('/app/journal')
    expect(hrefs).not.toContain('/app/org/settings')
  })

  it('test_modules_et_permissions_respectes', () => {
    const rules = { ...ALL, isEnabled: (k: string) => k !== 'ventes.devis', hasPermission: (p: string) => p !== 'invoices:read' }
    const hrefs = sidebarHrefs(rules)
    expect(hrefs).not.toContain('/app/devis')
    expect(hrefs).not.toContain('/app/factures')
    expect(hrefs).toContain('/app/clients')
  })

  it('test_configuration_selon_le_role', () => {
    expect(sidebarHrefs({ ...ALL, role: 'owner' })).toContain('/app/org/modules')
    expect(sidebarHrefs({ ...ALL, role: 'admin' })).not.toContain('/app/org/modules')
    expect(sidebarHrefs({ ...ALL, isPlatformAdmin: true })).toContain('/app/config/ai')
  })
})
