// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { createOnboardingPreview } from './previewOnboarding'

const search = (q: string) => createOnboardingPreview().get('/organizations/search', { q })

describe('apercu de la recherche de structure', () => {
  it('test_siren_ou_siret_exact_rend_la_structure', () => {
    for (const q of ['123456789', '123 456 789', '12345678900012']) {
      expect(search(q)).toEqual([{ org_id: 'o-join-1', org_name: 'Menuiserie Lebrun', org_siren: '123456789' }])
    }
  })

  it('test_nom_saisie_courte_ou_siren_inconnu_rend_vide', () => {
    for (const q of ['Lebrun', '12345678', '111111111']) {
      expect(search(q)).toEqual([])
    }
  })

  it('test_aucun_element_n_a_de_siret', () => {
    for (const q of ['123456789', '987654321']) {
      for (const org of search(q) as object[]) expect(org).not.toHaveProperty('org_siret')
    }
  })
})
