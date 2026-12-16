// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Remises de ligne sur les situations (docs/usine/remise-ligne-situations/spec.md, CA4.1, CA5.3) :
// valeurs ecrites une seule fois dans progressLineDiscount.cases.json, lues aussi par les tests
// du backend (progress_line_discount_support.py).

import { describe, expect, it } from 'vitest'
import casesJson from './progressLineDiscount.cases.json?raw'
import { emptyProgressLine, type ProgressFormLine } from './executions'
import { calcProgressLine, calcProgressTotals, progressDiscountDefault } from './money'

interface CaseLine {
  quote: string
  is_discount: boolean
  vat_rate: string
  total_contract: string
  previous_pct: string
  current_pct: string
  previously_invoiced: string
  to_invoice: string
}
interface CaseStep {
  defaults: string[]
  lines: CaseLine[]
  totals: string[]
  rates: Record<string, string[]>
}
const CASES = JSON.parse(casesJson) as { scenarios: Record<string, { steps: CaseStep[] }> }

/** Lignes du formulaire d'une situation (lignes du marche puis lignes Remise), cle = k<rang>. */
function form(lines: readonly CaseLine[]): ProgressFormLine[] {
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

describe('money - situations d un marche a remises de ligne egales au backend (CA4.1)', () => {
  for (const id of ['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'C1', 'C6']) {
    it(`test_${id}_a_facturer_totaux_et_ventilation`, () => {
      for (const step of CASES.scenarios[id].steps) {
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

    it(`test_${id}_pourcentage_par_defaut_de_la_remise`, () => {
      for (const step of CASES.scenarios[id].steps) {
        const lines = form(step.lines)
        const found = lines.filter((l) => l.is_discount).map((remise) => Number(progressDiscountDefault(remise, lines)))
        expect(found).toEqual(step.defaults.map(Number))
      }
    })
  }
})
