// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Profil par defaut d'un nouveau document a l'arrivee des profils
// (docs/usine/fluidite/spec.md, B1.6 et CA2.4) : profil applique en entier sur
// les champs non saisis, champs saisis gardes, client et lignes jamais changes,
// formulaire non modifie apres la seule application du profil.

import { describe, expect, it } from 'vitest'
import { seedDefaultProfile } from './billing'
import { emptyEditorLine } from './documentLines'
import { buildInvoicePayload, changeIssueDate, emptyInvoiceForm, seedInvoiceProfile } from './invoices'
import { isDirty } from './navigation'
import { applyQuoteProfile, buildQuotePayload, emptyQuoteForm } from './quotes'

const C1 = '00000000-0000-4000-8000-0000000000c1'
const TODAY = '2026-12-16'

const profiles = [
  { id: 'p1', name: 'Autre', is_default: false, footer: 'Pied P1', payment_terms: 10, payment_method: 'Chèque' },
  {
    id: 'p2',
    name: 'Défaut',
    is_default: true,
    footer: 'Pied P2',
    payment_terms: 45,
    payment_method: 'Virement',
    bank_account_iban: 'FR7630001007941234567890185',
    bank_account_bic: 'BDFEFRPP',
    bank_account_bank_name: 'Banque P2',
  },
]
const P2_BANK = { iban: 'FR7630001007941234567890185', bic: 'BDFEFRPP', bank_name: 'Banque P2' }
const typedLines = () => [{ ...emptyEditorLine(), description: 'Ligne saisie', quantity: '3' }]

describe('nouvelle facture - profil par defaut a l arrivee des profils (CA2.4)', () => {
  it('test_sans_saisie_profil_applique_en_entier', () => {
    const base = emptyInvoiceForm(TODAY)
    const seeded = seedInvoiceProfile(base, base, profiles)
    expect(seeded.form).toEqual({
      ...base,
      billingProfileId: 'p2',
      paymentTerms: 45,
      dueDate: '2027-01-30',
      paymentMethod: 'Virement',
      bankDetails: P2_BANK,
      footer: 'Pied P2',
    })
    expect(seeded.baseline).toEqual(seeded.form)
    expect(isDirty(seeded.baseline, seeded.form, false, buildInvoicePayload)).toBe(false)
  })

  it('test_echeance_depuis_la_date_d_emission_du_formulaire', () => {
    const base = emptyInvoiceForm(TODAY)
    const form = changeIssueDate(base, '2026-12-20')
    const seeded = seedInvoiceProfile(form, base, profiles)
    expect(seeded.form.issueDate).toBe('2026-12-20')
    expect(seeded.form.paymentTerms).toBe(45)
    expect(seeded.form.dueDate).toBe('2027-02-03')
  })

  it('test_delai_saisi_garde_autres_champs_du_profil_poses', () => {
    const base = emptyInvoiceForm(TODAY)
    const form = { ...base, paymentTerms: 60, dueDate: '2027-02-14' }
    const seeded = seedInvoiceProfile(form, base, profiles)
    expect(seeded.form).toEqual({
      ...form,
      billingProfileId: 'p2',
      paymentMethod: 'Virement',
      bankDetails: P2_BANK,
      footer: 'Pied P2',
    })
  })

  it('test_pied_de_page_saisi_garde_autres_champs_du_profil_poses', () => {
    const base = emptyInvoiceForm(TODAY)
    const form = { ...base, footer: 'Mon pied' }
    const seeded = seedInvoiceProfile(form, base, profiles)
    expect(seeded.form).toEqual({
      ...form,
      billingProfileId: 'p2',
      paymentTerms: 45,
      dueDate: '2027-01-30',
      paymentMethod: 'Virement',
      bankDetails: P2_BANK,
    })
  })

  it('test_client_et_lignes_jamais_changes', () => {
    const base = emptyInvoiceForm(TODAY)
    const form = { ...base, clientId: C1, lines: typedLines() }
    const seeded = seedInvoiceProfile(form, base, profiles)
    expect(seeded.form.clientId).toBe(C1)
    expect(seeded.form.lines).toEqual(form.lines)
    expect(seeded.baseline.clientId).toBe('')
    expect(seeded.baseline.lines).toEqual(base.lines)
    expect(isDirty(seeded.baseline, seeded.form, false, buildInvoicePayload)).toBe(true)
  })

  it('test_sans_profil_par_defaut_rien_ne_change', () => {
    const base = emptyInvoiceForm(TODAY)
    const form = { ...base, clientId: C1 }
    const none = profiles.map((p) => ({ ...p, is_default: false }))
    expect(seedInvoiceProfile(form, base, none)).toEqual({ form, baseline: base })
  })
})

describe('nouveau devis - profil par defaut a l arrivee des profils (CA2.4)', () => {
  it('test_sans_saisie_profil_et_pied_poses_formulaire_non_modifie', () => {
    const base = emptyQuoteForm(TODAY)
    const seeded = seedDefaultProfile(base, base, profiles, (f, id) => applyQuoteProfile(f, id, profiles))
    expect(seeded.form).toEqual({ ...base, billingProfileId: 'p2', footer: 'Pied P2' })
    expect(seeded.baseline).toEqual(seeded.form)
    expect(isDirty(seeded.baseline, seeded.form, false, buildQuotePayload)).toBe(false)
  })

  it('test_pied_saisi_client_et_lignes_gardes', () => {
    const base = emptyQuoteForm(TODAY)
    const form = { ...base, clientId: C1, footer: 'Mon pied', lines: typedLines() }
    const seeded = seedDefaultProfile(form, base, profiles, (f, id) => applyQuoteProfile(f, id, profiles))
    expect(seeded.form).toEqual({ ...form, billingProfileId: 'p2' })
    expect(seeded.baseline).toEqual({ ...base, billingProfileId: 'p2', footer: 'Pied P2' })
  })
})
