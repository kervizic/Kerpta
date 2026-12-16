// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ouverture d'un objet (docs/usine/fluidite/spec.md, CA2.1, CA2.2, CA2.4, CA2.5) :
// donnees de depart lues dans les listes en cache du meme objet et de la meme
// societe, formulaires de creation prets sans reponse, cle de preparation.

import { describe, expect, it } from 'vitest'
import { seedDefaultProfile } from './billing'
import { emptyCreateClientForm } from './clients'
import { emptyEditorLine } from './documentLines'
import { emptyInvoiceForm, seedInvoiceProfile, type Invoice } from './invoices'
import { clientStart, invoiceStart, quoteStart } from './objectStart'
import { detailKey, findListed, shouldPrefetch, type CacheEntry } from './queryCache'
import { applyQuoteProfile, emptyQuoteForm, type Quote, type QuoteForm } from './quotes'

const O1 = '00000000-0000-4000-8000-0000000000o1'
const O2 = '00000000-0000-4000-8000-0000000000o2'
const Q1 = '00000000-0000-4000-8000-0000000000q1'
const Q2 = '00000000-0000-4000-8000-0000000000q2'
const F1 = '00000000-0000-4000-8000-0000000000f1'
const C1 = '00000000-0000-4000-8000-0000000000c1'

const quote = (p: Partial<Quote> = {}): Quote => ({
  id: Q1,
  number: 'DV-2026-0012',
  client_name: 'Dupont SA',
  document_type: 'devis',
  is_avenant: false,
  avenant_number: null,
  status: 'sent',
  issue_date: '2026-12-01',
  subtotal_ht: 1000,
  // Montant Decimal tel que rendu par l'API (chaine JSON).
  total_ttc: '1200.00' as unknown as number,
  created_at: '2026-12-01T10:00:00Z',
  ...p,
})

const invoice = (p: Partial<Invoice> = {}): Invoice => ({
  id: F1,
  number: null,
  proforma_number: 'PF-2026-0004',
  client_name: 'Martin SARL',
  is_credit_note: false,
  is_situation: false,
  situation_number: null,
  status: 'draft',
  issue_date: '2026-12-02',
  due_date: null,
  subtotal_ht: '500.00',
  total_ttc: '600.00',
  amount_paid: '0.00',
  created_at: null,
  execution_document_id: null,
  execution_document_type: null,
  execution_document_number: null,
  ...p,
})

const listQuery = { page: 1, filters: {}, archived: false, assigned: false }

describe('donnees de depart - CA2.1', () => {
  it('test_devis_depuis_la_liste', () => {
    const entries: CacheEntry[] = [[['quotes', O1, 'list', listQuery], { items: [quote(), quote({ id: Q2, number: 'DV-2026-0013' })], total: 2 }]]
    const start = quoteStart(findListed<Quote>(entries, 'quotes', O1, Q1))
    expect(start).toEqual({ title: 'Devis DV-2026-0012', status: 'sent', clientName: 'Dupont SA', totalTtc: '1200.00' })
    expect(Object.keys(start).sort()).toEqual(['clientName', 'status', 'title', 'totalTtc'])
  })

  it('test_devis_depuis_le_tableau_de_bord', () => {
    const entries: CacheEntry[] = [[['quotes', O1, 'summary', 'pending', 'sent'], { items: [quote()], total: 1 }]]
    expect(quoteStart(findListed<Quote>(entries, 'quotes', O1, Q1))).toEqual({
      title: 'Devis DV-2026-0012',
      status: 'sent',
      clientName: 'Dupont SA',
      totalTtc: '1200.00',
    })
  })

  it('test_facture_brouillon_validee_et_avoir', () => {
    const entries = (inv: Invoice): CacheEntry[] => [[['invoices', O1, 'list', listQuery], { items: [inv], total: 1 }]]
    const draft = invoiceStart(findListed<Invoice>(entries(invoice()), 'invoices', O1, F1))
    expect(draft).toEqual({ title: 'Facture PF-2026-0004', status: 'draft', clientName: 'Martin SARL', totalTtc: '600.00' })
    const validated = invoice({ number: 'FA-2026-0003', status: 'validated' })
    expect(invoiceStart(findListed<Invoice>(entries(validated), 'invoices', O1, F1)).title).toBe('Facture FA-2026-0003')
    const credit = invoice({ number: 'AV-2026-0001', proforma_number: null, is_credit_note: true, status: 'validated' })
    expect(invoiceStart(findListed<Invoice>(entries(credit), 'invoices', O1, F1)).title).toBe('Avoir AV-2026-0001')
    const summary: CacheEntry[] = [[['invoices', O1, 'summary', 'receivable', 'sent'], { items: [validated], total: 1 }]]
    expect(invoiceStart(findListed<Invoice>(summary, 'invoices', O1, F1)).title).toBe('Facture FA-2026-0003')
  })

  it('test_client_par_la_liste_et_par_les_options', () => {
    const list: CacheEntry[] = [[['clients', O1, 'list', listQuery], { items: [{ id: C1, name: 'Dupont SA' }], total: 1 }]]
    expect(clientStart(findListed(list, 'clients', O1, C1))).toEqual({ title: 'Dupont SA', status: null, clientName: null, totalTtc: null })
    const options: CacheEntry[] = [[['clients', O1, 'options'], [{ id: C1, name: 'Dupont SA', billing_profile_id: null }]]]
    expect(clientStart(findListed(options, 'clients', O1, C1)).title).toBe('Dupont SA')
  })

  it('test_titres_provisoires_sans_objet', () => {
    expect(quoteStart(null).title).toBe('Devis')
    expect(invoiceStart(null).title).toBe('Facture')
    expect(clientStart(null).title).toBe('Client')
  })
})

describe('jamais le contenu d un autre objet - CA2.2', () => {
  const EMPTY_QUOTE = { title: 'Devis', status: null, clientName: null, totalTtc: null }

  it('test_depart_vide_sans_reprendre_le_dernier_objet_ouvert', () => {
    const detail = { ...quote(), client_id: C1, lines: [{ id: 'l1', description: 'Pose de carrelage' }], notes: 'Note de Q1' }
    const entries: CacheEntry[] = [
      [['quotes', O1, 'detail', Q1], detail],
      [['quotes', O1, 'list', listQuery], { items: [quote({ id: 'autre', number: 'DV-2026-0099' })], total: 1 }],
    ]
    const start = quoteStart(findListed<Quote>(entries, 'quotes', O1, Q2))
    expect(start).toEqual(EMPTY_QUOTE)
    const text = JSON.stringify(start)
    for (const value of ['DV-2026-0012', 'Dupont SA', '1200.00', 'sent', 'Pose de carrelage', 'Note de Q1', 'DV-2026-0099']) {
      expect(text).not.toContain(value)
    }
  })

  it('test_detail_seul_ne_sert_pas_de_depart', () => {
    const entries: CacheEntry[] = [[['quotes', O1, 'detail', Q1], { ...quote(), lines: [] }]]
    expect(findListed<Quote>(entries, 'quotes', O1, Q1)).toBeNull()
  })

  it('test_objet_d_une_autre_societe', () => {
    const entries: CacheEntry[] = [[['quotes', O2, 'list', listQuery], { items: [quote()], total: 1 }]]
    expect(quoteStart(findListed<Quote>(entries, 'quotes', O1, Q1))).toEqual(EMPTY_QUOTE)
  })

  it('test_sans_societe_active', () => {
    const entries: CacheEntry[] = [[['quotes', null, 'list', listQuery], { items: [quote()], total: 1 }]]
    expect(quoteStart(findListed<Quote>(entries, 'quotes', null, Q1))).toEqual(EMPTY_QUOTE)
  })

  it('test_autre_domaine_ignore', () => {
    const entries: CacheEntry[] = [[['invoices', O1, 'list', listQuery], { items: [{ ...invoice(), id: Q1 }], total: 1 }]]
    expect(findListed<Quote>(entries, 'quotes', O1, Q1)).toBeNull()
  })
})

describe('nouveau document immediat - CA2.4', () => {
  it('test_formulaires_de_creation_prets_sans_reponse', () => {
    const quoteForm = emptyQuoteForm('2026-12-16')
    expect(quoteForm.lines).toHaveLength(1)
    expect(quoteForm.issueDate).toBe('2026-12-16')
    const invoiceForm = emptyInvoiceForm('2026-12-16')
    expect(invoiceForm.lines).toHaveLength(1)
    expect(invoiceForm.issueDate).toBe('2026-12-16')
    expect(emptyCreateClientForm().name).toBe('')
  })

  const profiles = [
    { id: 'p1', is_default: false, footer: 'Pied P1' },
    { id: 'p2', is_default: true, footer: 'Pied P2' },
  ]
  // Formulaire saisi avant l'arrivee des profils, rapporte au formulaire vide de depart.
  const seedQuote = (form: QuoteForm, list: readonly { id: string; is_default: boolean; footer: string | null }[]) =>
    seedDefaultProfile(form, emptyQuoteForm('2026-12-16'), list, (f, id) => applyQuoteProfile(f, id, list)).form
  const typed = (): QuoteForm => ({
    ...emptyQuoteForm('2026-12-16'),
    clientId: C1,
    lines: [{ ...emptyEditorLine(), description: 'Ligne saisie', quantity: '3' }],
  })

  it('test_profil_par_defaut_ne_change_que_le_profil_et_le_pied_vide', () => {
    const form = typed()
    const seeded = seedQuote(form, profiles)
    expect(seeded).toEqual({ ...form, billingProfileId: 'p2', footer: 'Pied P2' })
    expect(seeded.lines).toEqual(form.lines)
    expect(seeded.clientId).toBe(C1)
  })

  it('test_pied_de_page_saisi_garde', () => {
    const form = { ...typed(), footer: 'Mon pied' }
    expect(seedQuote(form, profiles)).toEqual({ ...form, billingProfileId: 'p2' })
  })

  it('test_facture_profil_par_defaut', () => {
    const form = { ...emptyInvoiceForm('2026-12-16'), clientId: C1, paymentTerms: 45 }
    expect(seedInvoiceProfile(form, emptyInvoiceForm('2026-12-16'), profiles).form).toEqual({ ...form, billingProfileId: 'p2', footer: 'Pied P2' })
  })

  it('test_sans_profil_par_defaut_formulaire_identique', () => {
    const form = typed()
    expect(seedQuote(form, [{ id: 'p1', is_default: false, footer: 'Pied P1' }])).toEqual(form)
    expect(seedQuote(form, [])).toEqual(form)
  })
})

describe('preparation - CA2.5', () => {
  it('test_cle_preparee_identique_a_celle_de_l_ecran', () => {
    expect(detailKey('quotes', O1, Q1)).toEqual(['quotes', O1, 'detail', Q1])
    expect(detailKey('invoices', O1, F1)).toEqual(['invoices', O1, 'detail', F1])
    expect(detailKey('clients', O1, C1)).toEqual(['clients', O1, 'detail', C1])
  })

  it('test_aucune_preparation_hors_connexion', () => {
    expect(shouldPrefetch({ offline: true, updatedAt: undefined, now: 100_000 })).toBe(false)
    expect(shouldPrefetch({ offline: true, updatedAt: 0, now: 100_000 })).toBe(false)
  })

  it('test_donnee_fraiche_de_moins_de_30_secondes', () => {
    expect(shouldPrefetch({ offline: false, updatedAt: 70_001, now: 100_000 })).toBe(false)
    expect(shouldPrefetch({ offline: false, updatedAt: 70_000, now: 100_000 })).toBe(true)
    expect(shouldPrefetch({ offline: false, updatedAt: undefined, now: 100_000 })).toBe(true)
  })
})
