// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Import IA : types de l'API, liste, formulaire <-> charges utiles
// (sauvegarde automatique, validation, import catalogue) et mapping des
// lignes extraites vers les lignes du document final (catalogue, article
// client, ligne de devis, saisie libre ; plusieurs lignes par ligne IA).
// Routes : backend/app/api/routes/document_imports.py, quotes.py (/quotes/lines).
// Logique reprise a l'identique de l'ancienne ImportsPage et de LineMapper.

import type { Tone } from './status'

type ApiAmount = number | string

// ── Types de l'API ───────────────────────────────────────────────────────────

export interface ImportLine {
  id?: string
  position: number
  extracted_designation: string | null
  extracted_description: string | null
  extracted_reference: string | null
  extracted_quantity: ApiAmount | null
  extracted_unit: string | null
  extracted_unit_price: ApiAmount | null
  extracted_vat_rate: ApiAmount | null
  extracted_total_ht: ApiAmount | null
  match_confidence: ApiAmount | null
  match_status?: string | null
  import_action?: string | null
}

export interface ImportItem {
  id: string
  source_filename: string | null
  source_file_url: string | null
  extracted_doc_type: string | null
  extracted_emetteur_name: string | null
  extracted_emetteur_siret: string | null
  extracted_emetteur_siren: string | null
  extracted_emetteur_tva: string | null
  extracted_emetteur_address: string | null
  extracted_destinataire_name: string | null
  extracted_destinataire_siret: string | null
  extracted_destinataire_siren: string | null
  extracted_destinataire_tva: string | null
  extracted_destinataire_address: string | null
  extracted_doc_number: string | null
  extracted_doc_date: string | null
  extracted_doc_due_date: string | null
  extracted_reference: string | null
  extracted_order_number: string | null
  extracted_total_ht: ApiAmount | null
  extracted_total_tva: ApiAmount | null
  extracted_total_ttc: ApiAmount | null
  extracted_iban: string | null
  extracted_payment_mode: string | null
  extracted_currency: string | null
  extracted_json: Record<string, unknown> | null
  prompt_sent: string | null
  confidence: ApiAmount | null
  model_used: string | null
  tokens_in: number | null
  tokens_out: number | null
  extraction_duration_ms: number | null
  status: string
  extraction_status: string | null
  error_message: string | null
  target_type: string | null
  client_id: string | null
  created_at: string
  lines?: ImportLine[]
}

export interface ImportListResponse {
  items: ImportItem[]
  total: number
}

/** Nombre (ou null) depuis un Decimal JSON ("12.50") ou un nombre. */
export function num(v: ApiAmount | null | undefined): number | null {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

// ── Types de document ────────────────────────────────────────────────────────

export const DOC_TYPE_OPTIONS = [
  { value: 'facture', label: 'Facture' },
  { value: 'avoir', label: 'Avoir' },
  { value: 'devis', label: 'Devis' },
  { value: 'pro_forma', label: 'Proforma' },
  { value: 'bon_commande', label: 'Bon de commande' },
  { value: 'bon_livraison', label: 'Bon de livraison' },
  { value: 'releve', label: 'Relevé' },
  { value: 'acompte', label: 'Acompte' },
] as const

/** Libelle d'un type (code brut si inconnu, '' si absent). */
export function docTypeLabel(type: string | null | undefined): string {
  if (!type) return ''
  return DOC_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type
}

/** Type de document -> type de document cree a la validation. */
export function docTypeToTarget(docType: string): 'invoice' | 'quote' | 'order' {
  if (['facture', 'avoir', 'releve', 'acompte'].includes(docType)) return 'invoice'
  if (['devis', 'pro_forma'].includes(docType)) return 'quote'
  return 'order'
}

// ── Liste ────────────────────────────────────────────────────────────────────

export const IMPORT_PAGE_SIZE = 25

export interface ImportListQuery {
  page: number
  search: string
  statuses: readonly string[]
}

/** GET /imports : un seul statut filtre cote serveur, plusieurs filtres ensuite sur la page. */
export function buildImportListParams({ page, search, statuses }: ImportListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page, page_size: IMPORT_PAGE_SIZE }
  if (search.trim()) params.search = search.trim()
  if (statuses.length === 1) params.status = statuses[0]
  return params
}

export function filterImportsByStatus(items: readonly ImportItem[], statuses: readonly string[]): ImportItem[] {
  return statuses.length > 1 ? items.filter((i) => statuses.includes(i.status)) : [...items]
}

export function isExtracting(item: Pick<ImportItem, 'extraction_status'>): boolean {
  return item.extraction_status === 'uploading' || item.extraction_status === 'extracting'
}

/** Etat affiche : extraction en cours, erreur d'extraction, sinon statut utilisateur. */
export function importState(item: Pick<ImportItem, 'extraction_status' | 'status'>): { label: string; tone: Tone } | null {
  if (isExtracting(item)) return { label: 'Extraction en cours…', tone: 'info' }
  if (item.extraction_status === 'error') return { label: 'Erreur', tone: 'danger' }
  return null
}

/** Confiance de l'IA : >= 80 % succes, >= 50 % avertissement, sinon danger ; absente : libelle vide. */
export function confidenceInfo(confidence: ApiAmount | null | undefined): { label: string; tone: Tone } {
  const c = num(confidence)
  if (c == null) return { label: '', tone: 'neutral' }
  const label = `${Math.round(c * 100)} %`
  if (c >= 0.8) return { label, tone: 'success' }
  if (c >= 0.5) return { label, tone: 'warning' }
  return { label, tone: 'danger' }
}

// ── Formulaire « Vos informations » ──────────────────────────────────────────

export interface ImportForm {
  docType: string
  clientId: string
  docNumber: string
  docDate: string
  docDueDate: string
  docRef: string
  docOrderNumber: string
}

/** Valeurs initiales : celles extraites par l'IA (et le client deja rattache). */
export function importToForm(d: ImportItem): ImportForm {
  return {
    docType: d.extracted_doc_type || '',
    clientId: d.client_id || '',
    docNumber: d.extracted_doc_number || '',
    docDate: d.extracted_doc_date || '',
    docDueDate: d.extracted_doc_due_date || '',
    docRef: d.extracted_reference || '',
    docOrderNumber: d.extracted_order_number || '',
  }
}

/** N° de commande masque pour un bon de commande (c'est son propre numero). */
export function showOrderNumber(docType: string): boolean {
  return docType !== 'bon_commande'
}

function documentBlock(f: ImportForm) {
  return {
    document: {
      numero: f.docNumber || null,
      date_emission: f.docDate || null,
      date_echeance: f.docDueDate || null,
      reference: f.docRef || null,
      numero_commande: f.docOrderNumber || null,
    },
    meta: { type_document: f.docType || null },
  }
}

function mappedToJson(lines: readonly MappedLine[], withQuoteId: boolean) {
  return lines.map((ml, i) => ({
    position: i,
    source: ml.source,
    source_id: ml.source_id,
    ...(withQuoteId ? { quote_id: ml.quote_id } : {}),
    description: ml.description,
    quantite: ml.quantity,
    unite: ml.unit,
    prix_unitaire_ht: ml.unit_price,
    taux_tva: ml.vat_rate,
    remise_pourcent: ml.discount_percent,
    product_id: ml.product_id,
  }))
}

/**
 * PATCH /imports/{id} (sauvegarde automatique) : champs vides omis ;
 * corrected_json seulement si au moins une ligne est mappee.
 */
export function buildImportPatch(f: ImportForm, mapped: readonly MappedLine[] | null) {
  return {
    doc_type: f.docType || undefined,
    client_id: f.clientId || undefined,
    doc_number: f.docNumber || undefined,
    doc_date: f.docDate || undefined,
    doc_due_date: f.docDueDate || undefined,
    reference: f.docRef || undefined,
    order_number: f.docOrderNumber || undefined,
    ...(mapped && mapped.length > 0 ? { corrected_json: { ...documentBlock(f), lignes: mappedToJson(mapped, true) } } : {}),
  }
}

/** Devis d'origine des lignes mappees (uniques, dans l'ordre d'apparition). */
export function quoteIdsFromMapped(mapped: readonly MappedLine[] | null): string[] {
  if (!mapped) return []
  return [...new Set(mapped.filter((ml) => ml.source === 'quote_line' && ml.quote_id).map((ml) => ml.quote_id as string))]
}

/**
 * POST /imports/{id}/validate {action: "create"}. Les lignes mappees (meme
 * aucune) remplacent les lignes extraites : le backend cree le document depuis
 * corrected_json seul.
 */
export function buildValidatePayload(f: ImportForm, d: Pick<ImportItem, 'extracted_doc_type'>, mapped: readonly MappedLine[] | null) {
  const quoteIds = quoteIdsFromMapped(mapped)
  return {
    action: 'create' as const,
    target_type: docTypeToTarget(f.docType || d.extracted_doc_type || 'bon_commande'),
    client_id: f.clientId || null,
    corrected_json: { ...documentBlock(f), ...(mapped ? { lignes: mappedToJson(mapped, false) } : {}) },
    quote_ids: quoteIds.length > 0 ? quoteIds : null,
  }
}

// ── Mapping des lignes ───────────────────────────────────────────────────────

export type MappedSource = 'catalog' | 'client_product' | 'quote_line' | 'free'

/** Ligne du document final (une ou plusieurs par ligne IA). */
export interface MappedLine {
  source: MappedSource
  source_id: string | null
  source_label: string | null
  quote_id: string | null
  description: string
  quantity: number
  unit: string
  unit_price: number
  vat_rate: number
  discount_percent: number
  product_id: string | null
}

export interface SubMapping extends MappedLine {
  /** Cle locale unique. */
  id: string
}

export interface LineMappingState {
  mapped: boolean
  subs: SubMapping[]
}

/** Etat du mapping, par position de ligne IA. */
export type Mappings = Record<number, LineMappingState>

export const SOURCE_INFO: Record<MappedSource, { label: string; tone: Tone }> = {
  catalog: { label: 'Catalogue', tone: 'brand' },
  client_product: { label: 'Article client', tone: 'info' },
  quote_line: { label: 'Devis', tone: 'success' },
  free: { label: 'Saisie libre', tone: 'neutral' },
}

/** Article du catalogue tel que renvoye par /catalog/products. */
export interface MapperProduct {
  id: string
  reference: string | null
  name: string
  description: string | null
  unit: string | null
  unit_price: ApiAmount | null
  vat_rate: ApiAmount
}

/** Ligne de devis renvoyee par GET /quotes/lines. */
export interface QuoteLineResult {
  line_id: string
  position: number
  reference: string | null
  description: string | null
  quantity: ApiAmount
  unit: string | null
  unit_price: ApiAmount
  vat_rate: ApiAmount
  discount_percent: ApiAmount | null
  total_ht: ApiAmount
  product_id: string | null
  quote_id: string
  quote_number: string
  quote_status: string
}

/** Ligne d'un devis charge en entier (GET /quotes/{id}). */
export interface QuoteDetailLine {
  id: string
  position: number
  reference: string | null
  description: string | null
  quantity: ApiAmount
  unit: string | null
  unit_price: ApiAmount
  vat_rate: ApiAmount
  discount_percent: ApiAmount | null
  total_ht?: ApiAmount
  product_id: string | null
}

export interface QuoteWithLines {
  id: string
  number: string
  status: string
  client_name: string | null
  subtotal_ht: ApiAmount
  issue_date: string
  lines: QuoteDetailLine[]
}

let subSeq = 0
function nextSubId(): string {
  subSeq += 1
  return `sub_${subSeq}`
}

/** Saisie libre : valeurs de l'IA (quantite 1, unite « u », TVA 20 % par defaut). */
export function makeFreeSub(line: ImportLine): SubMapping {
  return {
    id: nextSubId(),
    source: 'free',
    source_id: null,
    source_label: null,
    quote_id: null,
    description: line.extracted_designation || line.extracted_description || '',
    quantity: num(line.extracted_quantity) ?? 1,
    unit: line.extracted_unit || 'u',
    unit_price: num(line.extracted_unit_price) ?? 0,
    vat_rate: num(line.extracted_vat_rate) ?? 20,
    discount_percent: 0,
    product_id: null,
  }
}

/** Article du catalogue (ou article client) : quantite de la ligne IA. */
export function makeCatalogSub(product: MapperProduct, line: ImportLine, isClientProduct: boolean): SubMapping {
  return {
    id: nextSubId(),
    source: isClientProduct ? 'client_product' : 'catalog',
    source_id: product.id,
    source_label: product.reference || product.name,
    quote_id: null,
    description: product.description || product.name,
    quantity: num(line.extracted_quantity) ?? 1,
    unit: product.unit || 'u',
    unit_price: num(product.unit_price) ?? 0,
    vat_rate: num(product.vat_rate) ?? 20,
    discount_percent: 0,
    product_id: product.id,
  }
}

/** Ligne de devis (recherche ou devis charge) : valeurs du devis, libelle « DV-... L3 ». */
export function makeQuoteLineSub(
  ql: Pick<QuoteDetailLine, 'position' | 'description' | 'quantity' | 'unit' | 'unit_price' | 'vat_rate' | 'discount_percent' | 'product_id'>,
  lineId: string,
  quoteNumber: string,
  quoteId: string,
): SubMapping {
  return {
    id: nextSubId(),
    source: 'quote_line',
    source_id: lineId,
    source_label: `${quoteNumber} L${ql.position + 1}`,
    quote_id: quoteId,
    description: ql.description || '',
    quantity: num(ql.quantity) ?? 0,
    unit: ql.unit || 'u',
    unit_price: num(ql.unit_price) ?? 0,
    vat_rate: num(ql.vat_rate) ?? 0,
    discount_percent: num(ql.discount_percent) ?? 0,
    product_id: ql.product_id,
  }
}

export function quoteResultToSub(ql: QuoteLineResult): SubMapping {
  return makeQuoteLineSub(ql, ql.line_id, ql.quote_number, ql.quote_id)
}

const words = (s: string) => s.toLowerCase().split(/\s+/).filter((w) => w.length > 2)

/**
 * Score de ressemblance ligne IA / ligne de devis : reference identique +100,
 * mots communs (plus de 2 lettres, inclusion) jusqu'a +50, prix a 5 % pres +30
 * (15 % : +15), quantite identique +10.
 */
export function matchScore(il: ImportLine, ql: QuoteDetailLine): number {
  let score = 0
  if (il.extracted_reference && ql.reference && il.extracted_reference.toLowerCase().trim() === ql.reference.toLowerCase().trim()) {
    score += 100
  }
  const ilWords = words(il.extracted_designation || il.extracted_description || '')
  const qlWords = words(ql.description || '')
  if (ilWords.length > 0 && qlWords.length > 0) {
    const common = ilWords.filter((w) => qlWords.some((qw) => qw.includes(w) || w.includes(qw)))
    score += (common.length / Math.max(ilWords.length, qlWords.length)) * 50
  }
  const ip = num(il.extracted_unit_price)
  const qp = num(ql.unit_price)
  if (ip != null && qp != null && qp > 0) {
    const ratio = Math.abs(ip - qp) / qp
    if (ratio < 0.05) score += 30
    else if (ratio < 0.15) score += 15
  }
  const iq = num(il.extracted_quantity)
  if (iq != null && iq === num(ql.quantity)) score += 10
  return score
}

/** Statuts affiches des devis proposes au mapping (un devis expire reste proposable). */
export const IMPORT_QUOTE_STATUSES = 'draft,sent,expired,accepted'

/** Seuil d'association automatique d'une ligne de devis. */
export const MATCH_THRESHOLD = 20

/**
 * « Importer un devis » : chaque ligne IA prend la meilleure ligne du devis
 * encore libre (score >= 20), sinon la saisie libre. Toutes les lignes sont mappees.
 */
export function autoMatchQuoteLines(importLines: readonly ImportLine[], quote: Pick<QuoteWithLines, 'id' | 'number' | 'lines'>): Mappings {
  const result: Mappings = {}
  const used = new Set<string>()
  for (const il of importLines) {
    let best: QuoteDetailLine | null = null
    let bestScore = 0
    for (const ql of quote.lines) {
      if (used.has(ql.id)) continue
      const score = matchScore(il, ql)
      if (score > bestScore) {
        bestScore = score
        best = ql
      }
    }
    if (best && bestScore >= MATCH_THRESHOLD) {
      used.add(best.id)
      result[il.position] = { mapped: true, subs: [makeQuoteLineSub(best, best.id, quote.number, quote.id)] }
    } else {
      result[il.position] = { mapped: true, subs: [makeFreeSub(il)] }
    }
  }
  return result
}

/** « Tout en saisie libre ». */
export function freeMappings(importLines: readonly ImportLine[]): Mappings {
  return Object.fromEntries(importLines.map((l) => [l.position, { mapped: true, subs: [makeFreeSub(l)] }]))
}

/** Ajoute une sous-ligne a une ligne IA (qui devient mappee). */
export function addSub(m: Mappings, position: number, sub: SubMapping): Mappings {
  const cur = m[position] ?? { mapped: false, subs: [] }
  return { ...m, [position]: { mapped: true, subs: [...cur.subs, sub] } }
}

/** Retire une sous-ligne ; sans sous-ligne, la ligne IA redevient non mappee. */
export function removeSub(m: Mappings, position: number, subId: string): Mappings {
  const cur = m[position]
  if (!cur) return m
  const subs = cur.subs.filter((s) => s.id !== subId)
  return { ...m, [position]: { mapped: subs.length > 0, subs } }
}

export function updateSub(m: Mappings, position: number, subId: string, patch: Partial<MappedLine>): Mappings {
  const cur = m[position]
  if (!cur) return m
  return { ...m, [position]: { ...cur, subs: cur.subs.map((s) => (s.id === subId ? { ...s, ...patch } : s)) } }
}

export function resetLine(m: Mappings, position: number): Mappings {
  return { ...m, [position]: { mapped: false, subs: [] } }
}

/** Ligne de devis isolee (« Importer un devis ») : premiere ligne IA non mappee, sinon la premiere. */
export function targetForQuoteLine(importLines: readonly ImportLine[], m: Mappings): number | null {
  const target = importLines.find((il) => !m[il.position]?.mapped) ?? importLines[0]
  return target ? target.position : null
}

/** Lignes du document final, dans l'ordre des lignes IA (non mappees exclues). */
export function flattenMappings(importLines: readonly ImportLine[], m: Mappings): MappedLine[] {
  const lines: MappedLine[] = []
  for (const il of importLines) {
    const state = m[il.position]
    if (!state?.mapped) continue
    for (const s of state.subs) {
      lines.push({
        source: s.source,
        source_id: s.source_id,
        source_label: s.source_label,
        quote_id: s.quote_id,
        description: s.description,
        quantity: s.quantity,
        unit: s.unit,
        unit_price: s.unit_price,
        vat_rate: s.vat_rate,
        discount_percent: s.discount_percent,
        product_id: s.product_id,
      })
    }
  }
  return lines
}

export function mappedCount(importLines: readonly ImportLine[], m: Mappings): number {
  return importLines.filter((il) => m[il.position]?.mapped).length
}

/** Lignes de devis groupees par devis (resultats de recherche). */
export function groupQuoteLines(results: readonly QuoteLineResult[]): { quoteId: string; quoteNumber: string; quoteStatus: string; lines: QuoteLineResult[] }[] {
  const groups = new Map<string, { quoteId: string; quoteNumber: string; quoteStatus: string; lines: QuoteLineResult[] }>()
  for (const ql of results) {
    const g = groups.get(ql.quote_id)
    if (g) g.lines.push(ql)
    else groups.set(ql.quote_id, { quoteId: ql.quote_id, quoteNumber: ql.quote_number, quoteStatus: ql.quote_status, lines: [ql] })
  }
  return [...groups.values()]
}

/** Quantite au format francais (48,5) ; absente : chaine vide. */
export function formatQuantity(v: ApiAmount | null | undefined): string {
  const n = num(v)
  return n == null ? '' : n.toLocaleString('fr-FR', { maximumFractionDigits: 4 })
}

/** Total HT d'une ligne IA : extrait, sinon quantite x prix. */
export function importLineTotal(line: ImportLine): number {
  return num(line.extracted_total_ht) ?? (num(line.extracted_quantity) ?? 0) * (num(line.extracted_unit_price) ?? 0)
}

// ── Import dans le catalogue ─────────────────────────────────────────────────

export type CatalogAction = 'create_client' | 'create_catalog' | 'link_existing' | 'skip'

export const CATALOG_ACTIONS: { value: CatalogAction; label: string }[] = [
  { value: 'create_client', label: 'Article client' },
  { value: 'create_catalog', label: 'Catalogue général' },
  { value: 'link_existing', label: 'Lier à un existant' },
  { value: 'skip', label: 'Ignorer' },
]

export interface LineAction {
  /** Identifiant de la ligne d'import (UUID), attendu par le backend. */
  lineId: string
  action: CatalogAction
  existingProductId?: string
  /** Article choisi (affichage). */
  productLabel?: string
}

/** Lignes sans identifiant ignorees (le backend cherche la ligne par id). */
export function initLineActions(lines: readonly ImportLine[]): LineAction[] {
  return lines.filter((l) => l.id).map((l) => ({ lineId: l.id as string, action: 'create_client' as const }))
}

export function setAllActions(actions: readonly LineAction[], action: CatalogAction): LineAction[] {
  return actions.map((la) => ({ lineId: la.lineId, action }))
}

/** « Lier à un existant » sans article choisi : non envoyable. */
export function canImportToCatalog(actions: readonly LineAction[]): boolean {
  return actions.length > 0 && actions.every((la) => la.action !== 'link_existing' || Boolean(la.existingProductId))
}

/** POST /imports/{id}/catalog */
export function buildCatalogImportPayload(clientId: string, actions: readonly LineAction[]) {
  return {
    client_id: clientId || null,
    line_actions: actions.map((la) => ({
      line_id: la.lineId,
      action: la.action,
      existing_product_id: la.action === 'link_existing' ? la.existingProductId : undefined,
    })),
  }
}

/** Reponse de GET /imports/{id}/catalog-suggestions (une entree par ligne). */
export interface CatalogSuggestionEntry {
  line_id: string
  import_action: string | null
  matched_product_id?: string | null
  suggestions?: { product_id: string; product_name: string; product_reference?: string | null; score?: number }[]
}

export interface CatalogSuggestion {
  productId: string
  productName: string
}

/** Meilleure suggestion par ligne (score le plus haut, la premiere a egalite). */
export function bestSuggestions(entries: readonly CatalogSuggestionEntry[] | null | undefined): Record<string, CatalogSuggestion> {
  const out: Record<string, CatalogSuggestion> = {}
  for (const e of entries ?? []) {
    const best = [...(e.suggestions ?? [])].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0]
    if (best) out[String(e.line_id)] = { productId: String(best.product_id), productName: best.product_name }
  }
  return out
}
