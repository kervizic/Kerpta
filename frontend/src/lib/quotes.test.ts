// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  batchPdfFilename,
  buildQuoteListParams,
  buildQuotePayload,
  emptyQuoteForm,
  filterByStatuses,
  isQuoteEditable,
  newProductPayload,
  quoteToForm,
  quoteTypeLabel,
  quoteTypeOptions,
  type Quote,
  type QuoteDetail,
  type QuoteForm,
} from './quotes'

const BASE = { page: 1, filters: {}, archived: false, assigned: 'all' as const }

describe('devis - parametres de liste', () => {
  it('test_sans_filtre_seule_la_page', () => {
    expect(buildQuoteListParams(BASE)).toEqual({ page: 1 })
  })

  it('test_pagination_transmise', () => {
    expect(buildQuoteListParams({ ...BASE, page: 3 })).toEqual({ page: 3 })
  })

  it('test_filtres_colonnes_vers_parametres_api', () => {
    const params = buildQuoteListParams({
      ...BASE,
      filters: { number: 'DV-2026', type: 'bpu', client: 'martin', date: ['2026-01-01', '2026-06-30'], status: ['sent'] },
    })
    expect(params).toEqual({
      page: 1,
      search: 'DV-2026',
      document_type: 'bpu',
      client_search: 'martin',
      date_from: '2026-01-01',
      date_to: '2026-06-30',
      status: 'sent',
    })
  })

  it('test_periode_ouverte_une_seule_borne', () => {
    expect(buildQuoteListParams({ ...BASE, filters: { date: ['', '2026-06-30'] } })).toEqual({ page: 1, date_to: '2026-06-30' })
    expect(buildQuoteListParams({ ...BASE, filters: { date: ['2026-01-01', ''] } })).toEqual({ page: 1, date_from: '2026-01-01' })
  })

  it('test_plusieurs_statuts_pas_de_filtre_serveur', () => {
    expect(buildQuoteListParams({ ...BASE, filters: { status: ['draft', 'sent'] } })).toEqual({ page: 1 })
  })

  it('test_filtres_vides_ignores', () => {
    expect(buildQuoteListParams({ ...BASE, filters: { number: '', type: '', client: '', date: ['', ''], status: [] } })).toEqual({ page: 1 })
  })

  it('test_archives_et_mes_devis', () => {
    expect(buildQuoteListParams({ ...BASE, archived: true, assigned: 'me' })).toEqual({ page: 1, archived: 'true', assigned_to: 'me' })
  })
})

const q = (id: string, status: string): Quote => ({
  id,
  number: `DV-2026-000${id}`,
  client_name: null,
  document_type: 'devis',
  is_avenant: false,
  avenant_number: null,
  status,
  issue_date: '2026-12-01',
  subtotal_ht: 100,
  total_ttc: 120,
  created_at: '2026-12-01',
})

describe('devis - liste', () => {
  it('test_plusieurs_statuts_filtres_localement', () => {
    const rows = [q('1', 'draft'), q('2', 'sent'), q('3', 'accepted')]
    expect(filterByStatuses(rows, ['draft', 'accepted']).map((r) => r.id)).toEqual(['1', '3'])
  })

  it('test_zero_ou_un_statut_liste_inchangee', () => {
    const rows = [q('1', 'draft'), q('2', 'sent')]
    expect(filterByStatuses(rows, undefined)).toHaveLength(2)
    expect(filterByStatuses(rows, ['draft'])).toHaveLength(2)
  })

  it('test_libelle_type_et_avenant', () => {
    const labels = { devis: 'Devis', bpu: 'BPU' }
    expect(quoteTypeLabel({ is_avenant: false, avenant_number: null, document_type: 'bpu' }, labels)).toBe('BPU')
    expect(quoteTypeLabel({ is_avenant: true, avenant_number: 2, document_type: 'devis' }, labels)).toBe('Avenant n°2')
    expect(quoteTypeLabel({ is_avenant: false, avenant_number: null, document_type: 'autre' }, labels)).toBe('autre')
  })

  it('test_nom_export_pdf_groupe', () => {
    expect(batchPdfFilename('application/zip')).toBe('devis.zip')
    expect(batchPdfFilename('application/pdf')).toBe('devis.pdf')
    expect(batchPdfFilename('')).toBe('devis.pdf')
  })

  it('test_statuts_modifiables', () => {
    expect(isQuoteEditable(undefined)).toBe(true)
    expect(isQuoteEditable('draft')).toBe(true)
    expect(isQuoteEditable('sent')).toBe(true)
    expect(isQuoteEditable('expired')).toBe(true)
    for (const s of ['accepted', 'refused']) expect(isQuoteEditable(s)).toBe(false)
  })
})

function form(partial: Partial<QuoteForm> = {}): QuoteForm {
  return { ...emptyQuoteForm('2026-12-09'), clientId: 'c1', ...partial }
}

const LINE = {
  key: 'k1',
  product_id: 'p1',
  reference: 'MO-01',
  description: 'Main-d’œuvre\nPose comprise',
  quantity: '2.5',
  unit: 'h',
  unit_price: '55',
  vat_rate: '20',
  discount_percent: '10',
}

describe('devis - charge utile d’enregistrement', () => {
  it('test_champs_vides_envoyes_a_null', () => {
    const p = buildQuotePayload(form())
    expect(p).toMatchObject({
      client_id: 'c1',
      document_type: 'devis',
      issue_date: '2026-12-09',
      expiry_date: null,
      billing_profile_id: null,
      discount_type: 'none',
      discount_value: 0,
      notes: null,
      footer: null,
    })
  })

  it('test_lignes_converties_en_nombres_avec_position', () => {
    const p = buildQuotePayload(form({ lines: [LINE, { ...LINE, key: 'k2', product_id: null, reference: '', unit: '', quantity: '', unit_price: '', vat_rate: '', discount_percent: '' }] }))
    expect(p.lines[0]).toEqual({
      product_id: 'p1',
      client_product_variant_id: null,
      position: 0,
      reference: 'MO-01',
      description: 'Main-d’œuvre\nPose comprise',
      quantity: 2.5,
      unit: 'h',
      unit_price: 55,
      vat_rate: 20,
      discount_percent: 10,
    })
    // Regles d'origine : quantite vide -> 1, prix / TVA / remise vides -> 0.
    expect(p.lines[1]).toMatchObject({ position: 1, product_id: null, reference: null, unit: null, quantity: 1, unit_price: 0, vat_rate: 0, discount_percent: 0 })
  })

  it('test_remise_globale_et_textes', () => {
    const p = buildQuotePayload(form({ discountType: 'percent', discountValue: '7.5', notes: 'interne', footer: 'pied', expiryDate: '2027-01-08', billingProfileId: 'bp1' }))
    expect(p).toMatchObject({ discount_type: 'percent', discount_value: 7.5, notes: 'interne', footer: 'pied', expiry_date: '2027-01-08', billing_profile_id: 'bp1' })
  })

  it('test_article_hors_catalogue_depuis_une_ligne', () => {
    expect(newProductPayload({ ...LINE, product_id: null })).toEqual({
      name: 'Main-d’œuvre',
      description: 'Pose comprise',
      unit: 'h',
      unit_price: 55,
      vat_rate: 20,
      reference: 'MO-01',
      is_in_catalog: false,
    })
    // TVA vide ou nulle -> 20 (regle d'origine), prix nul -> absent.
    expect(newProductPayload({ ...LINE, description: 'Forfait', unit: '', reference: '', unit_price: '0', vat_rate: '0' })).toEqual({
      name: 'Forfait',
      description: undefined,
      unit: undefined,
      unit_price: undefined,
      vat_rate: 20,
      reference: undefined,
      is_in_catalog: false,
    })
  })
})

describe('devis - chargement dans le formulaire', () => {
  const detail: QuoteDetail = {
    ...q('9', 'draft'),
    client_id: 'c2',
    show_quantity: true,
    contract_id: null,
    bpu_source_id: null,
    billing_profile_id: null,
    expiry_date: null,
    total_vat: 20,
    discount_type: 'fixed',
    discount_value: 12,
    notes: null,
    footer: 'pied',
    lines: [
      { id: 'l1', product_id: null, reference: null, description: null, quantity: 3, unit: null, unit_price: 9.9, vat_rate: 5.5, discount_percent: 0, total_ht: 29.7, total_vat: 1.63 },
    ],
  }

  it('test_devis_vers_formulaire', () => {
    const f = quoteToForm(detail)
    expect(f).toMatchObject({ clientId: 'c2', documentType: 'devis', expiryDate: '', billingProfileId: '', discountType: 'fixed', discountValue: '12', notes: '', footer: 'pied' })
    expect(f.lines[0]).toEqual({ key: 'l1', product_id: null, reference: '', description: '', quantity: '3', unit: '', unit_price: '9.9', vat_rate: '5.5', discount_percent: '0' })
  })

  it('test_devis_sans_ligne_donne_une_ligne_vide', () => {
    expect(quoteToForm({ ...detail, lines: [] }).lines).toHaveLength(1)
  })

  it('test_aller_retour_formulaire_charge_utile', () => {
    const p = buildQuotePayload(quoteToForm(detail))
    expect(p.lines[0]).toMatchObject({ quantity: 3, unit_price: 9.9, vat_rate: 5.5, discount_percent: 0 })
    expect(p.discount_value).toBe(12)
  })
})

describe('devis - types proposes a la saisie', () => {
  const TYPES = [
    { key: 'devis', title: 'Devis' },
    { key: 'attachement', title: 'Attachement' },
    { key: 'bpu', title: 'BPU' },
  ]

  it('test_nouveau_devis_sans_attachement', () => {
    expect(quoteTypeOptions(TYPES, null)).toEqual([
      { value: 'devis', label: 'Devis' },
      { value: 'bpu', label: 'BPU' },
    ])
    expect(quoteTypeOptions(TYPES, 'devis').map((o) => o.value)).toEqual(['devis', 'bpu'])
  })

  it('test_devis_enregistre_en_attachement_garde_son_type_a_sa_place', () => {
    expect(quoteTypeOptions(TYPES, 'attachement').map((o) => o.value)).toEqual(['devis', 'attachement', 'bpu'])
  })

  it('test_devis_en_attachement_garde_son_type_absent_des_types_recus', () => {
    expect(quoteTypeOptions([{ key: 'devis', title: 'Devis' }], 'attachement')).toEqual([
      { value: 'devis', label: 'Devis' },
      { value: 'attachement', label: 'Attachement' },
    ])
  })

  it('test_libelle_attachement_sans_type_configure', () => {
    expect(quoteTypeLabel({ is_avenant: false, avenant_number: null, document_type: 'attachement' }, {})).toBe('Attachement')
  })
})
