// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Devis : types de l'API et transformations pures (parametres de liste,
// formulaire <-> charge utile). Reprend a l'identique les regles de
// l'ancienne QuotesPage ; les contrats d'API ne changent pas.

import { apiLinesToEditorLines, editorLineToPayload, emptyEditorLine, toDiscountType, type EditorLine } from './documentLines'

export { newProductPayload } from './documentLines'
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
  expiry_date?: string | null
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

/** Statuts ou le devis reste modifiable (un devis expire reste modifiable, comme un devis envoye). */
export function isQuoteEditable(status: string | undefined): boolean {
  return status === undefined || status === 'draft' || status === 'sent' || status === 'expired'
}

// ── Liste ────────────────────────────────────────────────────────────────────

/** Valeurs des filtres de colonne (cles : number, type, client, date, status). */
export type QuoteFilters = Partial<Record<'number' | 'type' | 'client', string> & Record<'date' | 'status', string[]>> & {
  /** Filtre client de l'adresse (`?client=`), distinct de la recherche texte `client`. */
  clientId?: string
}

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
  if (filters.clientId) params.client_id = filters.clientId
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
  return labels[quote.document_type] || (quote.document_type === RETIRED_QUOTE_TYPE ? RETIRED_QUOTE_TYPE_TITLE : quote.document_type)
}

/** Type de devis retire de la saisie (spec etape 7, section E). */
export const RETIRED_QUOTE_TYPE = 'attachement'
const RETIRED_QUOTE_TYPE_TITLE = 'Attachement'

/**
 * Types proposes a la saisie : sans « attachement », sauf si c'est le type enregistre du devis ouvert
 * (ajoute en fin de liste si l'organisation ne l'a pas, pour que le devis garde sa valeur).
 */
export function quoteTypeOptions(
  types: readonly { key: string; title: string }[],
  savedType: string | null,
): { value: string; label: string }[] {
  const options = types
    .filter((t) => t.key !== RETIRED_QUOTE_TYPE || t.key === savedType)
    .map((t) => ({ value: t.key, label: t.title }))
  if (savedType === RETIRED_QUOTE_TYPE && !options.some((o) => o.value === savedType)) {
    options.push({ value: RETIRED_QUOTE_TYPE, label: RETIRED_QUOTE_TYPE_TITLE })
  }
  return options
}

/** Nom du fichier d'un export PDF groupe selon le type renvoye. */
export function batchPdfFilename(contentType: string): string {
  return contentType.includes('zip') ? 'devis.zip' : 'devis.pdf'
}

/** Titre d'un devis : « Devis DV-2026-0012 » (donnee de depart et ecran charge). */
export function quoteTitle(quote: Pick<Quote, 'number'>): string {
  return `Devis ${quote.number}`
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

/** Applique un profil : profil choisi, et son pied de page s'il en a un. */
export function applyQuoteProfile(form: QuoteForm, profileId: string, profiles: readonly { id: string; footer: string | null }[]): QuoteForm {
  const profile = profiles.find((p) => p.id === profileId)
  if (!profile) return { ...form, billingProfileId: profileId }
  return { ...form, billingProfileId: profile.id, footer: profile.footer || form.footer }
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
    lines: apiLinesToEditorLines(q.lines),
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
    lines: form.lines.map((l, i) => {
      const { product_id, ...rest } = editorLineToPayload(l, i)
      return { product_id, client_product_variant_id: null, ...rest }
    }),
  }
}

export type QuotePayload = ReturnType<typeof buildQuotePayload>
