// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  buildExecutionListParams,
  buildExecutionPayload,
  emptyExecutionForm,
  execTypeLabel,
  executionChain,
  executionToForm,
  executionTotals,
  isExecutionEditable,
  withDiscountDefaults,
  type ExecutionDetail,
} from './executions'
import { progressLineErrors } from './validation'

function detail(over: Partial<ExecutionDetail> = {}): ExecutionDetail {
  return {
    id: 'e1', exec_type: 'order', number: 'BC-2026-0001', client_id: 'c1', client_name: 'Client', status: 'draft',
    period_label: null, client_reference: null, observation_date: null, source_quote_id: 'q1', contract_id: null,
    invoice_id: null, situation_number: null, subtotal_ht: '100.00', total_vat: '20.00', total_ttc: '120.00',
    discount_type: 'none', discount_value: '0', is_archived: false, created_at: null, notes: null, billing_profile_id: null,
    source_quote_number: null, contract_reference: null, invoice_number: null, linked_documents: [],
    lines: [{ id: 'l1', position: 0, description: 'Pose', quantity: '2', unit_price: '50', vat_rate: '20', discount_percent: '0', source_line_id: 'ql1', source_quote_id: 'q1' }],
    ...over,
  }
}

describe('suivi - liste', () => {
  it('test_parametres_de_liste', () => {
    expect(buildExecutionListParams({ page: 3, type: 'delivery', status: 'validated', search: 'BL-' })).toEqual({
      page: 3, page_size: 25, exec_type: 'delivery', status: 'validated', search: 'BL-',
    })
    expect(buildExecutionListParams({ page: 1, type: '', status: '', search: '' })).toEqual({ page: 1, page_size: 25 })
  })

  it('test_libelles_de_type', () => {
    expect(execTypeLabel('work_report')).toBe('Attachement')
    expect(execTypeLabel('inconnu')).toBe('inconnu')
  })

  it('test_seul_le_brouillon_est_modifiable', () => {
    expect(isExecutionEditable('draft')).toBe(true)
    expect(isExecutionEditable('validated')).toBe(false)
    expect(isExecutionEditable('invoiced')).toBe(false)
  })
})

describe('suivi - chaine documentaire', () => {
  it('test_devis_document_lies_facture', () => {
    const d = detail({
      source_quote_number: 'DV-2026-0003',
      invoice_number: 'FA-2026-0007',
      linked_documents: [{ id: 'k1', link_type: 'fulfills', other_execution: { ...detail(), id: 'e2', exec_type: 'delivery', number: 'BL-2026-0001' } }],
    })
    expect(executionChain(d).map((s) => s.label)).toEqual(['Devis DV-2026-0003', 'Commande BC-2026-0001', 'Bon de livraison BL-2026-0001', 'Facture FA-2026-0007'])
    expect(executionChain(d).filter((s) => s.current).length).toBe(1)
  })
})

describe('suivi - formulaire', () => {
  it('test_creation_charge_utile_comme_l_ancien_formulaire', () => {
    const form = { ...emptyExecutionForm('delivery'), clientId: 'c1' }
    const p = buildExecutionPayload(form, true)
    expect(p).toMatchObject({ exec_type: 'delivery', client_id: 'c1' })
    expect(p.client_reference).toBeUndefined()
    expect(p.notes).toBeUndefined()
    expect(p.lines).toHaveLength(1)
  })

  it('test_type_inconnu_ramene_a_commande', () => {
    expect(emptyExecutionForm('xyz').execType).toBe('order')
  })

  it('test_modification_garde_l_origine_des_lignes_et_n_envoie_pas_le_type', () => {
    const form = executionToForm(detail())
    const p = buildExecutionPayload({ ...form, notes: 'Livré' }, false)
    expect('exec_type' in p).toBe(false)
    expect(p.notes).toBe('Livré')
    expect(p.lines?.[0]).toMatchObject({ description: 'Pose', quantity: 2, unit_price: 50, source_line_id: 'ql1', source_quote_id: 'q1' })
  })

  // CA6.2 : plus de bornage silencieux, la saisie hors bornes est bloquee par progressLineErrors.
  it('test_situation_creation_envoie_le_pourcentage_saisi_sans_bornage', () => {
    const form = emptyExecutionForm('progress')
    form.clientId = 'c1'
    form.progressLines = [{ ...form.progressLines[0], description: 'Lot 1', total_contract: '1000', current_pct: '120' }]
    const p = buildExecutionPayload(form, true)
    expect(p.lines[0]).toMatchObject({ description: 'Lot 1', total_contract: 1000, current_pct: 120, unit_price: 0 })
    expect(progressLineErrors(form.progressLines)).toEqual({ [form.progressLines[0].key]: 'Ne peut pas dépasser 100 %' })
  })

  it('test_situation_pourcentage_vide_ou_illisible_envoye_a_zero', () => {
    const form = emptyExecutionForm('progress')
    form.progressLines = [
      { ...form.progressLines[0], current_pct: '' },
      { ...form.progressLines[0], key: 'k2', current_pct: 'abc' },
    ]
    expect(buildExecutionPayload(form, true).lines).toMatchObject([{ current_pct: 0 }, { current_pct: 0 }])
  })

  // CA6.1
  it('test_situation_brouillon_existante_envoie_ses_lignes_sans_precedent', () => {
    const d = detail({
      exec_type: 'progress',
      lines: [{ id: 'l1', position: 0, description: 'Lot 1', unit_price: '0', vat_rate: '20', total_contract: '1000', previous_pct: '30', current_pct: '50', previously_invoiced: '300', source_line_id: 'bl1', source_quote_id: null }],
    })
    const form = executionToForm(d)
    expect(form.progressLines[0]).toMatchObject({ previous_pct: '30', current_pct: '50', previously_invoiced: '300' })
    const p = buildExecutionPayload(form, false)
    expect('exec_type' in p).toBe(false)
    expect(p.lines).toHaveLength(1)
    expect(p.lines[0]).toMatchObject({ description: 'Lot 1', total_contract: 1000, current_pct: 50, source_line_id: 'bl1' })
    expect('previous_pct' in p.lines[0]).toBe(false)
    expect('previously_invoiced' in p.lines[0]).toBe(false)
  })
})

// CA7.3 : remise et totaux du Suivi (regles 5 et 7 de la spec remise-globale).
describe('suivi - remise et totaux', () => {
  const b1Lines = [
    { id: 'l1', position: 0, description: 'A', quantity: '1', unit_price: '100.00', vat_rate: '20', discount_percent: '0' },
    { id: 'l2', position: 1, description: 'B', quantity: '1', unit_price: '50.00', vat_rate: '5.5', discount_percent: '0' },
    { id: 'l3', position: 2, description: 'C', quantity: '1', unit_price: '33.33', vat_rate: '10', discount_percent: '0' },
    { id: 'l4', position: 3, description: 'D', quantity: '1', unit_price: '10.00', vat_rate: '0', discount_percent: '0' },
  ]

  it('test_brouillon_commande_remise_b1_totaux_de_la_regle', () => {
    const d = detail({ lines: b1Lines, discount_type: 'percent', discount_value: '10.00' })
    const { totals, discount } = executionTotals(executionToForm(d), d, false)
    expect(discount).toEqual({ type: 'percent', value: '10.00' })
    expect(totals).toMatchObject({ subtotalHT: 174, totalVAT: 23.48, totalTTC: 197.48, discountAmount: 19.33 })
  })

  it('test_lecture_seule_totaux_enregistres_et_remise_recalculee', () => {
    // Totaux enregistres volontairement differents du calcul : ce sont eux qui s'affichent.
    const d = detail({
      status: 'validated', lines: b1Lines, discount_type: 'percent', discount_value: '10.00',
      subtotal_ht: '174.01', total_vat: '23.47', total_ttc: '197.48',
    })
    const { totals } = executionTotals(executionToForm(d), d, true)
    expect(totals).toMatchObject({ subtotalHT: 174.01, totalVAT: 23.47, totalTTC: 197.48, discountAmount: 19.33 })
    expect(totals.vatByRate['20']).toEqual({ base: 90, vat: 18, discount: 10 })
    expect(totals.subtotalHT + totals.discountAmount).toBeCloseTo(193.34, 2)
  })

  it('test_situation_remise_10_pourcent_egale_au_backend', () => {
    const contract = [['1000.00', '20'], ['333.33', '10'], ['89.00', '5.5'], ['2.50', '2.1'], ['500.00', '0']]
    const d = detail({
      exec_type: 'progress', discount_type: 'percent', discount_value: '10',
      lines: contract.map(([total, rate], i) => ({
        id: `l${i}`, position: i, unit_price: '0', vat_rate: rate, total_contract: total, previous_pct: '0', current_pct: '100', previously_invoiced: '0',
      })),
    })
    const { totals } = executionTotals(executionToForm(d), d, false)
    expect(totals).toMatchObject({ subtotalHT: 1732.35, totalVAT: 214.46, totalTTC: 1946.81 })
  })

  it('test_creation_sans_remise', () => {
    const form = emptyExecutionForm('order')
    form.lines = [{ ...form.lines[0], quantity: '2', unit_price: '50', vat_rate: '20', discount_percent: '0' }]
    const { totals, discount } = executionTotals(form, undefined, false)
    expect(discount.type).toBe('none')
    expect(totals).toMatchObject({ subtotalHT: 100, totalVAT: 20, totalTTC: 120, discountAmount: 0 })
  })
})

// Lignes Remise d'une situation (docs/usine/remise-situations/spec.md, regles 2 et 3, CA4.2, CA4.3) :
// marche E1, deuxieme situation (lignes du marche de 30 a 70 %, Remise precedente a 30 %).
describe('suivi - lignes Remise d une situation', () => {
  const progressDetail = (remisePct: string) =>
    detail({
      exec_type: 'progress',
      lines: [
        {
          id: 'l1', position: 0, description: 'Gros œuvre', unit_price: '0', vat_rate: '20', total_contract: '10000.00',
          previous_pct: '30', current_pct: '70', previously_invoiced: '3000.00', source_line_id: 'ql1', source_quote_id: 'q1',
          is_discount: false,
        },
        {
          id: 'l2', position: 1, description: 'Remise', unit_price: '0', vat_rate: '20', total_contract: '-500.00',
          previous_pct: '30', current_pct: remisePct, previously_invoiced: '-150.00', source_line_id: 'rk1', source_quote_id: 'q1',
          is_discount: true,
        },
      ],
    })

  it('test_remise_relue_egale_au_defaut_traitee_comme_non_saisie', () => {
    const [line, remise] = executionToForm(progressDetail('70')).progressLines
    expect(line).toMatchObject({ is_discount: false, pct_edited: false })
    expect(remise).toMatchObject({ is_discount: true, pct_edited: false, current_pct: '70' })
    expect(executionToForm(progressDetail('100')).progressLines[1]).toMatchObject({ is_discount: true, pct_edited: true })
  })

  it('test_remise_non_saisie_suit_les_autres_lignes', () => {
    const before = executionToForm(progressDetail('70')).progressLines
    const after = withDiscountDefaults(before, before.map((l) => (l.is_discount ? l : { ...l, current_pct: '80' })))
    expect(after[0].current_pct).toBe('80')
    expect(Number(after[1].current_pct)).toBe(80)
    expect(after[1].pct_edited).toBe(false)
  })

  it('test_remise_saisie_ne_suit_plus_les_autres_lignes', () => {
    const before = executionToForm(progressDetail('70')).progressLines
    const typed = withDiscountDefaults(before, before.map((l) => (l.is_discount ? { ...l, current_pct: '100' } : l)))
    expect(typed[1]).toMatchObject({ current_pct: '100', pct_edited: true })
    const moved = withDiscountDefaults(typed, typed.map((l) => (l.is_discount ? l : { ...l, current_pct: '90' })))
    expect(moved[1]).toMatchObject({ current_pct: '100', pct_edited: true })
  })

  it('test_charge_utile_renvoie_les_lignes_remise', () => {
    const untouched = buildExecutionPayload(executionToForm(progressDetail('70')), false)
    expect(untouched.lines).toMatchObject([
      { is_discount: false, current_pct: 70, source_line_id: 'ql1', source_quote_id: 'q1' },
      { is_discount: true, current_pct: null, source_line_id: 'rk1', source_quote_id: 'q1' },
    ])
    const typed = buildExecutionPayload(executionToForm(progressDetail('100')), false)
    expect(typed.lines[1]).toMatchObject({ is_discount: true, current_pct: 100, source_line_id: 'rk1', source_quote_id: 'q1' })
  })
})
