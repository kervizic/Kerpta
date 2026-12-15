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
 * - totaux    = sommes des lignes (aucun re-arrondi), puis remise globale
 *   repartie par taux, TVA de chaque taux sur sa base remisee
 *   (docs/usine/remise-globale/spec.md, regle de calcul)
 *
 * `arrondi` = demi-centime arrondi en s'eloignant de zero (ROUND_HALF_UP de
 * Python). Tout est calcule en entiers (BigInt) a partir de l'ecriture
 * decimale saisie : aucun flottant intermediaire, donc aucun centime perdu
 * (ex. 89,00 HT a 5,5 % -> 4,90 ; 0,35 HT a 10 % -> 0,04).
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
  /** Base HT du taux, apres remise globale. */
  base: number
  /** TVA du taux, apres remise globale. */
  vat: number
  /** Part de la remise globale portee par le taux ; absente sans remise. */
  discount?: number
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
  total_contract?: string | number | null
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
export function calcProgressTotals(
  lines: readonly ProgressLineInput[],
  discountType: GlobalDiscountType = 'none',
  discountValue = '',
): DocumentTotals {
  return calcTotals(
    lines.map((l) => ({
      quantity: '1',
      unit_price: String(calcProgressLine(l).amount),
      vat_rate: String(l.vat_rate ?? '0'),
      discount_percent: '0',
    })),
    discountType,
    discountValue,
  )
}

/** Ligne de situation avec son origine (remise-situations : lignes Remise du marche). */
export interface ProgressLineWithSource extends ProgressLineInput {
  previous_pct?: string | number | null
  source_quote_id?: string | null
  is_discount?: boolean
}

/** Lignes ordinaires du devis d'une ligne Remise (lignes Remise exclues). */
export function progressQuoteLines<T extends ProgressLineWithSource>(remise: ProgressLineWithSource, lines: readonly T[]): T[] {
  return lines.filter((l) => !l.is_discount && l.source_quote_id === remise.source_quote_id)
}

const isHundred = (pct: ProgressLineInput['current_pct']) => {
  const d = toDecimal(pct)
  return d.digits === 100n * pow10(d.scale)
}

/** Marche d'un devis termine dans la situation : au moins une ligne, toutes a 100 %. */
export function isProgressMarketDone(own: readonly ProgressLineInput[]): boolean {
  return own.length > 0 && own.every((l) => isHundred(l.current_pct))
}

/**
 * Avancement des lignes en centiemes de % : arrondi(somme(total x %) / somme(total)) a 2 decimales ;
 * null si la somme des totaux n'est pas positive (regle 3, G et G_prec).
 */
function progressHundredths(own: readonly ProgressLineWithSource[], pctOf: (l: ProgressLineWithSource) => ProgressLineInput['current_pct']): bigint | null {
  const totals = own.map((l) => toDecimal(l.total_contract))
  const pcts = own.map((l) => toDecimal(pctOf(l)))
  const ts = Math.max(0, ...totals.map((d) => d.scale))
  const ps = Math.max(0, ...pcts.map((d) => d.scale))
  let sum = 0n
  let weighted = 0n
  totals.forEach((t, i) => {
    const total = t.digits * pow10(ts - t.scale)
    sum += total
    weighted += total * pcts[i].digits * pow10(ps - pcts[i].scale)
  })
  return sum > 0n ? roundHalfUp(weighted * 100n, sum * pow10(ps)) : null
}

/**
 * Pourcentage par defaut d'une ligne Remise (docs/usine/remise-situations/spec.md, regle 3 ;
 * executions.py, _discount_default) : 100 si le marche du devis est termine ; max(P, G) si la remise
 * suit l'avancement (P = G_prec) et G est defini ; sinon P.
 */
export function progressDiscountDefault(remise: ProgressLineWithSource, lines: readonly ProgressLineWithSource[]): string {
  const own = progressQuoteLines(remise, lines)
  if (isProgressMarketDone(own)) return '100'
  const previous = toCents(remise.previous_pct)
  const current = progressHundredths(own, (l) => l.current_pct)
  const follows = progressHundredths(own, (l) => l.previous_pct) === previous
  return String(centsToNumber(current !== null && follows && current > previous ? current : previous))
}

// ── Totaux ───────────────────────────────────────────────────────────────────

/**
 * Remise globale de chaque taux, en centimes, ou null si elle ne s'applique pas
 * (type `none`, valeur nulle). Pourcentage p : R_t = arrondi(B_t x p / 100).
 * Montant F : R_t = arrondi(F x B_t / B), sauf le taux de reliquat (plus grande
 * |B_t|, a egalite le taux le plus eleve) qui recoit F - somme des autres ; si
 * B < 0 (avoir), calcul sur les bases opposees puis signe inverse.
 */
function discountByRate(
  bases: ReadonlyMap<string, bigint>,
  discountType: GlobalDiscountType,
  discountValue: string,
): Map<string, bigint> | null {
  const shares = new Map<string, bigint>()
  if (discountType === 'percent') {
    const pct = toDecimal(discountValue)
    if (pct.digits === 0n) return null
    for (const [rate, base] of bases) shares.set(rate, roundHalfUp(base * pct.digits, pow10(pct.scale) * 100n))
    return shares
  }
  if (discountType !== 'fixed') return null
  const fixed = toCents(discountValue)
  if (fixed === 0n) return null
  let total = 0n
  for (const base of bases.values()) total += base
  const sign = total < 0n ? -1n : 1n
  const abs = (n: bigint) => (n < 0n ? -n : n)
  let remainderRate: string | undefined
  let remainderBase = -1n
  for (const [rate, base] of bases) {
    const size = abs(base)
    if (size > remainderBase || (size === remainderBase && parseFloat(rate) > parseFloat(remainderRate ?? ''))) {
      remainderRate = rate
      remainderBase = size
    }
  }
  let allocated = 0n
  for (const [rate, base] of bases) {
    if (rate === remainderRate) continue
    const share = total === 0n ? 0n : roundHalfUp(fixed * base * sign, total * sign)
    shares.set(rate, sign * share)
    allocated += share
  }
  if (remainderRate !== undefined) shares.set(remainderRate, sign * (fixed - allocated))
  return shares
}

/** Totaux du document : sommes exactes des lignes, puis remise globale (regle de la spec remise-globale). */
export function calcTotals(
  lines: readonly MoneyLine[],
  discountType: GlobalDiscountType,
  discountValue: string,
): DocumentTotals {
  const byRate = new Map<string, { base: bigint; vat: bigint }>()
  for (const line of lines) {
    const lineHT = lineHTCents(line)
    const rateKey = String(parseFloat(line.vat_rate) || 0)
    const entry = byRate.get(rateKey) ?? { base: 0n, vat: 0n }
    entry.base += lineHT
    entry.vat += lineVATCents(line, lineHT)
    byRate.set(rateKey, entry)
  }

  const shares = discountByRate(new Map([...byRate].map(([rate, e]) => [rate, e.base])), discountType, discountValue)
  let ht = 0n
  let vat = 0n
  let discount = 0n
  const vatByRate: Record<string, VatBreakdown> = {}
  for (const [rate, e] of byRate) {
    const share = shares?.get(rate)
    if (share === undefined) {
      vatByRate[rate] = { base: centsToNumber(e.base), vat: centsToNumber(e.vat) }
      ht += e.base
      vat += e.vat
      continue
    }
    const base = e.base - share
    const r = toDecimal(rate)
    const rateVat = roundHalfUp(base * r.digits, pow10(r.scale) * 100n)
    vatByRate[rate] = { base: centsToNumber(base), vat: centsToNumber(rateVat), discount: centsToNumber(share) }
    ht += base
    vat += rateVat
    discount += share
  }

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
