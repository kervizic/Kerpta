// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// /kit : faux ecran Devis complet (DataList + Overlay + LineEditor + Totals),
// pour juger l'ensemble. Donnees locales, aucun appel API.

import { useMemo, useState } from 'react'
import { Archive, Copy, FileDown, Plus, Send, Trash2 } from 'lucide-react'
import {
  Button,
  ComboboxInput,
  ConfirmDialog,
  DataList,
  DateInput,
  DateText,
  Field,
  FieldGrid,
  IconButton,
  LineEditor,
  Money,
  MoneyInput,
  Overlay,
  SelectInput,
  StatusBadge,
  TextareaInput,
  TextInput,
  Totals,
  toast,
  type DataColumn,
  type EditorLine,
  type FilterValues,
  type SortState,
} from '@/components/blocks'
import { calcTotals, type GlobalDiscountType } from '@/lib/money'
import { statusOptions } from '@/lib/status'
import { KIT_CLIENT_OPTIONS, KIT_PRODUCTS, KIT_QUOTES, KIT_UNITS, kitQuoteLines, type KitQuote } from './KitPageData'

const PAGE_SIZE = 10
const TYPE_LABELS: Record<KitQuote['type'], string> = { devis: 'Devis', bpu: 'BPU' }

const COLUMNS: DataColumn<KitQuote>[] = [
  { key: 'number', header: 'N°', cell: (q) => q.number, sortable: true, mobile: 'title', filter: { type: 'text', placeholder: 'Rechercher un numéro...' } },
  {
    key: 'type',
    header: 'Type',
    cell: (q) => TYPE_LABELS[q.type],
    filter: { type: 'select', options: [{ value: 'devis', label: 'Devis' }, { value: 'bpu', label: 'BPU' }] },
  },
  { key: 'client', header: 'Client', cell: (q) => q.client, sortable: true, mobile: 'subtitle', filter: { type: 'text', placeholder: 'Rechercher un client...' } },
  { key: 'date', header: 'Date', cell: (q) => <DateText value={q.issue_date} />, sortable: true, filter: { type: 'date-range' } },
  { key: 'total', header: 'Total HT', align: 'right', cell: (q) => <Money value={q.subtotal_ht} />, sortable: true, mobile: 'amount' },
  {
    key: 'status',
    header: 'Statut',
    cell: (q) => <StatusBadge kind="quote" status={q.status} />,
    mobile: 'badge',
    filter: { type: 'multi-select', options: statusOptions('quote') },
  },
]

function applyFilters(rows: KitQuote[], f: FilterValues): KitQuote[] {
  const text = (k: string) => (typeof f[k] === 'string' ? (f[k] as string).toLowerCase() : '')
  const statuses = Array.isArray(f.status) ? f.status : []
  const [from, to] = Array.isArray(f.date) ? f.date : ['', '']
  return rows.filter(
    (q) =>
      q.number.toLowerCase().includes(text('number')) &&
      q.client.toLowerCase().includes(text('client')) &&
      (!f.type || f.type === q.type) &&
      (statuses.length === 0 || statuses.includes(q.status)) &&
      (!from || q.issue_date >= from) &&
      (!to || q.issue_date <= to),
  )
}

function applySort(rows: KitQuote[], sort: SortState | null): KitQuote[] {
  if (!sort) return rows
  const value = (q: KitQuote): string | number =>
    sort.key === 'total' ? q.subtotal_ht : sort.key === 'date' ? q.issue_date : sort.key === 'client' ? q.client : q.number
  const dir = sort.direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => (value(a) < value(b) ? -dir : value(a) > value(b) ? dir : 0))
}

export function KitQuotesScreen({ openFirst = false }: { openFirst?: boolean }) {
  const [filters, setFilters] = useState<FilterValues>({})
  const [sort, setSort] = useState<SortState | null>({ key: 'number', direction: 'desc' })
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openQuote, setOpenQuote] = useState<KitQuote | null>(openFirst ? KIT_QUOTES[2] : null)

  const filtered = useMemo(() => applySort(applyFilters(KIT_QUOTES, filters), sort), [filters, sort])
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <>
      <DataList
        label="Devis"
        columns={COLUMNS}
        rows={pageRows}
        rowKey={(q) => q.id}
        rowLabel={(q) => q.number}
        onRowClick={setOpenQuote}
        rowActions={(q) => <IconButton label={`Télécharger le PDF ${q.number}`} icon={FileDown} onClick={() => toast.info('PDF en préparation', q.number)} />}
        filters={filters}
        onFiltersChange={(f) => {
          setFilters(f)
          setPage(1)
        }}
        sort={sort}
        onSortChange={setSort}
        selection={{
          selected,
          onChange: setSelected,
          actions: [
            { label: 'PDF', icon: FileDown, onAction: (ids) => toast.success(`${ids.length} PDF générés`) },
            { label: 'Archiver', icon: Archive, onAction: (ids) => { toast.success(`${ids.length} devis archivés`); setSelected(new Set()) } },
          ],
        }}
        pagination={{ page, pageSize: PAGE_SIZE, total: filtered.length, onPageChange: setPage }}
        empty={{ title: 'Aucun devis trouvé', description: 'Modifiez les filtres ou créez un devis.' }}
      />
      {openQuote && <QuoteOverlay quote={openQuote} onClose={() => setOpenQuote(null)} />}
    </>
  )
}

function QuoteOverlay({ quote, onClose }: { quote: KitQuote; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const [client, setClient] = useState(KIT_CLIENT_OPTIONS.find((c) => c.label === quote.client)?.value ?? '')
  const [issueDate, setIssueDate] = useState(quote.issue_date)
  const [expiryDate, setExpiryDate] = useState('2026-12-31')
  const [lines, setLines] = useState<EditorLine[]>(kitQuoteLines)
  const [discountType, setDiscountType] = useState<GlobalDiscountType>('none')
  const [discountValue, setDiscountValue] = useState('')
  const [notes, setNotes] = useState('Acompte de 30 % à la commande.')
  const [productOpen, setProductOpen] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const totals = calcTotals(lines, discountType, discountValue, 'quote')
  const product = KIT_PRODUCTS.find((p) => p.id === productOpen)

  const close = () => {
    setOpen(false)
    onClose()
  }

  return (
    <Overlay
      open={open}
      onOpenChange={(o) => !o && close()}
      size="full"
      title={quote.number}
      description={`${TYPE_LABELS[quote.type]} pour ${quote.client}`}
      status={<StatusBadge kind="quote" status={quote.status} />}
      actions={
        <>
          <IconButton label="Télécharger le PDF" icon={FileDown} onClick={() => toast.info('PDF en préparation', quote.number)} />
          <IconButton label="Dupliquer" icon={Copy} onClick={() => toast.success('Devis dupliqué', 'DV-2026-0024')} />
          <IconButton label="Supprimer le brouillon" icon={Trash2} onClick={() => setConfirmDelete(true)} />
        </>
      }
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Annuler
          </Button>
          <Button variant="tertiary" onClick={() => toast.success('Brouillon enregistré')}>
            Enregistrer le brouillon
          </Button>
          <Button variant="primary" leadingIcon={Send} onClick={() => toast.success('Devis envoyé', quote.client)}>
            Envoyer
          </Button>
        </>
      }
    >
      <FieldGrid columns={3}>
        <Field label="Client" required>
          <ComboboxInput options={KIT_CLIENT_OPTIONS} value={client} onValueChange={setClient} placeholder="Choisir un client" />
        </Field>
        <Field label="Date d'émission">
          <DateInput value={issueDate} onValueChange={setIssueDate} />
        </Field>
        <Field label="Valable jusqu'au" description="30 jours par défaut">
          <DateInput value={expiryDate} onValueChange={setExpiryDate} />
        </Field>
      </FieldGrid>

      <LineEditor
        lines={lines}
        onChange={setLines}
        vatFormula="quote"
        units={KIT_UNITS}
        products={KIT_PRODUCTS}
        onEditProduct={setProductOpen}
        onRefreshProduct={() => toast.info('Ligne actualisée depuis le catalogue')}
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <FieldGrid>
            <Field label="Remise globale">
              <SelectInput
                options={[
                  { value: 'none', label: 'Aucune' },
                  { value: 'percent', label: 'Pourcentage' },
                  { value: 'fixed', label: 'Montant fixe' },
                ]}
                value={discountType}
                onValueChange={(v) => setDiscountType(v as GlobalDiscountType)}
              />
            </Field>
            {discountType !== 'none' && (
              <Field label={discountType === 'percent' ? 'Taux de remise' : 'Montant de remise'}>
                <MoneyInput suffix={discountType === 'percent' ? '%' : '€'} value={discountValue} onValueChange={setDiscountValue} />
              </Field>
            )}
          </FieldGrid>
          <Field label="Notes" description="Imprimées en bas du devis">
            <TextareaInput rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        <Totals totals={totals} discount={{ type: discountType, value: discountValue }} />
      </div>

      {product && (
        <Overlay
          open
          onOpenChange={(o) => !o && setProductOpen(null)}
          size="md"
          title={product.name}
          description="Overlay empilé : Échap ne ferme que celui-ci."
          footer={
            <>
              <Button variant="ghost" onClick={() => setProductOpen(null)}>
                Annuler
              </Button>
              <Button variant="primary" onClick={() => setProductOpen(null)}>
                Enregistrer
              </Button>
            </>
          }
        >
          <FieldGrid>
            <Field label="Référence">
              <TextInput defaultValue={product.reference ?? ''} />
            </Field>
            <Field label="Prix HT">
              <MoneyInput value={String(product.unit_price)} onValueChange={() => undefined} />
            </Field>
          </FieldGrid>
        </Overlay>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Supprimer ${quote.number} ?`}
        description="Le brouillon et ses lignes seront supprimés définitivement."
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => {
          setConfirmDelete(false)
          toast.success('Brouillon supprimé', quote.number)
          close()
        }}
      />
    </Overlay>
  )
}

export function KitNewQuoteButton() {
  return (
    <Button variant="primary" leadingIcon={Plus} onClick={() => toast.info('Nouveau devis', 'Ouvrirait un Overlay vide.')}>
      Nouveau devis
    </Button>
  )
}
