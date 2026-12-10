// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu /kit : routes des pages de reglages simulees en memoire. Donnees
// fictives uniquement : aucune cle, aucun identifiant, aucun secret reel
// (les champs secrets sont renvoyes masques, comme le ferait le serveur).

import type { AiConfig, AiModel, AiProvider, AiUsage } from '@/lib/ai'
import type { BankAccount, BillingProfileData, RoundingConfig, VatRateItem } from '@/lib/billing'
import type { DocType, DocumentStyling } from '@/lib/documentSettings'
import type { StorageConnection } from '@/lib/storage'

type Body = Record<string, unknown>
type Notice = (title: string) => void

export function createSettingsPreview(notice: Notice) {
  const storage: StorageConnection[] = [
    { id: 'st1', provider: 'dropbox', label: 'Dropbox', connected_at: '2026-10-14 09:12:00+00:00', account_email: 'compta@exemple.fr' },
  ]

  const apiKeys = {
    auth_url: 'https://auth.exemple.test',
    oauth_config: {
      google: { enabled: true, client_id: 'demo-google-client.apps.exemple.test', client_secret: '••••' },
      microsoft: { enabled: true, client_id: 'demo-microsoft-client', client_secret: '••••' },
      apple: { enabled: false, client_id: '', client_secret: '' },
    },
    api_keys: {
      inpi: { username: 'compte-demo@exemple.fr', password: '••••' },
      s3: { endpoint: 'https://s3.exemple.test', access_key: 'DEMO-ACCESS-KEY', secret_key: '••••', bucket: 'kerpta-demo', region: 'gra', base_path: 'kerpta/' },
    },
  }

  const bankAccounts: BankAccount[] = [
    { id: 'ba1', label: 'Compte principal', bank_name: 'Banque Exemple', iban: 'FR7600000000000000000000001', bic: 'EXEMFRPP', is_default: true, rib_attachment_id: 'rib1', rib_url: '#rib-fictif', rib_reference: null },
    { id: 'ba2', label: 'Compte travaux', bank_name: null, iban: 'FR7600000000000000000000002', bic: null, is_default: false, rib_attachment_id: null, rib_url: null, rib_reference: null },
  ]
  const profileBase = {
    bank_account_id: 'ba1', bank_account_label: 'Compte principal', bank_account_iban: 'FR7600000000000000000000001',
    late_penalty_rate: null, discount_rate: null, recovery_fee: 40, early_payment_discount: false, payment_note: null,
    legal_mentions_auto: true, legal_mentions: null,
  }
  const profiles: BillingProfileData[] = [
    { ...profileBase, id: 'bp1', name: 'Standard', payment_terms: 30, payment_term_type: 'end_of_month', payment_term_day: null, payment_method: 'Virement', footer: 'Paiement à 30 jours fin de mois. Pénalités de retard : 3 fois le taux légal.', is_default: true },
    { ...profileBase, id: 'bp2', name: 'Collectivités', payment_terms: 30, payment_term_type: 'net', payment_term_day: null, payment_method: 'Mandat administratif', footer: 'Paiement par mandat administratif à 30 jours.', is_default: false },
  ]
  const units = ['u', 'm²', 'ml', 'h', 'forfait', 'jour'].map((label, position) => ({ id: `un${position}`, label, position }))
  const paymentMethods = ['Virement', 'Chèque', 'Carte bancaire', 'Mandat administratif'].map((label, position) => ({ id: `pm${position}`, label, position }))
  let vatRates: VatRateItem[] = [
    { rate: '20', label: 'Normal' }, { rate: '10', label: 'Intermédiaire' }, { rate: '5.5', label: 'Réduit' }, { rate: '2.1', label: 'Particulier' }, { rate: '0', label: 'Exonéré' },
  ]
  let rounding: RoundingConfig = { quantity_display: 2, quantity_calc: 3, unit_price_display: 2, unit_price_calc: 4 }
  const organization: Record<string, unknown> = {
    id: 'o-demo', name: 'Atelier Martin Rénovation', vat_regime: 'normal', vat_exigibility: 'encaissements',
    legal_form: 'SARL', capital: '10 000', org_siren: '000000000', rcs_city: 'Exempleville', vat_number: 'FR00000000000',
    phone: '01 00 00 00 00', email: 'contact@exemple.fr', website: 'www.exemple.fr',
  }
  let printStyle = { style: 'moderne' }
  const documentHeader: Record<string, boolean> = { show_logo: true, show_company_name: true }
  const footerOpts: Record<string, boolean> = { show_phone: true, show_email: true, show_website: false, footer_logo_first_page: true, footer_logo_other_pages: false, show_page_number: true }
  let quoteTypes: DocType[] = [
    { key: 'devis', title: 'Devis', columns: {} },
    { key: 'bpu', title: 'BPU', columns: { quantity: false, total_ht: false } },
    { key: 'attachement', title: 'Attachement', columns: { unit_price: false } },
  ]
  let invoiceCols: Record<string, boolean> = { total_ttc: false }
  let styling: DocumentStyling = {
    themes: { moderne: { font_sizes: { doc_title: 16 }, font_weights: { doc_title: 700 }, colors: { title: '#1f3a5f' }, borders: {} } },
    column_labels: { customer_reference: 'Votre référence' },
    show_sections_quotes: { bank_details: false },
    spacing: { page_margin_top: 14 },
  }
  const mergeStyling = (b: Body) => {
    const themes = (b.themes ?? {}) as Record<string, Record<string, Record<string, unknown>>>
    for (const [t, groups] of Object.entries(themes)) {
      const cur = (styling.themes[t] ??= { font_sizes: {}, font_weights: {}, colors: {}, borders: {} }) as unknown as Record<string, Record<string, unknown>>
      for (const [g, v] of Object.entries(groups)) cur[g] = { ...(cur[g] ?? {}), ...v }
    }
    for (const k of ['column_labels', 'show_sections_quotes', 'spacing'] as const) if (b[k]) styling = { ...styling, [k]: { ...styling[k], ...(b[k] as object) } }
    return styling
  }
  const labelList = (kind: string) => (kind === 'units' ? units : paymentMethods)

  function get(url: string, _params?: Record<string, unknown>): unknown {
    if (url === '/billing/bank-accounts') return bankAccounts
    if (url === '/billing/profiles') return profiles
    if (url === '/billing/units') return units
    if (url === '/billing/payment-methods') return paymentMethods
    if (url === '/billing/vat-rates') return vatRates
    if (url === '/billing/rounding') return rounding
    if (url === '/billing/print-style') return printStyle
    if (url === '/billing/document-header') return documentHeader
    if (url === '/billing/page-footer-options') return footerOpts
    if (url === '/billing/quote-document-types') return quoteTypes
    if (url === '/billing/invoice-columns') return invoiceCols
    if (url === '/billing/document-styling') return styling
    if (/^\/organizations\/[^/]+\/logo$/.test(url)) return { logo_b64: null }
    if (/^\/organizations\/[^/]+$/.test(url)) return organization

    if (url === '/storage/connections') return storage
    if (url === '/config/api-keys') return apiKeys
    return undefined
  }

  function post(url: string, body?: unknown): unknown {
    const b = (body ?? {}) as Body
    if (url === '/billing/bank-accounts') {
      if (b.is_default) bankAccounts.forEach((a) => (a.is_default = false))
      bankAccounts.push({ id: `ba${Date.now()}`, label: String(b.label), bank_name: (b.bank_name as string) ?? null, iban: String(b.iban), bic: (b.bic as string) ?? null, is_default: Boolean(b.is_default), rib_attachment_id: null, rib_url: null, rib_reference: null })
      return { ok: true }
    }
    const rib = /^\/billing\/bank-accounts\/([^/]+)\/rib$/.exec(url)
    if (rib) {
      const a = bankAccounts.find((x) => x.id === rib[1])
      if (a) a.rib_url = '#rib-fictif'
      return { ok: true }
    }
    if (url === '/billing/profiles') {
      if (b.is_default) profiles.forEach((p) => (p.is_default = false))
      profiles.push({ ...profileBase, ...(b as Partial<BillingProfileData>), id: `bp${Date.now()}`, bank_account_label: bankAccounts.find((a) => a.id === b.bank_account_id)?.label ?? null, footer: null } as BillingProfileData)
      return { ok: true }
    }
    const list = /^\/billing\/(units|payment-methods)$/.exec(url)
    if (list) {
      const items = labelList(list[1])
      items.push({ id: `${list[1]}-${Date.now()}`, label: String(b.label), position: items.length })
      return { ok: true }
    }
    if (url === '/storage/connect') {
      if (b.provider !== 'ftp') throw new Error('OAuth indisponible dans l’aperçu')
      storage.push({ id: `st${Date.now()}`, provider: 'ftp', label: `FTP (${String(b.host)})`, connected_at: new Date().toISOString() })
      notice('Connexion FTP simulée')
      return { id: 'st-new', status: 'created' }
    }
    return undefined
  }

  function patch(url: string, body?: unknown): unknown {
    const b = (body ?? {}) as Body
    if (/^\/organizations\/[^/]+\/modules$/.test(url)) return {}
    const account = /^\/billing\/bank-accounts\/([^/]+)$/.exec(url)
    if (account) {
      if (b.is_default) bankAccounts.forEach((a) => (a.is_default = false))
      Object.assign(bankAccounts.find((a) => a.id === account[1]) ?? {}, b)
      return { ok: true }
    }
    const profile = /^\/billing\/profiles\/([^/]+)$/.exec(url)
    if (profile) {
      if (b.is_default) profiles.forEach((p) => (p.is_default = false))
      const p = profiles.find((x) => x.id === profile[1])
      if (p) Object.assign(p, b, { bank_account_label: bankAccounts.find((a) => a.id === b.bank_account_id)?.label ?? null })
      return { ok: true }
    }
    const item = /^\/billing\/(units|payment-methods)\/([^/]+)$/.exec(url)
    if (item) {
      Object.assign(labelList(item[1]).find((i) => i.id === item[2]) ?? {}, { label: String(b.label) })
      return { ok: true }
    }
    if (url === '/billing/vat-rates') {
      vatRates = body as VatRateItem[]
      return vatRates
    }
    if (url === '/billing/rounding') {
      rounding = body as RoundingConfig
      return rounding
    }
    if (url === '/billing/print-style') return (printStyle = b as { style: string })
    if (url === '/billing/document-header') return Object.assign(documentHeader, b)
    if (url === '/billing/page-footer-options') return Object.assign(footerOpts, b)
    if (url === '/billing/quote-document-types') return (quoteTypes = body as DocType[])
    if (url === '/billing/invoice-columns') return (invoiceCols = b as Record<string, boolean>)
    if (url === '/billing/document-styling') return mergeStyling(b)
    return undefined
  }

  function put(url: string, _body?: unknown): unknown {
    if (url === '/config/oauth' || url === '/config/external-keys') return saved('Enregistrement simulé')
    return undefined
  }

  function remove(url: string): unknown {
    const del = <T extends { id: string }>(items: T[], id: string) => {
      const i = items.findIndex((x) => x.id === id)
      if (i >= 0) items.splice(i, 1)
      return { ok: true }
    }
    const rib = /^\/billing\/bank-accounts\/([^/]+)\/rib$/.exec(url)
    if (rib) {
      const a = bankAccounts.find((x) => x.id === rib[1])
      if (a) a.rib_url = null
      return { ok: true }
    }
    const account = /^\/billing\/bank-accounts\/([^/]+)$/.exec(url)
    if (account) return del(bankAccounts, account[1])
    const profile = /^\/billing\/profiles\/([^/]+)$/.exec(url)
    if (profile) return del(profiles, profile[1])
    const item = /^\/billing\/(units|payment-methods)\/([^/]+)$/.exec(url)
    if (item) return del(labelList(item[1]), item[2])
    const conn = /^\/storage\/connections\/([^/]+)$/.exec(url)
    if (conn) {
      const i = storage.findIndex((c) => c.id === conn[1])
      if (i >= 0) storage.splice(i, 1)
      return { status: 'deleted' }
    }
    return undefined
  }

  const aiProviders: AiProvider[] = [
    { id: 'ap1', name: 'Ollama du bureau', type: 'ollama', base_url: 'http://ollama.exemple.test:11434', is_active: true, last_check_at: '2026-12-09T08:00:00Z', last_check_ok: true, model_count: 3 },
    { id: 'ap2', name: 'Mistral', type: 'mistral', base_url: null, is_active: true, last_check_at: '2026-12-08T08:00:00Z', last_check_ok: false, model_count: 1 },
  ]
  const aiModel = (id: string, provider: AiProvider, name: string, caps: string[], active = true): AiModel => ({
    id, provider_id: provider.id, provider_name: provider.name, provider_type: provider.type, model_id: name, display_name: name, capabilities: caps, context_window: 32768, is_active: active,
  })
  const aiModels: AiModel[] = [
    aiModel('am1', aiProviders[0], 'qwen2.5-vl:7b', ['vision', 'chat']),
    aiModel('am2', aiProviders[0], 'llama3.1:8b', ['chat']),
    aiModel('am3', aiProviders[0], 'deepseek-r1:14b', ['reasoning'], false),
    aiModel('am4', aiProviders[1], 'mistral-small-latest', ['chat']),
  ]
  const aiConfig: AiConfig = {
    ai_enabled: true, ai_litellm_base_url: 'http://litellm:4000', has_master_key: true, ai_paddlex_url: 'http://ocr.exemple.test:12321',
    ai_features: { chat: false }, ai_extraction_prompt: null,
    roles: { vl: aiModels[0], instruct: aiModels[1], thinking: null },
  }
  const aiUsage: AiUsage = {
    total_tokens_in: 1_284_300, total_tokens_out: 312_800, total_calls: 1426,
    calls_by_role: { vl: 812, instruct: 614 },
    daily_stats: Array.from({ length: 30 }, (_, i) => {
      const date = `2026-11-${String(i + 1).padStart(2, '0')}`
      const calls = 20 + ((i * 37) % 60)
      return { date, calls, tokens_in: calls * 900, tokens_out: calls * 220 }
    }),
    top_organizations: [
      { name: 'Atelier Martin Rénovation', tokens: 742_000 },
      { name: 'SCI Les Tilleuls', tokens: 391_500 },
    ],
  }
  const saved = (title: string) => {
    notice(title)
    return { ok: true }
  }

  const admin = {
    get: (url: string, _params?: Record<string, unknown>): unknown => {
      if (url === '/ai/config') return aiConfig
      if (url === '/ai/providers') return aiProviders
      if (url === '/ai/models') return aiModels
      if (url === '/ai/usage') return aiUsage
      return undefined
    },
    post: (url: string, _body?: unknown): unknown => {
      if (url === '/ai/config/test') return { ok: true, message: 'LiteLLM répond (simulation)' }
      if (url === '/ai/config/test-paddlex') return { ok: false, message: 'PaddleX injoignable (simulation)' }
      if (/^\/ai\/providers\/[^/]+\/sync$/.test(url)) return { message: 'Modèles synchronisés (simulation)' }
      if (url === '/ai/providers') return { id: 'ap-new', test: { success: true, message: '' }, synced: 0 }
      return undefined
    },
    put: (url: string, body?: unknown): unknown => {
      const b = (body ?? {}) as Body
      if (url === '/ai/config') {
        if ('ai_features' in b) aiConfig.ai_features = b.ai_features as Record<string, boolean>
        if ('ai_extraction_prompt' in b) aiConfig.ai_extraction_prompt = (b.ai_extraction_prompt as string | null) ?? null
        return saved('Enregistrement simulé')
      }
      if (url === '/ai/roles') {
        for (const role of ['vl', 'instruct', 'thinking'] as const) aiConfig.roles[role] = aiModels.find((m) => m.id === b[role]) ?? null
        return { ok: true }
      }
      const model = /^\/ai\/models\/([^/]+)$/.exec(url)
      if (model) {
        const m = aiModels.find((x) => x.id === model[1])
        if (m) m.is_active = Boolean(b.is_active)
        return { ok: true }
      }
      if (/^\/ai\/providers\/[^/]+$/.test(url)) return { ok: true, test: { success: true, message: '' }, synced: 3 }
      return undefined
    },
    patch: (_url: string, _body?: unknown): unknown => undefined,
    remove: (url: string): unknown => {
      const provider = /^\/ai\/providers\/([^/]+)$/.exec(url)
      if (provider) {
        const i = aiProviders.findIndex((p) => p.id === provider[1])
        if (i >= 0) aiProviders.splice(i, 1)
        return { ok: true }
      }
      const model = /^\/ai\/models\/([^/]+)$/.exec(url)
      if (model) {
        const i = aiModels.findIndex((m) => m.id === model[1])
        if (i >= 0) aiModels.splice(i, 1)
        return { ok: true }
      }
      return undefined
    },
  }

  return { get, post, patch, put, remove, admin }
}
