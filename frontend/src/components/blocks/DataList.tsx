// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Liste generique pilotee par une definition de colonnes unique :
// tableau en desktop, cartes en mobile, filtres par colonne, tri, selection
// multiple et actions groupees, pagination, etats chargement / vide / erreur.
// Les donnees viennent du parent (TanStack Query) : DataList n'appelle aucune API.
// Pas de cadre propre : la page la pose dans une <Section> (flush ou non).

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, ListFilter, type LucideIcon } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton as SkeletonBar } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { useOffline } from '@/stores/connectionStore'
import { Button } from './Button'
import { Overlay } from './Overlay'
import { EmptyState, ErrorState } from './States'
import {
  FilterControl,
  FilterPopover,
  FilterRow,
  countActiveFilters,
  emptyFilterValue,
  type FilterDef,
  type FilterValue,
  type FilterValues,
} from './filters'
import { WEIGHT } from './tokens'

export type { FilterDef, FilterValue, FilterValues }

/** Place d'une colonne dans la carte mobile. */
export type MobileSlot = 'title' | 'badge' | 'subtitle' | 'meta' | 'amount' | 'hidden'

export interface DataColumn<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  sortable?: boolean
  filter?: FilterDef
  /** Defaut : 'meta'. */
  mobile?: MobileSlot
  /** Classe de largeur de la colonne (ex. 'w-32'). */
  className?: string
}

export interface SortState {
  key: string
  direction: 'asc' | 'desc'
}

export interface BulkAction {
  label: string
  icon?: LucideIcon
  destructive?: boolean
  onAction: (keys: string[]) => void
}

export interface DataListPagination {
  page: number
  pageSize: number
  total: number
  /** Fourni par l'API ; recalcule sinon. */
  totalPages?: number
  onPageChange: (page: number) => void
}

export interface DataListProps<T> {
  /** Nom de la liste (lecteurs d'ecran). */
  label: string
  columns: readonly DataColumn<T>[]
  rows: readonly T[]
  rowKey: (row: T) => string
  /** Nom court d'une ligne, pour les cases a cocher ("Selectionner DV-2026-0001"). */
  rowLabel?: (row: T) => string
  onRowClick?: (row: T) => void
  /** Survol, focus ou toucher d'une ligne : preparation de l'ecran qu'elle ouvre. */
  onRowIntent?: (row: T) => void
  /** Actions par ligne (boutons icone), derniere colonne. */
  rowActions?: (row: T) => ReactNode
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  empty?: { title: string; description?: ReactNode; action?: ReactNode }
  selection?: {
    selected: ReadonlySet<string>
    onChange: (next: Set<string>) => void
    actions: readonly BulkAction[]
  }
  sort?: SortState | null
  onSortChange?: (sort: SortState | null) => void
  filters?: FilterValues
  onFiltersChange?: (filters: FilterValues) => void
  pagination?: DataListPagination
  /** Barre au-dessus de la liste (recherche, bascules). */
  toolbar?: ReactNode
  /** Ligne a refocaliser au retour sur la liste (une fois, si elle est affichee). */
  focusKey?: string
}

const SKELETON_ROWS = 5

/** Survol (souris), toucher (pointeur tactile) et focus (clavier) d'une ligne. */
function intentHandlers(intent: (() => void) | undefined) {
  return intent ? { onPointerEnter: intent, onFocus: intent } : {}
}

export function DataList<T>(props: DataListProps<T>) {
  const { label, columns, rows, selection, filters = {}, onFiltersChange, pagination, toolbar, focusKey } = props
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const refocused = useRef(false)
  const filterColumns = columns.filter((c) => c.filter)
  const activeFilters = countActiveFilters(filters)
  const selectedCount = selection?.selected.size ?? 0

  const setFilter = (key: string, value: FilterValue) => onFiltersChange?.({ ...filters, [key]: value })

  // Les lignes arrivent apres le montage : la ligne est cherchee a chaque liste, focalisee une fois
  // (table ou carte, celle qui est affichee) ; le focus la fait defiler a l'ecran.
  useEffect(() => {
    if (!focusKey || refocused.current) return
    const target = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-row-key]') ?? []).find(
      (el) => el.dataset.rowKey === focusKey && el.offsetParent !== null,
    )
    if (!target) return
    refocused.current = true
    target.focus()
  }, [focusKey, rows])

  return (
    <div ref={rootRef} className="flex flex-col gap-3">
      {(toolbar || (filterColumns.length > 0 && onFiltersChange)) && (
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          {filterColumns.length > 0 && onFiltersChange && (
            <Button
              variant="tertiary"
              leadingIcon={ListFilter}
              className="md:hidden"
              onClick={() => setMobileFiltersOpen(true)}
            >
              {activeFilters > 0 ? `Filtres (${activeFilters})` : 'Filtres'}
            </Button>
          )}
        </div>
      )}

      {selection && selectedCount > 0 && (
        <BulkBar
          count={selectedCount}
          actions={selection.actions}
          onAction={(a) => a.onAction([...selection.selected])}
          onClear={() => selection.onChange(new Set())}
        />
      )}

      <div className="hidden md:block">
        <DesktopTable {...props} filters={filters} setFilter={setFilter} />
      </div>
      <div className="md:hidden">
        <MobileCards {...props} />
      </div>

      {pagination && <Pagination {...pagination} />}

      {filterColumns.length > 0 && onFiltersChange && (
        <MobileFilters
          open={mobileFiltersOpen}
          onOpenChange={setMobileFiltersOpen}
          columns={filterColumns}
          filters={filters}
          onApply={onFiltersChange}
        />
      )}
      <span className="sr-only" aria-live="polite">
        {props.loading ? `${label} : chargement` : `${label} : ${rows.length} lignes affichées`}
      </span>
    </div>
  )
}

// ── Tableau desktop ──────────────────────────────────────────────────────────

function DesktopTable<T>({
  label,
  columns,
  rows,
  rowKey,
  rowLabel,
  onRowClick,
  onRowIntent,
  rowActions,
  loading,
  error,
  onRetry,
  empty,
  selection,
  sort,
  onSortChange,
  filters,
  onFiltersChange,
  setFilter,
}: DataListProps<T> & { filters: FilterValues; setFilter: (key: string, value: FilterValue) => void }) {
  const keys = useMemo(() => rows.map(rowKey), [rows, rowKey])
  const selectedIndices = useMemo(
    () => (selection ? keys.flatMap((k, i) => (selection.selected.has(k) ? [i] : [])) : []),
    [keys, selection],
  )
  const allSelected = keys.length > 0 && selectedIndices.length === keys.length
  const someSelected = selectedIndices.length > 0 && !allSelected
  const colCount = columns.length + (selection ? 1 : 0) + (rowActions ? 1 : 0)

  const toggleAll = () => {
    if (!selection) return
    const next = new Set(selection.selected)
    if (allSelected) keys.forEach((k) => next.delete(k))
    else keys.forEach((k) => next.add(k))
    selection.onChange(next)
  }
  const toggleOne = (key: string) => {
    if (!selection) return
    const next = new Set(selection.selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selection.onChange(next)
  }
  const cycleSort = (key: string) => {
    if (!onSortChange) return
    if (!sort || sort.key !== key) onSortChange({ key, direction: 'asc' })
    else if (sort.direction === 'asc') onSortChange({ key, direction: 'desc' })
    else onSortChange(null)
  }

  let body: ReactNode
  if (loading) {
    body = Array.from({ length: SKELETON_ROWS }, (_, r) => (
      <TableRow key={`sk-${r}`} aria-hidden>
        {Array.from({ length: colCount }, (_, c) => (
          <TableCell key={c}>
            <SkeletonBar className="h-4 w-full" />
          </TableCell>
        ))}
      </TableRow>
    ))
  } else if (error) {
    body = (
      <tr>
        <td colSpan={colCount}>
          <ErrorState description={error} onRetry={onRetry} />
        </td>
      </tr>
    )
  } else if (rows.length === 0) {
    body = (
      <tr>
        <td colSpan={colCount}>
          <EmptyState
            title={empty?.title ?? 'Aucun élément'}
            description={empty?.description}
            action={empty?.action}
          />
        </td>
      </tr>
    )
  } else {
    body = rows.map((row, i) => {
      const key = keys[i]
      const activate = onRowClick ? () => onRowClick(row) : undefined
      return (
        <TableRow
          key={key}
          index={i}
          data-row-key={activate ? key : undefined}
          tabIndex={activate ? 0 : undefined}
          onClick={activate}
          {...intentHandlers(onRowIntent && (() => onRowIntent(row)))}
          onKeyDown={
            activate
              ? (e: KeyboardEvent<HTMLTableRowElement>) => {
                  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault()
                    activate()
                  }
                }
              : undefined
          }
          className={cn(activate && 'cursor-pointer')}
        >
          {selection && (
            <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
              <Checkbox
                aria-label={`Sélectionner ${rowLabel ? rowLabel(row) : key}`}
                checked={selection.selected.has(key)}
                onCheckedChange={() => toggleOne(key)}
              />
            </TableCell>
          )}
          {columns.map((col) => (
            <TableCell key={col.key} className={cn(col.align === 'right' && 'text-right tabular-nums', col.className)}>
              {col.cell(row)}
            </TableCell>
          ))}
          {rowActions && (
            <TableCell className="w-px whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-end gap-1">{rowActions(row)}</div>
            </TableCell>
          )}
        </TableRow>
      )
    })
  }

  return (
    <div className="overflow-x-auto">
      <Table aria-label={label} aria-busy={loading || undefined} selectedIndices={selectedIndices}>
        <TableHeader>
          <TableRow>
            {selection && (
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Tout sélectionner"
                  checked={allSelected}
                  indeterminate={someSelected}
                  disabled={loading || rows.length === 0}
                  onCheckedChange={toggleAll}
                />
              </TableHead>
            )}
            {columns.map((col) => {
              const sorted = sort?.key === col.key ? sort.direction : undefined
              const SortIcon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown
              return (
                <TableHead
                  key={col.key}
                  aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                  className={cn('whitespace-nowrap', col.align === 'right' && 'text-right', col.className)}
                >
                  <span className={cn('inline-flex items-center gap-1', col.align === 'right' && 'flex-row-reverse')}>
                    {col.sortable && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => cycleSort(col.key)}
                        className={cn(
                          'inline-flex items-center gap-1 transition-colors hover:text-foreground',
                          sorted ? 'text-foreground' : 'text-muted-foreground',
                        )}
                        style={WEIGHT.semibold}
                      >
                        {col.header}
                        <SortIcon className="size-3.5" strokeWidth={1.5} aria-hidden />
                      </button>
                    ) : (
                      <span className="text-muted-foreground" style={WEIGHT.semibold}>
                        {col.header}
                      </span>
                    )}
                    {col.filter && onFiltersChange && (
                      <FilterPopover
                        label={col.header}
                        def={col.filter}
                        value={filters[col.key]}
                        onChange={(v) => setFilter(col.key, v)}
                      />
                    )}
                  </span>
                </TableHead>
              )
            })}
            {rowActions && (
              <TableHead className="w-px">
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>{body}</TableBody>
      </Table>
    </div>
  )
}

// ── Cartes mobile ────────────────────────────────────────────────────────────

function MobileCards<T>({
  columns,
  rows,
  rowKey,
  rowLabel,
  onRowClick,
  onRowIntent,
  rowActions,
  loading,
  error,
  onRetry,
  empty,
  selection,
}: DataListProps<T>) {
  const slot = (s: MobileSlot) => columns.filter((c) => (c.mobile ?? 'meta') === s)
  const card = 'py-3'

  if (loading) {
    return (
      <ul className="flex flex-col divide-y divide-border" aria-hidden>
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i} className={cn(card, 'flex flex-col gap-2')}>
            <SkeletonBar className="h-4 w-1/2" />
            <SkeletonBar className="h-4 w-3/4" />
          </li>
        ))}
      </ul>
    )
  }
  if (error) return <div className={card}><ErrorState description={error} onRetry={onRetry} /></div>
  if (rows.length === 0)
    return (
      <div className={card}>
        <EmptyState title={empty?.title ?? 'Aucun élément'} description={empty?.description} action={empty?.action} />
      </div>
    )

  return (
    <ul className="flex flex-col divide-y divide-border">
      {rows.map((row) => {
        const key = rowKey(row)
        const activate = onRowClick ? () => onRowClick(row) : undefined
        return (
          <li key={key} className={cn(card, 'flex gap-3')} aria-selected={selection ? selection.selected.has(key) : undefined}>
            {selection && (
              <Checkbox
                className="mt-0.5"
                aria-label={`Sélectionner ${rowLabel ? rowLabel(row) : key}`}
                checked={selection.selected.has(key)}
                onCheckedChange={() => {
                  const next = new Set(selection.selected)
                  if (next.has(key)) next.delete(key)
                  else next.add(key)
                  selection.onChange(next)
                }}
              />
            )}
            <div
              className={cn('flex min-w-0 flex-1 flex-col gap-1 text-left', activate && 'cursor-pointer')}
              role={activate ? 'button' : undefined}
              data-row-key={activate ? key : undefined}
              tabIndex={activate ? 0 : undefined}
              onClick={activate}
              {...intentHandlers(onRowIntent && (() => onRowIntent(row)))}
              onKeyDown={
                activate
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        activate()
                      }
                    }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-body text-foreground" style={WEIGHT.semibold}>
                  {slot('title').map((c) => <span key={c.key}>{c.cell(row)}</span>)}
                </span>
                <span className="flex shrink-0 gap-1">{slot('badge').map((c) => <span key={c.key}>{c.cell(row)}</span>)}</span>
              </div>
              {slot('subtitle').map((c) => (
                <span key={c.key} className="truncate text-body text-foreground">
                  {c.cell(row)}
                </span>
              ))}
              <div className="flex items-end justify-between gap-2">
                <span className="flex min-w-0 flex-wrap gap-x-2 text-body text-muted-foreground">
                  {slot('meta').map((c) => <span key={c.key}>{c.cell(row)}</span>)}
                </span>
                <span className="shrink-0 text-body text-foreground tabular-nums" style={WEIGHT.semibold}>
                  {slot('amount').map((c) => <span key={c.key}>{c.cell(row)}</span>)}
                </span>
              </div>
            </div>
            {rowActions && <div className="flex shrink-0 items-start gap-1">{rowActions(row)}</div>}
          </li>
        )
      })}
    </ul>
  )
}

// ── Barre d'actions groupees ─────────────────────────────────────────────────

function BulkBar({
  count,
  actions,
  onAction,
  onClear,
}: {
  count: number
  actions: readonly BulkAction[]
  onAction: (a: BulkAction) => void
  onClear: () => void
}) {
  const shape = useShape()
  const offline = useOffline()
  return (
    <div
      role="region"
      aria-label="Actions sur la sélection"
      className={cn('flex flex-wrap items-center gap-2 border border-brand-border bg-brand-bg px-3 py-2', shape.container)}
    >
      <span className="text-body text-foreground" style={WEIGHT.semibold}>
        {count} sélectionné{count > 1 ? 's' : ''}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((a) => (
          <Button
            key={a.label}
            size="compact"
            variant={a.destructive ? 'danger' : 'tertiary'}
            leadingIcon={a.icon}
            disabled={offline}
            onClick={() => onAction(a)}
          >
            {a.label}
          </Button>
        ))}
      </div>
      <Button size="compact" variant="ghost" className="ml-auto" onClick={onClear}>
        Tout désélectionner
      </Button>
    </div>
  )
}

// ── Pagination ───────────────────────────────────────────────────────────────

function Pagination({ page, pageSize, total, totalPages, onPageChange }: DataListPagination) {
  const pages = totalPages ?? Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-body text-muted-foreground tabular-nums">
        {total} élément{total > 1 ? 's' : ''}
        {pages > 1 && ` · page ${page} sur ${pages}`}
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="tertiary" size="compact" leadingIcon={ChevronLeft} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            Précédent
          </Button>
          <Button variant="tertiary" size="compact" trailingIcon={ChevronRight} disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
            Suivant
          </Button>
        </div>
      )}
    </nav>
  )
}

// ── Filtres mobile ───────────────────────────────────────────────────────────

function MobileFilters<T>({
  open,
  onOpenChange,
  columns,
  filters,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  columns: readonly DataColumn<T>[]
  filters: FilterValues
  onApply: (filters: FilterValues) => void
}) {
  const [draft, setDraft] = useState<FilterValues>(filters)
  // Le panneau repart des filtres en vigueur a chaque ouverture.
  useEffect(() => {
    if (open) setDraft(filters)
  }, [open, filters])
  const reset = () => {
    const cleared: FilterValues = {}
    for (const c of columns) if (c.filter) cleared[c.key] = emptyFilterValue(c.filter)
    setDraft(cleared)
  }
  return (
    <Overlay
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(filters)
        onOpenChange(next)
      }}
      title="Filtres"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={reset}>
            Tout effacer
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onApply(draft)
              onOpenChange(false)
            }}
          >
            Appliquer
          </Button>
        </>
      }
    >
      {columns.map((c) =>
        c.filter ? (
          <FilterRow key={c.key} label={c.header}>
            <FilterControl
              label={c.header}
              def={c.filter}
              value={draft[c.key]}
              debounceMs={0}
              onChange={(v) => setDraft((d) => ({ ...d, [c.key]: v }))}
            />
          </FilterRow>
        ) : null,
      )}
    </Overlay>
  )
}
