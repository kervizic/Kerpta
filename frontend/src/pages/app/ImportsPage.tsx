// Kerpta - Page Import IA (liste + detail overlay)
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { useEffect, useState, useRef, useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Loader2, X, Upload, Sparkles, ChevronLeft, ChevronRight,
  ExternalLink, CheckCircle2, XCircle, Brain, Trash2, Download,
  Package, UserRound, ChevronDown, ChevronUp, Check,
} from 'lucide-react'
import { orgGet, orgPost, orgPatch, orgDelete, orgDownload } from '@/lib/orgApi'
import { useAuthStore } from '@/stores/authStore'
import ClientCombobox from '@/components/app/ClientCombobox'
import ColumnFilterHeader, { type FilterValues, type FilterOption } from '@/components/app/ColumnFilter'
import MobileFilterPanel from '@/components/app/MobileFilterPanel'
import PageLayout from '@/components/app/PageLayout'
import ImportDocumentModal from '@/components/app/ImportDocumentModal'
import ProductAutocomplete, { type AutocompleteProduct } from '@/components/app/ProductAutocomplete'
import LineMapper, { type MappedLine } from '@/components/app/LineMapper'
import {
  BTN, BTN_SM, BTN_SECONDARY, BTN_DANGER, BTN_CLOSE, CARD, INPUT, LINE_INPUT, LABEL, SELECT, LINE_SELECT,
  OVERLAY_BACKDROP, OVERLAY_PANEL, OVERLAY_HEADER, BADGE_COUNT, SECTION,
} from '@/lib/formStyles'
import { fmtCurrency } from '@/lib/formatting'

// -- Types --------------------------------------------------------------------

interface ImportItem {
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
  extracted_total_ht: number | null
  extracted_total_tva: number | null
  extracted_total_ttc: number | null
  extracted_iban: string | null
  extracted_payment_mode: string | null
  extracted_currency: string | null
  extracted_json: Record<string, unknown> | null
  prompt_sent: string | null
  confidence: number | null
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
  lines: ImportLine[]
}

interface ImportLine {
  id?: string
  position: number
  extracted_designation: string | null
  extracted_description: string | null
  extracted_reference: string | null
  extracted_quantity: number | null
  extracted_unit: string | null
  extracted_unit_price: number | null
  extracted_vat_rate: number | null
  extracted_total_ht: number | null
  match_confidence: number | null
  match_status: string | null
}

// -- Types Import Catalogue ---------------------------------------------------

type CatalogAction = 'create_client' | 'create_catalog' | 'link_existing' | 'skip'

interface LineAction {
  line_id: number // position de la ligne
  action: CatalogAction
  existing_product_id?: string
  search_text: string // texte de recherche pour ProductAutocomplete
}

interface CatalogSuggestion {
  line_id: number
  product_id: string
  product_name: string
  confidence: number
}

// -- Constantes ---------------------------------------------------------------

const DOC_TYPE_OPTIONS = [
  { value: 'facture', label: 'Facture' },
  { value: 'avoir', label: 'Avoir' },
  { value: 'devis', label: 'Devis' },
  { value: 'pro_forma', label: 'Proforma' },
  { value: 'bon_commande', label: 'Bon de commande' },
  { value: 'bon_livraison', label: 'Bon de livraison' },
  { value: 'releve', label: 'Releve' },
  { value: 'acompte', label: 'Acompte' },
]

const DOC_TYPE_LABELS: Record<string, string> = {}
DOC_TYPE_OPTIONS.forEach((o) => { DOC_TYPE_LABELS[o.value] = o.label })

/** Mapping type de document -> target_type pour la validation */
function docTypeToTarget(docType: string): 'invoice' | 'quote' | 'order' {
  if (['facture', 'avoir', 'releve', 'acompte'].includes(docType)) return 'invoice'
  if (['devis', 'pro_forma'].includes(docType)) return 'quote'
  return 'order'
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'En attente', cls: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400' },
  validated: { label: 'Valide', cls: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' },
  rejected: { label: 'Rejete', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400' },
}

function confidenceBadge(confidence: number | null) {
  if (confidence == null) return { label: '-', cls: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' }
  const pct = Math.round(confidence * 100)
  if (confidence >= 0.8) return { label: `${pct}%`, cls: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400' }
  if (confidence >= 0.5) return { label: `${pct}%`, cls: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400' }
  return { label: `${pct}%`, cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400' }
}

/** Badge de statut en tenant compte de extraction_status */
function extractionBadge(item: ImportItem): { label: string; cls: string; isExtracting: boolean } {
  const es = item.extraction_status
  if (es === 'uploading' || es === 'extracting') {
    return { label: 'Extraction en cours...', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400', isExtracting: true }
  }
  if (es === 'error') {
    return { label: 'Erreur', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400', isExtracting: false }
  }
  // extraction_status === 'done' -> affichage normal du status utilisateur
  const st = STATUS_LABELS[item.status] || { label: item.status, cls: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' }
  return { ...st, isExtracting: false }
}

// -- Filtres ------------------------------------------------------------------

const IMPORT_FILTERS: FilterOption[] = [
  { column: 'search', label: 'Recherche', type: 'text', placeholder: 'Fichier, client...' },
  { column: 'status', label: 'Statut', type: 'multi-select', options: [
    { value: 'pending', label: 'En attente' },
    { value: 'validated', label: 'Valide' },
    { value: 'rejected', label: 'Rejete' },
  ] },
]

// -- Composant principal ------------------------------------------------------

export default function ImportsPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [page, setPage] = useState(1)
  const [filters, setFilters] = useState<FilterValues>({})
  const [debouncedFilters, setDebouncedFilters] = useState<FilterValues>({})
  const [showMobileFilters, setShowMobileFilters] = useState(false)

  const qc = useQueryClient()
  const invalidate = () => { void qc.invalidateQueries({ queryKey: ['imports'] }) }

  const updateFilter = (column: string, value: string | string[]) => {
    setFilters((prev) => ({ ...prev, [column]: value }))
    setPage(1)
  }

  // Debounce des filtres (300ms)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    debounceRef.current = setTimeout(() => setDebouncedFilters(filters), 300)
    return () => clearTimeout(debounceRef.current)
  }, [filters])

  const { data: rawData, isLoading } = useQuery({
    queryKey: ['imports', { page, filters: debouncedFilters }],
    queryFn: () => {
      const params: Record<string, string | number | undefined> = { page, page_size: 25 }
      if (debouncedFilters.search) params.search = debouncedFilters.search as string
      const statusArr = debouncedFilters.status as string[] | undefined
      if (statusArr?.length === 1) params.status = statusArr[0]
      return orgGet<{ items: ImportItem[]; total: number }>('/imports', params)
    },
  })

  // Auto-refresh si des imports sont en cours d'extraction
  const hasExtracting = (rawData?.items ?? []).some(
    (i) => i.extraction_status === 'uploading' || i.extraction_status === 'extracting'
  )
  useEffect(() => {
    if (!hasExtracting) return
    const id = setInterval(() => { void qc.invalidateQueries({ queryKey: ['imports'] }) }, 5000)
    return () => clearInterval(id)
  }, [hasExtracting, qc])

  // Filtre statut multi-select cote client
  const statusArr = debouncedFilters.status as string[] | undefined
  let imports = rawData?.items ?? []
  if (statusArr && statusArr.length > 1) {
    imports = imports.filter((i) => statusArr.includes(i.status))
  }
  const total = rawData?.total ?? 0
  const totalPages = Math.ceil(total / 25)

  const activeFilterCount = Object.values(filters).filter((v) =>
    (typeof v === 'string' && v) || (Array.isArray(v) && v.some(Boolean))
  ).length

  return (
    <PageLayout
      icon={<Sparkles className="w-5 h-5 text-kerpta" />}
      title="Import IA"
      actions={<>
        {activeFilterCount > 0 && (
          <span className="text-[10px] bg-kerpta-100 text-kerpta-700 dark:bg-kerpta-900/40 dark:text-kerpta-400 px-2 py-0.5 rounded-full font-medium">
            {activeFilterCount} filtre{activeFilterCount > 1 ? 's' : ''}
          </span>
        )}
        {/* Bouton filtres mobile */}
        <button
          onClick={() => setShowMobileFilters(true)}
          className={`md:hidden relative p-2 rounded-lg border transition ${
            activeFilterCount > 0 ? 'border-kerpta-300 bg-kerpta-50 text-kerpta-600 dark:border-kerpta-600 dark:bg-kerpta-900/30 dark:text-kerpta-400' : 'border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700'
          }`}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
          </svg>
          {activeFilterCount > 0 && (
            <span className={`absolute -top-1 -right-1 w-4 h-4 ${BADGE_COUNT}`}>
              {activeFilterCount}
            </span>
          )}
        </button>
        <button onClick={() => setShowImport(true)} className={BTN}>
          <Upload className="w-4 h-4" /> <span className="hidden sm:inline">Importer</span>
        </button>
      </>}
    >
      {/* Desktop : tableau */}
      <div className="hidden md:block bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-700 text-left">
              <ColumnFilterHeader filter={IMPORT_FILTERS[0]} value={filters.search || ''} onChange={(v) => updateFilter('search', v)} />
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase">Type</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase">Client</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase">TTC</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase">Confiance</th>
              <ColumnFilterHeader filter={IMPORT_FILTERS[1]} value={filters.status || []} onChange={(v) => updateFilter('status', v)} />
              <th className="px-4 py-3 text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase">Date</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} className="py-12 text-center"><Loader2 className="w-6 h-6 animate-spin text-kerpta mx-auto" /></td></tr>
            ) : imports.length === 0 ? (
              <tr><td colSpan={7} className="py-12 text-center text-gray-400 dark:text-gray-500 text-sm">Aucun import trouve</td></tr>
            ) : (
              imports.map((item) => {
                const eb = extractionBadge(item)
                const conf = confidenceBadge(item.confidence)
                return (
                  <tr
                    key={item.id}
                    onClick={() => { if (!eb.isExtracting) setSelectedId(item.id) }}
                    className={`border-b border-gray-50 dark:border-gray-700 transition ${eb.isExtracting ? 'opacity-60' : 'hover:bg-kerpta-50/50 dark:hover:bg-kerpta-900/30 cursor-pointer'}`}
                  >
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">
                      <div className="flex items-center gap-2 max-w-[200px]">
                        {eb.isExtracting ? (
                          <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-kerpta shrink-0" />
                        )}
                        <span className="truncate">{item.source_filename || '-'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {eb.isExtracting ? '-' : (DOC_TYPE_LABELS[item.extracted_doc_type ?? ''] || item.extracted_doc_type || '-')}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400 truncate max-w-[160px]">
                      {eb.isExtracting ? '-' : (item.extracted_destinataire_name || '-')}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-200 whitespace-nowrap">
                      {eb.isExtracting ? '-' : (item.extracted_total_ttc != null ? fmtCurrency(item.extracted_total_ttc) : '-')}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {eb.isExtracting ? '-' : (
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${conf.cls}`}>{conf.label}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${eb.cls}`}>{eb.label}</span>
                      {item.extraction_status === 'error' && item.error_message && (
                        <span className="block text-[10px] text-red-500 dark:text-red-400 mt-0.5 truncate max-w-[180px]" title={item.error_message}>
                          {item.error_message}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                      {item.created_at ? (
                        <div className="text-xs leading-tight">
                          <div>{new Date(item.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
                          <div className="text-gray-400 dark:text-gray-500">{new Date(item.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
                        </div>
                      ) : '-'}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile : cartes */}
      <div className="md:hidden space-y-2">
        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-kerpta" /></div>
        ) : imports.length === 0 ? (
          <div className="py-12 text-center text-gray-400 dark:text-gray-500 text-sm">Aucun import trouve</div>
        ) : (
          imports.map((item) => {
            const eb = extractionBadge(item)
            const conf = confidenceBadge(item.confidence)
            return (
              <div
                key={item.id}
                onClick={() => { if (!eb.isExtracting) setSelectedId(item.id) }}
                className={`${CARD} p-4 transition ${eb.isExtracting ? 'opacity-60' : 'cursor-pointer hover:border-kerpta-200 dark:hover:border-kerpta-700 active:bg-kerpta-50/50 dark:active:bg-kerpta-900/30'}`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    {eb.isExtracting ? (
                      <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-kerpta shrink-0" />
                    )}
                    <span className="font-medium text-sm text-gray-900 dark:text-white truncate">
                      {item.source_filename || '-'}
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${eb.cls}`}>{eb.label}</span>
                </div>
                {item.extraction_status === 'error' && item.error_message && (
                  <p className="text-[10px] text-red-500 dark:text-red-400 pl-5 mb-1 truncate" title={item.error_message}>
                    {item.error_message}
                  </p>
                )}
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 pl-5">
                  <span>{DOC_TYPE_LABELS[item.extracted_doc_type ?? ''] || '-'}</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${conf.cls}`}>{conf.label}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mt-0.5 pl-5">
                  <span className="truncate">{item.extracted_destinataire_name || '-'}</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {item.extracted_total_ttc != null ? fmtCurrency(item.extracted_total_ttc) : '-'}
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center items-center gap-2 mt-4">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className={BTN_SM}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Page {page} / {totalPages}
          </span>
          <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className={BTN_SM}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filtres mobile */}
      {showMobileFilters && (
        <MobileFilterPanel
          filters={IMPORT_FILTERS}
          values={filters}
          onChange={(col, val) => updateFilter(col, val)}
          onClose={() => setShowMobileFilters(false)}
        />
      )}

      {/* Overlay detail */}
      {selectedId && (
        <ImportDetailOverlay
          importId={selectedId}
          onClose={() => setSelectedId(null)}
          onRefresh={invalidate}
        />
      )}

      {/* Import IA */}
      {showImport && (
        <ImportDocumentModal
          documentType="order"
          onClose={() => setShowImport(false)}
          onImported={() => { setShowImport(false); invalidate() }}
        />
      )}
    </PageLayout>
  )
}

// -- Overlay detail -----------------------------------------------------------

function ImportDetailOverlay({
  importId,
  onClose,
  onRefresh,
}: {
  importId: string
  onClose: () => void
  onRefresh: () => void
}) {
  const queryClient = useQueryClient()
  const { isAdmin } = useAuthStore()
  const [docType, setDocType] = useState<string>('')
  const [clientId, setClientId] = useState<string>('')
  const [docNumber, setDocNumber] = useState('')
  const [docDate, setDocDate] = useState('')
  const [docDueDate, setDocDueDate] = useState('')
  const [docRef, setDocRef] = useState('')
  const [docOrderNumber, setDocOrderNumber] = useState('')
  const [saving, setSaving] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [showFile, setShowFile] = useState(false)
  const [fileBlobUrl, setFileBlobUrl] = useState<string | null>(null)
  const [fileLoading, setFileLoading] = useState(false)
  const [mappedLines, setMappedLines] = useState<MappedLine[] | null>(null)

  // -- Catalogue import state
  const [showCatalog, setShowCatalog] = useState(false)
  const [catalogClientId, setCatalogClientId] = useState('')
  const [lineActions, setLineActions] = useState<LineAction[]>([])
  const [suggestions, setSuggestions] = useState<CatalogSuggestion[]>([])
  const [catalogSaving, setCatalogSaving] = useState(false)
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)

  async function loadFile() {
    if (fileBlobUrl) { setShowFile(!showFile); return }
    setFileLoading(true)
    setShowFile(true)
    try {
      const headers: Record<string, string> = {}
      const token = localStorage.getItem('supabase_access_token')
      if (token) headers.Authorization = `Bearer ${token}`
      const orgId = localStorage.getItem('kerpta_active_org')
      if (orgId) headers['X-Organization-Id'] = orgId
      const resp = await fetch(`/api/v1/imports/${importId}/file`, { headers })
      if (!resp.ok) throw new Error(`${resp.status}`)
      const blob = await resp.blob()
      setFileBlobUrl(URL.createObjectURL(blob))
    } catch {
      setFileBlobUrl(null)
    }
    setFileLoading(false)
  }

  const { data: detail, isLoading } = useQuery({
    queryKey: ['import-detail', importId],
    queryFn: () => orgGet<ImportItem>(`/imports/${importId}`),
  })

  // Initialiser le type et le client depuis les donnees extraites
  useEffect(() => {
    if (detail) {
      setDocType(detail.extracted_doc_type || '')
      setClientId(detail.client_id || '')
      setCatalogClientId(detail.client_id || '')
      setDocNumber(detail.extracted_doc_number || '')
      setDocDate(detail.extracted_doc_date || '')
      setDocDueDate(detail.extracted_doc_due_date || '')
      setDocRef(detail.extracted_reference || '')
      setDocOrderNumber(detail.extracted_order_number || '')
      // Initialiser les actions par ligne
      if (detail.lines?.length) {
        setLineActions(detail.lines.map((l) => ({
          line_id: l.position,
          action: 'create_client' as CatalogAction,
          search_text: '',
        })))
      }
    }
  }, [detail])

  // Charger les suggestions de matching quand la section catalogue est ouverte
  useEffect(() => {
    if (!showCatalog || !catalogClientId || !detail) return
    let cancelled = false
    async function load() {
      setSuggestionsLoading(true)
      try {
        const data = await orgGet<{ suggestions: CatalogSuggestion[] }>(
          `/imports/${importId}/catalog-suggestions`,
          { client_id: catalogClientId },
        )
        if (!cancelled) setSuggestions(data.suggestions ?? [])
      } catch {
        if (!cancelled) setSuggestions([])
      }
      if (!cancelled) setSuggestionsLoading(false)
    }
    void load()
    return () => { cancelled = true }
  }, [showCatalog, catalogClientId, importId, detail])

  function updateLineAction(position: number, patch: Partial<LineAction>) {
    setLineActions((prev) =>
      prev.map((la) => la.line_id === position ? { ...la, ...patch } : la),
    )
  }

  function setAllActions(action: CatalogAction) {
    setLineActions((prev) =>
      prev.map((la) => ({ ...la, action, existing_product_id: undefined, search_text: '' })),
    )
  }

  function acceptSuggestion(lineId: number, suggestion: CatalogSuggestion) {
    updateLineAction(lineId, {
      action: 'link_existing',
      existing_product_id: suggestion.product_id,
      search_text: suggestion.product_name,
    })
  }

  async function handleCatalogImport() {
    setCatalogSaving(true)
    try {
      await orgPost(`/imports/${importId}/catalog`, {
        client_id: catalogClientId || null,
        line_actions: lineActions.map((la) => ({
          line_id: la.line_id,
          action: la.action,
          existing_product_id: la.action === 'link_existing' ? la.existing_product_id : undefined,
        })),
      })
      queryClient.invalidateQueries({ queryKey: ['import-detail', importId] })
      onRefresh()
      setShowCatalog(false)
    } catch {
      alert('Erreur lors de l\'import catalogue')
    }
    setCatalogSaving(false)
  }

  async function handleValidate() {
    if (!detail) return
    setSaving(true)
    try {
      const targetType = docTypeToTarget(docType || detail.extracted_doc_type || 'bon_commande')
      const corrected: Record<string, unknown> = {
        document: {
          numero: docNumber || null,
          date_emission: docDate || null,
          date_echeance: docDueDate || null,
          reference: docRef || null,
          numero_commande: docOrderNumber || null,
        },
        meta: { type_document: docType || null },
      }
      // Include mapped lines if available
      if (mappedLines) {
        corrected.lignes = mappedLines.map((ml, i) => ({
          position: i,
          source: ml.source,
          source_id: ml.source_id,
          description: ml.description,
          quantite: ml.quantity,
          unite: ml.unit,
          prix_unitaire_ht: ml.unit_price,
          taux_tva: ml.vat_rate,
          remise_pourcent: ml.discount_percent,
          product_id: ml.product_id,
        }))
      }
      // Extraire les quote_ids uniques depuis les lignes mappees depuis des devis
      const quoteIds = mappedLines
        ? [...new Set(mappedLines.filter(ml => ml.source === 'quote_line' && ml.quote_id).map(ml => ml.quote_id!))]
        : null

      await orgPost(`/imports/${importId}/validate`, {
        action: 'create',
        target_type: targetType,
        client_id: clientId || null,
        corrected_json: corrected,
        quote_ids: quoteIds && quoteIds.length > 0 ? quoteIds : null,
      })
      onRefresh()
      onClose()
    } catch {
      /* */
    }
    setSaving(false)
  }

  // Auto-save debounce : sauvegarde automatique a chaque modification
  const autoSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const initialLoadDone = useRef(false)

  const doAutoSave = useCallback(async () => {
    if (!importId || !detail || detail.status === 'rejected') return
    try {
      const patchBody: Record<string, unknown> = {
        doc_type: docType || undefined,
        client_id: clientId || undefined,
        doc_number: docNumber || undefined,
        doc_date: docDate || undefined,
        doc_due_date: docDueDate || undefined,
        reference: docRef || undefined,
        order_number: docOrderNumber || undefined,
      }
      if (mappedLines && mappedLines.length > 0) {
        patchBody.corrected_json = {
          document: {
            numero: docNumber || null,
            date_emission: docDate || null,
            date_echeance: docDueDate || null,
            reference: docRef || null,
            numero_commande: docOrderNumber || null,
          },
          meta: { type_document: docType || null },
          lignes: mappedLines.map((ml, i) => ({
            position: i,
            source: ml.source,
            source_id: ml.source_id,
            quote_id: ml.quote_id,
            description: ml.description,
            quantite: ml.quantity,
            unite: ml.unit,
            prix_unitaire_ht: ml.unit_price,
            taux_tva: ml.vat_rate,
            remise_pourcent: ml.discount_percent,
            product_id: ml.product_id,
          })),
        }
      }
      await orgPatch(`/imports/${importId}`, patchBody)
      queryClient.invalidateQueries({ queryKey: ['import-detail', importId] })
    } catch {
      // Silencieux - pas d'alerte pour l'auto-save
    }
  }, [importId, detail, docType, clientId, docNumber, docDate, docDueDate, docRef, docOrderNumber, mappedLines, queryClient])

  // Declencher auto-save a chaque changement (debounce 800ms)
  useEffect(() => {
    if (!initialLoadDone.current) {
      // Ne pas auto-save au premier render (chargement initial des donnees)
      if (detail) initialLoadDone.current = true
      return
    }
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current)
    autoSaveRef.current = setTimeout(() => {
      void doAutoSave()
    }, 800)
    return () => { if (autoSaveRef.current) clearTimeout(autoSaveRef.current) }
  }, [docType, clientId, docNumber, docDate, docDueDate, docRef, docOrderNumber, mappedLines]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleReject() {
    setRejecting(true)
    try {
      await orgPost(`/imports/${importId}/reject`, {})
      onRefresh()
      queryClient.invalidateQueries({ queryKey: ['import-detail', importId] })
    } catch {
      /* */
    }
    setRejecting(false)
  }

  const conf = detail ? confidenceBadge(detail.confidence) : null
  const st = detail ? (STATUS_LABELS[detail.status] || { label: detail.status, cls: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' }) : null

  const fileUrl = detail?.source_file_url ? `/api/v1/imports/${importId}/file` : null

  return (
    <div className={OVERLAY_BACKDROP} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`${OVERLAY_PANEL} ${showFile ? 'max-w-7xl!' : ''}`} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={OVERLAY_HEADER}>
          <div className="flex items-center gap-3 min-w-0">
            <Sparkles className="w-5 h-5 text-kerpta shrink-0" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white truncate">
              {detail?.source_filename || 'Import'}
            </h2>
            {conf && <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${conf.cls}`}>{conf.label}</span>}
            {st && <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${st.cls}`}>{st.label}</span>}
          </div>
          <div className="flex items-center gap-2">
            {fileUrl && (
              <>
                <button
                  onClick={loadFile}
                  disabled={fileLoading}
                  className={`${BTN_SM} ${showFile ? 'bg-kerpta-50 dark:bg-kerpta-900/30' : ''}`}
                >
                  {fileLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                  {showFile ? 'Masquer' : 'Voir le fichier'}
                </button>
                <button
                  onClick={() => orgDownload(`/imports/${importId}/file`, detail?.source_filename || 'document')}
                  className={BTN_SM}
                  title="Telecharger le fichier source"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button onClick={onClose} className={BTN_CLOSE}>
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Contenu */}
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-kerpta" />
          </div>
        ) : detail ? (
          <div className={`flex flex-col ${showFile ? 'lg:flex-row' : ''}`}>
            {/* Fichier source (PDF viewer) */}
            {showFile && (
              <div className="lg:w-1/2 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
                {fileLoading ? (
                  <div className="flex items-center justify-center h-[50vh] lg:h-[80vh]">
                    <Loader2 className="w-8 h-8 animate-spin text-kerpta" />
                  </div>
                ) : fileBlobUrl ? (
                  <iframe
                    src={fileBlobUrl}
                    className="w-full h-[50vh] lg:h-[80vh]"
                    title="Fichier source"
                  />
                ) : (
                  <div className="flex items-center justify-center h-[50vh] lg:h-[80vh] text-gray-400 text-sm">
                    Impossible de charger le fichier
                  </div>
                )}
              </div>
            )}
          <div className={`${showFile ? 'lg:w-1/2 lg:overflow-y-auto lg:max-h-[80vh]' : 'w-full'} p-4 md:p-6 space-y-6`}>
            {/* Meta extraction - admin Kerpta uniquement */}
            {isAdmin && (
              <div className="flex flex-wrap gap-3 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900 rounded-lg px-3 py-2">
                {detail.model_used && (
                  <span className="flex items-center gap-1">
                    <Brain className="w-3.5 h-3.5" /> {detail.model_used}
                  </span>
                )}
                {detail.tokens_in != null && (
                  <span>Tokens in: {detail.tokens_in.toLocaleString('fr-FR')}</span>
                )}
                {detail.tokens_out != null && (
                  <span>Tokens out: {detail.tokens_out.toLocaleString('fr-FR')}</span>
                )}
                {detail.extraction_duration_ms != null && (
                  <span>{(detail.extraction_duration_ms / 1000).toFixed(1)}s</span>
                )}
              </div>
            )}

            {/* ── DONNEES IA (fond ambre subtil) ────────────────────────── */}
            <div className="bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/30 rounded-xl p-4 md:p-5 space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide">Detecte par l'IA</h3>
              </div>

              {/* Type detecte */}
              <div>
                <label className="block text-xs font-medium text-amber-600/80 dark:text-amber-500/80 mb-1">Type de document</label>
                <span className="text-sm text-gray-900 dark:text-white">{DOC_TYPE_OPTIONS.find(o => o.value === detail.extracted_doc_type)?.label || detail.extracted_doc_type || '-'}</span>
              </div>

              {/* Emetteur + Destinataire cote a cote */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-amber-600/80 dark:text-amber-500/80 uppercase">Emetteur</h4>
                  <div className="text-sm text-gray-800 dark:text-gray-200 font-medium">{detail.extracted_emetteur_name || '-'}</div>
                  {(detail.extracted_emetteur_siret || detail.extracted_emetteur_siren) && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono">{detail.extracted_emetteur_siret || detail.extracted_emetteur_siren}</div>
                  )}
                  {detail.extracted_emetteur_tva && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono">TVA: {detail.extracted_emetteur_tva}</div>
                  )}
                  {detail.extracted_emetteur_address && (
                    <div className="text-xs text-gray-500 dark:text-gray-400">{detail.extracted_emetteur_address}</div>
                  )}
                </div>
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-amber-600/80 dark:text-amber-500/80 uppercase">Destinataire</h4>
                  <div className="text-sm text-gray-800 dark:text-gray-200 font-medium">{detail.extracted_destinataire_name || '-'}</div>
                  {(detail.extracted_destinataire_siret || detail.extracted_destinataire_siren) && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono">{detail.extracted_destinataire_siret || detail.extracted_destinataire_siren}</div>
                  )}
                  {detail.extracted_destinataire_tva && (
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-mono">TVA: {detail.extracted_destinataire_tva}</div>
                  )}
                  {detail.extracted_destinataire_address && (
                    <div className="text-xs text-gray-500 dark:text-gray-400">{detail.extracted_destinataire_address}</div>
                  )}
                </div>
              </div>

              {/* Doc detecte */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-amber-600/80 dark:text-amber-500/80">Numero</span>
                  <div className="text-gray-800 dark:text-gray-200">{detail.extracted_doc_number || '-'}</div>
                </div>
                <div>
                  <span className="text-amber-600/80 dark:text-amber-500/80">Date</span>
                  <div className="text-gray-800 dark:text-gray-200">{detail.extracted_doc_date || '-'}</div>
                </div>
                <div>
                  <span className="text-amber-600/80 dark:text-amber-500/80">Echeance</span>
                  <div className="text-gray-800 dark:text-gray-200">{detail.extracted_doc_due_date || '-'}</div>
                </div>
                <div>
                  <span className="text-amber-600/80 dark:text-amber-500/80">Reference</span>
                  <div className="text-gray-800 dark:text-gray-200">{detail.extracted_reference || '-'}</div>
                </div>
              </div>
            </div>

            {/* ── DONNEES UTILISATEUR (fond blanc, editables) ─────────── */}
            <div className={SECTION}>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Vos informations</h3>

              {/* Type + Client */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className={LABEL}>Type de document</label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className={SELECT}
                    disabled={detail.status === 'rejected'}
                  >
                    <option value="">-- Choisir --</option>
                    {DOC_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={LABEL}>Client</label>
                  <div className="flex items-center gap-2">
                    <ClientCombobox
                      value={clientId}
                      onChange={setClientId}
                      disabled={detail.status === 'rejected'}
                      className={INPUT}
                    />
                    {clientId && <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />}
                  </div>
                </div>
              </div>

              {/* Document */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={LABEL}>Numero</label>
                  <input className={INPUT} value={docNumber} onChange={e => setDocNumber(e.target.value)} disabled={detail.status === 'rejected'} placeholder="N. document" />
                </div>
                <div>
                  <label className={LABEL}>Date emission</label>
                  <input className={INPUT} type="date" value={docDate} onChange={e => setDocDate(e.target.value)} disabled={detail.status === 'rejected'} />
                </div>
                <div>
                  <label className={LABEL}>Date echeance</label>
                  <input className={INPUT} type="date" value={docDueDate} onChange={e => setDocDueDate(e.target.value)} disabled={detail.status === 'rejected'} />
                </div>
                <div>
                  <label className={LABEL}>Reference</label>
                  <input className={INPUT} value={docRef} onChange={e => setDocRef(e.target.value)} disabled={detail.status === 'rejected'} placeholder="Reference" />
                </div>
                {docType !== 'bon_commande' && (
                  <div>
                    <label className={LABEL}>N. commande</label>
                    <input className={INPUT} value={docOrderNumber} onChange={e => setDocOrderNumber(e.target.value)} disabled={detail.status === 'rejected'} placeholder="N. commande" />
                  </div>
                )}
              </div>
            </div>

            {/* Section Lignes - LineMapper */}
            {detail.lines && detail.lines.length > 0 && (
              <div className={SECTION}>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">
                  Lignes ({detail.lines.length})
                  {mappedLines && (
                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-medium bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400">
                      Mappees
                    </span>
                  )}
                </h3>
                <LineMapper
                  importLines={detail.lines.map((l) => ({
                    id: l.id || String(l.position),
                    position: l.position,
                    extracted_designation: l.extracted_designation,
                    extracted_description: l.extracted_description,
                    extracted_reference: l.extracted_reference,
                    extracted_quantity: l.extracted_quantity,
                    extracted_unit: l.extracted_unit,
                    extracted_unit_price: l.extracted_unit_price,
                    extracted_vat_rate: l.extracted_vat_rate,
                    extracted_total_ht: l.extracted_total_ht,
                    match_confidence: l.match_confidence,
                  }))}
                  clientId={clientId || null}
                  onLinesReady={(lines) => setMappedLines(lines)}
                />
              </div>
            )}

            {/* Bouton Import catalogue */}
            {detail.lines && detail.lines.length > 0 && (
              <div className="space-y-0">
                <button
                  onClick={() => setShowCatalog(!showCatalog)}
                  className={BTN + ' w-full'}
                >
                  <Package className="w-4 h-4" />
                  Importer dans le catalogue
                  {showCatalog ? <ChevronUp className="w-4 h-4 ml-auto" /> : <ChevronDown className="w-4 h-4 ml-auto" />}
                </button>

                {/* Section Import catalogue */}
                {showCatalog && (
                  <div className={`${SECTION} mt-3 space-y-4`}>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Import catalogue</h3>

                    {/* Selecteur client */}
                    <div>
                      <label className={LABEL}>Client associe</label>
                      <ClientCombobox
                        value={catalogClientId}
                        onChange={setCatalogClientId}
                      />
                    </div>

                    {/* Tableau des lignes */}
                    <div className="overflow-x-auto -mx-4 md:-mx-6 px-4 md:px-6">
                      <table className="w-full text-xs min-w-[900px]">
                        <thead>
                          <tr className="border-b border-gray-200 dark:border-gray-600 text-left">
                            <th className="px-2 py-2 text-gray-400 dark:text-gray-500 font-semibold uppercase">Designation IA</th>
                            <th className="px-2 py-2 text-gray-400 dark:text-gray-500 font-semibold uppercase w-[100px]">Ref</th>
                            <th className="px-2 py-2 text-gray-400 dark:text-gray-500 font-semibold uppercase text-right w-[80px]">PU HT</th>
                            <th className="px-2 py-2 text-gray-400 dark:text-gray-500 font-semibold uppercase w-[170px]">Action</th>
                            <th className="px-2 py-2 text-gray-400 dark:text-gray-500 font-semibold uppercase w-[200px]">Article existant</th>
                            <th className="px-2 py-2 text-gray-400 dark:text-gray-500 font-semibold uppercase w-[160px]">Suggestion</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.lines.map((line) => {
                            const la = lineActions.find((a) => a.line_id === line.position)
                            const sug = suggestions.find((s) => s.line_id === line.position)
                            return (
                              <tr key={line.position} className="border-b border-gray-50 dark:border-gray-700">
                                {/* Designation IA */}
                                <td className="px-2 py-2">
                                  <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-sm px-2 py-1 text-gray-700 dark:text-gray-300 truncate max-w-[250px]" title={line.extracted_designation || ''}>
                                    {line.extracted_designation || '-'}
                                  </div>
                                </td>
                                {/* Ref */}
                                <td className="px-2 py-2">
                                  <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-sm px-2 py-1 text-gray-700 dark:text-gray-300 font-mono text-[10px]">
                                    {line.extracted_reference || '-'}
                                  </div>
                                </td>
                                {/* PU HT */}
                                <td className="px-2 py-2 text-right">
                                  <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-sm px-2 py-1 text-gray-700 dark:text-gray-300 text-right">
                                    {line.extracted_unit_price != null ? fmtCurrency(line.extracted_unit_price) : '-'}
                                  </div>
                                </td>
                                {/* Action */}
                                <td className="px-2 py-2">
                                  <select
                                    value={la?.action ?? 'create_client'}
                                    onChange={(e) => updateLineAction(line.position, {
                                      action: e.target.value as CatalogAction,
                                      existing_product_id: undefined,
                                      search_text: '',
                                    })}
                                    className={LINE_SELECT}
                                  >
                                    <option value="create_client">Article client</option>
                                    <option value="create_catalog">Catalogue general</option>
                                    <option value="link_existing">Lier a un existant</option>
                                    <option value="skip">Ignorer</option>
                                  </select>
                                </td>
                                {/* Article existant */}
                                <td className="px-2 py-2">
                                  {la?.action === 'link_existing' ? (
                                    <ProductAutocomplete
                                      value={la.search_text}
                                      onChange={(text) => updateLineAction(line.position, { search_text: text })}
                                      onSelect={(p: AutocompleteProduct) => updateLineAction(line.position, {
                                        existing_product_id: p.id,
                                        search_text: p.name,
                                      })}
                                      clientId={catalogClientId || null}
                                      className={LINE_INPUT}
                                      placeholder="Rechercher un article..."
                                    />
                                  ) : (
                                    <span className="text-gray-300 dark:text-gray-600 text-[10px]">-</span>
                                  )}
                                </td>
                                {/* Suggestion */}
                                <td className="px-2 py-2">
                                  {suggestionsLoading ? (
                                    <Loader2 className="w-3 h-3 animate-spin text-gray-400" />
                                  ) : sug ? (
                                    <div className="flex items-center gap-1">
                                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400 truncate max-w-[100px]" title={sug.product_name}>
                                        Match: {sug.product_name}
                                      </span>
                                      <button
                                        onClick={() => acceptSuggestion(line.position, sug)}
                                        className="p-0.5 rounded-sm hover:bg-green-100 dark:hover:bg-green-900/30 transition"
                                        title="Accepter la suggestion"
                                      >
                                        <Check className="w-3.5 h-3.5 text-green-600" />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-gray-300 dark:text-gray-600 text-[10px]">-</span>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Boutons actions en masse + validation */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                      <button onClick={() => setAllActions('create_client')} className={BTN_SM}>
                        <UserRound className="w-3.5 h-3.5" />
                        Tout en article client
                      </button>
                      <button onClick={() => setAllActions('create_catalog')} className={BTN_SM}>
                        <Package className="w-3.5 h-3.5" />
                        Tout au catalogue
                      </button>
                      <div className="flex-1" />
                      <button
                        onClick={handleCatalogImport}
                        disabled={catalogSaving}
                        className={BTN}
                      >
                        {catalogSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                        Valider l'import
                      </button>
                    </div>

                    {/* Legende badges */}
                    <div className="flex flex-wrap gap-2 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-400 font-medium">Article client</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-kerpta-100 text-kerpta-700 dark:bg-kerpta-900/40 dark:text-kerpta-400 font-medium">Catalogue</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400 font-medium">Lie</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 font-medium">Ignore</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Section Totaux */}
            <div className={SECTION}>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Totaux</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div>
                  <label className={LABEL}>Total HT</label>
                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                    {detail.extracted_total_ht != null ? fmtCurrency(detail.extracted_total_ht) : '-'}
                  </span>
                </div>
                <div>
                  <label className={LABEL}>TVA</label>
                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                    {detail.extracted_total_tva != null ? fmtCurrency(detail.extracted_total_tva) : '-'}
                  </span>
                </div>
                <div>
                  <label className={LABEL}>Total TTC</label>
                  <span className="text-sm font-semibold text-kerpta">
                    {detail.extracted_total_ttc != null ? fmtCurrency(detail.extracted_total_ttc) : '-'}
                  </span>
                </div>
                <div>
                  <label className={LABEL}>IBAN</label>
                  <span className="text-sm text-gray-700 dark:text-gray-300">{detail.extracted_iban || '-'}</span>
                </div>
                <div>
                  <label className={LABEL}>Mode paiement</label>
                  <span className="text-sm text-gray-700 dark:text-gray-300">{detail.extracted_payment_mode || '-'}</span>
                </div>
              </div>
            </div>

            {/* Section Prompt / Reponse IA - admin Kerpta uniquement */}
            {isAdmin && detail.prompt_sent && (
              <details className={SECTION}>
                <summary className="text-sm font-semibold text-gray-900 dark:text-white cursor-pointer select-none">
                  Prompt / Reponse IA
                </summary>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className={LABEL}>Prompt envoye</label>
                    <pre className="text-xs bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 rounded-lg p-3 overflow-auto max-h-48 whitespace-pre-wrap font-mono">
                      {detail.prompt_sent}
                    </pre>
                  </div>
                  <div>
                    <label className={LABEL}>Reponse IA (JSON)</label>
                    <pre className="text-xs bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 rounded-lg p-3 overflow-auto max-h-48 whitespace-pre-wrap font-mono">
                      {JSON.stringify(detail.extracted_json, null, 2)}
                    </pre>
                  </div>
                </div>
              </details>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
              {detail.status === 'pending' && (
                <button onClick={handleValidate} disabled={saving || !docType} className={BTN}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Valider et creer
                </button>
              )}
              {detail.status === 'pending' && (
                <button onClick={handleReject} disabled={rejecting} className={BTN_DANGER}>
                  {rejecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  Rejeter
                </button>
              )}
              <button
                onClick={async () => {
                  if (!confirm('Supprimer definitivement cet import et son fichier source ?')) return
                  try {
                    await orgDelete(`/imports/${importId}`)
                    onRefresh()
                    onClose()
                  } catch {
                    alert('Erreur lors de la suppression')
                  }
                }}
                className={BTN_DANGER}
              >
                <Trash2 className="w-4 h-4" /> Supprimer
              </button>
              <div className="flex-1" />
              <button onClick={onClose} className={BTN_SECONDARY}>Fermer</button>
            </div>
          </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
