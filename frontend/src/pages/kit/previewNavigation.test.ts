// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Adresses des apercus /kit de la navigation du lot 1 (docs/usine/navigation/plan.md, contrat 3).

import { describe, expect, it } from 'vitest'
import { PREVIEW_PATHS, previewAppHref, previewHref } from './preview'

const C1 = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b'
const Q1 = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e'

/** Partie `?...` d'une adresse d'apercu. */
const query = (href: string) => href.slice(href.indexOf('?'))

describe('apercus - adresses de navigation', () => {
  it('test_chemins_des_ecrans', () => {
    expect(PREVIEW_PATHS).toEqual({
      'tableau-de-bord': '/app',
      clients: '/app/clients',
      devis: '/app/devis',
      factures: '/app/factures',
      suivi: '/app/suivi',
      contrats: '/app/contrats',
    })
  })

  it('test_ancienne_adresse_ouvre_la_liste', () => {
    expect(previewAppHref('?ecran=devis')).toBe('/app/devis')
    expect(previewAppHref('?ecran=tableau-de-bord&etat=vide')).toBe('/app')
  })

  it('test_chemin_de_l_ecran_sans_adresse', () => {
    expect(previewHref('/app/devis')).toBe('/kit?ecran=devis')
    expect(previewHref('/app')).toBe('/kit?ecran=tableau-de-bord')
  })

  it('test_objet_et_liste_filtree', () => {
    expect(previewHref(`/app/devis/${Q1}`)).toBe(`/kit?ecran=devis&adresse=${encodeURIComponent(`/app/devis/${Q1}`)}`)
    expect(previewHref(`/app/suivi?client=${C1}`)).toBe(`/kit?ecran=suivi&adresse=${encodeURIComponent(`/app/suivi?client=${C1}`)}`)
  })

  it('test_aller_retour', () => {
    for (const href of [
      '/app',
      '/app/clients',
      `/app/clients/${C1}`,
      '/app/clients/nouveau',
      `/app/devis?client=${C1}&statut=draft,sent&page=2`,
      `/app/devis/${Q1}`,
      '/app/factures?nom=Dupont%20%26%20fils',
      `/app/contrats?client=${C1}`,
    ]) {
      const preview = previewHref(href)
      expect(preview, href).not.toBeNull()
      expect(previewAppHref(query(preview as string)), href).toBe(href)
    }
  })

  it('test_chemin_sans_apercu', () => {
    expect(previewHref('/app/catalogue')).toBeNull()
    expect(previewHref('/app/devis-fournisseur')).toBeNull()
    expect(previewHref('/app/org/settings')).toBeNull()
  })

  it('test_adresse_d_un_autre_ecran_ignoree', () => {
    expect(previewAppHref(`?ecran=devis&adresse=${encodeURIComponent('/app/factures')}`)).toBe('/app/devis')
  })
})
