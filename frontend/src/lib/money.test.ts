// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Formule unique alignee sur le backend (Decimal, ROUND_HALF_UP) : les valeurs
// attendues des lignes sont celles de services/quotes.py et invoices.py,
// recalculees avec le module decimal de Python.

import { describe, expect, it } from 'vitest'
import casesJson from './globalDiscount.cases.json?raw'
import progressCasesJson from './progressDiscount.cases.json?raw'
import { emptyProgressLine, type ProgressFormLine } from './executions'
import {
  VAT_RATES,
  calcLineHT,
  calcLineTTC,
  calcLineVAT,
  calcProgressLine,
  calcProgressTotals,
  calcTotals,
  formatAmount,
  formatEuro,
  formatRate,
  progressDiscountDefault,
  toAmount,
  toCents,
  unitPriceFromTTC,
  type GlobalDiscountType,
  type MoneyLine,
} from './money'

function line(quantity: string, unit_price: string, vat_rate: string, discount_percent = '0'): MoneyLine {
  return { quantity, unit_price, vat_rate, discount_percent }
}

describe('money - taux de TVA', () => {
  it('test_taux_tva_francais_proposes', () => {
    expect([...VAT_RATES]).toEqual([20, 10, 5.5, 2.1, 0])
  })

  it('test_tva_a_chaque_taux_sur_100_euros_ht', () => {
    expect(calcLineVAT(line('1', '100', '20'))).toBe(20)
    expect(calcLineVAT(line('1', '100', '10'))).toBe(10)
    expect(calcLineVAT(line('1', '100', '5.5'))).toBe(5.5)
    expect(calcLineVAT(line('1', '100', '2.1'))).toBe(2.1)
    expect(calcLineVAT(line('1', '100', '0'))).toBe(0)
  })

  it('test_tva_zero_pourcent_ttc_egal_ht', () => {
    expect(calcLineTTC(line('1', '100', '0'))).toBe(100)
  })

  it('test_taux_reduit_2_1_arrondi_au_centime', () => {
    // 25,00 x 2,1 % = 0,525 -> 0,53
    expect(calcLineVAT(line('2', '12.5', '2.1'))).toBe(0.53)
  })
})

describe('money - regle du backend (ROUND_HALF_UP)', () => {
  it('test_tva_89_ht_a_5_5_pourcent_comme_le_backend', () => {
    // 4,895 -> 4,90 (l'ancienne formule des factures donnait 4,89)
    expect(calcLineVAT(line('1', '89', '5.5'))).toBe(4.9)
    expect(calcLineVAT(line('1', '89.00', '5.5'))).toBe(4.9)
  })

  it('test_tva_0_35_ht_a_10_pourcent_comme_le_backend', () => {
    // 0,035 -> 0,04 (l'ancienne formule des devis donnait 0,03)
    expect(calcLineVAT(line('1', '0.35', '10'))).toBe(0.04)
  })

  it('test_tva_calculee_sur_le_ht_deja_arrondi', () => {
    // 2,5 x 0,15 = 0,375 -> HT 0,38 ; TVA 5,5 % de 0,38 = 0,0209 -> 0,02
    expect(calcLineHT(line('2.5', '0.15', '5.5'))).toBe(0.38)
    expect(calcLineVAT(line('2.5', '0.15', '5.5'))).toBe(0.02)
  })

  it('test_quantite_a_trois_decimales', () => {
    // 0,333 x 3 = 0,999 -> 1,00 ; TVA 0,20
    expect(calcLineHT(line('0.333', '3', '20'))).toBe(1)
    expect(calcLineVAT(line('0.333', '3', '20'))).toBe(0.2)
  })

  it('test_montant_negatif_arrondi_en_s_eloignant_de_zero', () => {
    // -10,005 -> -10,01 ; TVA -2,002 -> -2,00
    expect(calcLineHT(line('1', '-10.005', '20'))).toBe(-10.01)
    expect(calcLineVAT(line('1', '-10.005', '20'))).toBe(-2)
  })

  it('test_grands_montants_sans_perte', () => {
    expect(calcLineHT(line('150000', '33.33', '20'))).toBe(4999500)
    expect(calcLineVAT(line('150000', '33.33', '20'))).toBe(999900)
  })

  it('test_saisie_avec_exposant_ou_espaces', () => {
    expect(calcLineHT(line(' 2 ', '1e1', '0'))).toBe(20)
    expect(toCents('12.345')).toBe(1235n)
  })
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
    expect(calcLineVAT(l)).toBe(0)
  })

  it('test_ttc_ligne_exact_au_centime', () => {
    expect(calcLineTTC(line('3', '19.99', '20', '10'))).toBe(64.76)
  })

  it('test_montants_nuls', () => {
    const l = line('0', '100', '20')
    expect(calcLineHT(l)).toBe(0)
    expect(calcLineVAT(l)).toBe(0)
    expect(calcLineTTC(l)).toBe(0)
  })

  it('test_ligne_vide_vaut_zero', () => {
    const l = line('', '', '', '')
    expect(calcLineHT(l)).toBe(0)
    expect(calcLineVAT(l)).toBe(0)
  })

  it('test_saisie_non_numerique_vaut_zero', () => {
    expect(calcLineHT(line('abc', '10', '20'))).toBe(0)
  })

  it('test_arrondi_demi_centime_sur_le_ht', () => {
    expect(calcLineHT(line('1', '0.005', '20'))).toBe(0.01)
    expect(calcLineVAT(line('1', '0.005', '20'))).toBe(0)
  })
})

describe('money - totaux du document', () => {
  const lines = [line('1', '100', '20'), line('1', '50', '5.5')]

  it('test_totaux_sans_remise', () => {
    const t = calcTotals(lines, 'none', '')
    expect(t.subtotalHT).toBe(150)
    expect(t.totalVAT).toBe(22.75)
    expect(t.totalTTC).toBe(172.75)
  })

  it('test_remise_globale_pourcentage_reduit_ht_et_tva', () => {
    const t = calcTotals(lines, 'percent', '10')
    expect(t.subtotalHT).toBe(135)
    // 22,75 x 0,9 = 20,475 -> 20,48
    expect(t.totalVAT).toBe(20.48)
    expect(t.totalTTC).toBe(155.48)
  })

  it('test_remise_globale_fixe_reduit_la_tva_cas_b2', () => {
    // 50 € repartis au prorata : 33,33 sur 20 % (reliquat), 16,67 sur 5,5 % ; TVA sur les bases nettes
    const t = calcTotals(lines, 'fixed', '50')
    expect(t.subtotalHT).toBe(100)
    expect(t.totalVAT).toBe(15.16)
    expect(t.totalTTC).toBe(115.16)
    expect(t.vatByRate).toEqual({
      '20': { base: 66.67, vat: 13.33, discount: 33.33 },
      '5.5': { base: 33.33, vat: 1.83, discount: 16.67 },
    })
  })

  it('test_remise_globale_vide_ignoree', () => {
    expect(calcTotals(lines, 'percent', '').subtotalHT).toBe(150)
  })

  it('test_totaux_plusieurs_taux_et_remises', () => {
    const many = [line('3', '19.99', '20', '10'), line('1.5', '33.33', '10', '5'), line('1', '89', '5.5')]
    expect(calcTotals(many, 'none', '').totalVAT).toBe(20.44)
    const t = calcTotals(many, 'percent', '12.5')
    // Cas B14 : remise par taux 6,75 + 5,94 + 11,13 = 23,82 ; TVA 9,44 + 4,16 + 4,28 = 17,88
    expect(t.subtotalHT).toBe(166.65)
    expect(t.totalVAT).toBe(17.88)
    expect(t.totalTTC).toBe(184.53)
  })

  it('test_totaux_egaux_a_la_somme_des_lignes_comme_le_backend', () => {
    const many = [line('1', '89', '5.5'), line('1', '0.35', '10'), line('7', '13.37', '5.5')]
    const t = calcTotals(many, 'none', '')
    // backend : 89,00 + 0,35 + 93,59 = 182,94 ; 4,90 + 0,04 + 5,15 = 10,09
    expect(t.subtotalHT).toBe(182.94)
    expect(t.totalVAT).toBe(10.09)
    expect(t.totalTTC).toBe(193.03)
  })

  it('test_ventilation_tva_par_taux', () => {
    const t = calcTotals([...lines, line('2', '10', '20')], 'none', '')
    expect(Object.keys(t.vatByRate).sort()).toEqual(['20', '5.5'])
    expect(t.vatByRate['20']).toEqual({ base: 120, vat: 24 })
    expect(t.vatByRate['5.5']).toEqual({ base: 50, vat: 2.75 })
  })

  it('test_montant_de_remise_globale_affiche', () => {
    const l = [line('2', '50', '20'), line('1', '25', '5.5')]
    expect(calcTotals(l, 'percent', '10').discountAmount).toBe(12.5)
    expect(calcTotals(l, 'fixed', '15').discountAmount).toBe(15)
    expect(calcTotals(l, 'none', '15').discountAmount).toBe(0)
  })

  it('test_ht_net_egal_ht_avant_remise_moins_remise', () => {
    const l = [line('3', '19.99', '20', '10')]
    const t = calcTotals(l, 'percent', '12.5')
    expect(t.subtotalHT + t.discountAmount).toBeCloseTo(calcTotals(l, 'none', '').subtotalHT, 10)
  })

  it('test_document_sans_ligne', () => {
    const t = calcTotals([], 'none', '')
    expect(t).toEqual({ subtotalHT: 0, totalVAT: 0, totalTTC: 0, discountAmount: 0, vatByRate: {} })
  })
})

describe('money - situations', () => {
  it('test_ligne_de_situation_cumule_moins_deja_facture', () => {
    // 1 234,56 x 27,5 % = 339,504 -> 339,50 ; deja facture 100 -> 239,50
    expect(calcProgressLine({ total_contract: '1234.56', current_pct: '27.5', previously_invoiced: '100' })).toEqual({
      cumulative: 339.5,
      previouslyInvoiced: 100,
      amount: 239.5,
    })
  })

  it('test_situation_tva_par_ligne_comme_la_facture_issue', () => {
    // SA-2026-0008 de l'apercu : 18 000 x 65 % - 7 200 = 4 500 ; 9 600 x 25 % = 2 400 ; TVA 20 %
    const t = calcProgressTotals([
      { total_contract: '18000', current_pct: '65', previously_invoiced: '7200', vat_rate: '20' },
      { total_contract: '9600', current_pct: '25', previously_invoiced: '0', vat_rate: '20' },
    ])
    expect(t.subtotalHT).toBe(6900)
    expect(t.totalVAT).toBe(1380)
    expect(t.totalTTC).toBe(8280)
    expect(t.vatByRate).toEqual({ '20': { base: 6900, vat: 1380 } })
  })

  it('test_situation_taux_mixtes_et_arrondi_par_ligne', () => {
    // 1 234,56 x 27,5 % = 339,50 a 5,5 % -> 18,6725 -> 18,67 ; 200 x 0 % -> 0 ; ligne sans taux -> 0 %
    const t = calcProgressTotals([
      { total_contract: '1234.56', current_pct: '27.5', vat_rate: '5.5' },
      { total_contract: '200', current_pct: '', previously_invoiced: null, vat_rate: '20' },
      { total_contract: 1000, current_pct: 50 },
    ])
    expect(t).toEqual({
      subtotalHT: 839.5,
      totalVAT: 18.67,
      totalTTC: 858.17,
      discountAmount: 0,
      vatByRate: { '5.5': { base: 339.5, vat: 18.67 }, '20': { base: 0, vat: 0 }, '0': { base: 500, vat: 0 } },
    })
  })
})

// Cas du tableau CA3 de docs/usine/tva-situations/spec.md sans remise de ligne :
// memes valeurs que celles enregistrees par le backend (situation et facture issue).
describe('money - situations egales au backend (CA5.1)', () => {
  const sa = (total_contract: string, vat_rate: string, current_pct = '100') => ({
    total_contract,
    current_pct,
    previously_invoiced: '0',
    vat_rate,
  })
  const totals = (ht: number, vat: number, ttc: number, vatByRate: Record<string, { base: number; vat: number }>) => ({
    subtotalHT: ht,
    totalVAT: vat,
    totalTTC: ttc,
    discountAmount: 0,
    vatByRate,
  })

  it('test_situation_plusieurs_taux', () => {
    const t = calcProgressTotals([
      sa('1000.00', '20'),
      sa('333.33', '10'),
      sa('89.00', '5.5'),
      sa('2.50', '2.1'),
      sa('500.00', '0'),
    ])
    expect(t).toEqual(
      totals(1924.83, 238.28, 2163.11, {
        '20': { base: 1000, vat: 200 },
        '10': { base: 333.33, vat: 33.33 },
        '5.5': { base: 89, vat: 4.9 },
        '2.1': { base: 2.5, vat: 0.05 },
        '0': { base: 500, vat: 0 },
      }),
    )
  })

  it('test_situation_demi_centime_sur_la_tva', () => {
    // 0,05 x 10 % = 0,005 -> 0,01
    expect(calcProgressTotals([sa('0.05', '10')])).toEqual(totals(0.05, 0.01, 0.06, { '10': { base: 0.05, vat: 0.01 } }))
  })

  it('test_situation_demi_centime_sur_le_cumul', () => {
    // 10,01 x 50 % = 5,005 -> 5,01 ; 5,01 x 20 % = 1,002 -> 1,00
    expect(calcProgressTotals([sa('10.01', '20', '50')])).toEqual(totals(5.01, 1, 6.01, { '20': { base: 5.01, vat: 1 } }))
  })

  it('test_situation_montant_nul', () => {
    expect(calcProgressTotals([sa('1000.00', '20', '0')])).toEqual(totals(0, 0, 0, { '20': { base: 0, vat: 0 } }))
  })

  it('test_situation_tva_a_zero', () => {
    expect(calcProgressTotals([sa('1000.00', '0')])).toEqual(totals(1000, 0, 1000, { '0': { base: 1000, vat: 0 } }))
  })

  it('test_situation_montant_negatif', () => {
    // -0,05 x 10 % = -0,005 -> -0,01 (arrondi en s'eloignant de zero)
    expect(calcProgressTotals([sa('-0.05', '10')])).toEqual(
      totals(-0.05, -0.01, -0.06, { '10': { base: -0.05, vat: -0.01 } }),
    )
  })

  it('test_situation_sans_ligne', () => {
    expect(calcProgressTotals([])).toEqual(totals(0, 0, 0, {}))
  })
})

// CA6.3 de docs/usine/cumul-situations/spec.md : lignes de S2 et S3 du CA1 telles
// que le serveur les renvoie, a facturer et totaux egaux a ceux du backend.
describe('money - situations successives egales au backend (cumul, CA6.3)', () => {
  const sa = (total_contract: string, vat_rate: string, current_pct: string, previously_invoiced: string) => ({
    total_contract,
    current_pct,
    previously_invoiced,
    vat_rate,
  })
  const s2 = [
    sa('10000.00', '20.00', '65.00', '3000.00'),
    sa('3333.33', '10.00', '66.67', '1111.00'),
    sa('1234.57', '5.50', '50.00', '617.29'),
  ]
  const s3 = [
    sa('10000.00', '20.00', '100.00', '6500.00'),
    sa('3333.33', '10.00', '100.00', '2222.33'),
    sa('1234.57', '5.50', '100.00', '617.29'),
  ]

  it('test_situation_2_a_facturer_par_ligne', () => {
    expect(s2.map(calcProgressLine)).toEqual([
      { cumulative: 6500, previouslyInvoiced: 3000, amount: 3500 },
      { cumulative: 2222.33, previouslyInvoiced: 1111, amount: 1111.33 },
      { cumulative: 617.29, previouslyInvoiced: 617.29, amount: 0 },
    ])
  })

  it('test_situation_2_totaux', () => {
    expect(calcProgressTotals(s2)).toEqual({
      subtotalHT: 4611.33,
      totalVAT: 811.13,
      totalTTC: 5422.46,
      discountAmount: 0,
      vatByRate: {
        '20': { base: 3500, vat: 700 },
        '10': { base: 1111.33, vat: 111.13 },
        '5.5': { base: 0, vat: 0 },
      },
    })
  })

  it('test_situation_3_a_facturer_par_ligne', () => {
    // L3 : 1 234,57 - 617,29 = 617,28 (et non 617,29 : le cumul est arrondi une fois)
    expect(s3.map(calcProgressLine)).toEqual([
      { cumulative: 10000, previouslyInvoiced: 6500, amount: 3500 },
      { cumulative: 3333.33, previouslyInvoiced: 2222.33, amount: 1111 },
      { cumulative: 1234.57, previouslyInvoiced: 617.29, amount: 617.28 },
    ])
  })

  it('test_situation_3_totaux', () => {
    expect(calcProgressTotals(s3)).toEqual({
      subtotalHT: 5228.28,
      totalVAT: 845.05,
      totalTTC: 6073.33,
      discountAmount: 0,
      vatByRate: {
        '20': { base: 3500, vat: 700 },
        '10': { base: 1111, vat: 111.1 },
        '5.5': { base: 617.28, vat: 33.95 },
      },
    })
  })
})

// Remise globale (docs/usine/remise-globale/spec.md, CA3.2 et CA6.5) : valeurs attendues ecrites
// une seule fois dans globalDiscount.cases.json, lues aussi par les tests du backend.
interface SharedCase {
  id: string
  lines: MoneyLine[]
  discount_type: GlobalDiscountType
  discount_value: string
  error?: string
  expected?: {
    gross_ht: string
    discount: string
    subtotal_ht: string
    total_vat: string
    total_ttc: string
    rates: { rate: string; base: string; vat: string; discount?: string }[]
  }
}

const SHARED_CASES = (JSON.parse(casesJson) as { cases: SharedCase[] }).cases
const COMPUTED_CASES = SHARED_CASES.filter((c) => c.expected !== undefined)

function sharedCase(id: string): SharedCase {
  const found = SHARED_CASES.find((c) => c.id === id)
  if (!found) throw new Error(`cas ${id} absent de globalDiscount.cases.json`)
  return found
}

function expectedOf(c: SharedCase) {
  if (!c.expected) throw new Error(`cas ${c.id} sans valeurs attendues`)
  return c.expected
}

/** Totaux attendus d'un cas, sous la forme de calcTotals (montants passes par toAmount). */
function expectedTotals(c: SharedCase) {
  const e = expectedOf(c)
  return {
    subtotalHT: toAmount(e.subtotal_ht),
    totalVAT: toAmount(e.total_vat),
    totalTTC: toAmount(e.total_ttc),
    discountAmount: toAmount(e.discount),
    vatByRate: Object.fromEntries(
      e.rates.map((r) => [
        r.rate,
        {
          base: toAmount(r.base),
          vat: toAmount(r.vat),
          ...(r.discount === undefined ? {} : { discount: toAmount(r.discount) }),
        },
      ]),
    ),
  }
}

const totalsOf = (c: SharedCase) => calcTotals(c.lines, c.discount_type, c.discount_value)

describe('money - remise globale, cas partages avec le backend (CA3.2)', () => {
  it.each(COMPUTED_CASES)('test_cas_partage_$id', (c) => {
    const t = totalsOf(c)
    expect(t).toEqual(expectedTotals(c))
    expect(toCents(t.subtotalHT) + toCents(t.discountAmount)).toBe(toCents(expectedOf(c).gross_ht))
    const vatSum = Object.values(t.vatByRate).reduce((sum, r) => sum + toCents(r.vat), 0n)
    expect(vatSum).toBe(toCents(t.totalVAT))
  })

  it('test_exemple_emmanuel_b0', () => {
    // 1 000,00 HT a 20 %, remise de 100,00 : base 900,00, TVA 180,00, TTC 1 080,00
    expect(calcTotals([line('1', '1000.00', '20')], 'fixed', '100.00')).toEqual({
      subtotalHT: 900,
      totalVAT: 180,
      totalTTC: 1080,
      discountAmount: 100,
      vatByRate: { '20': { base: 900, vat: 180, discount: 100 } },
    })
  })

  it('test_croisement_ecran_b18', () => {
    expect(totalsOf(sharedCase('B18'))).toEqual(expectedTotals(sharedCase('B18')))
  })

  it('test_croisement_ecran_b14', () => {
    expect(totalsOf(sharedCase('B14'))).toEqual(expectedTotals(sharedCase('B14')))
  })
})

describe('money - decimaux de l api', () => {
  it('test_decimal_json_en_nombre', () => {
    expect(toAmount('1234.50')).toBe(1234.5)
    expect(toAmount(null)).toBe(0)
    expect(toAmount('abc')).toBe(0)
    expect(toAmount(0.1 + 0.2)).toBe(0.3)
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

  it('test_remise_100_pourcent_prix_nul_au_lieu_de_infinity', () => {
    expect(unitPriceFromTTC(10, line('1', '0', '20', '100'))).toBe('0')
  })

  it('test_aller_retour_ht_ttc', () => {
    for (const l of [line('3', '19.99', '20', '10'), line('7', '13.37', '5.5')]) {
      const ttc = calcLineTTC(l)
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

// Remise en montant sur les situations (docs/usine/remise-situations/spec.md) : valeurs
// ecrites une seule fois dans progressDiscount.cases.json, lues aussi par les tests du
// backend (progress_discount_support.py).
interface ProgressCaseLine {
  quote: string
  is_discount: boolean
  vat_rate: string
  total_contract: string
  previous_pct: string
  current_pct: string
  previously_invoiced: string
  to_invoice: string
}
interface ProgressCaseStep {
  defaults: string[]
  lines: ProgressCaseLine[]
  totals: string[]
  rates: Record<string, string[]>
}
const PROGRESS = JSON.parse(progressCasesJson) as {
  scenarios: Record<string, { steps: ProgressCaseStep[] }>
  brouillon_c7: { created: ProgressCaseStep; patches: ProgressCaseStep[] }
  screen_c13: { lines: ProgressCaseLine[]; defaults: string[] }
}

/** Lignes du formulaire d'une situation (lignes du marche puis lignes Remise), cle = k<rang>. */
function progressForm(lines: readonly ProgressCaseLine[]): ProgressFormLine[] {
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
    pct_edited: false,
  }))
}

// CA4.1 : lignes telles que le serveur les renvoie, a facturer, totaux et ventilation du backend.
describe('money - situations a ligne Remise egales au backend (remise-situations, CA4.1)', () => {
  for (const id of ['E1', 'E2', 'C6']) {
    it(`test_${id}_a_facturer_totaux_et_ventilation`, () => {
      for (const step of PROGRESS.scenarios[id].steps) {
        const lines = step.lines.map(({ total_contract, current_pct, previously_invoiced, vat_rate }) => ({
          total_contract,
          current_pct,
          previously_invoiced,
          vat_rate,
        }))
        expect(lines.map((l) => calcProgressLine(l).amount)).toEqual(step.lines.map((l) => Number(l.to_invoice)))
        const [subtotalHT, totalVAT, totalTTC] = step.totals.map(Number)
        const vatByRate = Object.fromEntries(
          Object.entries(step.rates).map(([rate, [base, vat]]) => [rate, { base: Number(base), vat: Number(vat) }]),
        )
        expect(calcProgressTotals(lines)).toEqual({ subtotalHT, totalVAT, totalTTC, discountAmount: 0, vatByRate })
      }
    })
  }
})

// CA4.2 : pourcentage par defaut de chaque ligne Remise (regle 3), celui que le backend enregistre.
describe('money - pourcentage par defaut de la remise (remise-situations, CA4.2)', () => {
  const defaults = (lines: readonly ProgressCaseLine[]) => {
    const form = progressForm(lines)
    return form.filter((l) => l.is_discount).map((remise) => Number(progressDiscountDefault(remise, form)))
  }

  for (const id of ['E1', 'E2', 'C1', 'C2', 'C6', 'C10']) {
    it(`test_${id}_defaut_de_chaque_situation`, () => {
      for (const step of PROGRESS.scenarios[id].steps) expect(defaults(step.lines)).toEqual(step.defaults.map(Number))
    })
  }

  it('test_c7_brouillon_modifie', () => {
    for (const step of [PROGRESS.brouillon_c7.created, ...PROGRESS.brouillon_c7.patches]) {
      expect(defaults(step.lines)).toEqual(step.defaults.map(Number))
    }
  })

  it('test_c13_devis_sans_ligne_dans_la_situation_garde_son_precedent', () => {
    expect(defaults(PROGRESS.screen_c13.lines)).toEqual(PROGRESS.screen_c13.defaults.map(Number))
  })
})
