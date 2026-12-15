// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Regles de saisie du frontend (spec etape 7, section D, Z1 a Z10) : chaque
// fonction rend le message affiche sous le champ, ou null. Le serveur reste
// la reference de validation.

import {
  calcProgressLine,
  formatRate,
  isProgressMarketDone,
  progressQuoteLines,
  toCents,
  type GlobalDiscountType,
  type ProgressLineWithSource,
} from './money'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const WEBSITE_PATTERN = /^https?:\/\/[^\s/?#.]+(?:\.[^\s/?#.]+)+(?:[/?#]\S*)?$/i
/** Lecture stricte : « 12 », « 12,5 », « 12.50 », « -3 ». toDecimal de money.ts lit « abc » comme 0. */
const NUMBER_PATTERN = /^\s*(-?\d+)(?:[.,](\d+))?\s*$/

const DISCOUNT_RANGE = 'La remise doit être comprise entre 0 et 100 %'

type NumericInput = string | number | null | undefined

const isBlank = (value: NumericInput) => value == null || String(value).trim() === ''

/** Nombre lu, ou NaN si la saisie n'est pas un nombre. */
function toNumber(value: NumericInput): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
  const m = NUMBER_PATTERN.exec(value ?? '')
  return m ? Number(`${m[1]}.${m[2] ?? '0'}`) : NaN
}

/** Vide accepte, sinon nombre positif ou nul. */
function nonNegativeError(value: NumericInput, message: string): string | null {
  return isBlank(value) || toNumber(value) >= 0 ? null : message
}

export function emailError(value: string): string | null {
  return !value || EMAIL_PATTERN.test(value) ? null : 'Email invalide'
}

export function websiteError(value: string): string | null {
  return !value || WEBSITE_PATTERN.test(value) ? null : 'Adresse web invalide (https://...)'
}

export function discountPercentError(value: NumericInput): string | null {
  if (isBlank(value)) return null
  const n = toNumber(value)
  return n >= 0 && n <= 100 ? null : DISCOUNT_RANGE
}

/**
 * Remise globale (regle 2 de docs/usine/remise-globale/spec.md) : memes messages et meme ordre
 * que le serveur (negative, decimales, pourcentage, montant). `linesHT` = HT des lignes avant
 * remise, signe ; un montant ne peut pas depasser sa valeur absolue. Vide accepte (lu comme 0).
 */
export function globalDiscountError(type: GlobalDiscountType, value: string, linesHT: number): string | null {
  if (type === 'none' || isBlank(value)) return null
  const m = NUMBER_PATTERN.exec(value)
  if (!m) return 'La remise globale doit être un nombre.'
  const n = toNumber(value)
  if (n < 0) return 'La remise globale ne peut pas être négative.'
  if ((m[2] ?? '').replace(/0+$/, '').length > 2) return 'La remise globale a au plus 2 décimales.'
  if (type === 'percent') return n > 100 ? 'La remise globale en pourcentage doit être comprise entre 0 et 100.' : null
  return Math.round(n * 100) > Math.round(Math.abs(linesHT) * 100)
    ? 'La remise globale ne peut pas dépasser le total HT des lignes.'
    : null
}

/** Taux de TVA : 0 a 20, au plus 2 decimales, absent de `others` (« 2,1 » = « 2.10 »). */
export function vatRateError(value: string, others: readonly string[]): string | null {
  const n = toNumber(value)
  const decimals = NUMBER_PATTERN.exec(value)?.[2] ?? ''
  if (!(n >= 0 && n <= 20) || decimals.length > 2) return 'Le taux doit être un nombre entre 0 et 20'
  return others.some((o) => toNumber(o) === n) ? 'Ce taux existe déjà' : null
}

export function nonNegativeRateError(value: string): string | null {
  return nonNegativeError(value, 'Le taux ne peut pas être négatif')
}

export function capitalError(value: string): string | null {
  return nonNegativeError(value, 'Le capital ne peut pas être négatif')
}

/** Dates ISO (AAAA-MM-JJ) : l'ordre des chaines est celui des dates. */
const precedes = (issueDate: string, date: string) => Boolean(issueDate && date && date < issueDate)

export function expiryDateError(issueDate: string, expiryDate: string): string | null {
  return precedes(issueDate, expiryDate) ? 'La date d’expiration ne peut pas précéder la date d’émission' : null
}

export function dueDateError(issueDate: string, dueDate: string): string | null {
  return precedes(issueDate, dueDate) ? 'La date d’échéance ne peut pas précéder la date d’émission' : null
}

export interface DocumentErrors {
  /** Cle = EditorLine.key de la ligne fautive. */
  lines: Readonly<Record<string, string>>
  discount: string | null
  date: string | null
}

/** Erreurs d'un document de vente : remises de ligne (Z1), remise globale (Z2), expiration (Z4) ou echeance (Z5). */
export function documentErrors(input: {
  lines: readonly { key: string; discount_percent: NumericInput }[]
  discountType?: GlobalDiscountType
  discountValue?: string
  /** HT des lignes avant remise globale (absent = 0 : toute remise en montant non nulle est refusee). */
  linesHT?: number
  issueDate?: string
  expiryDate?: string
  dueDate?: string
}): DocumentErrors {
  const lines: Record<string, string> = {}
  for (const line of input.lines) {
    const error = discountPercentError(line.discount_percent)
    if (error) lines[line.key] = error
  }
  const issue = input.issueDate ?? ''
  return {
    lines,
    discount: input.discountType
      ? globalDiscountError(input.discountType, input.discountValue ?? '', input.linesHT ?? 0)
      : null,
    date: expiryDateError(issue, input.expiryDate ?? '') ?? dueDateError(issue, input.dueDate ?? ''),
  }
}

export function hasDocumentErrors(errors: DocumentErrors | null): boolean {
  return errors !== null && (Object.keys(errors.lines).length > 0 || errors.discount !== null || errors.date !== null)
}

/** Pourcentage d'une ligne de situation lu comme la charge utile : vide ou illisible = 0. */
export const progressPercent = (value: NumericInput) => parseFloat(String(value ?? '')) || 0

/** Pourcentage cumule d'une ligne de situation : au plus 100, au moins le % precedent renvoye par le serveur. */
export function progressPercentError(current: NumericInput, previous: NumericInput): string | null {
  const value = progressPercent(current)
  const floor = progressPercent(previous)
  if (value > 100) return 'Ne peut pas dépasser 100 %'
  if (value < floor) return `Ne peut pas être inférieur au % précédent (${formatRate(floor)})`
  return null
}

/**
 * Erreurs des lignes d'une situation, cle = ProgressFormLine.key de la ligne fautive. Lignes Remise
 * (remise-situations, regle 5) : C5 si le marche du devis est termine et la Remise sous 100 %, C9 sur
 * la premiere Remise du devis si ses lignes et ses Remises ont un a facturer negatif.
 */
export function progressLineErrors(
  lines: readonly (ProgressLineWithSource & { key: string; current_pct: string; previous_pct: string })[],
): Readonly<Record<string, string>> {
  const errors: Record<string, string> = {}
  for (const line of lines) {
    const error = progressPercentError(line.current_pct, line.previous_pct)
    if (error) errors[line.key] = error
  }
  const remises = lines.filter((l) => l.is_discount)
  for (const quote of new Set(remises.map((l) => l.source_quote_id))) {
    const own = remises.filter((l) => l.source_quote_id === quote)
    const quoteLines = progressQuoteLines(own[0], lines)
    if (isProgressMarketDone(quoteLines)) {
      for (const remise of own) {
        if (!errors[remise.key] && progressPercent(remise.current_pct) < 100) {
          errors[remise.key] = 'Doit être à 100 % : toutes les lignes du marché sont à 100 %'
        }
      }
    } else if ([...quoteLines, ...own].reduce((sum, l) => sum + toCents(calcProgressLine(l).amount), 0n) < 0n) {
      errors[own[0].key] ??= 'Dépasse les travaux de cette situation ; baissez le pourcentage'
    }
  }
  return errors
}
