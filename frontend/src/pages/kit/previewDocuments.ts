// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees FICTIVES des apercus /kit?ecran=factures|suivi|contrats : factures,
// documents d'execution et contrats en memoire. Branche dans previewApi.ts ;
// aucun appel reseau, aucune donnee reelle. Les totaux suivent lib/money.ts.

import type { ContractDetail, ContractQuote } from '@/lib/contracts'
import { RECEIVABLE_STATUSES } from '@/lib/dashboard'
import type { EditorLine } from '@/lib/documentLines'
import type { ExecutionDetail, ExecutionLine } from '@/lib/executions'
import type { InvoiceDetail, InvoicePayload } from '@/lib/invoices'
import { calcLineHT, calcLineVAT, calcProgressLine, calcProgressTotals, calcTotals } from '@/lib/money'
import { KIT_CLIENT_OPTIONS, kitQuoteLines } from '../KitPageData'
import { fromToday, previewInvoiceStatus } from './preview'

const CLIENTS = KIT_CLIENT_OPTIONS
const INVOICE_STATUSES = ['draft', 'validated', 'sent', 'partial', 'paid', 'overdue', 'paid', 'sent', 'cancelled']
const RECEIVABLE: readonly string[] = RECEIVABLE_STATUSES
const EXEC_STATUSES = ['draft', 'validated', 'invoiced']
const EXEC_TYPES = ['order', 'delivery', 'work_report', 'progress'] as const
const PREFIX: Record<string, string> = { order: 'BC', delivery: 'BL', work_report: 'AT', progress: 'SA' }

const pad = (n: number) => String(n).padStart(4, '0')
const date = (i: number) => `2026-${String(1 + (i % 11)).padStart(2, '0')}-${String(2 + ((i * 7) % 26)).padStart(2, '0')}`

function apiLines(prefix: string, lines: EditorLine[]) {
  return lines.map((l, n) => ({
    id: `${prefix}-l${n}`,
    position: n,
    product_id: l.product_id,
    reference: l.reference || null,
    description: l.description,
    quantity: l.quantity,
    unit: l.unit || null,
    unit_price: l.unit_price,
    vat_rate: l.vat_rate,
    discount_percent: l.discount_percent,
    total_ht: String(calcLineHT(l)),
    total_vat: String(calcLineVAT(l)),
  }))
}

/** Totaux enregistres comme le backend : sommes des lignes, sans la remise globale. */
function storedTotals(lines: EditorLine[]) {
  const t = calcTotals(lines, 'none', '')
  return { subtotal_ht: String(t.subtotalHT), total_vat: String(t.totalVAT), total_ttc: String(t.totalTTC) }
}

function makeInvoice(i: number): InvoiceDetail {
  const status = INVOICE_STATUSES[i % INVOICE_STATUSES.length]
  const lines = kitQuoteLines().slice(0, 2 + (i % 3))
  const totals = storedTotals(lines)
  const ttc = Number(totals.total_ttc)
  const paid = status === 'paid' ? ttc : status === 'partial' ? Math.round(ttc * 40) / 100 : 0
  const credit = i === 7
  const client = CLIENTS[i % CLIENTS.length]
  // i5 : facture de l'attachement factice e3 (facture, invoice_id i5) ; les autres sans source.
  const source = i === 4
  return {
    id: `i${i + 1}`,
    number: status === 'draft' ? null : `${credit ? 'AV' : 'FA'}-2026-${pad(i + 1)}`,
    proforma_number: `PF-2026-${pad(i + 1)}`,
    client_id: client.value,
    client_name: client.label,
    quote_id: null,
    contract_id: null,
    is_credit_note: credit,
    is_situation: false,
    situation_number: null,
    status,
    issue_date: date(i),
    // A encaisser : echeance autour d'aujourd'hui (tableau de bord), passee si en retard.
    due_date: RECEIVABLE.includes(status) ? fromToday(status === 'overdue' || i % 2 === 1 ? -(3 + i) : 10 + i) : date(i + 1),
    billing_profile_id: 'bp1',
    ...totals,
    amount_paid: String(paid),
    discount_type: 'none',
    discount_value: '0',
    payment_terms: 30,
    payment_method: 'Virement',
    customer_reference: i % 3 === 0 ? `Marché ${2026}-${i + 4}` : null,
    purchase_order_number: null,
    notes: null,
    footer: 'Paiement à 30 jours fin de mois. Pénalités de retard : 3 fois le taux légal.',
    bank_details: { iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP', bank_name: 'Banque fictive' },
    created_at: date(i),
    execution_document_id: source ? 'e3' : null,
    execution_document_type: source ? 'work_report' : null,
    execution_document_number: source ? 'AT-2026-0003' : null,
    lines: apiLines(`i${i + 1}`, lines),
  }
}

function makeExecution(i: number): ExecutionDetail {
  const type = EXEC_TYPES[i % EXEC_TYPES.length]
  const status = EXEC_STATUSES[i % EXEC_STATUSES.length]
  const client = CLIENTS[i % CLIENTS.length]
  const number = `${PREFIX[type]}-2026-${pad(i + 1)}`
  let lines: ExecutionLine[]
  let totals: { subtotal_ht: string; total_vat: string; total_ttc: string }
  if (type === 'progress') {
    const rows = [
      { description: 'Lot 1 - Gros œuvre', total_contract: '18000', previous_pct: '40', current_pct: '65', previously_invoiced: '7200' },
      { description: 'Lot 2 - Menuiseries', total_contract: '9600', previous_pct: '0', current_pct: '25', previously_invoiced: '0' },
    ]
    lines = rows.map((r, n) => {
      const a = calcProgressLine(r)
      return {
        id: `e${i + 1}-l${n}`, position: n, ...r, unit_price: '0', vat_rate: '20', discount_percent: '0',
        cumulative_amount: String(a.cumulative), line_invoice_amount: String(a.amount),
      }
    })
    const t = calcProgressTotals(lines.map((l) => ({ total_contract: l.total_contract, current_pct: l.current_pct, previously_invoiced: l.previously_invoiced, vat_rate: l.vat_rate })))
    totals = { subtotal_ht: String(t.subtotalHT), total_vat: String(t.totalVAT), total_ttc: String(t.totalTTC) }
  } else {
    const editor = kitQuoteLines().slice(0, 2 + (i % 2))
    lines = apiLines(`e${i + 1}`, editor)
    totals = storedTotals(editor)
  }
  return {
    id: `e${i + 1}`,
    exec_type: type,
    number,
    client_id: client.value,
    client_name: client.label,
    status,
    period_label: type === 'progress' || type === 'work_report' ? 'Novembre 2026' : null,
    client_reference: i % 2 === 0 ? `BC client ${400 + i}` : null,
    observation_date: null,
    source_quote_id: i % 3 === 0 ? 'q3' : null,
    contract_id: i % 4 === 3 || i < 3 ? 'ct1' : null,
    invoice_id: status === 'invoiced' ? 'i5' : null,
    situation_number: type === 'progress' ? 2 : null,
    ...totals,
    discount_type: 'none',
    discount_value: '0',
    is_archived: false,
    created_at: `${date(i)}T09:30:00Z`,
    lines,
    linked_documents: [],
    notes: i % 4 === 1 ? 'Livraison partielle, reliquat la semaine prochaine.' : null,
    billing_profile_id: null,
    source_quote_number: i % 3 === 0 ? 'DV-2026-0003' : null,
    contract_reference: i % 4 === 3 || i < 3 ? 'CT-2026-0001' : null,
    invoice_number: status === 'invoiced' ? 'FA-2026-0005' : null,
  }
}

const CONTRACTS: ContractDetail[] = [
  {
    id: 'ct1', reference: 'CT-2026-0001', title: 'Réhabilitation école Jules-Ferry', client_name: CLIENTS[1].label,
    client_id: CLIENTS[1].value, contract_type: 'progress_billing', status: 'active', total_budget: '27600',
    total_invoiced: '7200', remaining: '20400', progress_percent: '26.09', start_date: '2026-03-01', end_date: '2027-02-28',
    auto_renew: false, renewal_notice_days: 30, bpu_quote_id: null, quote_count: 2, execution_count: 4, invoice_count: 1,
    notes: 'Situations mensuelles, retenue de garantie 5 %.', created_at: '2026-02-20',
  },
  {
    id: 'ct2', reference: 'CT-2026-0002', title: 'Entretien annuel', client_name: CLIENTS[0].label, client_id: CLIENTS[0].value,
    contract_type: 'recurring', status: 'active', total_budget: '4800', total_invoiced: '3200', remaining: '1600',
    progress_percent: '66.67', start_date: '2026-01-01', end_date: '2026-12-31', auto_renew: true, renewal_notice_days: 60,
    bpu_quote_id: null, quote_count: 1, execution_count: 0, invoice_count: 8, notes: null, created_at: '2025-12-15',
  },
  {
    id: 'ct3', reference: 'CT-2025-0007', title: null, client_name: CLIENTS[2].label, client_id: CLIENTS[2].value,
    contract_type: 'fixed_price', status: 'completed', total_budget: '12500', total_invoiced: '12500', remaining: '0',
    progress_percent: '100', start_date: '2025-05-01', end_date: '2025-10-31', auto_renew: false, renewal_notice_days: 30,
    bpu_quote_id: null, quote_count: 1, execution_count: 0, invoice_count: 3, notes: null, created_at: '2025-04-12',
  },
]

const CONTRACT_QUOTES: ContractQuote[] = [
  { id: 'q3', number: 'DV-2026-0003', document_type: 'devis', is_avenant: false, avenant_number: null, status: 'accepted', subtotal_ht: '23000', total_ttc: '27600', issue_date: '2026-02-10' },
  { id: 'q10', number: 'DV-2026-0010', document_type: 'devis', is_avenant: true, avenant_number: 1, status: 'sent', subtotal_ht: '1850', total_ttc: '2220', issue_date: '2026-09-18' },
]

type Params = Record<string, unknown> | undefined
const PAGE = 25

function paginate<T>(rows: T[], params: Params) {
  const page = Number(params?.page ?? 1)
  return { items: rows.slice((page - 1) * PAGE, page * PAGE), total: rows.length, page, page_size: PAGE, total_pages: Math.max(1, Math.ceil(rows.length / PAGE)) }
}

/** Gestionnaire des routes factures / suivi / contrats ; `undefined` : route non geree ici. */
export function createDocumentsPreview(notice: (title: string) => void) {
  const invoices = new Map(Array.from({ length: 14 }, (_, i) => makeInvoice(i)).map((x) => [x.id, x]))
  const executions = new Map(Array.from({ length: 11 }, (_, i) => makeExecution(i)).map((x) => [x.id, x]))
  const archivedInvoices = new Set<string>(['i14'])
  let seq = 100

  const s = (p: Params, k: string) => (p?.[k] == null ? '' : String(p[k]).toLowerCase())
  /** Filtre `client_id` des listes, comme le serveur. */
  const ofClient = (p: Params) => (x: { client_id: string | null }) => !s(p, 'client_id') || x.client_id === s(p, 'client_id')
  /** Facture telle que le serveur la rend : statut affiche, calcule a la lecture. */
  const shown = (x: InvoiceDetail): InvoiceDetail => ({ ...x, status: previewInvoiceStatus(x, fromToday(0)) })

  function get(url: string, params: Params): unknown {
    if (url === '/invoices') {
      const rows = [...invoices.values()]
        .map(shown)
        .filter((x) => (s(params, 'archived') === 'true') === archivedInvoices.has(x.id))
        .filter((x) => !s(params, 'search') || (x.number ?? x.proforma_number ?? '').toLowerCase().includes(s(params, 'search')))
        .filter((x) => !s(params, 'client_search') || (x.client_name ?? '').toLowerCase().includes(s(params, 'client_search')))
        .filter((x) => !s(params, 'status') || x.status === s(params, 'status'))
        .filter((x) => !s(params, 'is_credit_note') || String(x.is_credit_note) === s(params, 'is_credit_note'))
        .filter(ofClient(params))
        .sort((a, b) => b.issue_date.localeCompare(a.issue_date))
      return paginate(rows, params)
    }
    const invoice = /^\/invoices\/([^/]+)$/.exec(url)
    const found = invoice && invoices.get(invoice[1])
    if (invoice) return found ? shown(found) : Promise.reject(new Error('introuvable'))
    if (url === '/billing/payment-methods') return ['Virement', 'Chèque', 'Carte bancaire', 'Espèces'].map((label, i) => ({ id: `m${i}`, label, position: i }))
    if (url === '/executions' || /^\/contracts\/[^/]+\/executions$/.test(url)) {
      const contract = /^\/contracts\/([^/]+)\/executions$/.exec(url)?.[1]
      const rows = [...executions.values()]
        .filter((x) => !contract || x.contract_id === contract)
        .filter((x) => !s(params, 'exec_type') || x.exec_type === s(params, 'exec_type'))
        .filter((x) => !s(params, 'status') || x.status === s(params, 'status'))
        .filter((x) => !s(params, 'search') || `${x.number} ${x.client_name}`.toLowerCase().includes(s(params, 'search')))
        .filter(ofClient(params))
        .sort((a, b) => b.number.localeCompare(a.number))
      return paginate(rows, params)
    }
    const execution = /^\/executions\/([^/]+)$/.exec(url)
    if (execution) return executions.get(execution[1]) ?? Promise.reject(new Error('introuvable'))
    if (url === '/contracts') {
      const rows = CONTRACTS.filter((c) => !s(params, 'contract_type') || c.contract_type === s(params, 'contract_type'))
        .filter((c) => !s(params, 'status') || c.status === s(params, 'status'))
        .filter(ofClient(params))
      return paginate(rows, params)
    }
    const contractQuotes = /^\/contracts\/([^/]+)\/quotes$/.exec(url)
    if (contractQuotes) return contractQuotes[1] === 'ct1' ? CONTRACT_QUOTES : []
    const contract = /^\/contracts\/([^/]+)$/.exec(url)
    if (contract) return CONTRACTS.find((c) => c.id === contract[1]) ?? Promise.reject(new Error('introuvable'))
    return undefined
  }

  /** Brouillon cree a partir d'une facture (avoir) ou d'un devis (facturation) ; rend son identifiant. */
  function draftFrom(x: InvoiceDetail, changes: Partial<InvoiceDetail>): string {
    seq += 1
    const id = `i${seq}`
    invoices.set(id, { ...x, id, number: null, proforma_number: `PF-2026-${pad(seq)}`, status: 'draft', amount_paid: '0', issue_date: fromToday(0), ...changes })
    return id
  }

  /** Facturation d'un devis (POST /quotes/{id}/invoice) : nouvelle facture en brouillon de son client. */
  function invoiceQuote(quote: { id: string; client_id: string | null; client_name: string | null }): string {
    return draftFrom(makeInvoice(0), { client_id: quote.client_id ?? '', client_name: quote.client_name, quote_id: quote.id })
  }

  function post(url: string, body: unknown): unknown {
    if (url === '/invoices') {
      seq += 1
      const base = { ...makeInvoice(0), id: `i${seq}`, number: null, proforma_number: `PF-2026-${pad(seq)}`, status: 'draft' }
      invoices.set(base.id, { ...base, ...(body as InvoicePayload), lines: base.lines })
      return { id: base.id }
    }
    const invAction = /^\/invoices\/([^/]+)\/(validate|send|mark-paid|credit-note)$/.exec(url)
    if (invAction) {
      const x = invoices.get(invAction[1])
      if (!x) throw new Error('introuvable')
      if (invAction[2] === 'credit-note') {
        notice('Avoir créé (simulation)')
        return { id: draftFrom(x, { is_credit_note: true, credit_note_for: x.id }) }
      }
      const NEXT: Record<string, string> = { validate: 'validated', send: 'sent', 'mark-paid': 'paid' }
      invoices.set(x.id, { ...x, status: NEXT[invAction[2]], number: x.number ?? `FA-2026-${pad(Number(x.id.slice(1)))}` })
      return {}
    }
    if (url === '/invoices/batch/archive') {
      const { ids, archive } = body as { ids: string[]; archive: boolean }
      ids.forEach((id) => (archive ? archivedInvoices.add(id) : archivedInvoices.delete(id)))
      return {}
    }
    if (url === '/executions') {
      seq += 1
      const b = body as { exec_type: string; client_id: string }
      const base = makeExecution(0)
      const client = CLIENTS.find((c) => c.value === b.client_id)
      const doc = { ...base, id: `e${seq}`, exec_type: b.exec_type, number: `${PREFIX[b.exec_type]}-2026-${pad(seq)}`, status: 'draft', client_id: b.client_id, client_name: client?.label ?? null, contract_id: null, contract_reference: null }
      executions.set(doc.id, doc)
      return { id: doc.id, number: doc.number }
    }
    const fromContract = /^\/executions\/from-contract\/([^/]+)$/.exec(url)
    if (fromContract) {
      seq += 1
      const base = makeExecution(3)
      const doc = { ...base, id: `e${seq}`, number: `SA-2026-${pad(seq)}`, status: 'draft', period_label: (body as { period_label: string | null }).period_label, situation_number: 3 }
      executions.set(doc.id, doc)
      return { id: doc.id, number: doc.number }
    }
    const exAction = /^\/executions\/([^/]+)\/(validate|invoice|duplicate)$/.exec(url)
    if (exAction) {
      const x = executions.get(exAction[1])
      if (!x) throw new Error('introuvable')
      if (exAction[2] === 'duplicate') {
        seq += 1
        executions.set(`e${seq}`, { ...x, id: `e${seq}`, number: `${PREFIX[x.exec_type]}-2026-${pad(seq)}`, status: 'draft', invoice_number: null })
        return { id: `e${seq}` }
      }
      if (exAction[2] === 'invoice') {
        executions.set(x.id, { ...x, status: 'invoiced', invoice_number: 'FA-2026-0015' })
        return { invoices: [{ invoice_id: 'i15', invoice_number: 'FA-2026-0015' }] }
      }
      executions.set(x.id, { ...x, status: 'validated' })
      return { status: 'validated' }
    }
    if (url === '/executions/batch/archive') {
      ;(body as { ids: string[] }).ids.forEach((id) => executions.delete(id))
      return { count: 1 }
    }
    return undefined
  }

  function patch(url: string, body: unknown): boolean {
    const invoice = /^\/invoices\/([^/]+)$/.exec(url)
    const x = invoice && invoices.get(invoice[1])
    if (x) {
      invoices.set(x.id, { ...x, ...(body as InvoicePayload), lines: x.lines })
      return true
    }
    const execution = /^\/executions\/([^/]+)$/.exec(url)
    const e = execution && executions.get(execution[1])
    if (e) {
      const b = body as { client_reference?: string; period_label?: string; notes?: string }
      executions.set(e.id, { ...e, client_reference: b.client_reference ?? null, period_label: b.period_label ?? null, notes: b.notes ?? null })
      return true
    }
    return false
  }

  function remove(url: string): boolean {
    const execution = /^\/executions\/([^/]+)$/.exec(url)
    return Boolean(execution && executions.delete(execution[1]))
  }

  return { get, post, patch, remove, invoiceQuote }
}
