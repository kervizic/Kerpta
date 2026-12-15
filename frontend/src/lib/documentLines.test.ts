// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LINE_COLUMNS,
  apiLineToEditorLine,
  apiLinesToEditorLines,
  applyCatalogProduct,
  countNewArticles,
  editorLineToPayload,
  emptyEditorLine,
  resolveLineColumns,
  toDiscountType,
} from './documentLines'

describe('lignes - colonnes visibles', () => {
  it('test_defaut_tout_sauf_ttc', () => {
    expect(resolveLineColumns(undefined, undefined)).toEqual(DEFAULT_LINE_COLUMNS)
    expect(DEFAULT_LINE_COLUMNS.total_ttc).toBe(false)
  })

  it('test_reglage_global_applique', () => {
    const c = resolveLineColumns({ reference: false, total_ttc: true }, undefined)
    expect(c.reference).toBe(false)
    expect(c.total_ttc).toBe(true)
    expect(c.quantity).toBe(true)
  })

  it('test_type_de_document_ne_peut_que_masquer', () => {
    const c = resolveLineColumns({ total_ttc: false }, { quantity: false, total_ttc: true })
    expect(c.quantity).toBe(false)
    expect(c.total_ttc).toBe(false)
  })

  it('test_cles_inconnues_ignorees', () => {
    const c = resolveLineColumns({ description: false }, { description: false })
    expect(c).toEqual(DEFAULT_LINE_COLUMNS)
  })
})

describe('lignes - nouveaux articles', () => {
  it('test_compte_les_lignes_decrites_sans_article', () => {
    const lines = [
      { ...emptyEditorLine(), description: 'Libre' },
      { ...emptyEditorLine(), description: '   ' },
      { ...emptyEditorLine(), description: 'Catalogue', product_id: 'p1' },
    ]
    expect(countNewArticles(lines)).toBe(1)
  })
})

describe('documentLines - lignes de l api', () => {
  it('test_ligne_api_vers_formulaire_et_charge_utile', () => {
    const l = apiLineToEditorLine({ id: 'l1', product_id: null, reference: null, description: 'Pose', quantity: '1.500', unit: null, unit_price: '40.00', vat_rate: '10.00', discount_percent: '0.00' })
    expect(l).toEqual({ key: 'l1', product_id: null, reference: '', description: 'Pose', quantity: '1.500', unit: '', unit_price: '40.00', vat_rate: '10.00', discount_percent: '0.00' })
    expect(editorLineToPayload({ ...l, quantity: '' }, 3)).toEqual({
      product_id: null, position: 3, reference: null, description: 'Pose', quantity: 1, unit: null, unit_price: 40, vat_rate: 10, discount_percent: 0,
    })
  })

  it('test_aucune_ligne_donne_une_ligne_vide', () => {
    expect(apiLinesToEditorLines([])).toHaveLength(1)
    expect(apiLinesToEditorLines(undefined)[0].description).toBe('')
  })

  it('test_actualisation_depuis_le_catalogue', () => {
    const base = { ...apiLineToEditorLine({ id: 'l1', quantity: 3, discount_percent: 10 }) }
    const next = applyCatalogProduct(base, { reference: 'R1', name: 'Article', description: 'Détail', unit: 'u', unit_price: null, vat_rate: 5.5 })
    expect(next).toMatchObject({ reference: 'R1', description: 'Article\nDétail', unit: 'u', unit_price: '0', vat_rate: '5.5', quantity: '3', discount_percent: '10' })
  })

  // docs/usine/remise-situations/spec.md, CA4.3 : ligne Remise d'une facture issue d'une situation
  it('test_quantite_negative_gardee', () => {
    expect(editorLineToPayload({ ...emptyEditorLine(), quantity: '-1', unit_price: '150' }, 0)).toMatchObject({
      quantity: -1,
      unit_price: 150,
    })
  })

  it('test_remise_globale_inconnue', () => {
    expect(toDiscountType('percent')).toBe('percent')
    expect(toDiscountType('autre')).toBe('none')
    expect(toDiscountType(null)).toBe('none')
  })
})
