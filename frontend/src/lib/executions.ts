// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Documents d'execution (Suivi) : types de l'API et transformations pures
// (parametres de liste, formulaire <-> charge utile, chaine documentaire).
// Routes : backend/app/api/routes/executions.py (spec 18).

import {
  apiLinesToEditorLines,
  editorLineToPayload,
  emptyEditorLine,
  type ApiDocumentLine,
  toDiscountType,
  type EditorLine,
} from './documentLines'
import {
  calcProgressTotals,
  calcTotals,
  progressDiscountDefault,
  toAmount,
  toCents,
  type DocumentTotals,
  type GlobalDiscountType,
} from './money'
import { progressPercent } from './validation'

type ApiAmount = number | string

export type ExecType = 'order' | 'delivery' | 'work_report' | 'progress'

export const EXEC_TYPES: readonly { value: ExecType; label: string }[] = [
  { value: 'order', label: 'Commande' },
  { value: 'delivery', label: 'Bon de livraison' },
  { value: 'work_report', label: 'Attachement' },
  { value: 'progress', label: 'Situation' },
]

/** Libelle d'un type (code brut si inconnu). */
export function execTypeLabel(type: string): string {
  return EXEC_TYPES.find((t) => t.value === type)?.label ?? type
}

// ── Types de l'API ───────────────────────────────────────────────────────────

export interface Execution {
  id: string
  exec_type: string
  number: string
  client_id: string | null
  client_name: string | null
  status: string
  period_label: string | null
  client_reference: string | null
  observation_date: string | null
  source_quote_id: string | null
  contract_id: string | null
  invoice_id: string | null
  situation_number: number | null
  subtotal_ht: ApiAmount
  total_vat: ApiAmount
  total_ttc: ApiAmount
  discount_type: string
  discount_value: ApiAmount
  is_archived: boolean
  created_at: string | null
}

export interface ExecutionLine extends ApiDocumentLine {
  id: string
  position: number
  source_line_id?: string | null
  source_quote_id?: string | null
  total_ht?: ApiAmount | null
  total_contract?: ApiAmount | null
  previous_pct?: ApiAmount | null
  current_pct?: ApiAmount | null
  cumulative_amount?: ApiAmount | null
  previously_invoiced?: ApiAmount | null
  line_invoice_amount?: ApiAmount | null
  /** Ligne Remise du marche d'une situation (remise-situations, regle 2). */
  is_discount?: boolean
}

export interface LinkedExecution {
  id: string
  link_type: string
  other_execution: Execution
}

export interface ExecutionDetail extends Execution {
  lines: ExecutionLine[]
  linked_documents: LinkedExecution[]
  notes: string | null
  billing_profile_id: string | null
  source_quote_number: string | null
  contract_reference: string | null
  invoice_number: string | null
}

export interface ExecutionListResponse {
  items: Execution[]
  total: number
  total_pages: number
}

export const EXECUTION_PAGE_SIZE = 25

/** Seul un brouillon se modifie, se valide ou se supprime. */
export function isExecutionEditable(status: string | undefined): boolean {
  return status === undefined || status === 'draft'
}

// ── Liste ────────────────────────────────────────────────────────────────────

export interface ExecutionListQuery {
  page: number
  /** Onglet : '' pour tous les types. */
  type: string
  status: string
  search: string
  /** Filtre client de l'adresse (`?client=`). */
  clientId?: string
}

/** Parametres de GET /executions (et GET /contracts/{id}/executions). */
export function buildExecutionListParams({ page, type, status, search, clientId }: ExecutionListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page, page_size: EXECUTION_PAGE_SIZE }
  if (type) params.exec_type = type
  if (status) params.status = status
  if (search) params.search = search
  if (clientId) params.client_id = clientId
  return params
}

// ── Chaine documentaire ──────────────────────────────────────────────────────

export interface ChainStep {
  key: string
  label: string
  /** Document courant (mis en avant). */
  current?: boolean
}

/** Devis source -> document -> documents lies -> facture (ancien ecran). */
export function executionChain(d: ExecutionDetail): ChainStep[] {
  const steps: ChainStep[] = []
  if (d.source_quote_number) steps.push({ key: 'quote', label: `Devis ${d.source_quote_number}` })
  steps.push({ key: d.id, label: `${execTypeLabel(d.exec_type)} ${d.number}`, current: true })
  for (const ld of d.linked_documents ?? []) {
    steps.push({ key: ld.id, label: `${execTypeLabel(ld.other_execution.exec_type)} ${ld.other_execution.number}` })
  }
  if (d.invoice_number) steps.push({ key: 'invoice', label: `Facture ${d.invoice_number}` })
  return steps
}

// ── Totaux ───────────────────────────────────────────────────────────────────

/**
 * Remise et totaux affiches (regles 5 et 7 de la spec remise-globale). Remise
 * enregistree du document, aucune a la creation. Lecture seule : HT, TVA, TTC
 * enregistres ; remise et ventilation recalculees depuis lignes et remise.
 */
export function executionTotals(
  form: ExecutionForm,
  detail: ExecutionDetail | undefined,
  readOnly: boolean,
): { totals: DocumentTotals; discount: { type: GlobalDiscountType; value: string } } {
  const discount = { type: toDiscountType(detail?.discount_type), value: detail ? String(detail.discount_value) : '' }
  const totals =
    form.execType === 'progress'
      ? calcProgressTotals(form.progressLines, discount.type, discount.value)
      : calcTotals(form.lines, discount.type, discount.value)
  if (!readOnly || !detail) return { totals, discount }
  return {
    totals: { ...totals, subtotalHT: toAmount(detail.subtotal_ht), totalVAT: toAmount(detail.total_vat), totalTTC: toAmount(detail.total_ttc) },
    discount,
  }
}

// ── Formulaire ───────────────────────────────────────────────────────────────

/** Ligne d'avancement (situation) telle que saisie. */
export interface ProgressFormLine {
  key: string
  description: string
  unit: string
  total_contract: string
  current_pct: string
  vat_rate: string
  /** Lecture seule, renvoyes par l'API. */
  previous_pct: string
  previously_invoiced: string
  /** Champs d'origine conserves a l'enregistrement. */
  reference: string
  source_line_id: string | null
  source_quote_id: string | null
  /** Ligne Remise du marche : seul son % cumule se saisit (regle 2). */
  is_discount: boolean
  /** % de la Remise saisi par l'utilisateur ; sinon il suit le defaut (regle 3). */
  pct_edited: boolean
}

export interface ExecutionForm {
  execType: ExecType
  clientId: string
  clientReference: string
  periodLabel: string
  notes: string
  lines: EditorLine[]
  /** Origine des lignes chargees (devis source), renvoyee telle quelle a l'enregistrement. */
  lineSources: Record<string, { source_line_id: string | null; source_quote_id: string | null }>
  progressLines: ProgressFormLine[]
}

export function emptyProgressLine(): ProgressFormLine {
  return {
    key: crypto.randomUUID(),
    description: '',
    unit: '',
    total_contract: '0',
    current_pct: '0',
    vat_rate: '20',
    previous_pct: '0',
    previously_invoiced: '0',
    reference: '',
    source_line_id: null,
    source_quote_id: null,
    is_discount: false,
    pct_edited: false,
  }
}

function toExecType(value: string): ExecType {
  return EXEC_TYPES.some((t) => t.value === value) ? (value as ExecType) : 'order'
}

export function emptyExecutionForm(execType: string): ExecutionForm {
  return {
    execType: toExecType(execType),
    clientId: '',
    clientReference: '',
    periodLabel: '',
    notes: '',
    lines: [emptyEditorLine()],
    lineSources: {},
    progressLines: [emptyProgressLine()],
  }
}

const str = (v: ApiAmount | null | undefined, fallback = '0') => (v == null ? fallback : String(v))

/** Remise dont le % differe du defaut : saisie par l'utilisateur (regle 3, relecture d'un brouillon). */
function markEditedDiscounts(lines: ProgressFormLine[]): ProgressFormLine[] {
  return lines.map((l) =>
    l.is_discount ? { ...l, pct_edited: toCents(l.current_pct) !== toCents(progressDiscountDefault(l, lines)) } : l,
  )
}

/**
 * Lignes d'une situation apres une saisie : une Remise dont le % vient de changer devient saisie,
 * les Remises non saisies reprennent le defaut calcule sur les nouvelles lignes (regle 3).
 */
export function withDiscountDefaults(previous: readonly ProgressFormLine[], next: ProgressFormLine[]): ProgressFormLine[] {
  const before = new Map(previous.map((l) => [l.key, l.current_pct]))
  return next.map((l) => {
    if (!l.is_discount || l.pct_edited) return l
    if (before.has(l.key) && before.get(l.key) !== l.current_pct) return { ...l, pct_edited: true }
    return { ...l, current_pct: progressDiscountDefault(l, next) }
  })
}

export function executionToForm(d: ExecutionDetail): ExecutionForm {
  const progress = d.exec_type === 'progress'
  return {
    execType: toExecType(d.exec_type),
    clientId: d.client_id ?? '',
    clientReference: d.client_reference ?? '',
    periodLabel: d.period_label ?? '',
    notes: d.notes ?? '',
    lines: progress ? [emptyEditorLine()] : apiLinesToEditorLines(d.lines),
    lineSources: Object.fromEntries(
      d.lines.map((l) => [l.id, { source_line_id: l.source_line_id ?? null, source_quote_id: l.source_quote_id ?? null }]),
    ),
    progressLines:
      progress && d.lines.length > 0
        ? markEditedDiscounts(
            d.lines.map((l) => ({
              key: l.id,
              description: l.description ?? '',
              unit: l.unit ?? '',
              total_contract: str(l.total_contract),
              current_pct: str(l.current_pct),
              vat_rate: str(l.vat_rate),
              previous_pct: str(l.previous_pct),
              previously_invoiced: str(l.previously_invoiced),
              reference: l.reference ?? '',
              source_line_id: l.source_line_id ?? null,
              source_quote_id: l.source_quote_id ?? null,
              is_discount: l.is_discount ?? false,
              pct_edited: false,
            })),
          )
        : [emptyProgressLine()],
  }
}

/**
 * Corps de POST /executions et PATCH /executions/{id}. Champs vides omis,
 * comme l'ancien formulaire de creation ; le type n'est envoye qu'a la creation.
 */
export function buildExecutionPayload(form: ExecutionForm, creating: boolean) {
  const progress = form.execType === 'progress'
  const lines =
    progress
      ? form.progressLines.map((l, i) => ({
          position: i,
          reference: l.reference || null,
          description: l.description || null,
          unit: l.unit || null,
          unit_price: 0,
          vat_rate: parseFloat(l.vat_rate) || 0,
          discount_percent: 0,
          total_contract: parseFloat(l.total_contract) || 0,
          current_pct: l.is_discount && !l.pct_edited ? null : progressPercent(l.current_pct),
          source_line_id: l.source_line_id,
          source_quote_id: l.source_quote_id,
          is_discount: l.is_discount,
        }))
      : form.lines.map((l, i) => ({
          ...editorLineToPayload(l, i),
          ...(form.lineSources[l.key] ?? { source_line_id: null, source_quote_id: null }),
        }))
  return {
    ...(creating ? { exec_type: form.execType } : {}),
    client_id: form.clientId,
    client_reference: form.clientReference || undefined,
    period_label: form.periodLabel || undefined,
    notes: form.notes || undefined,
    lines,
  }
}

export type ExecutionPayload = ReturnType<typeof buildExecutionPayload>
