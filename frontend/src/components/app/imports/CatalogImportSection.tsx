// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// « Importer dans le catalogue » : pour chaque ligne extraite, creer un
// article du client, un article du catalogue general, lier a un article
// existant (recherche, ou suggestion acceptee) ou ignorer ; actions en masse ;
// POST /imports/{id}/catalog. Suggestions : GET /imports/{id}/catalog-suggestions.

import { useState } from 'react'
import { Check, CheckCircle2, ChevronDown, ChevronUp, Package, UserRound } from 'lucide-react'
import { Button, ComboboxInput, Field, Section, SelectInput, toast } from '@/components/blocks'
import { ClientField, useDocumentPanels } from '@/components/app/documents'
import { useCatalogSuggestions, useImportMutations } from '@/hooks/useImports'
import { useProductSearch } from '@/hooks/useProducts'
import { httpError } from '@/lib/api'
import {
  CATALOG_ACTIONS,
  canImportToCatalog,
  initLineActions,
  num,
  setAllActions,
  type CatalogAction,
  type ImportLine,
  type LineAction,
} from '@/lib/imports'
import { formatEuro } from '@/lib/money'

export interface CatalogImportSectionProps {
  importId: string
  lines: readonly ImportLine[]
  initialClientId: string
}

export function CatalogImportSection({ importId, lines, initialClientId }: CatalogImportSectionProps) {
  const [open, setOpen] = useState(false)
  const [clientId, setClientId] = useState(initialClientId)
  const [actions, setActions] = useState<LineAction[]>(() => initLineActions(lines))
  const suggestions = useCatalogSuggestions(importId, clientId, open)
  const { toCatalog } = useImportMutations(importId)
  const panels = useDocumentPanels()

  const update = (lineId: string, patch: Partial<LineAction>) =>
    setActions((prev) => prev.map((la) => (la.lineId === lineId ? { ...la, ...patch } : la)))

  async function submit() {
    try {
      await toCatalog.mutateAsync({ clientId, actions })
      toast.success('Lignes importées dans le catalogue')
      setOpen(false)
    } catch (err) {
      toast.error('L’import dans le catalogue a échoué', httpError(err, 'Réessayez.'))
    }
  }

  return (
    <Section
      title="Import catalogue"
      description="Créer ou lier un article du catalogue pour chaque ligne extraite."
      actions={
        <Button variant="secondary" leadingIcon={Package} trailingIcon={open ? ChevronUp : ChevronDown} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          Importer dans le catalogue
        </Button>
      }
    >
      {open && (
        <div className="flex flex-col gap-4">
          <ClientField
            label="Client associé"
            required={false}
            value={clientId}
            readOnly={false}
            onSelect={(id) => setClientId(id)}
            onView={panels.viewClient}
          />

          <ul className="flex flex-col divide-y divide-border">
            {lines.map((line) => {
              const la = actions.find((a) => a.lineId === line.id)
              if (!la) return null
              const sug = suggestions.byLine[la.lineId]
              return (
                <li key={la.lineId} className="flex flex-col gap-3 py-3 md:flex-row md:items-start">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-body text-foreground">{line.extracted_designation || '—'}</span>
                    <span className="text-caption text-muted-foreground tabular-nums">
                      {[line.extracted_reference, num(line.extracted_unit_price) != null ? `${formatEuro(num(line.extracted_unit_price) as number)} HT` : null]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </span>
                    {sug && !(la.action === 'link_existing' && la.existingProductId === sug.productId) && (
                      <span className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                        Suggestion : {sug.productName}
                        <Button
                          variant="tertiary"
                          size="compact"
                          leadingIcon={Check}
                          onClick={() => update(la.lineId, { action: 'link_existing', existingProductId: sug.productId, productLabel: sug.productName })}
                        >
                          Accepter
                        </Button>
                      </span>
                    )}
                  </div>
                  <div className="grid gap-3 md:w-96 md:grid-cols-2">
                    <Field label="Action">
                      <SelectInput
                        options={CATALOG_ACTIONS}
                        value={la.action}
                        onValueChange={(v) => update(la.lineId, { action: v as CatalogAction, existingProductId: undefined, productLabel: undefined })}
                      />
                    </Field>
                    {la.action === 'link_existing' && (
                      <ProductPicker
                        clientId={clientId}
                        value={la.existingProductId ?? ''}
                        label={la.productLabel}
                        onSelect={(id, name) => update(la.lineId, { existingProductId: id, productLabel: name })}
                      />
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" leadingIcon={UserRound} onClick={() => setActions((a) => setAllActions(a, 'create_client'))}>
              Tout en article client
            </Button>
            <Button variant="secondary" leadingIcon={Package} onClick={() => setActions((a) => setAllActions(a, 'create_catalog'))}>
              Tout au catalogue
            </Button>
            <span className="flex-1" />
            <Button variant="primary" leadingIcon={CheckCircle2} loading={toCatalog.isPending} disabled={!canImportToCatalog(actions)} onClick={() => void submit()}>
              Valider l’import
            </Button>
          </div>
        </div>
      )}
      {panels.element}
    </Section>
  )
}

/** Article existant : recherche dans le catalogue (et les articles du client). */
function ProductPicker({ clientId, value, label, onSelect }: { clientId: string; value: string; label?: string; onSelect: (id: string, name: string) => void }) {
  const { products, onQuery } = useProductSearch(clientId || null)
  const options = products.map((p) => ({ value: p.id, label: p.reference ? `${p.name} (${p.reference})` : p.name }))
  if (value && label && !options.some((o) => o.value === value)) options.unshift({ value, label })
  return (
    <Field label="Article existant" required>
      <ComboboxInput
        options={options}
        value={value}
        placeholder="Rechercher un article..."
        emptyText="Tapez au moins 2 caractères"
        onQueryChange={onQuery}
        onValueChange={(id) => {
          const o = options.find((x) => x.value === id)
          if (o) onSelect(id, o.label)
        }}
      />
    </Field>
  )
}
