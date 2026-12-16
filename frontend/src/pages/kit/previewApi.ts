// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Adaptateur d'API FACTICE des apercus /kit?ecran=... : donnees fictives
// en memoire, aucun appel reseau, aucune donnee reelle. Monte uniquement par
// pages/kit/KitScreenPreview.tsx ; aucune route /app ne l'importe.

import { toast } from '@/components/blocks'
import type { ApiAdapter } from '@/lib/apiContext'
import { calcTotals } from '@/lib/money'
import type { Attachment } from '@/hooks/useAttachments'
import type { BillingProfile, QuoteDocumentType } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import { QUOTE_PAGE_SIZE, quoteToForm, type QuoteDetail, type QuotePayload } from '@/lib/quotes'
import { createCatalogPreview } from './previewCatalog'
import { fromToday, previewQuoteStatus } from './preview'
import { createClientsPreview } from './previewClients'
import { createImportsPreview } from './previewImports'
import { createDocumentsPreview } from './previewDocuments'
import { createOnboardingPreview } from './previewOnboarding'
import { createSettingsPreview } from './previewSettings'
import { KIT_CLIENT_OPTIONS, KIT_QUOTES, KIT_UNITS, kitQuoteLines } from '../KitPageData'

const PROFILES: BillingProfile[] = [
  { id: 'bp1', name: 'Standard', is_default: true, footer: 'Paiement à 30 jours fin de mois. Pénalités de retard : 3 fois le taux légal.' },
  { id: 'bp2', name: 'Collectivités', is_default: false, footer: 'Paiement par mandat administratif à 30 jours.' },
]

const TYPES: QuoteDocumentType[] = [
  { key: 'devis', title: 'Devis', columns: {} },
  { key: 'bpu', title: 'BPU', columns: { quantity: false, total_ht: false } },
  { key: 'attachement', title: 'Attachement', columns: { unit_price: false } },
]

const CLIENTS: ClientOption[] = KIT_CLIENT_OPTIONS.map((c, i) => ({
  id: c.value,
  name: c.label,
  billing_profile_id: c.label.startsWith('Mairie') ? 'bp2' : i === 0 ? 'bp1' : null,
}))

function toDetail(i: number): QuoteDetail {
  const q = KIT_QUOTES[i]
  const client = CLIENTS.find((c) => c.name === q.client)
  const lines = kitQuoteLines().slice(0, 2 + (i % 3))
  return withTotals({
    id: q.id,
    number: q.number,
    client_id: client?.id ?? CLIENTS[0].id,
    client_name: q.client,
    // q8 (brouillon) : devis existant de type retire, reste ouvrable et enregistrable (spec etape 7, E2).
    document_type: i === 7 ? 'attachement' : q.type,
    is_avenant: i === 9,
    avenant_number: i === 9 ? 1 : null,
    status: q.status,
    issue_date: q.issue_date,
    // Devis envoyes : validite autour d'aujourd'hui (tableau de bord), deux depassees ;
    // devis expires : validite depassee, sinon la regle du serveur les rendrait envoyes.
    expiry_date: q.status === 'sent' || q.status === 'expired' ? fromToday(q.status === 'expired' || i % 8 === 5 ? -i : 30 - i) : null,
    created_at: q.issue_date,
    show_quantity: true,
    contract_id: null,
    bpu_source_id: null,
    billing_profile_id: client?.billing_profile_id ?? 'bp1',
    discount_type: i % 5 === 1 ? 'percent' : 'none',
    discount_value: i % 5 === 1 ? 5 : 0,
    notes: null,
    footer: PROFILES[0].footer,
    subtotal_ht: 0,
    total_vat: 0,
    total_ttc: 0,
    lines: lines.map((l, n) => ({
      id: `${q.id}-l${n}`,
      position: n,
      product_id: l.product_id,
      reference: l.reference || null,
      description: l.description,
      quantity: parseFloat(l.quantity),
      unit: l.unit || null,
      unit_price: parseFloat(l.unit_price),
      vat_rate: parseFloat(l.vat_rate),
      discount_percent: parseFloat(l.discount_percent),
      total_ht: 0,
      total_vat: 0,
    })),
  })
}

/** Totaux recalcules comme le ferait le serveur (approximation d'apercu). */
function withTotals(q: QuoteDetail): QuoteDetail {
  const form = quoteToForm(q)
  const t = calcTotals(form.lines, form.discountType, form.discountValue)
  return { ...q, subtotal_ht: t.subtotalHT, total_vat: t.totalVAT, total_ttc: t.totalTTC }
}

export function createPreviewApi(): ApiAdapter {
  const quotes = new Map<string, QuoteDetail>(KIT_QUOTES.map((q, i) => [q.id, toDetail(i)]))
  const archived = new Set<string>(['q21', 'q22'])
  const attachments = new Map<string, Attachment[]>([
    ['q3', [{ id: 'a1', filename: 'bon-pour-accord-signe.pdf', file_size: 184_320, file_url: '', content_type: 'application/pdf', import_id: null, created_at: '2026-11-18T10:42:00Z' }]],
  ])
  let seq = quotes.size

  const notice = (title: string) => toast.info(title, 'Aperçu avec des données fictives : rien n’est envoyé.')
  const delay = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 180))
  const documents = createDocumentsPreview(notice)
  const clients = createClientsPreview(notice)
  const catalog = createCatalogPreview(notice)
  const imports = createImportsPreview(notice)
  const settings = createSettingsPreview(notice)
  const onboarding = createOnboardingPreview()

  function applyPayload(base: QuoteDetail, p: QuotePayload): QuoteDetail {
    return withTotals({
      ...base,
      client_id: p.client_id,
      client_name: CLIENTS.find((c) => c.id === p.client_id)?.name ?? null,
      document_type: p.document_type,
      issue_date: p.issue_date,
      expiry_date: p.expiry_date,
      billing_profile_id: p.billing_profile_id,
      discount_type: p.discount_type,
      discount_value: p.discount_value,
      notes: p.notes,
      footer: p.footer,
      lines: p.lines.map((l, n) => ({ ...l, id: `${base.id}-l${n}`, description: l.description, total_ht: 0, total_vat: 0 })),
    })
  }

  /** Devis tel que le serveur le rend : statut affiche, calcule a la lecture. */
  const shown = (q: QuoteDetail): QuoteDetail => ({ ...q, status: previewQuoteStatus(q, fromToday(0)) })

  function list(params: Record<string, unknown> = {}) {
    const s = (k: string) => (params[k] == null ? '' : String(params[k]).toLowerCase())
    const rows = [...quotes.values()]
      .map(shown)
      .filter((q) => (s('archived') === 'true') === archived.has(q.id))
      .filter((q) => !s('search') || q.number.toLowerCase().includes(s('search')))
      .filter((q) => !s('document_type') || q.document_type === s('document_type'))
      .filter((q) => !s('client_search') || (q.client_name ?? '').toLowerCase().includes(s('client_search')))
      .filter((q) => !s('status') || s('status').split(',').includes(q.status))
      .filter((q) => !s('client_id') || q.client_id === s('client_id'))
      .filter((q) => !s('date_from') || q.issue_date >= s('date_from'))
      .filter((q) => !s('date_to') || q.issue_date <= s('date_to'))
      .sort((a, b) => b.number.localeCompare(a.number))
    const page = Number(params.page ?? 1)
    return { items: rows.slice((page - 1) * QUOTE_PAGE_SIZE, page * QUOTE_PAGE_SIZE), total: rows.length }
  }

  async function get(url: string, params?: Record<string, unknown>): Promise<unknown> {
    const joinable = onboarding.get(url, params)
    if (joinable !== undefined) return joinable
    const setting = settings.get(url, params)
    if (setting !== undefined) return setting
    const doc = documents.get(url, params)
    if (doc !== undefined) return doc
    const client = clients.get(url, params)
    if (client !== undefined) return client
    if (url === '/quotes') return list(params)
    if (url === '/quotes/lines') {
      const q = String(params?.search ?? '').toLowerCase()
      const items = list({ ...params, search: '' }).items.flatMap((quote) =>
        quote.lines
          .filter((l) => !q || (l.description ?? '').toLowerCase().includes(q) || quote.number.toLowerCase().includes(q))
          .map((l, position) => ({
            line_id: l.id, position, reference: l.reference, description: l.description, quantity: l.quantity, unit: l.unit,
            unit_price: l.unit_price, vat_rate: l.vat_rate, discount_percent: l.discount_percent, total_ht: l.total_ht,
            product_id: l.product_id, quote_id: quote.id, quote_number: quote.number, quote_status: quote.status,
          })),
      )
      return { items: items.slice(0, Number(params?.page_size ?? 20)) }
    }
    const quote = /^\/quotes\/([^/]+)$/.exec(url)
    const found = quote && quotes.get(quote[1])
    if (quote) return found ? shown(found) : Promise.reject(new Error('introuvable'))
    if (url === '/billing/profiles') return PROFILES
    if (url === '/billing/quote-document-types') return TYPES
    if (url === '/billing/vat-rates') return ['20', '10', '5.5', '2.1', '0'].map((rate) => ({ rate, label: `TVA ${rate} %` }))
    if (url === '/billing/units') return KIT_UNITS.map((label, i) => ({ id: `u${i}`, label }))
    if (url === '/billing/document-columns') return {}
    if (url === '/attachments') return attachments.get(String(params?.parent_id)) ?? []
    const product = catalog.get(url, params)
    if (product !== undefined) return product
    const imported = imports.get(url, params)
    if (imported !== undefined) return imported
    return Promise.reject(new Error(`Apercu : ${url} non simule`))
  }

  async function post(url: string, body?: unknown): Promise<unknown> {
    const created = onboarding.post(url)
    if (created !== undefined) return created
    const setting = settings.post(url, body)
    if (setting !== undefined) return setting
    const doc = documents.post(url, body)
    if (doc !== undefined) return doc
    const client = clients.post(url, body)
    if (client !== undefined) return client
    if (url === '/quotes') {
      seq += 1
      const id = `q${seq}`
      const base = { ...toDetail(0), id, number: `DV-2026-${String(seq).padStart(4, '0')}`, status: 'draft', is_avenant: false, avenant_number: null }
      quotes.set(id, applyPayload(base, body as QuotePayload))
      return { id, number: base.number }
    }
    const action = /^\/quotes\/([^/]+)\/(send|accept|invoice|duplicate)$/.exec(url)
    if (action) {
      const q = quotes.get(action[1])
      if (!q) throw new Error('introuvable')
      if (action[2] === 'duplicate') {
        seq += 1
        const id = `q${seq}`
        quotes.set(id, { ...q, id, number: `DV-2026-${String(seq).padStart(4, '0')}`, status: 'draft' })
        return { id }
      }
      quotes.set(q.id, { ...q, status: action[2] === 'send' ? 'sent' : 'accepted' })
      if (action[2] !== 'invoice') return {}
      notice('Facture créée (simulation)')
      return { invoice_id: documents.invoiceQuote(q) }
    }
    if (url === '/quotes/batch/archive') {
      const { ids, archive } = body as { ids: string[]; archive: boolean }
      ids.forEach((id) => (archive ? archived.add(id) : archived.delete(id)))
      return {}
    }
    const product = catalog.post(url, body)
    if (product !== undefined) return product
    const imported = imports.post(url)
    if (imported !== undefined) return imported
    if (url === '/attachments' && body instanceof FormData) {
      const file = body.get('file') as File
      const parent = String(body.get('parent_id'))
      const item: Attachment = { id: `a${Date.now()}`, filename: file.name, file_size: file.size, file_url: '', content_type: file.type, import_id: null, created_at: new Date().toISOString() }
      attachments.set(parent, [...(attachments.get(parent) ?? []), item])
      return item
    }
    if (url === '/ai/extract-document') return { import_id: 'imp1', status: 'pending' }
    throw new Error(`Apercu : ${url} non simule`)
  }

  function adminCall(run: () => unknown, url: string): Promise<unknown> {
    try {
      const value = run()
      return value !== undefined ? delay(value) : Promise.reject(new Error(`Apercu : ${url} non simule`))
    } catch (err) {
      return Promise.reject(err)
    }
  }

  return {
    get: <T,>(url: string, params?: Record<string, unknown>) => get(url, params).then((v) => delay(v as T)),
    post: <T,>(url: string, body?: unknown) => post(url, body).then((v) => delay(v as T)),
    patch: <T,>(url: string, body?: unknown) => {
      const setting = settings.patch(url, body)
      if (setting !== undefined) return delay(setting as T)
      if (documents.patch(url, body) || clients.patch(url, body) || catalog.patch(url, body) || imports.patch(url)) return delay(({} as unknown) as T)
      const m = /^\/quotes\/([^/]+)$/.exec(url)
      const q = m && quotes.get(m[1])
      if (q) quotes.set(q.id, applyPayload(q, body as QuotePayload))
      return delay(({} as unknown) as T)
    },
    put: <T,>(url: string, body?: unknown) => {
      const setting = settings.put(url, body)
      return setting !== undefined ? delay(setting as T) : Promise.reject(new Error(`Apercu : ${url} non simule`))
    },
    admin: {
      get: <T,>(url: string, params?: Record<string, unknown>) => adminCall(() => settings.admin.get(url, params), url) as Promise<T>,
      post: <T,>(url: string, body?: unknown) => adminCall(() => settings.admin.post(url, body), url) as Promise<T>,
      put: <T,>(url: string, body?: unknown) => adminCall(() => settings.admin.put(url, body), url) as Promise<T>,
      patch: <T,>(url: string, body?: unknown) => adminCall(() => settings.admin.patch(url, body), url) as Promise<T>,
      delete: <T,>(url: string) => adminCall(() => settings.admin.remove(url), url) as Promise<T>,
    },
    delete: <T,>(url: string) => {
      const setting = settings.remove(url)
      if (setting !== undefined) return delay(setting as T)
      if (documents.remove(url) || clients.remove(url) || catalog.remove(url) || imports.remove(url)) return delay((null as unknown) as T)
      const id = url.split('/').pop()
      attachments.forEach((items, key) => attachments.set(key, items.filter((a) => a.id !== id)))
      return delay((null as unknown) as T)
    },
    blob: (url) => {
      const file = imports.blob(url)
      return file ? delay(file) : Promise.reject(new Error(`Apercu : ${url} non simule`))
    },
    download: async (_url, filename) => {
      notice(`Téléchargement simulé : ${filename}`)
    },
    postDownload: async (_url, _body, pick) => {
      notice(`Téléchargement simulé : ${pick('application/zip')}`)
    },
    openPage: (url) => {
      notice(`Ouverture simulée : ${url}`)
    },
    external: <T,>(url: string) => delay(clients.external(url) as T),
    preview: true,
  }
}
