// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

/**
 * Calculs des lignes de document (devis, factures) cote navigateur.
 *
 * Repris A L'IDENTIQUE de QuotesPage.tsx et InvoicesPage.tsx (etat du
 * 2026-12-09) : memes expressions, meme ordre d'operations flottantes, memes
 * arrondis `Math.round(x * 100) / 100`. Aucun resultat ne doit changer.
 * Le montant qui fait foi reste celui du backend (Decimal, ROUND_HALF_UP).
 *
 * Ecart connu entre les deux pages, conserve derriere l'option `vatFormula` :
 * - 'quote'   (Devis)    : round(ht * (taux / 100) * 100) / 100
 * - 'invoice' (Factures) : round(ht * taux / 100 * 100) / 100
 * Les deux ecritures donnent parfois un centime d'ecart sur un demi-centime
 * exact (ex. 89,00 HT a 5,5 % : 4,90 en devis, 4,89 en facture).
 */

/** Taux de TVA francais proposes par defaut (repli quand /billing/vat-rates ne repond pas). */
export const VAT_RATES = [20, 10, 5.5, 2.1, 0] as const

/** Ligne telle que saisie dans le formulaire : tous les champs sont des chaines. */
export interface MoneyLine {
  quantity: string
  unit_price: string
  vat_rate: string
  discount_percent: string
}

/** Ecriture du calcul de TVA ligne : celle des devis ou celle des factures. */
export type VatFormula = 'quote' | 'invoice'

/** Remise globale du document. */
export type GlobalDiscountType = 'none' | 'percent' | 'fixed'

export interface VatBreakdown {
  /** Base HT cumulee (somme non arrondie des HT de ligne, avant remise globale). */
  base: number
  /** TVA cumulee (somme non arrondie des TVA de ligne, avant remise globale). */
  vat: number
}

export interface DocumentTotals {
  subtotalHT: number
  totalVAT: number
  totalTTC: number
  /**
   * Montant de la remise globale, pour affichage (non arrondi) : en %, somme
   * des HT de ligne x taux ; en montant fixe, la valeur saisie. 0 sans remise.
   */
  discountAmount: number
  /** Ventilation par taux, cle = taux en chaine ("20", "5.5", "0"). */
  vatByRate: Record<string, VatBreakdown>
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Total HT d'une ligne : quantite x prix unitaire x (1 - remise %), arrondi au
 * centime. Les deux pages font exactement les memes operations ici.
 */
export function calcLineHT(line: MoneyLine): number {
  const qty = parseFloat(line.quantity) || 0
  const price = parseFloat(line.unit_price) || 0
  const disc = (parseFloat(line.discount_percent) || 0) / 100
  return round2(qty * price * (1 - disc))
}

/** TVA d'une ligne, arrondie au centime, selon l'ecriture de la page d'origine. */
export function calcLineVAT(line: MoneyLine, formula: VatFormula): number {
  const ht = calcLineHT(line)
  if (formula === 'quote') {
    const rate = (parseFloat(line.vat_rate) || 0) / 100
    return round2(ht * rate)
  }
  const rate = parseFloat(line.vat_rate) || 0
  return Math.round(ht * rate / 100 * 100) / 100
}

/** TTC d'une ligne : HT + TVA (somme non re-arrondie, comme a l'origine). */
export function calcLineTTC(line: MoneyLine, formula: VatFormula): number {
  return calcLineHT(line) + calcLineVAT(line, formula)
}

/**
 * Prix unitaire HT deduit d'un TTC saisi (saisie en TTC). Quantite vide ou
 * nulle : traitee comme 1. Renvoie une chaine, comme le champ du formulaire.
 * Identique dans les deux pages.
 */
export function unitPriceFromTTC(ttc: number, line: MoneyLine): string {
  const qty = parseFloat(line.quantity) || 1
  const disc = (parseFloat(line.discount_percent) || 0) / 100
  const rate = (parseFloat(line.vat_rate) || 0) / 100
  const ht = ttc / (1 + rate)
  const price = ht / (qty * (1 - disc))
  return (Math.round(price * 100) / 100).toString()
}

/**
 * Totaux du document. Remise globale : en %, elle reduit le HT et la TVA ;
 * en montant fixe, elle ne reduit que le HT (comportement d'origine des deux pages).
 */
export function calcTotals(
  lines: readonly MoneyLine[],
  discountType: GlobalDiscountType,
  discountValue: string,
  formula: VatFormula,
): DocumentTotals {
  let subtotalHT = 0
  let totalVAT = 0
  const vatByRate: Record<string, VatBreakdown> = {}

  for (const line of lines) {
    const ht = calcLineHT(line)
    const vat = calcLineVAT(line, formula)
    subtotalHT += ht
    totalVAT += vat
    const rateKey = String(parseFloat(line.vat_rate) || 0)
    if (!vatByRate[rateKey]) vatByRate[rateKey] = { base: 0, vat: 0 }
    vatByRate[rateKey].base += ht
    vatByRate[rateKey].vat += vat
  }

  let discountAmount = 0
  if (discountType === 'percent') {
    const disc = (parseFloat(discountValue) || 0) / 100
    discountAmount = subtotalHT * disc
    subtotalHT -= subtotalHT * disc
    totalVAT -= totalVAT * disc
  } else if (discountType === 'fixed') {
    discountAmount = parseFloat(discountValue) || 0
    subtotalHT -= parseFloat(discountValue) || 0
  }

  subtotalHT = round2(subtotalHT)
  totalVAT = round2(totalVAT)
  return { subtotalHT, totalVAT, totalTTC: round2(subtotalHT + totalVAT), discountAmount, vatByRate }
}

const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const AMOUNT = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const RATE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

/** 1234.5 -> "1 234,50 €" (espace insecable fine, format fr-FR). */
export function formatEuro(value: number): string {
  return EUR.format(value)
}

/** 1234.5 -> "1 234,50" (sans symbole, pour les colonnes alignees). */
export function formatAmount(value: number): string {
  return AMOUNT.format(value)
}

/** 5.5 -> "5,5 %" */
export function formatRate(rate: number): string {
  return `${RATE.format(rate)} %`
}
