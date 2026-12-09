// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Editeur de lignes de document (devis, factures...) : tableau en desktop,
// cartes en mobile. Calculs par lib/money.ts (comportement d'origine).
// Le parent fournit les produits (recherche distante via onProductQuery).

import { useState, type ReactNode } from 'react'
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { SizeProvider } from '@/lib/size-context'
import { useShape } from '@/lib/shape-context'
import {
  VAT_RATES,
  calcLineHT,
  calcLineTTC,
  formatRate,
  unitPriceFromTTC,
  type MoneyLine,
  type VatFormula,
} from '@/lib/money'
import { cn } from '@/lib/utils'
import { Button, IconButton } from './Button'
import { ComboboxInput, MoneyInput, SelectInput, TextInput, TextareaInput, type Option } from './controls'
import { Money } from './Money'
import { TONE_CLASSES, WEIGHT } from './tokens'

export interface EditorLine extends MoneyLine {
  key: string
  product_id: string | null
  reference: string
  /** Nom (1re ligne) + detail eventuel (lignes suivantes). */
  description: string
  unit: string
}

export type LineColumn =
  | 'reference'
  | 'quantity'
  | 'unit'
  | 'unit_price'
  | 'discount_percent'
  | 'vat_rate'
  | 'total_ht'
  | 'total_ttc'

/** Colonnes par defaut : toutes, sauf la saisie TTC (comme /billing/document-columns). */
export const DEFAULT_LINE_COLUMNS: Record<LineColumn, boolean> = {
  reference: true,
  quantity: true,
  unit: true,
  unit_price: true,
  discount_percent: true,
  vat_rate: true,
  total_ht: true,
  total_ttc: false,
}

export interface ProductOption {
  id: string
  reference: string | null
  name: string
  description: string | null
  unit: string | null
  unit_price: number
  vat_rate: number
}

export interface LineEditorProps {
  lines: readonly EditorLine[]
  onChange: (lines: EditorLine[]) => void
  /** Ecriture du calcul de TVA (voir lib/money.ts). */
  vatFormula: VatFormula
  columns?: Partial<Record<LineColumn, boolean>>
  vatRates?: readonly number[]
  units?: readonly string[]
  products?: readonly ProductOption[]
  onProductQuery?: (query: string) => void
  readOnly?: boolean
  onEditProduct?: (productId: string) => void
  onRefreshProduct?: (lineKey: string) => void
}

export function emptyEditorLine(): EditorLine {
  return {
    key: crypto.randomUUID(),
    product_id: null,
    reference: '',
    description: '',
    quantity: '1',
    unit: '',
    unit_price: '0',
    vat_rate: '20',
    discount_percent: '0',
  }
}

const FREE = '__free__'

function splitDescription(description: string): [string, string] {
  const i = description.indexOf('\n')
  return i < 0 ? [description, ''] : [description.slice(0, i), description.slice(i + 1)]
}

function joinDescription(name: string, detail: string): string {
  return detail.trim() ? `${name}\n${detail}` : name
}

export function LineEditor({
  lines,
  onChange,
  vatFormula,
  columns,
  vatRates = VAT_RATES,
  units = [],
  products = [],
  onProductQuery,
  readOnly = false,
  onEditProduct,
  onRefreshProduct,
}: LineEditorProps) {
  const cols = { ...DEFAULT_LINE_COLUMNS, ...columns }
  const shape = useShape()

  const update = (key: string, patch: Partial<EditorLine>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const remove = (key: string) => onChange(lines.filter((l) => l.key !== key))
  const add = () => onChange([...lines, emptyEditorLine()])

  const applyProduct = (key: string, p: ProductOption) =>
    update(key, {
      product_id: p.id,
      reference: p.reference ?? '',
      description: joinDescription(p.name, p.description ?? ''),
      unit: p.unit ?? '',
      unit_price: String(p.unit_price),
      vat_rate: String(p.vat_rate),
    })

  const vatOptions: Option[] = vatRates.map((r) => ({ value: String(r), label: formatRate(r) }))
  const unitOptions: Option[] = units.map((u) => ({ value: u, label: u }))
  const hasZeroVat = lines.some((l) => parseFloat(l.vat_rate) === 0 && l.description.trim())

  const cellProps = (line: EditorLine, index: number) => ({
    line,
    index,
    readOnly,
    vatFormula,
    products,
    onProductQuery,
    vatOptions,
    unitOptions,
    update: (patch: Partial<EditorLine>) => update(line.key, patch),
    applyProduct: (p: ProductOption) => applyProduct(line.key, p),
  })

  const actions = (line: EditorLine, index: number) =>
    readOnly ? null : (
      <div className="flex items-center justify-end gap-0.5">
        {line.product_id && onEditProduct && (
          <IconButton label={`Modifier l'article de la ligne ${index + 1}`} icon={Pencil} onClick={() => onEditProduct(line.product_id!)} />
        )}
        {line.product_id && onRefreshProduct && (
          <IconButton label={`Actualiser la ligne ${index + 1} depuis le catalogue`} icon={RefreshCw} onClick={() => onRefreshProduct(line.key)} />
        )}
        <IconButton
          label={`Supprimer la ligne ${index + 1}`}
          icon={Trash2}
          disabled={lines.length <= 1}
          onClick={() => remove(line.key)}
        />
      </div>
    )

  return (
    <SizeProvider size="compact">
      <div className="flex flex-col gap-3">
        {/* Desktop */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-body" aria-label="Lignes du document">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                {cols.reference && <Th className="w-28">Réf.</Th>}
                <Th className="min-w-64">Désignation</Th>
                {cols.quantity && <Th className="w-20 text-right">Qté</Th>}
                {cols.unit && <Th className="w-24">Unité</Th>}
                <Th className="w-28 text-right">PU HT</Th>
                {cols.discount_percent && <Th className="w-20 text-right">Remise</Th>}
                {cols.vat_rate && <Th className="w-24">TVA</Th>}
                {cols.total_ht && <Th className="w-28 text-right">Total HT</Th>}
                {cols.total_ttc && <Th className="w-32 text-right">Total TTC</Th>}
                {!readOnly && (
                  <Th className="w-px">
                    <span className="sr-only">Actions</span>
                  </Th>
                )}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => {
                const c = cellProps(line, i)
                return (
                  <tr key={line.key} className="border-b border-border align-top">
                    {cols.reference && (
                      <Td>
                        <TextInput aria-label={`Référence, ligne ${i + 1}`} value={line.reference} disabled={readOnly} onChange={(e) => c.update({ reference: e.target.value })} />
                      </Td>
                    )}
                    <Td>
                      <DescriptionCell {...c} />
                    </Td>
                    {cols.quantity && (
                      <Td>
                        <MoneyInput suffix={null} aria-label={`Quantité, ligne ${i + 1}`} value={line.quantity} disabled={readOnly} onValueChange={(v) => c.update({ quantity: v })} />
                      </Td>
                    )}
                    {cols.unit && (
                      <Td>
                        <UnitCell {...c} />
                      </Td>
                    )}
                    <Td>
                      <MoneyInput aria-label={`Prix unitaire HT, ligne ${i + 1}`} value={line.unit_price} disabled={readOnly} onValueChange={(v) => c.update({ unit_price: v })} />
                    </Td>
                    {cols.discount_percent && (
                      <Td>
                        <MoneyInput suffix="%" aria-label={`Remise, ligne ${i + 1}`} value={line.discount_percent} disabled={readOnly} onValueChange={(v) => c.update({ discount_percent: v })} />
                      </Td>
                    )}
                    {cols.vat_rate && (
                      <Td>
                        <SelectInput aria-label={`TVA, ligne ${i + 1}`} options={vatOptions} value={String(parseFloat(line.vat_rate) || 0)} disabled={readOnly} onValueChange={(v) => c.update({ vat_rate: v })} />
                      </Td>
                    )}
                    {cols.total_ht && (
                      <Td className="text-right">
                        <span className="inline-flex h-7 items-center text-foreground" style={WEIGHT.semibold}>
                          <Money value={calcLineHT(line)} />
                        </span>
                      </Td>
                    )}
                    {cols.total_ttc && (
                      <Td>
                        <TtcCell {...c} />
                      </Td>
                    )}
                    {!readOnly && <Td>{actions(line, i)}</Td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile */}
        <ul className="flex flex-col gap-2 md:hidden" aria-label="Lignes du document">
          {lines.map((line, i) => {
            const c = cellProps(line, i)
            return (
              <li key={line.key} className={cn('flex flex-col gap-2 border border-border p-3', shape.container)}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body text-muted-foreground">Ligne {i + 1}</span>
                  {actions(line, i)}
                </div>
                <DescriptionCell {...c} />
                <div className="grid grid-cols-2 gap-2">
                  {cols.reference && (
                    <MobileField label="Réf.">
                      <TextInput aria-label={`Référence, ligne ${i + 1}`} value={line.reference} disabled={readOnly} onChange={(e) => c.update({ reference: e.target.value })} />
                    </MobileField>
                  )}
                  {cols.quantity && (
                    <MobileField label="Qté">
                      <MoneyInput suffix={null} aria-label={`Quantité, ligne ${i + 1}`} value={line.quantity} disabled={readOnly} onValueChange={(v) => c.update({ quantity: v })} />
                    </MobileField>
                  )}
                  {cols.unit && (
                    <MobileField label="Unité">
                      <UnitCell {...c} />
                    </MobileField>
                  )}
                  <MobileField label="PU HT">
                    <MoneyInput aria-label={`Prix unitaire HT, ligne ${i + 1}`} value={line.unit_price} disabled={readOnly} onValueChange={(v) => c.update({ unit_price: v })} />
                  </MobileField>
                  {cols.discount_percent && (
                    <MobileField label="Remise">
                      <MoneyInput suffix="%" aria-label={`Remise, ligne ${i + 1}`} value={line.discount_percent} disabled={readOnly} onValueChange={(v) => c.update({ discount_percent: v })} />
                    </MobileField>
                  )}
                  {cols.vat_rate && (
                    <MobileField label="TVA">
                      <SelectInput aria-label={`TVA, ligne ${i + 1}`} options={vatOptions} value={String(parseFloat(line.vat_rate) || 0)} disabled={readOnly} onValueChange={(v) => c.update({ vat_rate: v })} />
                    </MobileField>
                  )}
                  {cols.total_ttc && (
                    <MobileField label="Total TTC">
                      <TtcCell {...c} />
                    </MobileField>
                  )}
                </div>
                <div className="flex items-baseline justify-between border-t border-border pt-2">
                  <span className="text-body text-muted-foreground">Total HT</span>
                  <span className="text-body text-foreground" style={WEIGHT.semibold}>
                    <Money value={calcLineHT(line)} />
                  </span>
                </div>
              </li>
            )
          })}
        </ul>

        {!readOnly && (
          <Button variant="ghost" leadingIcon={Plus} className="self-start" onClick={add}>
            Ajouter une ligne
          </Button>
        )}
        {hasZeroVat && (
          <p role="note" className={cn('border px-3 py-2 text-body', shape.container, TONE_CLASSES.warning)}>
            Une ou plusieurs lignes utilisent un taux de TVA à 0 %. Vérifiez que la mention légale correspondante
            (ex. « TVA non applicable, art. 293 B du CGI ») figure dans votre profil de facturation.
          </p>
        )}
      </div>
    </SizeProvider>
  )
}

// ── Cellules ─────────────────────────────────────────────────────────────────

interface CellProps {
  line: EditorLine
  index: number
  readOnly: boolean
  vatFormula: VatFormula
  products: readonly ProductOption[]
  onProductQuery?: (query: string) => void
  vatOptions: Option[]
  unitOptions: Option[]
  update: (patch: Partial<EditorLine>) => void
  applyProduct: (p: ProductOption) => void
}

function DescriptionCell({ line, index, readOnly, products, onProductQuery, update, applyProduct }: CellProps) {
  const [name, detail] = splitDescription(line.description)
  const [showDetail, setShowDetail] = useState(false)
  const options: Option[] = products.map((p) => ({ value: p.id, label: p.name }))
  const current = line.product_id && options.some((o) => o.value === line.product_id) ? line.product_id : name ? FREE : ''
  if (current === FREE) options.unshift({ value: FREE, label: name })
  return (
    <div className="flex min-w-48 flex-col gap-1">
      <ComboboxInput
        aria-label={`Désignation, ligne ${index + 1}`}
        placeholder="Article ou saisie libre"
        options={options}
        value={current}
        disabled={readOnly}
        onQueryChange={onProductQuery}
        emptyText="Aucun article"
        createLabel={(q) => `Saisie libre « ${q} »`}
        onCreate={(q) => {
          update({ description: joinDescription(q, detail), product_id: null })
          return { value: FREE, label: q }
        }}
        onValueChange={(v) => {
          const p = products.find((x) => x.id === v)
          if (p) applyProduct(p)
        }}
      />
      {detail || showDetail ? (
        <TextareaInput
          aria-label={`Détail, ligne ${index + 1}`}
          placeholder="Détail (optionnel)"
          rows={1}
          autoFocus={showDetail && !detail}
          value={detail}
          disabled={readOnly}
          onBlur={() => setShowDetail(false)}
          onChange={(e) => update({ description: joinDescription(name, e.target.value) })}
        />
      ) : (
        !readOnly && (
          <Button variant="ghost" size="compact" leadingIcon={Plus} className="self-start" onClick={() => setShowDetail(true)}>
            Détail
          </Button>
        )
      )}
    </div>
  )
}

function UnitCell({ line, index, readOnly, unitOptions, update }: CellProps) {
  const options = line.unit && !unitOptions.some((o) => o.value === line.unit) ? [{ value: line.unit, label: line.unit }, ...unitOptions] : unitOptions
  return (
    <ComboboxInput
      aria-label={`Unité, ligne ${index + 1}`}
      placeholder="Unité"
      options={options}
      value={line.unit}
      disabled={readOnly}
      createLabel={(q) => `Utiliser « ${q} »`}
      onCreate={(q) => {
        update({ unit: q })
        return { value: q, label: q }
      }}
      onValueChange={(v) => update({ unit: v })}
    />
  )
}

/** Saisie en TTC : le prix unitaire HT est recalcule (unitPriceFromTTC). */
function TtcCell({ line, index, readOnly, vatFormula, update }: CellProps) {
  const computed = String(Math.round(calcLineTTC(line, vatFormula) * 100) / 100)
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <MoneyInput
      aria-label={`Total TTC, ligne ${index + 1}`}
      value={draft ?? computed}
      disabled={readOnly}
      onFocus={() => setDraft(computed)}
      onBlur={() => setDraft(null)}
      onValueChange={(v) => {
        setDraft(v)
        update({ unit_price: unitPriceFromTTC(parseFloat(v) || 0, line) })
      }}
    />
  )
}

function Th({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <th scope="col" className={cn('px-1.5 py-2 text-body', className)} style={WEIGHT.semibold}>
      {children}
    </th>
  )
}

function Td({ className, children }: { className?: string; children: ReactNode }) {
  return <td className={cn('px-1.5 py-2', className)}>{children}</td>
}

function MobileField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-caption text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}
