// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  DECIMAL_OPTIONS,
  bankAccountErrors,
  bankAccountForm,
  bankAccountPayload,
  billingProfileForm,
  billingProfilePayload,
  buildLegalMentions,
  cleanVatRates,
  effectiveVatRegime,
  formatIban,
  paymentTermsLabel,
  removeVatRate,
  toggleLegalAuto,
  upsertVatRate,
} from './billing'

describe('reglages de vente', () => {
  it('test_libelle_delai_de_paiement', () => {
    expect(paymentTermsLabel({ payment_terms: 30, payment_term_type: 'net' })).toBe('30 j net')
    expect(paymentTermsLabel({ payment_terms: 45, payment_term_type: 'end_of_month' })).toBe('45 j fin de mois')
    expect(paymentTermsLabel({ payment_terms: 30, payment_term_type: 'end_of_month_the', payment_term_day: 15 })).toBe('30 j fin de mois le 15')
    expect(paymentTermsLabel({})).toBe('')
  })

  it('test_compte_bancaire_charge_utile', () => {
    const f = { ...bankAccountForm(null), label: 'Principal', iban: 'FR7600000000000000000000000' }
    expect(bankAccountPayload(f)).toEqual({ label: 'Principal', bank_name: null, iban: 'FR7600000000000000000000000', bic: null, is_default: false })
    expect(Object.keys(bankAccountErrors(bankAccountForm(null)))).toEqual(['label', 'iban'])
    expect(formatIban('FR7630001007941234567890185')).toBe('FR76 3000 1007 9412 3456 7890 185')
  })

  it('test_mentions_legales_par_defaut', () => {
    const text = buildLegalMentions({ vatRegime: 'encaissements', latePenaltyRate: '', recoveryFee: '40.00', earlyDiscount: false, discountRate: '' })
    expect(text.split('\n')).toEqual([
      'TVA acquittée sur les encaissements.',
      "En cas de retard de paiement, une pénalité égale à 3 fois le taux d'intérêt légal en vigueur sera exigible à compter du jour suivant la date d'échéance (art. L.441-10 du Code de Commerce).",
      "Conformément à l'article D.441-5 du Code de Commerce, tout retard de paiement entraîne de plein droit une indemnité forfaitaire pour frais de recouvrement de 40.00 €.",
      "Pas d'escompte pour paiement anticipé.",
    ])
  })

  it('test_mentions_legales_franchise_penalite_et_escompte', () => {
    const regime = effectiveVatRegime('none', 'debits')
    expect(regime).toBe('franchise')
    const text = buildLegalMentions({ vatRegime: regime, latePenaltyRate: '10', recoveryFee: '0', earlyDiscount: true, discountRate: '1.5' })
    expect(text).toContain('TVA non applicable, art. 293 B du CGI.')
    expect(text).toContain('une pénalité de 10.00 % annuel')
    expect(text).not.toContain('recouvrement')
    expect(text).toContain('Escompte pour paiement anticipé : 1.50 %.')
    expect(effectiveVatRegime('normal', null)).toBe('encaissements')
  })

  it('test_profil_charge_utile_auto_et_manuel', () => {
    const f = { ...billingProfileForm(null), name: 'Standard', paymentTermType: 'end_of_month_the', paymentTermDay: '15' }
    const auto = billingProfilePayload(f, 'encaissements')
    expect(auto).toMatchObject({ payment_terms: 30, payment_term_day: 15, recovery_fee: 40, legal_mentions_auto: true, bank_account_id: null })
    expect(auto.legal_mentions).toContain('TVA acquittée sur les encaissements.')
    const manual = toggleLegalAuto(f, false, 'encaissements')
    expect(manual.legalMentions).toBe(auto.legal_mentions)
    expect(billingProfilePayload({ ...manual, legalMentions: 'Texte libre' }, 'encaissements').legal_mentions).toBe('Texte libre')
    expect(toggleLegalAuto(manual, true, 'debits').legalMentions).toBe('')
    expect(billingProfilePayload({ ...f, paymentTermType: 'net' }, 'debits').payment_term_day).toBeNull()
  })

  it('test_taux_de_tva', () => {
    const rates = [{ rate: '20', label: 'Normal' }, { rate: '10', label: 'Intermédiaire' }]
    expect(upsertVatRate(rates, null, { rate: '5.5', label: 'Réduit' })).toHaveLength(3)
    expect(upsertVatRate(rates, 1, { rate: '10', label: 'Inter' })[1].label).toBe('Inter')
    expect(removeVatRate(rates, 0)).toEqual([{ rate: '10', label: 'Intermédiaire' }])
    expect(removeVatRate([rates[0]], 0)).toHaveLength(1)
    expect(cleanVatRates([...rates, { rate: ' ', label: 'vide' }])).toHaveLength(2)
  })

  it('test_options_de_decimales', () => {
    expect(DECIMAL_OPTIONS[0]).toEqual({ value: '0', label: '1 (0 décimale)' })
    expect(DECIMAL_OPTIONS[2]).toEqual({ value: '2', label: '0,01 (2 décimales)' })
    expect(DECIMAL_OPTIONS[6].label).toBe('0,000001 (6 décimales)')
  })
})
