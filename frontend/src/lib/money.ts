// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

/**
 * Calculs des lignes de document (devis, factures, documents d'execution)
 * cote navigateur. UNE seule formule, alignee sur le backend
 * (services/quotes.py, invoices.py, executions.py : Decimal, ROUND_HALF_UP) :
 *
 * - HT ligne  = arrondi(quantite x PU x (1 - remise / 100))
 * - TVA ligne = arrondi(HT ligne x taux / 100)
 * - totaux    = sommes des lignes (aucun re-arrondi)
 *
 * `arrondi` = demi-centime arrondi en s'eloignant de zero (ROUND_HALF_UP de
 * Python). Tout est calcule en entiers (BigInt) a partir de l'ecriture
 * decimale saisie : aucun flottant intermediaire, donc aucun centime perdu
 * (ex. 89,00 HT a 5,5 % -> 4,90 ; 0,35 HT a 10 % -> 0,04).
 *
 * Remise globale : le backend ne l'applique PAS aux totaux enregistres
 * (subtotal_ht, total_vat, total_ttc = sommes des lignes) ; le PDF affiche
 * une ligne de remise sans la deduire du TTC. Le front garde l'affichage
 * d'origine (remise deduite) : ecart signale, a arbitrer cote backend.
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

/** Remise globale du document. */
export type GlobalDiscountType = 'none' | 'percent' | 'fixed'

export interface VatBreakdown {
  /** Base HT cumulee (somme des HT de ligne, avant remise globale). */
  base: number
  /** TVA cumulee (somme des TVA de ligne, avant remise globale). */
  vat: number
}

export interface DocumentTotals {
  subtotalHT: number
  totalVAT: number
  totalTTC: number
  /** Montant de la remise globale (au centime). 0 sans remise. */
  discountAmount: number
  /** Ventilation par taux, cle = taux en chaine ("20", "5.5", "0"). */
  vatByRate: Record<string, VatBreakdown>
}

// ── Decimaux exacts ──────────────────────────────────────────────────────────

/** Nombre decimal exact : valeur = digits / 10^scale. */
interface Dec {
  digits: bigint
  scale: number
}

const ZERO: Dec = { digits: 0n, scale: 0 }
const NUMERIC = /^\s*([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?/

function pow10(n: number): bigint {
  return 10n ** BigInt(n)
}

/**
 * Lecture exacte d'une saisie, avec la tolerance de `parseFloat` (prefixe
 * numerique, vide ou illisible -> 0). Les nombres sont relus par leur
 * ecriture la plus courte (0.35 -> "0.35"), donc sans erreur binaire.
 */
export function toDecimal(value: string | number | null | undefined): Dec {
  if (value == null) return ZERO
  if (typeof value === 'number' && !Number.isFinite(value)) return ZERO
  const m = NUMERIC.exec(String(value))
  if (!m || (!m[2] && !m[3])) return ZERO
  const [, sign, int = '', frac = '', exp] = m
  let digits = BigInt((int + frac) || '0')
  let scale = frac.length - (exp ? parseInt(exp, 10) : 0)
  if (scale < 0) {
    digits *= pow10(-scale)
    scale = 0
  }
  return { digits: sign === '-' ? -digits : digits, scale }
}

/** num / den arrondi au plus proche, demi en s'eloignant de zero (den > 0). */
function roundHalfUp(num: bigint, den: bigint): bigint {
  const negative = num < 0n
  const abs = negative ? -num : num
  let q = abs / den
  if ((abs % den) * 2n >= den) q += 1n
  return negative ? -q : q
}

function centsToNumber(cents: bigint): number {
  return Number(cents) / 100
}

/** Montant quelconque (saisie ou Decimal JSON de l'API) -> centimes arrondis. */
export function toCents(value: string | number | null | undefined): bigint {
  const d = toDecimal(value)
  return roundHalfUp(d.digits * 100n, pow10(d.scale))
}

/** Decimal JSON de l'API ("12.50") ou nombre -> nombre (absent ou illisible -> 0). */
export function toAmount(value: string | number | null | undefined): number {
  return centsToNumber(toCents(value))
}

// ── Lignes ───────────────────────────────────────────────────────────────────

/** HT ligne en centimes : arrondi(qte x PU x (1 - remise / 100)). */
function lineHTCents(line: MoneyLine): bigint {
  const q = toDecimal(line.quantity)
  const p = toDecimal(line.unit_price)
  const d = toDecimal(line.discount_percent)
  // centimes = q x p x (100 - d) / 100 x 100 = q x p x (100 - d)
  const num = q.digits * p.digits * (100n * pow10(d.scale) - d.digits)
  return roundHalfUp(num, pow10(q.scale + p.scale + d.scale))
}

/** TVA ligne en centimes : arrondi(HT ligne x taux / 100). */
function lineVATCents(line: MoneyLine, htCents = lineHTCents(line)): bigint {
  const r = toDecimal(line.vat_rate)
  return roundHalfUp(htCents * r.digits, pow10(r.scale) * 100n)
}

/** Total HT d'une ligne, arrondi au centime (ROUND_HALF_UP). */
export function calcLineHT(line: MoneyLine): number {
  return centsToNumber(lineHTCents(line))
}

/** TVA d'une ligne, arrondie au centime sur le HT deja arrondi (regle du backend). */
export function calcLineVAT(line: MoneyLine): number {
  return centsToNumber(lineVATCents(line))
}

/** TTC d'une ligne : HT + TVA, exact au centime. */
export function calcLineTTC(line: MoneyLine): number {
  const ht = lineHTCents(line)
  return centsToNumber(ht + lineVATCents(line, ht))
}

/**
 * Prix unitaire HT deduit d'un TTC saisi (aide a la saisie en TTC).
 * Quantite vide ou nulle : traitee comme 1. Remise de 100 % : aucun prix ne
 * donne ce TTC, le prix devient 0 (l'ancienne formule renvoyait "Infinity").
 */
export function unitPriceFromTTC(ttc: number, line: MoneyLine): string {
  const qty = parseFloat(line.quantity) || 1
  const disc = (parseFloat(line.discount_percent) || 0) / 100
  const rate = (parseFloat(line.vat_rate) || 0) / 100
  const divisor = (1 + rate) * qty * (1 - disc)
  if (divisor === 0) return '0'
  const price = ttc / divisor
  return (Math.round(price * 100) / 100).toString()
}

// ── Situations (documents d'execution d'avancement) ──────────────────────────

export interface ProgressLineInput {
  total_contract: string | number | null | undefined
  current_pct: string | number | null | undefined
  previously_invoiced?: string | number | null
  /** Taux de TVA de la ligne (la facture issue de la situation l'applique). */
  vat_rate?: string | number | null
}

export interface ProgressLineAmounts {
  /** Cumule = arrondi(total contrat x % / 100). */
  cumulative: number
  /** Deja facture (situations precedentes). */
  previouslyInvoiced: number
  /** A facturer = cumule - deja facture. */
  amount: number
}

/** Montants d'une ligne de situation, regle de executions.py (_calc_progress_line). */
export function calcProgressLine(line: ProgressLineInput): ProgressLineAmounts {
  const total = toDecimal(line.total_contract)
  const pct = toDecimal(line.current_pct)
  const cumulative = roundHalfUp(total.digits * pct.digits, pow10(total.scale + pct.scale))
  const previous = toCents(line.previously_invoiced)
  return {
    cumulative: centsToNumber(cumulative),
    previouslyInvoiced: centsToNumber(previous),
    amount: centsToNumber(cumulative - previous),
  }
}

/**
 * Totaux d'une situation, tels que la facture qui en sera issue les calculera
 * (executions.py, invoice_execution : une ligne de facture par ligne, quantite 1,
 * prix = montant a facturer, TVA de la ligne). Le backend enregistre la
 * situation avec ces memes totaux (_calc_progress_line, _calc_document_totals),
 * egaux a ceux de la facture issue.
 */
export function calcProgressTotals(lines: readonly ProgressLineInput[]): DocumentTotals {
  return calcTotals(
    lines.map((l) => ({
      quantity: '1',
      unit_price: String(calcProgressLine(l).amount),
      vat_rate: String(l.vat_rate ?? '0'),
      discount_percent: '0',
    })),
    'none',
    '',
  )
}

// ── Totaux ───────────────────────────────────────────────────────────────────

/**
 * Totaux du document : sommes exactes des lignes. Remise globale (affichage) :
 * en %, HT net = HT - arrondi(HT x %), TVA nette = arrondi(TVA x (1 - %)) ; en
 * montant fixe, elle ne reduit que le HT (comportement d'origine des pages).
 */
export function calcTotals(
  lines: readonly MoneyLine[],
  discountType: GlobalDiscountType,
  discountValue: string,
): DocumentTotals {
  let ht = 0n
  let vat = 0n
  const byRate = new Map<string, { base: bigint; vat: bigint }>()

  for (const line of lines) {
    const lineHT = lineHTCents(line)
    const lineVAT = lineVATCents(line, lineHT)
    ht += lineHT
    vat += lineVAT
    const rateKey = String(parseFloat(line.vat_rate) || 0)
    const entry = byRate.get(rateKey) ?? { base: 0n, vat: 0n }
    entry.base += lineHT
    entry.vat += lineVAT
    byRate.set(rateKey, entry)
  }

  let discount = 0n
  if (discountType === 'percent') {
    const pct = toDecimal(discountValue)
    const den = pow10(pct.scale) * 100n
    discount = roundHalfUp(ht * pct.digits, den)
    vat = roundHalfUp(vat * (den - pct.digits), den)
  } else if (discountType === 'fixed') {
    discount = toCents(discountValue)
  }
  ht -= discount

  const vatByRate: Record<string, VatBreakdown> = {}
  for (const [rate, e] of byRate) vatByRate[rate] = { base: centsToNumber(e.base), vat: centsToNumber(e.vat) }

  return {
    subtotalHT: centsToNumber(ht),
    totalVAT: centsToNumber(vat),
    totalTTC: centsToNumber(ht + vat),
    discountAmount: centsToNumber(discount),
    vatByRate,
  }
}

// ── Formatage ────────────────────────────────────────────────────────────────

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
