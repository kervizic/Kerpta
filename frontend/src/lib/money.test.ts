// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Valeurs attendues calculees avec les fonctions d'origine de QuotesPage.tsx
// et InvoicesPage.tsx (copiees telles quelles), pour verrouiller un
// comportement strictement identique.

import { describe, expect, it } from 'vitest'
import {
  VAT_RATES,
  calcLineHT,
  calcLineTTC,
  calcLineVAT,
  calcTotals,
  formatAmount,
  formatEuro,
  formatRate,
  unitPriceFromTTC,
  type MoneyLine,
  type VatFormula,
} from './money'

function line(quantity: string, unit_price: string, vat_rate: string, discount_percent = '0'): MoneyLine {
  return { quantity, unit_price, vat_rate, discount_percent }
}

const FORMULAS: VatFormula[] = ['quote', 'invoice']

describe('money - taux de TVA', () => {
  it('test_taux_tva_francais_proposes', () => {
    expect([...VAT_RATES]).toEqual([20, 10, 5.5, 2.1, 0])
  })

  for (const formula of FORMULAS) {
    it(`test_tva_a_chaque_taux_sur_100_euros_ht (${formula})`, () => {
      expect(calcLineVAT(line('1', '100', '20'), formula)).toBe(20)
      expect(calcLineVAT(line('1', '100', '10'), formula)).toBe(10)
      expect(calcLineVAT(line('1', '100', '5.5'), formula)).toBe(5.5)
      expect(calcLineVAT(line('1', '100', '2.1'), formula)).toBe(2.1)
      expect(calcLineVAT(line('1', '100', '0'), formula)).toBe(0)
    })

    it(`test_tva_zero_pourcent_ttc_egal_ht (${formula})`, () => {
      const l = line('1', '100', '0')
      expect(calcLineTTC(l, formula)).toBe(100)
    })

    it(`test_taux_reduit_2_1_arrondi_au_centime (${formula})`, () => {
      // 25,00 x 2,1 % = 0,525 -> 0,53
      expect(calcLineVAT(line('2', '12.5', '2.1'), formula)).toBe(0.53)
    })
  }
})

describe('money - lignes', () => {
  it('test_total_ht_avec_remise_ligne', () => {
    // 3 x 19,99 x 0,90 = 53,973 -> 53,97
    expect(calcLineHT(line('3', '19.99', '20', '10'))).toBe(53.97)
    // 1,5 x 33,33 x 0,95 = 47,49525 -> 47,50
    expect(calcLineHT(line('1.5', '33.33', '10', '5'))).toBe(47.5)
  })

  it('test_remise_ligne_100_pourcent_donne_zero', () => {
    const l = line('1', '100', '20', '100')
    expect(calcLineHT(l)).toBe(0)
    expect(calcLineVAT(l, 'quote')).toBe(0)
  })

  it('test_ttc_ligne_somme_non_rearrondie_comme_a_l_origine', () => {
    const l = line('3', '19.99', '20', '10')
    expect(calcLineTTC(l, 'quote')).toBe(53.97 + 10.79)
    expect(calcLineTTC(l, 'invoice')).toBe(53.97 + 10.79)
  })

  it('test_montants_nuls', () => {
    const l = line('0', '100', '20')
    expect(calcLineHT(l)).toBe(0)
    expect(calcLineVAT(l, 'quote')).toBe(0)
    expect(calcLineTTC(l, 'invoice')).toBe(0)
  })

  it('test_ligne_vide_vaut_zero', () => {
    const l = line('', '', '', '')
    expect(calcLineHT(l)).toBe(0)
    expect(calcLineVAT(l, 'quote')).toBe(0)
    expect(calcLineVAT(l, 'invoice')).toBe(0)
  })

  it('test_saisie_non_numerique_vaut_zero', () => {
    expect(calcLineHT(line('abc', '10', '20'))).toBe(0)
  })

  it('test_arrondi_demi_centime_sur_le_ht', () => {
    // 0,005 -> 0,01 (Math.round sur x100)
    expect(calcLineHT(line('1', '0.005', '20'))).toBe(0.01)
    expect(calcLineVAT(line('1', '0.005', '20'), 'quote')).toBe(0)
  })
})

describe('money - ecart devis / factures (conserve, a arbitrer)', () => {
  it('test_ecart_tva_89_ht_a_5_5_pourcent', () => {
    // valeur exacte 4,895 : le devis donne 4,90, la facture 4,89
    const l = line('1', '89', '5.5')
    expect(calcLineVAT(l, 'quote')).toBe(4.9)
    expect(calcLineVAT(l, 'invoice')).toBe(4.89)
  })

  it('test_ecart_tva_0_35_ht_a_10_pourcent', () => {
    // valeur exacte 0,035 : le devis donne 0,03, la facture 0,04
    const l = line('1', '0.35', '10')
    expect(calcLineVAT(l, 'quote')).toBe(0.03)
    expect(calcLineVAT(l, 'invoice')).toBe(0.04)
  })
})

describe('money - totaux du document', () => {
  const lines = [line('1', '100', '20'), line('1', '50', '5.5')]

  for (const formula of FORMULAS) {
    it(`test_totaux_sans_remise (${formula})`, () => {
      const t = calcTotals(lines, 'none', '', formula)
      expect(t.subtotalHT).toBe(150)
      expect(t.totalVAT).toBe(22.75)
      expect(t.totalTTC).toBe(172.75)
    })

    it(`test_remise_globale_pourcentage_reduit_ht_et_tva (${formula})`, () => {
      const t = calcTotals(lines, 'percent', '10', formula)
      expect(t.subtotalHT).toBe(135)
      expect(t.totalVAT).toBe(20.48)
      expect(t.totalTTC).toBe(155.48)
    })
  }

  it('test_remise_globale_fixe_ne_reduit_que_le_ht', () => {
    const t = calcTotals(lines, 'fixed', '50', 'quote')
    expect(t.subtotalHT).toBe(100)
    expect(t.totalVAT).toBe(22.75)
    expect(t.totalTTC).toBe(122.75)
  })

  it('test_remise_globale_vide_ignoree', () => {
    const t = calcTotals(lines, 'percent', '', 'invoice')
    expect(t.subtotalHT).toBe(150)
  })

  it('test_totaux_plusieurs_taux_et_remises', () => {
    const many = [line('3', '19.99', '20', '10'), line('1.5', '33.33', '10', '5'), line('1', '89', '5.5')]
    for (const formula of FORMULAS) {
      const t = calcTotals(many, 'percent', '12.5', formula)
      expect(t.subtotalHT).toBe(166.66)
      expect(t.totalVAT).toBe(17.88)
      expect(t.totalTTC).toBe(184.54)
    }
  })

  it('test_ventilation_tva_par_taux', () => {
    const t = calcTotals([...lines, line('2', '10', '20')], 'none', '', 'invoice')
    expect(Object.keys(t.vatByRate).sort()).toEqual(['20', '5.5'])
    expect(t.vatByRate['20']).toEqual({ base: 120, vat: 24 })
    expect(t.vatByRate['5.5']).toEqual({ base: 50, vat: 2.75 })
  })

  it('test_montant_de_remise_globale_affiche', () => {
    const l = [line('2', '50', '20'), line('1', '25', '5.5')]
    expect(calcTotals(l, 'percent', '10', 'quote').discountAmount).toBeCloseTo(12.5, 10)
    expect(calcTotals(l, 'fixed', '15', 'quote').discountAmount).toBe(15)
    expect(calcTotals(l, 'none', '15', 'quote').discountAmount).toBe(0)
  })

  it('test_montant_de_remise_sans_effet_sur_les_totaux', () => {
    const l = [line('3', '19.99', '20', '10')]
    const t = calcTotals(l, 'percent', '12.5', 'quote')
    expect(t.subtotalHT).toBe(Math.round((calcTotals(l, 'none', '', 'quote').subtotalHT - t.discountAmount) * 100) / 100)
  })

  it('test_document_sans_ligne', () => {
    const t = calcTotals([], 'none', '', 'quote')
    expect(t).toEqual({ subtotalHT: 0, totalVAT: 0, totalTTC: 0, discountAmount: 0, vatByRate: {} })
  })
})

describe('money - saisie TTC', () => {
  it('test_prix_unitaire_depuis_ttc', () => {
    expect(unitPriceFromTTC(120, line('1', '0', '20'))).toBe('100')
    expect(unitPriceFromTTC(105.5, line('1', '0', '5.5'))).toBe('100')
    expect(unitPriceFromTTC(216, line('2', '0', '20', '10'))).toBe('100')
  })

  it('test_quantite_vide_ou_nulle_traitee_comme_1', () => {
    expect(unitPriceFromTTC(120, line('', '0', '20'))).toBe('100')
    expect(unitPriceFromTTC(100, line('0', '0', '0'))).toBe('100')
  })

  it('test_ttc_nul_donne_prix_nul', () => {
    expect(unitPriceFromTTC(0, line('1', '0', '20'))).toBe('0')
  })

  it('test_remise_100_pourcent_comportement_d_origine', () => {
    // Division par zero heritee des pages d'origine : a corriger avec Emmanuel.
    expect(unitPriceFromTTC(10, line('1', '0', '20', '100'))).toBe('Infinity')
  })

  it('test_aller_retour_ht_ttc', () => {
    for (const l of [line('3', '19.99', '20', '10'), line('7', '13.37', '5.5')]) {
      const ttc = Math.round(calcLineTTC(l, 'quote') * 100) / 100
      expect(unitPriceFromTTC(ttc, l)).toBe(l.unit_price)
    }
  })
})

describe('money - formatage fr-FR', () => {
  it('test_format_euro', () => {
    expect(formatEuro(1234.5).replace(/\s/g, ' ')).toBe('1 234,50 €')
    expect(formatEuro(0).replace(/\s/g, ' ')).toBe('0,00 €')
  })

  it('test_format_montant_et_taux', () => {
    expect(formatAmount(1234.5).replace(/\s/g, ' ')).toBe('1 234,50')
    expect(formatRate(5.5)).toBe('5,5 %')
    expect(formatRate(20)).toBe('20 %')
  })
})
