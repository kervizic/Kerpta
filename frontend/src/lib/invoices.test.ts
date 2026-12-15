// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  addDays,
  applyInvoiceProfile,
  buildInvoiceListParams,
  buildInvoicePayload,
  changeIssueDate,
  emptyInvoiceForm,
  filterInvoices,
  invoiceActions,
  invoiceBatchPdfFilename,
  invoiceNumber,
  invoicePdfLabel,
  invoicePdfName,
  invoiceRef,
  invoiceSourceLabel,
  invoiceToForm,
  isInvoiceEditable,
  VAT_EXEMPTION_OPTIONS,
  vatExemptionLabel,
  vatExemptionState,
  type Invoice,
  type InvoiceDetail,
} from './invoices'
import { EXEC_TYPES } from './executions'

function inv(id: string, status: string, total_ttc: string, amount_paid: string): Invoice {
  return {
    id, number: null, proforma_number: null, client_name: null, is_credit_note: false, is_situation: false,
    situation_number: null, status, issue_date: '2026-12-01', due_date: null, subtotal_ht: '0', total_ttc, amount_paid, created_at: null,
    execution_document_id: null, execution_document_type: null, execution_document_number: null,
  }
}

describe('factures - liste', () => {
  it('test_parametres_de_liste_comme_l_ancienne_page', () => {
    expect(
      buildInvoiceListParams({
        page: 2,
        filters: { number: 'FA-2026', type: 'true', client: 'mairie', date: ['2026-01-01', '2026-12-31'], status: ['paid'] },
        archived: true,
        assigned: 'me',
      }),
    ).toEqual({
      page: 2, search: 'FA-2026', is_credit_note: true, client_search: 'mairie',
      date_from: '2026-01-01', date_to: '2026-12-31', status: 'paid', archived: true, assigned_to: 'me',
    })
  })

  it('test_plusieurs_statuts_non_envoyes_au_serveur', () => {
    expect(buildInvoiceListParams({ page: 1, filters: { status: ['paid', 'sent'], type: 'false' }, archived: false, assigned: 'all' })).toEqual({
      page: 1,
      is_credit_note: false,
    })
  })

  it('test_filtre_paiement_sur_montants_en_chaine', () => {
    const rows = [inv('a', 'sent', '120.00', '0.00'), inv('b', 'partial', '120.00', '20.00'), inv('c', 'paid', '120.00', '120.00'), inv('d', 'draft', '0.00', '0.00')]
    expect(filterInvoices(rows, { payment: 'no' }).map((r) => r.id)).toEqual(['a', 'd'])
    expect(filterInvoices(rows, { payment: 'partial' }).map((r) => r.id)).toEqual(['b'])
    expect(filterInvoices(rows, { payment: 'yes' }).map((r) => r.id)).toEqual(['c'])
    expect(filterInvoices(rows, { status: ['paid', 'draft'] }).map((r) => r.id)).toEqual(['c', 'd'])
  })

  it('test_numero_et_nom_du_pdf', () => {
    expect(invoiceNumber({ number: 'FA-2026-0001', proforma_number: 'PF-2026-0001' })).toBe('FA-2026-0001')
    expect(invoiceNumber({ number: null, proforma_number: 'PF-2026-0001' })).toBe('PF-2026-0001')
    expect(invoiceNumber({ number: null, proforma_number: null })).toBe('')
    expect(invoiceRef({ number: null, proforma_number: null })).toBe('la facture')
    expect(invoicePdfLabel({ number: 'FA-2026-0001', proforma_number: null })).toBe('Télécharger le PDF de FA-2026-0001')
    expect(invoicePdfLabel({ number: null, proforma_number: null })).toBe('Télécharger le PDF de la facture')
    expect(invoicePdfName({ number: null, proforma_number: null })).toBe('facture.pdf')
    expect(invoiceBatchPdfFilename('application/zip')).toBe('factures.zip')
    expect(invoiceBatchPdfFilename('application/pdf')).toBe('facture.pdf')
  })
})

describe('factures - document d execution source (CA5.1)', () => {
  it('test_libelle_du_registre_suivi_du_numero', () => {
    const numbers: Record<string, string> = { order: 'BC-2026-0001', delivery: 'BL-2026-0002', work_report: 'AT-2026-0003', progress: 'SA-2026-0004' }
    for (const t of EXEC_TYPES) {
      const number = numbers[t.value]
      expect(invoiceSourceLabel({ execution_document_type: t.value, execution_document_number: number })).toBe(`${t.label} ${number}`)
    }
  })

  it('test_rien_sans_type_ou_sans_numero', () => {
    expect(invoiceSourceLabel({ execution_document_type: null, execution_document_number: null })).toBeNull()
    expect(invoiceSourceLabel({} as Pick<Invoice, 'execution_document_type' | 'execution_document_number'>)).toBeNull()
    expect(invoiceSourceLabel({ execution_document_type: 'order', execution_document_number: null })).toBeNull()
    expect(invoiceSourceLabel({ execution_document_type: null, execution_document_number: 'BC-2026-0001' })).toBeNull()
  })
})

describe('factures - statuts', () => {
  it('test_seul_le_brouillon_est_modifiable', () => {
    expect(isInvoiceEditable(undefined)).toBe(true)
    expect(isInvoiceEditable('draft')).toBe(true)
    expect(isInvoiceEditable('validated')).toBe(false)
  })

  it('test_actions_selon_le_statut', () => {
    expect(invoiceActions('validated')).toEqual({ send: true, markPaid: false, creditNote: false })
    expect(invoiceActions('sent')).toEqual({ send: false, markPaid: true, creditNote: true })
    expect(invoiceActions('overdue')).toEqual({ send: false, markPaid: true, creditNote: true })
    expect(invoiceActions('paid')).toEqual({ send: false, markPaid: false, creditNote: true })
    expect(invoiceActions('cancelled')).toEqual({ send: false, markPaid: false, creditNote: false })
  })
})

describe('factures - formulaire', () => {
  const profiles = [
    { id: 'p1', footer: 'Pied p1', payment_terms: 45, payment_method: 'Virement', bank_account_iban: 'FR76', bank_account_bic: 'BIC1', bank_account_bank_name: 'Banque' },
    { id: 'p2', footer: null, payment_terms: null, payment_method: null, bank_account_iban: null },
  ]

  it('test_ajout_de_jours_sans_decalage_heure_d_ete', () => {
    expect(addDays('2026-03-20', 30)).toBe('2026-04-19')
    expect(addDays('2026-12-15', 30)).toBe('2027-01-14')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })

  it('test_profil_applique_pied_reglement_echeance_et_rib', () => {
    const f = applyInvoiceProfile({ ...emptyInvoiceForm('2026-12-10'), footer: 'ancien' }, 'p1', profiles)
    expect(f.billingProfileId).toBe('p1')
    expect(f.footer).toBe('Pied p1')
    expect(f.paymentMethod).toBe('Virement')
    expect(f.paymentTerms).toBe(45)
    expect(f.dueDate).toBe('2027-01-24')
    expect(f.bankDetails).toEqual({ iban: 'FR76', bic: 'BIC1', bank_name: 'Banque' })
  })

  it('test_profil_sans_valeurs_garde_le_reste_et_retire_le_rib', () => {
    const base = { ...emptyInvoiceForm('2026-12-10'), footer: 'garde', bankDetails: { iban: 'X' } }
    const f = applyInvoiceProfile(base, 'p2', profiles)
    expect(f.footer).toBe('garde')
    expect(f.paymentTerms).toBe(30)
    expect(f.bankDetails).toBeNull()
    expect(applyInvoiceProfile(base, 'inconnu', profiles).billingProfileId).toBe('inconnu')
  })

  it('test_date_d_emission_recalcule_l_echeance', () => {
    expect(changeIssueDate(emptyInvoiceForm('2026-12-10'), '2026-12-01').dueDate).toBe('2026-12-31')
    expect(changeIssueDate({ ...emptyInvoiceForm('2026-12-10'), paymentTerms: 0, dueDate: '2026-12-20' }, '2026-12-01').dueDate).toBe('2026-12-20')
  })

  it('test_chargement_puis_charge_utile', () => {
    const detail = {
      ...inv('i1', 'draft', '120.00', '0.00'),
      client_id: 'c1', quote_id: null, contract_id: null, billing_profile_id: null, total_vat: '20.00',
      discount_type: 'percent', discount_value: '5.00', payment_terms: 30, payment_method: null, customer_reference: 'REF',
      purchase_order_number: null, notes: null, footer: 'Pied', bank_details: null, due_date: '2026-12-31',
      lines: [{ id: 'l1', product_id: 'p1', reference: null, description: 'Pose', quantity: '2.000', unit: 'h', unit_price: '50.00', vat_rate: '20.00', discount_percent: '0.00' }],
    } satisfies InvoiceDetail
    const form = invoiceToForm(detail)
    expect(form.discountType).toBe('percent')
    expect([form.vatExemptionReason, form.vatExemptionText]).toEqual(['', ''])
    expect(invoiceToForm({ ...detail, vat_exemption_reason: 'exempt', vat_exemption_text: 'Art. 261' })).toMatchObject({
      vatExemptionReason: 'exempt', vatExemptionText: 'Art. 261',
    })
    expect(form.lines[0]).toMatchObject({ key: 'l1', quantity: '2.000', unit_price: '50.00' })
    expect(buildInvoicePayload(form)).toEqual({
      client_id: 'c1', issue_date: '2026-12-01', due_date: '2026-12-31', payment_terms: 30, payment_method: null,
      billing_profile_id: null, customer_reference: 'REF', purchase_order_number: null, discount_type: 'percent',
      discount_value: 5, notes: null, footer: 'Pied', bank_details: null,
      vat_exemption_reason: null, vat_exemption_text: null,
      lines: [{ product_id: 'p1', position: 0, reference: null, description: 'Pose', quantity: 2, unit: 'h', unit_price: 50, vat_rate: 20, discount_percent: 0 }],
    })
  })
})

describe('factures - motif de la TVA a 0 % (CA8.1, CA8.2)', () => {
  const zero = [{ vat_rate: '20' }, { vat_rate: '0' }]
  const state = (o: Partial<Parameters<typeof vatExemptionState>[0]> = {}) =>
    vatExemptionState({ lines: zero, reason: '', text: '', franchise: false, readOnly: false, ...o })
  const MISSING = 'Choisissez le motif de la TVA à 0 % pour valider la facture.'
  const REF_MISSING = "Indiquez la référence de l'exonération pour valider la facture."
  const TOO_LONG = "La référence de l'exonération ne peut pas dépasser 300 caractères."

  it('test_quatre_options_dans_l_ordre_de_la_spec', () => {
    expect(VAT_EXEMPTION_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ['reverse_charge', 'Autoliquidation'],
      ['intra_eu_goods', "Livraison de biens dans un autre pays de l'UE"],
      ['export_goods', "Exportation de biens hors de l'UE"],
      ['exempt', 'Autre opération exonérée'],
    ])
    expect(vatExemptionLabel('franchise')).toBe('Franchise en base de TVA')
    expect(vatExemptionLabel('')).toBe('')
  })

  it('test_champ_present_seulement_avec_une_ligne_a_zero', () => {
    expect(state({ lines: [{ vat_rate: '20' }, { vat_rate: '5.5' }] })).toMatchObject({ visible: false, error: null })
    expect(state({ lines: [{ vat_rate: '0.00' }] }).visible).toBe(true)
    // Taux vide ou illisible : envoye a 0 par la charge utile, donc a 0 % pour le serveur.
    expect(state({ lines: [{ vat_rate: '' }] }).visible).toBe(true)
  })

  it('test_sans_motif_valider_bloque_enregistrer_permis', () => {
    expect(state()).toMatchObject({ visible: true, readOnly: false, showReference: false, error: MISSING, referenceError: null })
    expect(state({ reason: 'reverse_charge' })).toMatchObject({ error: null, referenceError: null, label: 'Autoliquidation' })
  })

  it('test_reference_obligatoire_pour_autre_operation_exoneree', () => {
    expect(state({ reason: 'exempt' })).toMatchObject({ showReference: true, error: REF_MISSING, referenceError: null })
    expect(state({ reason: 'exempt', text: '   ' }).error).toBe(REF_MISSING)
    expect(state({ reason: 'exempt', text: 'Exonération de TVA, article 261, 4, 4° du CGI' })).toMatchObject({ error: null, referenceError: null })
  })

  it('test_reference_de_300_caracteres_acceptee_301_bloque_tout', () => {
    expect(state({ reason: 'exempt', text: 'é'.repeat(300) })).toMatchObject({ error: null, referenceError: null })
    expect(state({ reason: 'exempt', text: 'é'.repeat(301) })).toMatchObject({ error: null, referenceError: TOO_LONG })
    // Compte en caracteres comme Pydantic, pas en unites UTF-16.
    expect(state({ reason: 'exempt', text: '€'.repeat(150) + '😀'.repeat(150) }).referenceError).toBeNull()
  })

  it('test_franchise_en_lecture_seule_sans_choix_ni_blocage', () => {
    expect(state({ franchise: true })).toMatchObject({
      visible: true, readOnly: true, label: 'Franchise en base de TVA', showReference: false, error: null, referenceError: null,
    })
    expect(state({ franchise: true, lines: [{ vat_rate: '20' }] }).visible).toBe(false)
  })

  it('test_facture_emise_motif_fige_en_lecture_seule', () => {
    const frozen = state({ readOnly: true, franchise: true, reason: 'exempt', text: 'Exonération de TVA, article 261, 4, 4° du CGI' })
    expect(frozen).toMatchObject({ visible: true, readOnly: true, label: 'Autre opération exonérée', showReference: true, error: null, referenceError: null })
    expect(state({ readOnly: true })).toMatchObject({ readOnly: true, error: null })
  })

  it('test_motif_et_reference_dans_la_charge_utile', () => {
    const base = emptyInvoiceForm('2026-12-15')
    expect(buildInvoicePayload(base)).toMatchObject({ vat_exemption_reason: null, vat_exemption_text: null })
    expect(buildInvoicePayload({ ...base, vatExemptionReason: 'exempt', vatExemptionText: 'Art. 261' })).toMatchObject({
      vat_exemption_reason: 'exempt', vat_exemption_text: 'Art. 261',
    })
    // Reference oubliee apres changement de motif : non envoyee.
    expect(buildInvoicePayload({ ...base, vatExemptionReason: 'reverse_charge', vatExemptionText: 'Art. 261' })).toMatchObject({
      vat_exemption_reason: 'reverse_charge', vat_exemption_text: null,
    })
  })
})
