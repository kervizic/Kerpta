// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Mapping des lignes extraites par l'IA vers les lignes du document final.
// Chaque ligne IA recoit une ou plusieurs lignes : article du catalogue,
// article du client, ligne de devis (une ou toutes), ou saisie libre (valeurs
// de l'IA), modifiables ensuite. « Importer un devis » associe toutes les
// lignes d'un devis d'un coup (meilleure correspondance, sinon saisie libre).
// L'etat est tenu par le parent (sauvegarde automatique) ; la logique est
// dans lib/imports.ts, testee.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, FileText, Package, PenLine, Plus, RotateCcw, Search, UserRound, X } from 'lucide-react'
import {
  Button,
  DateText,
  Field,
  IconButton,
  MoneyInput,
  PickList,
  SelectInput,
  TextInput,
  ToneBadge,
  type PickGroup,
} from '@/components/blocks'
import { useVatRates } from '@/hooks/useBilling'
import { useLineSearch, useQuotesWithLines } from '@/hooks/useImports'
import { getStatus } from '@/lib/status'
import {
  SOURCE_INFO,
  addSub,
  autoMatchQuoteLines,
  confidenceInfo,
  formatQuantity,
  freeMappings,
  groupQuoteLines,
  importLineTotal,
  makeCatalogSub,
  makeFreeSub,
  makeQuoteLineSub,
  mappedCount,
  num,
  quoteResultToSub,
  removeSub,
  resetLine,
  targetForQuoteLine,
  updateSub,
  type ImportLine,
  type MappedLine,
  type Mappings,
  type SubMapping,
} from '@/lib/imports'
import { formatEuro, formatRate } from '@/lib/money'

export interface LineMapperProps {
  importLines: readonly ImportLine[]
  clientId: string | null
  mappings: Mappings
  onChange: (next: Mappings) => void
  readOnly?: boolean
}

const euro = (v: number | string | null | undefined) => (num(v) == null ? '' : formatEuro(num(v) as number))
/** « 2 × 12,00 € », parties absentes omises. */
const times = (quantity: number | string | null | undefined, price: number | string | null | undefined) =>
  [formatQuantity(quantity), euro(price)].filter(Boolean).join(' × ')

export function LineMapper({ importLines, clientId, mappings, onChange, readOnly = false }: LineMapperProps) {
  const [quotePanel, setQuotePanel] = useState(false)
  const count = mappedCount(importLines, mappings)

  return (
    <div className="flex flex-col gap-4">
      {!readOnly && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" leadingIcon={PenLine} onClick={() => onChange(freeMappings(importLines))}>
              Tout en saisie libre
            </Button>
            <Button
              variant="secondary"
              leadingIcon={FileText}
              disabled={!clientId}
              aria-expanded={quotePanel}
              onClick={() => setQuotePanel((v) => !v)}
            >
              Importer un devis
            </Button>
            {!clientId && <span className="text-caption text-muted-foreground">Choisissez un client pour importer un devis.</span>}
          </div>
          {quotePanel && clientId && (
            <QuoteImportPanel
              clientId={clientId}
              onClose={() => setQuotePanel(false)}
              onApplyAll={(next) => {
                onChange(next(importLines))
                setQuotePanel(false)
              }}
              onApplyLine={(sub) => {
                const target = targetForQuoteLine(importLines, mappings)
                if (target != null) onChange(addSub(mappings, target, sub))
              }}
            />
          )}
        </div>
      )}

      <ol className="flex flex-col divide-y divide-border">
        {importLines.map((line) => (
          <LineRow
            key={line.position}
            line={line}
            subs={mappings[line.position]?.mapped ? mappings[line.position].subs : []}
            clientId={clientId}
            readOnly={readOnly}
            onAdd={(subs) => onChange(subs.reduce((m, s) => addSub(m, line.position, s), mappings))}
            onUpdate={(subId, patch) => onChange(updateSub(mappings, line.position, subId, patch))}
            onRemove={(subId) => onChange(removeSub(mappings, line.position, subId))}
            onReset={() => onChange(resetLine(mappings, line.position))}
          />
        ))}
      </ol>

      <p className="flex items-center gap-1.5 text-caption text-muted-foreground" role="status">
        {count > 0 && <Check className="size-3.5 text-success-fg" strokeWidth={2} aria-hidden />}
        {count}/{importLines.length} ligne{importLines.length > 1 ? 's' : ''} mappée{count > 1 ? 's' : ''}
      </p>
    </div>
  )
}

// ── « Importer un devis » ────────────────────────────────────────────────────

function QuoteImportPanel({
  clientId,
  onClose,
  onApplyAll,
  onApplyLine,
}: {
  clientId: string
  onClose: () => void
  onApplyAll: (build: (lines: readonly ImportLine[]) => Mappings) => void
  onApplyLine: (sub: SubMapping) => void
}) {
  const [search, setSearch] = useState('')
  const quotes = useQuotesWithLines(search, clientId, true)
  const groups: PickGroup[] = [
    {
      key: 'quotes',
      title: 'Devis du client',
      icon: FileText,
      options: (quotes.data ?? []).map((q) => ({
        key: q.id,
        label: q.number,
        detail: (
          <>
            {[getStatus('quote', q.status).label, q.client_name].filter(Boolean).join(' · ')} · <DateText value={q.issue_date} />
          </>
        ),
        aside: `${euro(q.subtotal_ht)} HT`,
        expandLabel: `Lignes du devis ${q.number}`,
        onSelect: () => onApplyAll((lines) => (q.lines.length > 0 ? autoMatchQuoteLines(lines, q) : freeMappings(lines))),
        children: q.lines.map((ql) => ({
          key: ql.id,
          label: [`L${ql.position + 1}`, ql.description].filter(Boolean).join(' · '),
          aside: times(ql.quantity, ql.unit_price),
          onSelect: () => onApplyLine(makeQuoteLineSub(ql, ql.id, q.number, q.id)),
        })),
      })),
    },
  ]
  return (
    <SearchPanel
      label="Rechercher un devis (numéro, client)"
      query={search}
      onQuery={setSearch}
      onClose={onClose}
      hint="Choisir un devis associe toutes les lignes ; déplier un devis pour ajouter une ligne isolée."
    >
      <PickList label="Devis" groups={groups} loading={quotes.isFetching} emptyText="Aucun devis trouvé" />
    </SearchPanel>
  )
}

/** Champ de recherche et resultats poses sous lui ; Echap ferme. */
function SearchPanel({
  label,
  query,
  onQuery,
  onClose,
  hint,
  children,
}: {
  label: string
  query: string
  onQuery: (q: string) => void
  onClose: () => void
  hint?: string
  children: ReactNode
}) {
  // Echap ferme la recherche seule : l'overlay (Radix) ecoute Echap en capture
  // sur le document ; on passe avant lui (capture sur window) et preventDefault
  // lui indique que la touche est deja traitee.
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !ref.current?.contains(e.target as Node)) return
      e.preventDefault()
      close.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return (
    <div ref={ref} className="flex flex-col gap-3 border-l-2 border-border pl-3">
      <div className="flex items-center gap-1">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <TextInput autoFocus aria-label={label} placeholder={label} value={query} onChange={(e) => onQuery(e.target.value)} className="pl-9" />
        </div>
        <IconButton label="Fermer la recherche" icon={X} onClick={onClose} />
      </div>
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
      {children}
    </div>
  )
}

// ── Recherche d'une ligne IA ─────────────────────────────────────────────────

function LineSearch({ line, clientId, onPick, onClose }: { line: ImportLine; clientId: string | null; onPick: (subs: SubMapping[]) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const r = useLineSearch(query, clientId, true)
  const groups: PickGroup[] = [
    {
      key: 'quotes',
      title: 'Devis',
      icon: FileText,
      options: groupQuoteLines(r.quoteLines).map((g) => ({
        key: g.quoteId,
        label: g.quoteNumber,
        detail: `${g.lines.length} ligne${g.lines.length > 1 ? 's' : ''} · Tout importer`,
        expandLabel: `Lignes du devis ${g.quoteNumber}`,
        onSelect: () => onPick(g.lines.map(quoteResultToSub)),
        children: g.lines.map((ql) => ({
          key: ql.line_id,
          label: [`L${ql.position + 1}`, ql.description].filter(Boolean).join(' · '),
          aside: times(ql.quantity, ql.unit_price),
          onSelect: () => onPick([quoteResultToSub(ql)]),
        })),
      })),
    },
    {
      key: 'client',
      title: 'Articles client',
      icon: UserRound,
      options: r.client.map((p) => ({
        key: `client_${p.id}`,
        label: p.name,
        detail: [p.reference, p.unit_price != null ? euro(p.unit_price) : null].filter(Boolean).join(' · '),
        onSelect: () => onPick([makeCatalogSub(p, line, true)]),
      })),
    },
    {
      key: 'catalog',
      title: 'Catalogue général',
      icon: Package,
      options: r.catalog.map((p) => ({
        key: p.id,
        label: p.name,
        detail: [p.reference, p.unit_price != null ? euro(p.unit_price) : null].filter(Boolean).join(' · '),
        onSelect: () => onPick([makeCatalogSub(p, line, false)]),
      })),
    },
    {
      key: 'free',
      title: 'Saisie libre',
      icon: PenLine,
      options: [{ key: 'free', label: 'Utiliser les valeurs IA', onSelect: () => onPick([makeFreeSub(line)]) }],
    },
  ]
  return (
    <SearchPanel label="Rechercher un article, un devis..." query={query} onQuery={setQuery} onClose={onClose}>
      <PickList label="Résultats" groups={groups} loading={r.loading} />
    </SearchPanel>
  )
}

// ── Ligne IA ─────────────────────────────────────────────────────────────────

function LineRow({
  line,
  subs,
  clientId,
  readOnly,
  onAdd,
  onUpdate,
  onRemove,
  onReset,
}: {
  line: ImportLine
  subs: readonly SubMapping[]
  clientId: string | null
  readOnly: boolean
  onAdd: (subs: SubMapping[]) => void
  onUpdate: (subId: string, patch: Partial<MappedLine>) => void
  onRemove: (subId: string) => void
  onReset: () => void
}) {
  const [searching, setSearching] = useState(false)
  const conf = confidenceInfo(line.match_confidence)
  const mapped = subs.length > 0
  const vat = num(line.extracted_vat_rate)

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body text-foreground">{line.extracted_designation || line.extracted_description}</span>
          {line.extracted_reference && <span className="text-caption text-muted-foreground">{line.extracted_reference}</span>}
          {conf.label && <ToneBadge tone={conf.tone}>{conf.label}</ToneBadge>}
        </div>
        <p className="text-caption text-muted-foreground tabular-nums">
          {[times(line.extracted_quantity, line.extracted_unit_price), formatEuro(importLineTotal(line))].filter(Boolean).join(' = ')}
          {line.extracted_unit ? ` (${line.extracted_unit})` : ''}
          {vat != null ? ` · TVA ${formatRate(vat)}` : ''}
        </p>
      </div>

      {!mapped && !readOnly && (
        searching ? (
          <LineSearch
            line={line}
            clientId={clientId}
            onClose={() => setSearching(false)}
            onPick={(picked) => {
              onAdd(picked)
              setSearching(false)
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" leadingIcon={Search} onClick={() => setSearching(true)}>
              Rechercher un article, un devis…
            </Button>
            <Button variant="tertiary" leadingIcon={PenLine} onClick={() => onAdd([makeFreeSub(line)])}>
              Utiliser les valeurs IA directement
            </Button>
          </div>
        )
      )}
      {!mapped && readOnly && <p className="text-caption text-muted-foreground">Ligne non mappée</p>}

      {mapped && (
        <div className="flex flex-col gap-3">
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              {subs.length > 1 && <span className="text-caption text-muted-foreground">{subs.length} lignes</span>}
              <span className="flex-1" />
              <Button variant="tertiary" size="compact" leadingIcon={Plus} aria-expanded={searching} onClick={() => setSearching((v) => !v)}>
                Ajouter
              </Button>
              <Button variant="tertiary" size="compact" leadingIcon={RotateCcw} onClick={onReset}>
                Réinitialiser
              </Button>
            </div>
          )}
          {searching && !readOnly && (
            <LineSearch
              line={line}
              clientId={clientId}
              onClose={() => setSearching(false)}
              onPick={(picked) => {
                onAdd(picked)
                setSearching(false)
              }}
            />
          )}
          {subs.map((sub, i) => (
            <SubEditor
              key={sub.id}
              index={i}
              sub={sub}
              readOnly={readOnly}
              removable={subs.length > 1}
              onUpdate={(patch) => onUpdate(sub.id, patch)}
              onRemove={() => onRemove(sub.id)}
            />
          ))}
        </div>
      )}
    </li>
  )
}

/** Montant saisi en texte (virgule acceptee), transmis en nombre a chaque frappe. */
function DecimalInput({ value, onValue, suffix, label, disabled }: { value: number; onValue: (n: number) => void; suffix: string | null; label: string; disabled: boolean }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    setDraft((d) => ((parseFloat(d) || 0) === value ? d : String(value)))
  }, [value])
  return (
    <MoneyInput
      aria-label={label}
      suffix={suffix}
      value={draft}
      disabled={disabled}
      onValueChange={(v) => {
        setDraft(v)
        onValue(parseFloat(v) || 0)
      }}
    />
  )
}

function SubEditor({
  index,
  sub,
  readOnly,
  removable,
  onUpdate,
  onRemove,
}: {
  index: number
  sub: SubMapping
  readOnly: boolean
  removable: boolean
  onUpdate: (patch: Partial<MappedLine>) => void
  onRemove: () => void
}) {
  const rates = useVatRates()
  const vatOptions = (rates.includes(sub.vat_rate) ? rates : [...rates, sub.vat_rate]).map((r) => ({ value: String(r), label: formatRate(r) }))
  const info = SOURCE_INFO[sub.source]
  const n = index + 1
  return (
    <div className="flex flex-col gap-2 border-l-2 border-border pl-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={info.tone}>{sub.source === 'quote_line' && sub.source_label ? `Devis ${sub.source_label}` : info.label}</ToneBadge>
        {sub.source_label && sub.source !== 'quote_line' && sub.source !== 'free' && (
          <span className="text-caption text-muted-foreground">{sub.source_label}</span>
        )}
        <span className="flex-1" />
        {removable && !readOnly && <IconButton label={`Retirer la ligne ${n}`} icon={X} onClick={onRemove} />}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <div className="col-span-2 md:col-span-6">
          <Field label="Description">
            <TextInput value={sub.description} disabled={readOnly} placeholder="Description" onChange={(e) => onUpdate({ description: e.target.value })} />
          </Field>
        </div>
        <Field label="Quantité">
          <DecimalInput label="Quantité" suffix={null} value={sub.quantity} disabled={readOnly} onValue={(quantity) => onUpdate({ quantity })} />
        </Field>
        <Field label="Unité">
          <TextInput value={sub.unit} disabled={readOnly} onChange={(e) => onUpdate({ unit: e.target.value })} />
        </Field>
        <div className="md:col-span-2">
          <Field label="PU HT">
            <DecimalInput label="PU HT" suffix="€" value={sub.unit_price} disabled={readOnly} onValue={(unit_price) => onUpdate({ unit_price })} />
          </Field>
        </div>
        <div className="col-span-2 md:col-span-2">
          <Field label="TVA">
            <SelectInput options={vatOptions} value={String(sub.vat_rate)} disabled={readOnly} onValueChange={(v) => onUpdate({ vat_rate: parseFloat(v) || 0 })} />
          </Field>
        </div>
      </div>
    </div>
  )
}
