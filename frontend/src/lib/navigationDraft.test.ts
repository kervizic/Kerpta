// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Creer un client depuis un document, saisie mise de cote (docs/usine/navigation/spec.md, N9,
// section D, CA2.13 a CA2.17) : stockage en memoire, hote factice.

import { describe, expect, it, vi } from 'vitest'
import { buildInvoicePayload, emptyInvoiceForm, invoiceToForm, type InvoiceDetail, type InvoiceForm } from './invoices'
import {
  DRAFT_KEY,
  draftFor,
  draftGuardDirty,
  dropDraft,
  isDirty,
  markClientCreated,
  newHref,
  parseDraft,
  pendingDraft,
  restoreDraft,
  writeDraft,
  type DocumentDraft,
  type DraftKind,
  type DraftStorage,
  type EntryState,
} from './navigation'
import { navigationOf, type NavigationHost } from './navigationContext'
import { buildQuotePayload, emptyQuoteForm, quoteToForm, type QuoteDetail, type QuoteForm } from './quotes'

const Q1 = '11111111-1111-4111-8111-111111111111'
const F1 = '22222222-2222-4222-8222-222222222222'
const C1 = '33333333-3333-4333-8333-333333333333'
const C2 = '44444444-4444-4444-8444-444444444444'
const TOKEN = 'jeton-1'
const OWNER = { userId: 'u1', orgId: 'o1' }

function fakeHost(pathname: string, state: EntryState = {}) {
  return {
    pathname,
    search: '',
    state,
    push: vi.fn<NavigationHost['push']>(),
    replace: vi.fn<NavigationHost['replace']>(),
    back: vi.fn<NavigationHost['back']>(),
    hrefFor: (appHref: string) => appHref,
  }
}

function memoryStorage(): DraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const quoteDetail: QuoteDetail = {
  id: Q1,
  number: 'DV-2026-0001',
  client_name: 'Mairie',
  document_type: 'devis',
  is_avenant: false,
  avenant_number: null,
  status: 'draft',
  issue_date: '2026-12-01',
  subtotal_ht: 29.7,
  total_ttc: 31.33,
  created_at: '2026-12-01',
  client_id: C1,
  show_quantity: true,
  contract_id: null,
  bpu_source_id: null,
  billing_profile_id: null,
  expiry_date: '2026-12-31',
  total_vat: 1.63,
  discount_type: 'fixed',
  discount_value: 5,
  notes: 'note',
  footer: 'pied',
  lines: [
    { id: 'l1', product_id: null, reference: 'R1', description: 'Pose', quantity: 3, unit: 'h', unit_price: 9.9, vat_rate: 5.5, discount_percent: 0, total_ht: 29.7, total_vat: 1.63 },
  ],
}

const invoiceDetail = {
  id: F1, number: null, proforma_number: 'PF-2026-0001', client_name: 'Mairie', is_credit_note: false, is_situation: false,
  situation_number: null, status: 'draft', issue_date: '2026-12-01', due_date: '2026-12-31', subtotal_ht: '100.00', total_ttc: '120.00',
  amount_paid: '0.00', created_at: null, execution_document_id: null, execution_document_type: null, execution_document_number: null,
  client_id: C1, quote_id: null, contract_id: null, billing_profile_id: null, total_vat: '20.00', discount_type: 'percent',
  discount_value: '5.00', payment_terms: 30, payment_method: 'Virement', customer_reference: 'REF', purchase_order_number: null,
  notes: null, footer: 'Pied', bank_details: { iban: 'FR76', bic: 'BIC1' }, vat_exemption_reason: '', vat_exemption_text: '',
  lines: [{ id: 'l1', product_id: null, reference: null, description: 'Pose', quantity: '2.000', unit: 'h', unit_price: '50.00', vat_rate: '20.00', discount_percent: '0.00' }],
} satisfies InvoiceDetail

/** Formulaire modifie : une ligne de plus. */
function withExtraLine<T extends { lines: QuoteForm['lines'] }>(form: T): T {
  return { ...form, lines: [...form.lines, { ...form.lines[0], key: 'ajout', description: 'Ajout', quantity: '1' }] }
}

function draftOf<T>(kind: DraftKind, docId: string | null, href: string, baseline: T, form: T, extra: Partial<DocumentDraft<T>> = {}): DocumentDraft<T> {
  return { v: 1, token: TOKEN, kind, docId, href, ...OWNER, form, baseline, dirty: true, ...extra }
}

const quoteLoaded = quoteToForm(quoteDetail)
const quoteNew = emptyQuoteForm('2026-12-16')
const invoiceLoaded = invoiceToForm(invoiceDetail)
const invoiceNew = emptyInvoiceForm('2026-12-16')

const DOCUMENTS: { label: string; draft: DocumentDraft<QuoteForm> | DocumentDraft<InvoiceForm> }[] = [
  { label: 'devis existant', draft: draftOf('quote', Q1, `/app/devis/${Q1}`, quoteLoaded, withExtraLine(quoteLoaded)) },
  { label: 'nouveau devis', draft: draftOf('quote', null, '/app/devis/nouveau', quoteNew, withExtraLine(quoteNew)) },
  { label: 'facture existante', draft: draftOf('invoice', F1, `/app/factures/${F1}`, invoiceLoaded, withExtraLine(invoiceLoaded)) },
  { label: 'nouvelle facture', draft: draftOf('invoice', null, '/app/factures/nouveau', invoiceNew, withExtraLine(invoiceNew)) },
]

describe('saisie mise de cote - aller vers Nouveau client (CA2.13)', () => {
  it.each(DOCUMENTS)('test_nouveau_client_depuis_$label_ajoute_l_ecran_sans_question', ({ draft }) => {
    const host = fakeHost(draft.href, { kpFrom: '/app/devis' })
    const confirmLeave = vi.fn(async () => true)
    navigationOf(host, confirmLeave).go(newHref('clients'), { force: true, draft: TOKEN })
    expect(host.replace).toHaveBeenCalledWith(draft.href, { kpFrom: '/app/devis', kpDraft: TOKEN }, true)
    expect(host.push).toHaveBeenCalledWith('/app/clients/nouveau', { kpFrom: draft.href }, true)
    expect(host.replace.mock.invocationCallOrder[0]).toBeLessThan(host.push.mock.invocationCallOrder[0])
    expect(confirmLeave).not.toHaveBeenCalled()
  })

  it.each(DOCUMENTS)('test_saisie_de_$label_relue_identique', ({ draft }) => {
    const storage = memoryStorage()
    expect(writeDraft(storage, draft)).toBe(true)
    expect(parseDraft(storage.getItem(DRAFT_KEY))).toEqual(draft)
  })

  it('test_stockage_refuse_rend_faux', () => {
    const refusing: DraftStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => undefined,
    }
    expect(writeDraft(refusing, DOCUMENTS[0].draft)).toBe(false)
  })
})

describe('saisie mise de cote - Creer puis retour au document (CA2.14)', () => {
  it('test_devis_retrouve_avec_le_client_cree_seul_change', () => {
    const storage = memoryStorage()
    const saved = draftOf('quote', Q1, `/app/devis/${Q1}`, quoteLoaded, withExtraLine(quoteLoaded))
    writeDraft(storage, saved)
    markClientCreated(storage, C2)
    const restored = restoreDraft(draftFor<QuoteForm>(storage, OWNER, { token: TOKEN, kind: 'quote', docId: Q1 }), true)
    expect(restored).toEqual({ form: { ...saved.form, clientId: C2 }, baseline: saved.baseline })
    expect(isDirty(restored!.baseline, restored!.form, false, buildQuotePayload)).toBe(true)
  })

  it('test_nouvelle_facture_retrouvee_avec_le_client_cree', () => {
    const storage = memoryStorage()
    const saved = draftOf('invoice', null, '/app/factures/nouveau', invoiceNew, invoiceNew, { dirty: false })
    writeDraft(storage, saved)
    markClientCreated(storage, C2)
    const restored = restoreDraft(draftFor<InvoiceForm>(storage, OWNER, { token: TOKEN, kind: 'invoice', docId: null }), true)
    expect(restored).toEqual({ form: { ...invoiceNew, clientId: C2 }, baseline: invoiceNew })
    expect(isDirty(restored!.baseline, restored!.form, false, buildInvoicePayload)).toBe(true)
  })

  it('test_seconde_lecture_ne_rend_rien', () => {
    const storage = memoryStorage()
    writeDraft(storage, DOCUMENTS[0].draft)
    expect(draftFor(storage, OWNER, { token: TOKEN, kind: 'quote', docId: Q1 })).not.toBeNull()
    dropDraft(storage)
    expect(draftFor(storage, OWNER, { token: TOKEN, kind: 'quote', docId: Q1 })).toBeNull()
  })

  it('test_retour_vers_le_document_ne_demande_rien_pour_lui', () => {
    expect(draftGuardDirty({ formDirty: false, pendingDirty: true, move: 'back' })).toBe(false)
  })
})

describe('saisie mise de cote - Retour sans creer (CA2.15)', () => {
  it.each(DOCUMENTS)('test_$label_retrouve_identique_client_inchange', ({ draft }) => {
    const storage = memoryStorage()
    writeDraft(storage, draft)
    const restored = restoreDraft(draftFor<{ clientId: string }>(storage, OWNER, { token: TOKEN, kind: draft.kind, docId: draft.docId }), true)
    expect(restored).toEqual({ form: draft.form, baseline: draft.baseline })
  })

  it('test_client_vide_reste_vide', () => {
    const storage = memoryStorage()
    writeDraft(storage, DOCUMENTS[1].draft)
    const restored = restoreDraft(draftFor<QuoteForm>(storage, OWNER, { token: TOKEN, kind: 'quote', docId: null }), true)
    expect(restored?.form.clientId).toBe('')
  })

  it('test_formulaire_client_modifie_demande_avant_retour', () => {
    expect(draftGuardDirty({ formDirty: true, pendingDirty: true, move: 'back' })).toBe(true)
    expect(draftGuardDirty({ formDirty: true, pendingDirty: false, move: 'back' })).toBe(true)
  })

  it('test_rester_laisse_nouveau_client', async () => {
    const host = fakeHost('/app/clients/nouveau', { kpFrom: `/app/devis/${Q1}` })
    const confirmLeave = vi.fn(async () => false)
    await navigationOf(host, confirmLeave).back()
    expect(confirmLeave).toHaveBeenCalledWith('back')
    expect(host.back).not.toHaveBeenCalled()
    expect(host.replace).not.toHaveBeenCalled()
  })
})

describe('saisie mise de cote - quitter Nouveau client par un autre chemin (CA2.16)', () => {
  it('test_document_modifie_demande_meme_formulaire_client_vide', () => {
    expect(draftGuardDirty({ formDirty: false, pendingDirty: true, move: 'other' })).toBe(true)
  })

  it('test_rien_de_modifie_ne_demande_rien', () => {
    expect(draftGuardDirty({ formDirty: false, pendingDirty: false, move: 'other' })).toBe(false)
  })

  it('test_rechargement_garde_la_saisie_sans_avertir', () => {
    expect(draftGuardDirty({ formDirty: false, pendingDirty: true, move: 'reload' })).toBe(false)
  })
})

describe('saisie mise de cote - ignoree (CA2.17)', () => {
  it('test_autre_organisation_ignoree_et_effacee', () => {
    const storage = memoryStorage()
    writeDraft(storage, DOCUMENTS[0].draft)
    expect(draftFor(storage, { userId: 'u1', orgId: 'o2' }, { token: TOKEN, kind: 'quote', docId: Q1 })).toBeNull()
    expect(storage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('test_autre_utilisateur_ignore_et_efface', () => {
    const storage = memoryStorage()
    writeDraft(storage, DOCUMENTS[0].draft)
    expect(draftFor(storage, { userId: 'u2', orgId: 'o1' }, { token: TOKEN, kind: 'quote', docId: Q1 })).toBeNull()
    expect(storage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('test_sans_jeton_ou_autre_document_ignore_et_garde', () => {
    const storage = memoryStorage()
    writeDraft(storage, DOCUMENTS[1].draft)
    expect(draftFor(storage, OWNER, { kind: 'quote', docId: null })).toBeNull()
    expect(draftFor(storage, OWNER, { token: 'autre', kind: 'quote', docId: null })).toBeNull()
    expect(draftFor(storage, OWNER, { token: TOKEN, kind: 'invoice', docId: null })).toBeNull()
    expect(draftFor(storage, OWNER, { token: TOKEN, kind: 'quote', docId: Q1 })).toBeNull()
    expect(storage.getItem(DRAFT_KEY)).not.toBeNull()
  })

  it('test_document_devenu_non_modifiable_ignore', () => {
    expect(restoreDraft(DOCUMENTS[0].draft as DocumentDraft<QuoteForm>, false)).toBeNull()
    expect(restoreDraft(null, true)).toBeNull()
  })

  it('test_nouveau_client_sans_document_en_attente', () => {
    const storage = memoryStorage()
    expect(pendingDraft(storage, OWNER, '/app/clients')).toBeNull()
    markClientCreated(storage, C2)
    expect(storage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('test_saisie_en_attente_trouvee_par_l_adresse_d_origine', () => {
    const storage = memoryStorage()
    const draft = DOCUMENTS[2].draft
    writeDraft(storage, draft)
    expect(pendingDraft(storage, OWNER, draft.href)).toEqual(draft)
    expect(pendingDraft(storage, OWNER, '/app/clients')).toBeNull()
    expect(pendingDraft(storage, OWNER, undefined)).toBeNull()
    expect(pendingDraft(storage, { userId: 'u1', orgId: 'o2' }, draft.href)).toBeNull()
    expect(storage.getItem(DRAFT_KEY)).toBeNull()
  })

  it('test_saisie_illisible_ignoree', () => {
    expect(parseDraft('{pas du json')).toBeNull()
    expect(parseDraft(JSON.stringify({ ...DOCUMENTS[0].draft, v: 2 }))).toBeNull()
    expect(parseDraft(JSON.stringify({ ...DOCUMENTS[0].draft, form: undefined }))).toBeNull()
    expect(parseDraft('null')).toBeNull()
    expect(parseDraft(null)).toBeNull()
  })
})
