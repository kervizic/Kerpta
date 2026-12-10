// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  BORDER_FIELDS,
  applyStylingPatch,
  balanceLines,
  borderState,
  docTypeEntry,
  footerCenterLines,
  footerOptions,
  headerOptions,
  invoiceColumns,
  missingMandatoryInvoiceColumns,
  themePatch,
  visibleColumnLabels,
  type DocumentStyling,
} from './documentSettings'

const ORG = { legal_form: 'SARL', capital: '10 000', org_siren: '000000000', rcs_city: 'Exempleville', vat_number: 'FR00000000000', phone: '01 00 00 00 00', email: 'contact@exemple.fr', website: null }

describe('reglages des documents', () => {
  it('test_options_par_defaut', () => {
    expect(headerOptions(undefined)).toEqual({ show_logo: true, show_company_name: true })
    expect(headerOptions({ show_logo: false })).toEqual({ show_logo: false, show_company_name: true })
    expect(footerOptions({ show_email: true })).toMatchObject({ show_phone: false, show_email: true, show_page_number: true })
    expect(invoiceColumns({ total_ttc: false })).toMatchObject({ reference: true, total_ttc: false })
  })

  it('test_pied_de_page_lignes_equilibrees', () => {
    expect(balanceLines(['court'])).toEqual(['court'])
    const lines = footerCenterLines(ORG, { show_phone: true, show_email: true })
    expect(lines).toHaveLength(2)
    expect(lines.join(' - ')).toBe('Tel : 01 00 00 00 00 - contact@exemple.fr - TVA : FR00000000000 - SARL au capital de 10 000 € - SIREN : 000000000 - R.C.S Exempleville')
    expect(footerCenterLines(ORG, {}).join(' - ')).not.toContain('Tel')
    expect(footerCenterLines(null, {})).toEqual([])
  })

  it('test_colonnes_obligatoires_des_factures', () => {
    expect(missingMandatoryInvoiceColumns(invoiceColumns({}))).toBe(false)
    expect(missingMandatoryInvoiceColumns(invoiceColumns({ unit_price: false }))).toBe(true)
  })

  it('test_type_de_devis_cle_normalisee', () => {
    expect(docTypeEntry(' Pro Forma ', ' Pro forma ', {})).toEqual({ key: 'pro_forma', title: 'Pro forma', columns: {} })
    expect(visibleColumnLabels({ reference: false, quantity: false, unit: false, vat_rate: false, discount_percent: false, total_ttc: false })).toBe('Désignation, PU HT, Total HT')
  })

  it('test_style_patch_partiel_et_application_locale', () => {
    const styling: DocumentStyling = {
      themes: { classique: { font_sizes: { doc_title: 14 }, font_weights: {}, colors: {}, borders: {} } },
      column_labels: { notes: 'Notes' }, show_sections_quotes: {}, spacing: {},
    }
    const patch = themePatch('classique', 'colors', 'title', '#123456')
    expect(patch).toEqual({ themes: { classique: { colors: { title: '#123456' } } } })
    const next = applyStylingPatch(styling, patch)
    expect(next.themes.classique.colors.title).toBe('#123456')
    expect(next.themes.classique.font_sizes.doc_title).toBe(14)
    expect(applyStylingPatch(styling, { spacing: { page_margin_top: 20 } }).spacing).toEqual({ page_margin_top: 20 })
    expect(applyStylingPatch(styling, themePatch('moderne', 'font_sizes', 'totals', 10)).themes.moderne.font_sizes).toEqual({ totals: 10 })
  })

  it('test_bordure_valeur_par_defaut_du_theme', () => {
    const field = BORDER_FIELDS.find((f) => f.key === 'th_bg')!
    expect(borderState(field, 'classique', {})).toEqual({ def: '#f5f5f5', value: '#f5f5f5', modified: false })
    expect(borderState(field, 'classique', { th_bg: '#000000' })).toMatchObject({ value: '#000000', modified: true })
    expect(borderState(field, 'moderne', undefined).def).toBe('')
  })
})
