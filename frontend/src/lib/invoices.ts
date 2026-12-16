// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Factures : types de l'API et transformations pures (parametres de liste,
// filtres locaux, formulaire <-> charge utile, profil de facturation).
// Reprend les regles de l'ancienne InvoicesPage ; les contrats d'API ne changent pas.

import { seedDefaultProfile } from './billing'
import {
  apiLinesToEditorLines,
  editorLineToPayload,
  emptyEditorLine,
  toDiscountType,
  type ApiDocumentLine,
  type EditorLine,
} from './documentLines'
import { execTypeLabel } from './executions'
import { toAmount, type GlobalDiscountType } from './money'

// ── Types de l'API ───────────────────────────────────────────────────────────

/** Montant Decimal : chaine JSON ("12.50") ou nombre. */
type ApiAmount = number | string

export interface Invoice {
  id: string
  number: string | null
  proforma_number: string | null
  client_name: string | null
  is_credit_note: boolean
  is_situation: boolean
  situation_number: number | null
  status: string
  issue_date: string
  due_date: string | null
  subtotal_ht: ApiAmount
  total_ttc: ApiAmount
  amount_paid: ApiAmount
  created_at: string | null
  /** Document d'execution source : null ensemble sans source lisible (absente, supprimee, autre organisation). */
  execution_document_id: string | null
  execution_document_type: string | null
  execution_document_number: string | null
}

export interface BankDetails {
  iban?: string
  bic?: string
  bank_name?: string
}

export interface InvoiceDetail extends Invoice {
  client_id: string
  quote_id: string | null
  /** Avoir : facture d'origine. */
  credit_note_for?: string | null
  contract_id: string | null
  billing_profile_id: string | null
  total_vat: ApiAmount
  discount_type: string
  discount_value: ApiAmount
  payment_terms: number
  payment_method: string | null
  customer_reference: string | null
  purchase_order_number: string | null
  notes: string | null
  footer: string | null
  bank_details: BankDetails | null
  /** Brouillon : motif choisi ; validee : motif effectif fige. */
  vat_exemption_reason?: string | null
  /** Brouillon : reference saisie pour `exempt` ; validee : mention figee. */
  vat_exemption_text?: string | null
  lines: ApiDocumentLine[]
}

export interface InvoiceListResponse {
  items: Invoice[]
  total: number
}

/** Taille de page du serveur pour /invoices (valeur par defaut de l'API). */
export const INVOICE_PAGE_SIZE = 25

/** Seul un brouillon se modifie (obligation legale). */
export function isInvoiceEditable(status: string | undefined): boolean {
  return status === undefined || status === 'draft'
}

/** Actions de suivi disponibles selon le statut (regles de l'ancien ecran). */
export function invoiceActions(status: string) {
  return {
    send: status === 'validated',
    markPaid: ['sent', 'partial', 'overdue'].includes(status),
    creditNote: !['draft', 'validated', 'cancelled'].includes(status),
  }
}

/** N° affiche : numero definitif, sinon numero de proforma, sinon vide. */
export function invoiceNumber(inv: Pick<Invoice, 'number' | 'proforma_number'>): string {
  return inv.number || inv.proforma_number || ''
}

/** Designation dans une phrase : numero, sinon « la facture ». */
export function invoiceRef(inv: Pick<Invoice, 'number' | 'proforma_number'>): string {
  return invoiceNumber(inv) || 'la facture'
}

/** Nom accessible du telechargement du PDF d'une ligne de la liste. */
export function invoicePdfLabel(inv: Pick<Invoice, 'number' | 'proforma_number'>): string {
  return `Télécharger le PDF de ${invoiceRef(inv)}`
}

/** Nom du PDF d'une ligne de la liste. */
export function invoicePdfName(inv: Pick<Invoice, 'number' | 'proforma_number'>): string {
  return `${inv.number || inv.proforma_number || 'facture'}.pdf`
}

/** « Situation SA-2026-0004 » ; null sans type ou sans numero. Libelle du registre EXEC_TYPES. */
export function invoiceSourceLabel(
  invoice: Pick<Invoice, 'execution_document_type' | 'execution_document_number'>,
): string | null {
  const { execution_document_type: type, execution_document_number: number } = invoice
  return type && number ? `${execTypeLabel(type)} ${number}` : null
}

export function invoiceTypeLabel(inv: Pick<Invoice, 'is_credit_note'>): string {
  return inv.is_credit_note ? 'Avoir' : 'Facture'
}

/** Titre : « Facture FA-... », « Facture PF-... » (brouillon), « Avoir AV-... » (donnee de depart et ecran charge). */
export function invoiceTitle(inv: Pick<Invoice, 'is_credit_note' | 'number' | 'proforma_number'>): string {
  return `${invoiceTypeLabel(inv)} ${invoiceNumber(inv)}`.trim()
}

/** Nom du fichier d'un export PDF groupe selon le type renvoye. */
export function invoiceBatchPdfFilename(contentType: string): string {
  return contentType.includes('zip') ? 'factures.zip' : 'facture.pdf'
}

// ── Liste ────────────────────────────────────────────────────────────────────

export type PaymentFilter = '' | 'no' | 'partial' | 'yes'

export interface InvoiceFilters {
  number?: string
  /** 'false' : factures, 'true' : avoirs. */
  type?: string
  client?: string
  /** Filtre client de l'adresse (`?client=`), distinct de la recherche texte `client`. */
  clientId?: string
  date?: string[]
  payment?: string
  status?: string[]
}

export interface InvoiceListQuery {
  page: number
  filters: InvoiceFilters
  archived: boolean
  assigned: 'me' | 'all'
}

/** Parametres de GET /invoices, exactement ceux de l'ancienne page. */
export function buildInvoiceListParams({ page, filters, archived, assigned }: InvoiceListQuery): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = { page }
  if (filters.number) params.search = filters.number
  if (filters.type) params.is_credit_note = filters.type === 'true'
  if (filters.client) params.client_search = filters.client
  if (filters.clientId) params.client_id = filters.clientId
  if (filters.date?.[0]) params.date_from = filters.date[0]
  if (filters.date?.[1]) params.date_to = filters.date[1]
  if (filters.status?.length === 1) params.status = filters.status[0]
  if (archived) params.archived = true
  if (assigned === 'me') params.assigned_to = 'me'
  return params
}

/**
 * Filtres appliques a la page recue : plusieurs statuts, et etat de paiement
 * (Non : rien paye ; Partiellement : paye > 0 et < TTC ; Oui : paye >= TTC > 0).
 * Les montants sont relus en nombres (l'API envoie des chaines).
 */
export function filterInvoices(items: readonly Invoice[], filters: InvoiceFilters): Invoice[] {
  let rows = [...items]
  const statuses = filters.status ?? []
  if (statuses.length > 1) rows = rows.filter((inv) => statuses.includes(inv.status))
  const paid = (inv: Invoice) => toAmount(inv.amount_paid)
  const ttc = (inv: Invoice) => toAmount(inv.total_ttc)
  if (filters.payment === 'no') rows = rows.filter((inv) => paid(inv) === 0)
  else if (filters.payment === 'partial') rows = rows.filter((inv) => paid(inv) > 0 && paid(inv) < ttc(inv))
  else if (filters.payment === 'yes') rows = rows.filter((inv) => paid(inv) >= ttc(inv) && ttc(inv) > 0)
  return rows
}

// ── Formulaire ───────────────────────────────────────────────────────────────

export interface InvoiceForm {
  clientId: string
  issueDate: string
  dueDate: string
  billingProfileId: string
  paymentMethod: string
  paymentTerms: number
  discountType: GlobalDiscountType
  discountValue: string
  customerReference: string
  purchaseOrderNumber: string
  notes: string
  footer: string
  bankDetails: BankDetails | null
  vatExemptionReason: string
  vatExemptionText: string
  lines: EditorLine[]
}

export function emptyInvoiceForm(today: string): InvoiceForm {
  return {
    clientId: '',
    issueDate: today,
    dueDate: '',
    billingProfileId: '',
    paymentMethod: '',
    paymentTerms: 30,
    discountType: 'none',
    discountValue: '0',
    customerReference: '',
    purchaseOrderNumber: '',
    notes: '',
    footer: '',
    bankDetails: null,
    vatExemptionReason: '',
    vatExemptionText: '',
    lines: [emptyEditorLine()],
  }
}

export function invoiceToForm(inv: InvoiceDetail): InvoiceForm {
  return {
    clientId: inv.client_id,
    issueDate: inv.issue_date,
    dueDate: inv.due_date || '',
    billingProfileId: inv.billing_profile_id || '',
    paymentMethod: inv.payment_method || '',
    paymentTerms: inv.payment_terms,
    discountType: toDiscountType(inv.discount_type),
    discountValue: String(inv.discount_value),
    customerReference: inv.customer_reference || '',
    purchaseOrderNumber: inv.purchase_order_number || '',
    notes: inv.notes || '',
    footer: inv.footer || '',
    bankDetails: inv.bank_details || null,
    vatExemptionReason: inv.vat_exemption_reason || '',
    vatExemptionText: inv.vat_exemption_text || '',
    lines: apiLinesToEditorLines(inv.lines),
  }
}

/**
 * "2026-12-10" + n jours, en calendrier pur (UTC) : l'ancienne version passait
 * par l'heure locale et pouvait perdre un jour au passage a l'heure d'ete.
 */
export function addDays(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (!m) return isoDate
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days))
  return d.toISOString().slice(0, 10)
}

/** Profil de facturation (champs utilises par les factures). */
export interface InvoiceProfile {
  id: string
  footer: string | null
  payment_terms?: number | null
  payment_method?: string | null
  bank_account_iban?: string | null
  bank_account_bic?: string | null
  bank_account_bank_name?: string | null
}

/**
 * Application d'un profil : pied de page, mode et delai de reglement s'ils
 * sont renseignes (echeance = emission + delai), coordonnees bancaires du
 * profil ou aucune. Profil inconnu : seul l'identifiant change.
 */
export function applyInvoiceProfile(form: InvoiceForm, profileId: string, profiles: readonly InvoiceProfile[]): InvoiceForm {
  const p = profiles.find((x) => x.id === profileId)
  if (!p) return { ...form, billingProfileId: profileId }
  const next: InvoiceForm = { ...form, billingProfileId: p.id }
  if (p.footer) next.footer = p.footer
  if (p.payment_method) next.paymentMethod = p.payment_method
  if (p.payment_terms != null) {
    next.paymentTerms = p.payment_terms
    next.dueDate = addDays(form.issueDate, p.payment_terms)
  }
  next.bankDetails = p.bank_account_iban
    ? { iban: p.bank_account_iban, bic: p.bank_account_bic || undefined, bank_name: p.bank_account_bank_name || undefined }
    : null
  return next
}

/**
 * Nouvelle facture a l'arrivee des profils (docs/usine/fluidite/spec.md, B1.6) :
 * profil par defaut applique en entier sur les champs non saisis ; si le delai
 * vient du profil, echeance = date d'emission du formulaire + delai.
 */
export function seedInvoiceProfile(
  form: InvoiceForm,
  baseline: InvoiceForm,
  profiles: readonly (InvoiceProfile & { is_default?: boolean | null })[],
): { form: InvoiceForm; baseline: InvoiceForm } {
  const seeded = seedDefaultProfile(form, baseline, profiles, (f, id) => applyInvoiceProfile(f, id, profiles))
  const def = profiles.find((p) => p.is_default)
  if (def?.payment_terms == null || form.paymentTerms !== baseline.paymentTerms) return seeded
  return { ...seeded, form: { ...seeded.form, dueDate: addDays(seeded.form.issueDate, seeded.form.paymentTerms) } }
}

/** Changement de date d'emission : echeance recalculee si un delai est connu. */
export function changeIssueDate(form: InvoiceForm, issueDate: string): InvoiceForm {
  return { ...form, issueDate, dueDate: form.paymentTerms > 0 ? addDays(issueDate, form.paymentTerms) : form.dueDate }
}

/** Corps de POST /invoices et PATCH /invoices/{id}. */
export function buildInvoicePayload(form: InvoiceForm) {
  return {
    client_id: form.clientId,
    issue_date: form.issueDate,
    due_date: form.dueDate || null,
    payment_terms: form.paymentTerms,
    payment_method: form.paymentMethod || null,
    billing_profile_id: form.billingProfileId || null,
    customer_reference: form.customerReference || null,
    purchase_order_number: form.purchaseOrderNumber || null,
    discount_type: form.discountType,
    discount_value: parseFloat(form.discountValue) || 0,
    notes: form.notes || null,
    footer: form.footer || null,
    bank_details: form.bankDetails || null,
    vat_exemption_reason: form.vatExemptionReason || null,
    vat_exemption_text: form.vatExemptionReason === 'exempt' ? form.vatExemptionText : null,
    lines: form.lines.map(editorLineToPayload),
  }
}

export type InvoicePayload = ReturnType<typeof buildInvoicePayload>

// ── Motif de la TVA a 0 % ────────────────────────────────────────────────────

/** Motifs proposes a l'ecran, dans l'ordre de la spec (`franchise` n'est jamais choisi). */
export const VAT_EXEMPTION_OPTIONS = [
  { value: 'reverse_charge', label: 'Autoliquidation' },
  { value: 'intra_eu_goods', label: "Livraison de biens dans un autre pays de l'UE" },
  { value: 'export_goods', label: "Exportation de biens hors de l'UE" },
  { value: 'exempt', label: 'Autre opération exonérée' },
] as const

const FRANCHISE_LABEL = 'Franchise en base de TVA'
/** Borne du serveur (Pydantic, en caracteres). */
const REFERENCE_MAX = 300

/** Libelle d'un motif d'API ; vide sans motif. */
export function vatExemptionLabel(reason: string): string {
  if (reason === 'franchise') return FRANCHISE_LABEL
  return VAT_EXEMPTION_OPTIONS.find((o) => o.value === reason)?.label ?? ''
}

export interface VatExemptionInput {
  lines: readonly Pick<EditorLine, 'vat_rate'>[]
  reason: string
  text: string
  /** Structure en franchise en base (`vat_regime = 'none'`). */
  franchise: boolean
  /** Facture emise : motif fige, relu tel quel. */
  readOnly: boolean
}

/**
 * Champ du motif : visible des qu'une ligne envoyee est a 0 % (regle de la
 * charge utile et du serveur) ; lecture seule si la facture est emise ou la
 * structure en franchise. `error` bloque « Valider », `referenceError` bloque
 * aussi « Enregistrer » (le serveur refuserait plus de 300 caracteres).
 */
export function vatExemptionState({ lines, reason, text, franchise, readOnly }: VatExemptionInput) {
  const visible = lines.some((l) => (parseFloat(l.vat_rate) || 0) === 0)
  const effective = !readOnly && franchise ? 'franchise' : reason
  const editing = visible && !readOnly && !franchise
  const showReference = effective === 'exempt'
  let error: string | null = null
  if (editing && !reason) error = 'Choisissez le motif de la TVA à 0 % pour valider la facture.'
  else if (editing && showReference && !text.trim()) error = "Indiquez la référence de l'exonération pour valider la facture."
  const referenceError =
    !readOnly && reason === 'exempt' && [...text].length > REFERENCE_MAX
      ? `La référence de l'exonération ne peut pas dépasser ${REFERENCE_MAX} caractères.`
      : null
  return { visible, readOnly: !editing, label: vatExemptionLabel(effective), showReference, error, referenceError }
}

export type VatExemptionState = ReturnType<typeof vatExemptionState>
