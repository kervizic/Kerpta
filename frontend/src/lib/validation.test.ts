// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import casesJson from './globalDiscount.cases.json?raw'
import progressCasesJson from './progressDiscount.cases.json?raw'
import { emptyProgressLine } from './executions'
import { calcTotals, type GlobalDiscountType, type MoneyLine } from './money'
import {
  capitalError,
  discountPercentError,
  documentErrors,
  dueDateError,
  emailError,
  expiryDateError,
  globalDiscountError,
  hasDocumentErrors,
  nonNegativeRateError,
  progressLineErrors,
  progressPercentError,
  vatRateError,
  websiteError,
} from './validation'

const DISCOUNT = 'La remise doit être comprise entre 0 et 100 %'
const NEGATIVE = 'La remise globale ne peut pas être négative.'
const NOT_A_NUMBER = 'La remise globale doit être un nombre.'
const VAT = 'Le taux doit être un nombre entre 0 et 20'
const VAT_DUP = 'Ce taux existe déjà'
const EXPIRY = 'La date d’expiration ne peut pas précéder la date d’émission'
const DUE = 'La date d’échéance ne peut pas précéder la date d’émission'
const OVER_100 = 'Ne peut pas dépasser 100 %'
const UNDER_PREVIOUS_30 = 'Ne peut pas être inférieur au % précédent (30 %)'

describe('emailError (Z6, Z8, onboarding)', () => {
  it('test_email_vide_accepte', () => {
    expect(emailError('')).toBeNull()
  })

  it('test_email_complet_accepte', () => {
    expect(emailError('a@b.fr')).toBeNull()
    expect(emailError('contact@exemple.fr')).toBeNull()
  })

  it('test_email_sans_arobase_ou_sans_domaine_refuse', () => {
    expect(emailError('abc')).toBe('Email invalide')
    expect(emailError('a@b')).toBe('Email invalide')
    expect(emailError('a b@c.fr')).toBe('Email invalide')
  })
})

describe('websiteError (Z7)', () => {
  it('test_site_vide_accepte', () => {
    expect(websiteError('')).toBeNull()
  })

  it('test_site_http_ou_https_avec_domaine_accepte', () => {
    expect(websiteError('https://monsite.fr')).toBeNull()
    expect(websiteError('http://monsite.fr/page')).toBeNull()
    expect(websiteError('https://www.monsite.fr?ref=1')).toBeNull()
  })

  it('test_site_sans_protocole_ou_sans_domaine_refuse', () => {
    const msg = 'Adresse web invalide (https://...)'
    expect(websiteError('monsite')).toBe(msg)
    expect(websiteError('www.monsite.fr')).toBe(msg)
    expect(websiteError('https://monsite')).toBe(msg)
    expect(websiteError('ftp://monsite.fr')).toBe(msg)
  })
})

describe('discountPercentError (Z1)', () => {
  it('test_remise_vide_acceptee', () => {
    expect(discountPercentError('')).toBeNull()
    expect(discountPercentError(null)).toBeNull()
    expect(discountPercentError(undefined)).toBeNull()
  })

  it('test_remise_bornes_0_et_100_acceptees', () => {
    expect(discountPercentError('0')).toBeNull()
    expect(discountPercentError(0)).toBeNull()
    expect(discountPercentError('100')).toBeNull()
    expect(discountPercentError('12,5')).toBeNull()
    expect(discountPercentError('12.50')).toBeNull()
  })

  it('test_remise_hors_bornes_refusee', () => {
    expect(discountPercentError('-1')).toBe(DISCOUNT)
    expect(discountPercentError('100,01')).toBe(DISCOUNT)
    expect(discountPercentError('150')).toBe(DISCOUNT)
    expect(discountPercentError(150)).toBe(DISCOUNT)
  })

  it('test_remise_non_numerique_refusee', () => {
    expect(discountPercentError('abc')).toBe(DISCOUNT)
    expect(discountPercentError('1,2,3')).toBe(DISCOUNT)
    expect(discountPercentError(Number.NaN)).toBe(DISCOUNT)
  })
})

// Regle 2 de docs/usine/remise-globale/spec.md : memes messages et meme ordre que le serveur
// (negative, decimales, pourcentage, montant). Conversion vers la signature de la regle, qui
// recoit le HT des lignes avant remise (signe) : la borne du montant en depend.
const discountRule = globalDiscountError as (
  type: GlobalDiscountType,
  value: string,
  linesHT: number,
) => string | null

interface SharedCase {
  id: string
  lines: MoneyLine[]
  discount_type: GlobalDiscountType
  discount_value: string
  error?: string
}

const REFUSED_CASES = (JSON.parse(casesJson) as { cases: SharedCase[] }).cases.filter((c) => c.error !== undefined)

describe('globalDiscountError (Z2)', () => {
  it.each(REFUSED_CASES)('test_cas_partage_refuse_$id', (c) => {
    const linesHT = calcTotals(c.lines, 'none', '').subtotalHT
    expect(discountRule(c.discount_type, c.discount_value, linesHT)).toBe(c.error)
  })

  it('test_saisie_illisible_refusee', () => {
    for (const type of ['percent', 'fixed'] as const) {
      expect(discountRule(type, 'abc', 1000)).toBe(NOT_A_NUMBER)
      expect(discountRule(type, '1,2,3', 1000)).toBe(NOT_A_NUMBER)
    }
  })

  it('test_pourcentage_100_accepte', () => {
    expect(discountRule('percent', '100', 150)).toBeNull()
  })

  it('test_montant_egal_au_ht_des_lignes_accepte_facture_et_avoir', () => {
    expect(discountRule('fixed', '150.00', 150)).toBeNull()
    expect(discountRule('fixed', '150.00', -150)).toBeNull()
  })

  it('test_virgule_et_zeros_non_significatifs_acceptes', () => {
    for (const type of ['percent', 'fixed'] as const) {
      expect(discountRule(type, '10,50', 1000)).toBeNull()
      expect(discountRule(type, '10.500', 1000)).toBeNull()
    }
  })

  it('test_vide_accepte', () => {
    expect(discountRule('percent', '', 0)).toBeNull()
    expect(discountRule('fixed', '', 0)).toBeNull()
  })

  it('test_sans_remise_aucun_controle', () => {
    expect(discountRule('none', '-5', 0)).toBeNull()
    expect(discountRule('none', 'abc', 0)).toBeNull()
  })
})

describe('vatRateError (Z3)', () => {
  it('test_taux_legaux_acceptes', () => {
    for (const rate of ['0', '2,1', '2.1', '5,5', '10', '20']) expect(vatRateError(rate, [])).toBeNull()
  })

  it('test_taux_hors_bornes_refuse', () => {
    expect(vatRateError('20,01', [])).toBe(VAT)
    expect(vatRateError('25', [])).toBe(VAT)
    expect(vatRateError('-1', [])).toBe(VAT)
  })

  it('test_taux_vide_ou_non_numerique_refuse', () => {
    expect(vatRateError('', [])).toBe(VAT)
    expect(vatRateError('abc', [])).toBe(VAT)
  })

  it('test_taux_plus_de_deux_decimales_refuse', () => {
    expect(vatRateError('5,555', [])).toBe(VAT)
    expect(vatRateError('5,55', [])).toBeNull()
  })

  it('test_taux_deja_present_refuse_virgule_ou_point', () => {
    expect(vatRateError('2,1', ['20', '2.10'])).toBe(VAT_DUP)
    expect(vatRateError('20', ['20.00'])).toBe(VAT_DUP)
    expect(vatRateError('10', ['20', '5.5'])).toBeNull()
  })
})

describe('nonNegativeRateError (Z9)', () => {
  it('test_taux_vide_ou_positif_ou_nul_accepte', () => {
    expect(nonNegativeRateError('')).toBeNull()
    expect(nonNegativeRateError('0')).toBeNull()
    expect(nonNegativeRateError('10,5')).toBeNull()
  })

  it('test_taux_negatif_ou_non_numerique_refuse', () => {
    expect(nonNegativeRateError('-1')).toBe('Le taux ne peut pas être négatif')
    expect(nonNegativeRateError('abc')).toBe('Le taux ne peut pas être négatif')
  })
})

describe('capitalError (Z10)', () => {
  it('test_capital_vide_ou_positif_ou_nul_accepte', () => {
    expect(capitalError('')).toBeNull()
    expect(capitalError('0')).toBeNull()
    expect(capitalError('1000')).toBeNull()
  })

  it('test_capital_negatif_refuse', () => {
    expect(capitalError('-1')).toBe('Le capital ne peut pas être négatif')
  })
})

describe('expiryDateError (Z4)', () => {
  it('test_date_vide_acceptee', () => {
    expect(expiryDateError('2026-12-11', '')).toBeNull()
    expect(expiryDateError('', '2026-12-10')).toBeNull()
  })

  it('test_meme_date_ou_posterieure_acceptee', () => {
    expect(expiryDateError('2026-12-11', '2026-12-11')).toBeNull()
    expect(expiryDateError('2026-12-11', '2027-01-10')).toBeNull()
  })

  it('test_veille_refusee', () => {
    expect(expiryDateError('2026-12-11', '2026-12-10')).toBe(EXPIRY)
  })
})

describe('dueDateError (Z5)', () => {
  it('test_meme_date_acceptee_et_veille_refusee', () => {
    expect(dueDateError('2026-12-11', '2026-12-11')).toBeNull()
    expect(dueDateError('2026-12-11', '')).toBeNull()
    expect(dueDateError('2026-12-11', '2026-12-10')).toBe(DUE)
  })
})

describe('documentErrors', () => {
  const lines = [
    { key: 'a', discount_percent: 0 },
    { key: 'b', discount_percent: '150' },
    { key: 'c', discount_percent: null },
  ]

  it('test_une_ligne_fautive_parmi_trois_donne_une_seule_cle', () => {
    const errors = documentErrors({ lines })
    expect(errors).toEqual({ lines: { b: DISCOUNT }, discount: null, date: null })
    expect(hasDocumentErrors(errors)).toBe(true)
  })

  it('test_remise_globale_fixe_negative', () => {
    const errors = documentErrors({ lines: [], discountType: 'fixed', discountValue: '-1' })
    expect(errors.discount).toBe(NEGATIVE)
    expect(hasDocumentErrors(errors)).toBe(true)
  })

  it('test_dates_expiration_et_echeance', () => {
    expect(documentErrors({ lines: [], issueDate: '2026-12-11', expiryDate: '2026-12-10' }).date).toBe(EXPIRY)
    expect(documentErrors({ lines: [], issueDate: '2026-12-11', dueDate: '2026-12-10' }).date).toBe(DUE)
  })

  it('test_document_correct_ou_en_lecture_seule_sans_erreur', () => {
    const errors = documentErrors({
      lines: [{ key: 'a', discount_percent: '100' }],
      discountType: 'percent',
      discountValue: '10',
      issueDate: '2026-12-11',
      expiryDate: '2026-12-11',
    })
    expect(errors).toEqual({ lines: {}, discount: null, date: null })
    expect(hasDocumentErrors(errors)).toBe(false)
    expect(hasDocumentErrors(null)).toBe(false)
  })
})

// CA6.2 de docs/usine/cumul-situations/spec.md
describe('progressPercentError', () => {
  it('test_au_dessus_de_100_refuse', () => {
    expect(progressPercentError('100.01', '0')).toBe(OVER_100)
  })

  it('test_100_accepte', () => {
    expect(progressPercentError('100', '0')).toBeNull()
    expect(progressPercentError('100.00', '100.00')).toBeNull()
  })

  it('test_sous_le_pourcentage_precedent_refuse', () => {
    expect(progressPercentError('29.99', '30.00')).toBe(UNDER_PREVIOUS_30)
  })

  it('test_egal_au_pourcentage_precedent_accepte', () => {
    expect(progressPercentError('30', '30.00')).toBeNull()
    expect(progressPercentError('66.67', '66.67')).toBeNull()
  })

  it('test_vide_lu_comme_zero', () => {
    expect(progressPercentError('', '0')).toBeNull()
    expect(progressPercentError('', '30.00')).toBe(UNDER_PREVIOUS_30)
  })

  it('test_precedent_decimal_au_format_fr', () => {
    expect(progressPercentError('33', '33.33')).toBe('Ne peut pas être inférieur au % précédent (33,33 %)')
  })
})

describe('progressLineErrors', () => {
  it('test_seules_les_lignes_fautives_par_cle', () => {
    const errors = progressLineErrors([
      { key: 'a', current_pct: '65', previous_pct: '30.00' },
      { key: 'b', current_pct: '120', previous_pct: '0' },
      { key: 'c', current_pct: '20', previous_pct: '30.00' },
      { key: 'd', current_pct: '100', previous_pct: '100.00' },
    ])
    expect(errors).toEqual({ b: OVER_100, c: UNDER_PREVIOUS_30 })
  })

  it('test_situation_correcte_sans_erreur', () => {
    expect(progressLineErrors([])).toEqual({})
    expect(progressLineErrors([{ key: 'a', current_pct: '50', previous_pct: '50.00' }])).toEqual({})
  })
})

// Remise en montant sur les situations (docs/usine/remise-situations/spec.md, regle 5, CA4.3) :
// refus de la ligne Remise sous son champ, lignes et messages lus dans progressDiscount.cases.json.
interface ProgressScreenLine {
  quote: string
  is_discount: boolean
  vat_rate: string
  total_contract: string
  previous_pct: string
  current_pct: string
  previously_invoiced: string
}
const PROGRESS = JSON.parse(progressCasesJson) as {
  refusals: { id: string; screen: { lines: ProgressScreenLine[]; errors: Record<string, string> } }[]
  screen_c13: { lines: ProgressScreenLine[] }
}

function screenLines(lines: readonly ProgressScreenLine[]) {
  return lines.map((l, i) => ({
    ...emptyProgressLine(),
    key: `k${i}`,
    total_contract: l.total_contract,
    current_pct: l.current_pct,
    previous_pct: l.previous_pct,
    previously_invoiced: l.previously_invoiced,
    vat_rate: l.vat_rate,
    source_line_id: l.is_discount ? `remise-${l.quote}-${l.vat_rate}` : `ligne-${i}`,
    source_quote_id: l.quote,
    is_discount: l.is_discount,
    pct_edited: true,
  }))
}

describe('progressLineErrors - ligne Remise (remise-situations, CA4.3)', () => {
  for (const c of PROGRESS.refusals) {
    it(`test_${c.id}_message_sous_le_champ_de_la_remise`, () => {
      const expected = Object.fromEntries(Object.entries(c.screen.errors).map(([rank, message]) => [`k${rank}`, message]))
      expect(progressLineErrors(screenLines(c.screen.lines))).toEqual(expected)
    })
  }

  it('test_c13_remise_d_un_devis_sans_ligne_laissee_a_son_precedent_sans_message', () => {
    expect(progressLineErrors(screenLines(PROGRESS.screen_c13.lines))).toEqual({})
  })
})
