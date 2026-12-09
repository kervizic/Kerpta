// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { DEFAULT_LINE_COLUMNS, countNewArticles, emptyEditorLine, resolveLineColumns } from './documentLines'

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
