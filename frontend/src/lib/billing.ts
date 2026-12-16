// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages de vente : comptes bancaires, profils de facturation (conditions
// de paiement, mentions legales generees), taux de TVA, arrondis. Logique
// pure, memes charges utiles que les anciens ecrans.

// ── Delai de paiement ────────────────────────────────────────────────────────

export interface PaymentTerms {
  payment_terms?: number | null
  payment_term_type?: string | null
  payment_term_day?: number | null
}

/** « 30 j net », « 45 j fin de mois », « 30 j fin de mois le 15 » ; vide sans delai. */
export function paymentTermsLabel(p: PaymentTerms): string {
  if (p.payment_terms == null) return ''
  const kind =
    p.payment_term_type === 'end_of_month'
      ? 'fin de mois'
      : p.payment_term_type === 'end_of_month_the'
        ? `fin de mois${p.payment_term_day ? ` le ${p.payment_term_day}` : ''}`
        : 'net'
  return `${p.payment_terms} j ${kind}`
}

export const PAYMENT_TERM_TYPES = [
  { value: 'net', label: 'Net (date de facture + jours)' },
  { value: 'end_of_month', label: 'Fin de mois' },
  { value: 'end_of_month_the', label: 'Fin de mois le...' },
] as const

// ── Comptes bancaires ────────────────────────────────────────────────────────

export interface BankAccount {
  id: string
  label: string
  bank_name: string | null
  iban: string
  bic: string | null
  is_default: boolean
  rib_attachment_id: string | null
  rib_url: string | null
  rib_reference: string | null
}

export interface BankAccountForm {
  label: string
  bankName: string
  iban: string
  bic: string
  isDefault: boolean
}

export function bankAccountForm(a: BankAccount | null): BankAccountForm {
  return a
    ? { label: a.label, bankName: a.bank_name || '', iban: a.iban, bic: a.bic || '', isDefault: a.is_default }
    : { label: '', bankName: '', iban: '', bic: '', isDefault: false }
}

export function bankAccountErrors(f: BankAccountForm): Partial<Record<keyof BankAccountForm, string>> {
  const errors: Partial<Record<keyof BankAccountForm, string>> = {}
  if (!f.label.trim()) errors.label = 'Le libellé est requis'
  if (!f.iban.trim()) errors.iban = "L'IBAN est requis"
  return errors
}

export function bankAccountPayload(f: BankAccountForm) {
  return { label: f.label, bank_name: f.bankName || null, iban: f.iban, bic: f.bic || null, is_default: f.isDefault }
}

/** IBAN groupe par 4 pour la lecture (« FR76 3000 ... »). */
export function formatIban(iban: string): string {
  return iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()
}

// ── Profils de facturation ───────────────────────────────────────────────────

export interface BillingProfileData {
  id: string
  name: string
  bank_account_id: string | null
  bank_account_label: string | null
  bank_account_iban: string | null
  payment_terms: number
  payment_term_type: string
  payment_term_day: number | null
  payment_method: string | null
  late_penalty_rate: number | null
  discount_rate: number | null
  recovery_fee: number
  early_payment_discount: boolean
  payment_note: string | null
  legal_mentions_auto: boolean
  legal_mentions: string | null
  footer: string | null
  is_default: boolean
}

/** Profil tel qu'il arrive des documents (champs partiels, eventuellement null). */
export type BillingProfileInput = { [K in keyof BillingProfileData]?: BillingProfileData[K] | null }

export interface BillingProfileForm {
  name: string
  bankAccountId: string
  paymentTerms: string
  paymentTermType: string
  paymentTermDay: string
  paymentMethod: string
  latePenaltyRate: string
  discountRate: string
  recoveryFee: string
  earlyPaymentDiscount: boolean
  paymentNote: string
  legalMentionsAuto: boolean
  legalMentions: string
  isDefault: boolean
}

export function billingProfileForm(p: BillingProfileInput | null): BillingProfileForm {
  if (p && p.id) {
    return {
      name: p.name ?? '',
      bankAccountId: p.bank_account_id || '',
      paymentTerms: String(p.payment_terms ?? 30),
      paymentTermType: p.payment_term_type || 'net',
      paymentTermDay: p.payment_term_day ? String(p.payment_term_day) : '',
      paymentMethod: p.payment_method || '',
      latePenaltyRate: p.late_penalty_rate ? String(p.late_penalty_rate) : '',
      discountRate: p.discount_rate ? String(p.discount_rate) : '',
      recoveryFee: String(p.recovery_fee ?? 40),
      earlyPaymentDiscount: p.early_payment_discount ?? false,
      paymentNote: p.payment_note || '',
      legalMentionsAuto: p.legal_mentions_auto ?? true,
      legalMentions: p.legal_mentions || '',
      isDefault: p.is_default ?? false,
    }
  }
  return {
    name: '',
    bankAccountId: '',
    paymentTerms: '30',
    paymentTermType: 'net',
    paymentTermDay: '',
    paymentMethod: '',
    latePenaltyRate: '',
    discountRate: '',
    recoveryFee: '40.00',
    earlyPaymentDiscount: false,
    paymentNote: '',
    legalMentionsAuto: true,
    legalMentions: '',
    isDefault: false,
  }
}

const VAT_MENTIONS: Record<string, string> = {
  encaissements: 'TVA acquittée sur les encaissements.',
  debits: 'TVA acquittée sur les débits.',
  non_assujetti: 'TVA non applicable, art. 293 B du CGI.',
  franchise: 'TVA non applicable, art. 293 B du CGI.',
}

/** Regime de TVA des mentions : franchise si l'organisation n'a pas de TVA, sinon son exigibilite. */
export function effectiveVatRegime(vatRegime: string | null | undefined, vatExigibility: string | null | undefined): string {
  return vatRegime === 'none' ? 'franchise' : vatExigibility || 'encaissements'
}

export function vatRegimeLabel(vatRegime: string | null | undefined, vatExigibility: string | null | undefined): string {
  if (vatRegime === 'none') return 'Franchise en base (art. 293 B du CGI)'
  return vatExigibility === 'debits' ? 'TVA sur les débits' : 'TVA sur les encaissements'
}

const fixed2 = (n: number) => n.toFixed(2)

/** Mentions legales generees (mode automatique), une par ligne. */
export function buildLegalMentions(o: { vatRegime: string; latePenaltyRate: string; recoveryFee: string; earlyDiscount: boolean; discountRate: string }): string {
  const lines: string[] = [VAT_MENTIONS[o.vatRegime] || VAT_MENTIONS.encaissements]
  const penalty = parseFloat(o.latePenaltyRate)
  lines.push(
    penalty > 0
      ? `En cas de retard de paiement, une pénalité de ${fixed2(penalty)} % annuel sera exigible à compter du jour suivant la date d'échéance (art. L.441-10 du Code de Commerce).`
      : "En cas de retard de paiement, une pénalité égale à 3 fois le taux d'intérêt légal en vigueur sera exigible à compter du jour suivant la date d'échéance (art. L.441-10 du Code de Commerce).",
  )
  const fee = parseFloat(o.recoveryFee)
  if (fee > 0) {
    lines.push(
      `Conformément à l'article D.441-5 du Code de Commerce, tout retard de paiement entraîne de plein droit une indemnité forfaitaire pour frais de recouvrement de ${fixed2(fee)} €.`,
    )
  }
  const discount = parseFloat(o.discountRate)
  lines.push(o.earlyDiscount && discount > 0 ? `Escompte pour paiement anticipé : ${fixed2(discount)} %.` : "Pas d'escompte pour paiement anticipé.")
  return lines.join('\n')
}

export function legalMentionsFor(f: BillingProfileForm, vatRegime: string): string {
  return buildLegalMentions({ vatRegime, latePenaltyRate: f.latePenaltyRate, recoveryFee: f.recoveryFee, earlyDiscount: f.earlyPaymentDiscount, discountRate: f.discountRate })
}

/** Bascule du mode automatique : manuel = texte genere recopie pour etre retouche. */
export function toggleLegalAuto(f: BillingProfileForm, auto: boolean, vatRegime: string): BillingProfileForm {
  return { ...f, legalMentionsAuto: auto, legalMentions: auto ? '' : legalMentionsFor(f, vatRegime) }
}

/** Charge utile de POST /billing/profiles et PATCH /billing/profiles/{id}. */
export function billingProfilePayload(f: BillingProfileForm, vatRegime: string) {
  return {
    name: f.name,
    bank_account_id: f.bankAccountId || null,
    payment_terms: parseInt(f.paymentTerms) || 30,
    payment_term_type: f.paymentTermType,
    payment_term_day: f.paymentTermType === 'end_of_month_the' && f.paymentTermDay ? parseInt(f.paymentTermDay) : null,
    payment_method: f.paymentMethod || null,
    late_penalty_rate: f.latePenaltyRate ? parseFloat(f.latePenaltyRate) : null,
    discount_rate: f.discountRate ? parseFloat(f.discountRate) : null,
    recovery_fee: parseFloat(f.recoveryFee) || 40,
    early_payment_discount: f.earlyPaymentDiscount,
    payment_note: f.paymentNote || null,
    legal_mentions_auto: f.legalMentionsAuto,
    legal_mentions: f.legalMentionsAuto ? legalMentionsFor(f, vatRegime) : f.legalMentions || null,
    is_default: f.isDefault,
  }
}

// ── Taux de TVA ──────────────────────────────────────────────────────────────

export interface VatRateItem {
  rate: string
  label: string
}

/** Liste envoyee a PATCH /billing/vat-rates : taux vides retires. */
export function cleanVatRates(rates: readonly VatRateItem[]): VatRateItem[] {
  return rates.filter((r) => r.rate.trim())
}

/** Remplace (index) ou ajoute (index null) un taux. */
export function upsertVatRate(rates: readonly VatRateItem[], index: number | null, item: VatRateItem): VatRateItem[] {
  return index === null ? [...rates, item] : rates.map((r, i) => (i === index ? item : r))
}

/** Retire un taux ; le dernier taux ne peut pas etre retire (regle d'origine). */
export function removeVatRate(rates: readonly VatRateItem[], index: number): VatRateItem[] {
  return rates.length <= 1 ? [...rates] : rates.filter((_, i) => i !== index)
}

// ── Arrondis ─────────────────────────────────────────────────────────────────

export interface RoundingConfig {
  quantity_display: number
  quantity_calc: number
  unit_price_display: number
  unit_price_calc: number
}

export const ROUNDING_FIELDS: readonly { key: keyof RoundingConfig; label: string }[] = [
  { key: 'quantity_display', label: 'Quantité - affichage' },
  { key: 'quantity_calc', label: 'Quantité - calcul' },
  { key: 'unit_price_display', label: 'Prix unitaire - affichage' },
  { key: 'unit_price_calc', label: 'Prix unitaire - calcul' },
]

export const DECIMAL_OPTIONS = [0, 1, 2, 3, 4, 5, 6].map((n) => ({
  value: String(n),
  label: `${n === 0 ? '1' : `0,${'0'.repeat(n - 1)}1`} (${n} décimale${n > 1 ? 's' : ''})`,
}))

// ── Profil par defaut d'un nouveau document ──────────────────────────────────

/**
 * Profil par defaut applique a l'arrivee des profils (docs/usine/fluidite/spec.md, B1.6) :
 * `apply` pose le profil sur la base de comparaison, qui devient la nouvelle base ;
 * chaque champ que la personne a modifie par rapport a l'ancienne base est garde,
 * les autres sont pris de la nouvelle. Sans profil par defaut : rien ne change.
 */
export function seedDefaultProfile<F extends object>(
  form: F,
  baseline: F,
  profiles: readonly { id: string; is_default?: boolean | null }[],
  apply: (form: F, profileId: string) => F,
): { form: F; baseline: F } {
  const def = profiles.find((p) => p.is_default)
  if (!def) return { form, baseline }
  const next = apply(baseline, def.id)
  const merged = { ...form }
  for (const key of Object.keys(next) as (keyof F)[]) {
    if (JSON.stringify(form[key]) === JSON.stringify(baseline[key])) merged[key] = next[key]
  }
  return { form: merged, baseline: next }
}
