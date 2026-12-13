// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { previewInvoiceStatus, previewQuoteStatus } from './preview'
import { createPreviewApi } from './previewApi'
import { createDocumentsPreview } from './previewDocuments'

const A = '2026-06-15'
const A_MINUS_1 = '2026-06-14'
const A_PLUS_1 = '2026-06-16'

describe('statut affiche des devis dans les apercus (CA1)', () => {
  it('test_devis_envoye_validite_depassee_est_expire', () => {
    expect(previewQuoteStatus({ status: 'sent', expiry_date: A_MINUS_1 }, A)).toBe('expired')
  })

  it('test_devis_envoye_validite_du_jour_future_ou_absente_reste_envoye', () => {
    for (const expiry_date of [A, A_PLUS_1, null]) {
      expect(previewQuoteStatus({ status: 'sent', expiry_date }, A)).toBe('sent')
    }
  })

  it('test_colonne_expired_suit_la_meme_regle', () => {
    expect(previewQuoteStatus({ status: 'expired', expiry_date: A_MINUS_1 }, A)).toBe('expired')
    expect(previewQuoteStatus({ status: 'expired', expiry_date: A_PLUS_1 }, A)).toBe('sent')
  })

  it('test_autres_statuts_rendus_tels_quels', () => {
    for (const status of ['draft', 'accepted', 'refused']) {
      expect(previewQuoteStatus({ status, expiry_date: '2026-06-05' }, A)).toBe(status)
    }
  })
})

const invoice = (due_date: string | null, amount_paid: string, extra: { status?: string; total_ttc?: string; is_credit_note?: boolean } = {}) =>
  previewInvoiceStatus({ status: 'sent', is_credit_note: false, total_ttc: '120.00', due_date, amount_paid, ...extra }, A)

describe('statut affiche des factures dans les apercus (CA2)', () => {
  it('test_facture_echue_impayee_est_en_retard', () => {
    expect(invoice(A_MINUS_1, '0')).toBe('overdue')
    expect(invoice(A_MINUS_1, '50.00')).toBe('overdue')
  })

  it('test_facture_non_echue_ou_sans_echeance_reste_envoyee', () => {
    for (const due of [A, null, '2026-06-20']) expect(invoice(due, '0')).toBe('sent')
  })

  it('test_paiement_partiel_compare_au_centime', () => {
    expect(invoice('2026-06-20', '0.01')).toBe('partial')
    expect(invoice('2026-06-20', '119.99')).toBe('partial')
    expect(invoice('2026-06-20', '120.00')).toBe('sent')
    expect(invoice('2026-06-20', '130.00')).toBe('sent')
    expect(invoice(A_MINUS_1, '120.00')).toBe('sent')
  })

  it('test_facture_sans_montant_jamais_en_retard', () => {
    expect(invoice(A_MINUS_1, '0', { total_ttc: '0.00' })).toBe('sent')
  })

  it('test_statuts_hors_regle_et_avoirs_rendus_tels_quels', () => {
    for (const status of ['draft', 'validated', 'paid', 'cancelled']) expect(invoice(A_MINUS_1, '0', { status })).toBe(status)
    expect(invoice(A_MINUS_1, '0', { is_credit_note: true, total_ttc: '-120.00' })).toBe('sent')
  })

  it('test_colonnes_overdue_et_partial_recalculees', () => {
    expect(invoice('2026-06-20', '0', { status: 'overdue' })).toBe('sent')
    expect(invoice('2026-06-20', '0', { status: 'partial' })).toBe('sent')
  })
})

describe('adaptateur factice des apercus (CA6.5)', () => {
  it('test_filtre_expired_retrouve_les_devis_expires', async () => {
    const api = createPreviewApi()
    const expired = await api.get<{ items: { id: string; status: string }[] }>('/quotes', { status: 'expired' })
    const ids = expired.items.map((q) => q.id)
    // q5 : colonne expired a validite depassee ; q6 : envoye a validite depassee.
    expect(ids).toEqual(expect.arrayContaining(['q5', 'q6']))
    expect(expired.items.every((q) => q.status === 'expired')).toBe(true)
    const sent = await api.get<{ items: { id: string }[] }>('/quotes', { status: 'sent' })
    expect(sent.items.map((q) => q.id)).not.toContain('q6')
    expect(await api.get('/quotes/q6')).toMatchObject({ status: 'expired' })
  })

  it('test_filtre_overdue_retrouve_les_factures_echues', () => {
    const docs = createDocumentsPreview(() => {})
    const overdue = docs.get('/invoices', { status: 'overdue' }) as { items: { id: string; status: string }[] }
    expect(overdue.items.map((x) => x.id)).toContain('i6')
    expect(overdue.items.every((x) => x.status === 'overdue')).toBe(true)
  })

  it('test_facture_factice_avec_document_source_les_autres_sans', () => {
    const docs = createDocumentsPreview(() => {})
    const fields = (id: string) => {
      const x = docs.get(`/invoices/${id}`, undefined) as Record<string, unknown>
      return [x.execution_document_id, x.execution_document_type, x.execution_document_number]
    }
    expect(fields('i5')).toEqual(['e3', 'work_report', 'AT-2026-0003'])
    expect(docs.get('/executions/e3', undefined)).toMatchObject({ exec_type: 'work_report', number: 'AT-2026-0003', invoice_id: 'i5' })
    expect(fields('i1')).toEqual([null, null, null])
    expect(fields('i8')).toEqual([null, null, null])
  })
})
