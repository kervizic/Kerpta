// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Devis : types de l'API et transformations pures (parametres de liste,
// formulaire <-> charge utile). Reprend a l'identique les regles de
// l'ancienne QuotesPage ; les contrats d'API ne changent pas.

import { emptyEditorLine, type EditorLine } from './documentLines'
import type { GlobalDiscountType } from './money'

// ── Types de l'API ───────────────────────────────────────────────────────────

export interface Quote {
  id: string
  number: string
  client_name: string | null
  document_type: string
  is_avenant: boolean
  avenant_number: number | null
  status: string
  issue_date: string
  subtotal_ht: number
  total_ttc: number
  created_at: string
}

export interface QuoteLine {
  id: string
  product_id: string | null
  reference: string | null
  description: string | null
  quantity: number
  unit: string | null
  unit_price: number
  vat_rate: number
  discount_percent: number
  total_ht: number
  total_vat: number
}

export interface QuoteDetail extends Quote {
  client_id: string
  show_quantity: boolean
  contract_id: string | null
  bpu_source_id: string | null
  billing_profile_id: string | null
  expiry_date: string | null
  total_vat: number
  discount_type: string
  discount_value: number
  notes: string | null
  footer: string | null
  lines: QuoteLine[]
}

export interface QuoteListResponse {
  items: Quote[]
  total: number
}

/** Taille de page du serveur pour /quotes (valeur par defaut de l'API). */
export const QUOTE_PAGE_SIZE = 25

/** Statuts ou le devis reste modifiable. */
export function isQuoteEditable(status: string | undefined): boolean {
  return status === undefined || status === 'draft' || status === 'sent'
}

// ── Liste ────────────────────────────────────────────────────────────────────

/** Valeurs des filtres de colonne (cles : number, type, client, date, status). */
export type QuoteFilters = Partial<Record<'number' | 'type' | 'client', string> & Record<'date' | 'status', string[]>>

export interface QuoteListQuery {
  page: number
  filters: QuoteFilters
  archived: boolean
  assigned: 'me' | 'all'
}

/** Parametres de GET /quotes, exactement ceux de l'ancienne page. */
export function buildQuoteListParams({ page, filters, archived, assigned }: QuoteListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page }
  if (filters.number) params.search = filters.number
  if (filters.type) params.document_type = filters.type
  if (filters.client) params.client_search = filters.client
  if (filters.date?.[0]) params.date_from = filters.date[0]
  if (filters.date?.[1]) params.date_to = filters.date[1]
  // Un seul statut : filtre serveur. Plusieurs : filtre local (filterByStatuses).
  if (filters.status?.length === 1) params.status = filters.status[0]
  if (archived) params.archived = 'true'
  if (assigned === 'me') params.assigned_to = 'me'
  return params
}

/** Plusieurs statuts coches : filtrage de la page recue (comportement d'origine). */
export function filterByStatuses(items: readonly Quote[], statuses: readonly string[] | undefined): Quote[] {
  if (!statuses || statuses.length <= 1) return [...items]
  return items.filter((q) => statuses.includes(q.status))
}

/** Libelle de type : « Avenant n°X » ou titre du type de document. */
export function quoteTypeLabel(quote: Pick<Quote, 'is_avenant' | 'avenant_number' | 'document_type'>, labels: Record<string, string>): string {
  if (quote.is_avenant) return `Avenant n°${quote.avenant_number}`
  return labels[quote.document_type] || quote.document_type
}

/** Nom du fichier d'un export PDF groupe selon le type renvoye. */
export function batchPdfFilename(contentType: string): string {
  return contentType.includes('zip') ? 'devis.zip' : 'devis.pdf'
}

// ── Formulaire ───────────────────────────────────────────────────────────────

export interface QuoteForm {
  clientId: string
  documentType: string
  issueDate: string
  expiryDate: string
  billingProfileId: string
  discountType: GlobalDiscountType
  discountValue: string
  notes: string
  footer: string
  lines: EditorLine[]
}

export function emptyQuoteForm(today: string): QuoteForm {
  return {
    clientId: '',
    documentType: 'devis',
    issueDate: today,
    expiryDate: '',
    billingProfileId: '',
    discountType: 'none',
    discountValue: '0',
    notes: '',
    footer: '',
    lines: [emptyEditorLine()],
  }
}

function toDiscountType(value: string): GlobalDiscountType {
  return value === 'percent' || value === 'fixed' ? value : 'none'
}

/** Devis charge -> formulaire (aucune ligne -> une ligne vide). */
export function quoteToForm(q: QuoteDetail): QuoteForm {
  return {
    clientId: q.client_id,
    documentType: q.document_type,
    issueDate: q.issue_date,
    expiryDate: q.expiry_date || '',
    billingProfileId: q.billing_profile_id || '',
    discountType: toDiscountType(q.discount_type),
    discountValue: String(q.discount_value),
    notes: q.notes || '',
    footer: q.footer || '',
    lines:
      q.lines.length > 0
        ? q.lines.map((l) => ({
            key: l.id,
            product_id: l.product_id,
            reference: l.reference || '',
            description: l.description || '',
            quantity: String(l.quantity),
            unit: l.unit || '',
            unit_price: String(l.unit_price),
            vat_rate: String(l.vat_rate),
            discount_percent: String(l.discount_percent),
          }))
        : [emptyEditorLine()],
  }
}

/** Corps de POST /catalog/products pour une ligne saisie sans article. */
export function newProductPayload(line: EditorLine) {
  const [name, ...rest] = line.description.split('\n')
  return {
    name,
    description: rest.length > 0 ? rest.join('\n') : undefined,
    unit: line.unit || undefined,
    unit_price: parseFloat(line.unit_price) || undefined,
    vat_rate: parseFloat(line.vat_rate) || 20,
    reference: line.reference || undefined,
    is_in_catalog: false,
  }
}

/** Corps de POST /quotes et PATCH /quotes/{id}. */
export function buildQuotePayload(form: QuoteForm) {
  return {
    client_id: form.clientId,
    document_type: form.documentType,
    issue_date: form.issueDate,
    expiry_date: form.expiryDate || null,
    billing_profile_id: form.billingProfileId || null,
    discount_type: form.discountType,
    discount_value: parseFloat(form.discountValue) || 0,
    notes: form.notes || null,
    footer: form.footer || null,
    lines: form.lines.map((l, i) => ({
      product_id: l.product_id,
      client_product_variant_id: null,
      position: i,
      reference: l.reference || null,
      description: l.description || null,
      quantity: parseFloat(l.quantity) || 1,
      unit: l.unit || null,
      unit_price: parseFloat(l.unit_price) || 0,
      vat_rate: parseFloat(l.vat_rate) || 0,
      discount_percent: parseFloat(l.discount_percent) || 0,
    })),
  }
}

export type QuotePayload = ReturnType<typeof buildQuotePayload>
