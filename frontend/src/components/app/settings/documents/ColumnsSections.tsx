// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes des devis (types de documents : cle, titre, colonnes visibles ;
// liste entiere enregistree a chaque changement, au moins un type) et
// colonnes des factures (avertissement sur les colonnes obligatoires).

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Field, FieldGrid, Notice, Section, SettingsList, Skeleton, SwitchList, TextInput, toast } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { useInvoiceColumnsSetting, useQuoteDocTypeList, useSaveInvoiceColumns, useSaveQuoteDocTypes } from '@/hooks/useDocumentSettings'
import { ALL_COLUMNS, NEW_DOC_TYPE_COLUMNS, docTypeEntry, invoiceColumns, missingMandatoryInvoiceColumns, visibleColumnLabels, type DocType } from '@/lib/documentSettings'
import type { Track } from './types'

export function QuoteTypesSection({ track }: { track: Track }) {
  const query = useQuoteDocTypeList()
  const save = useSaveQuoteDocTypes()
  const types = query.data ?? []
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [draft, setDraft] = useState<DocType>({ key: '', title: '', columns: NEW_DOC_TYPE_COLUMNS })
  const open = (index: number | 'new') => {
    setEditing(index)
    setDraft(index === 'new' ? { key: '', title: '', columns: { ...NEW_DOC_TYPE_COLUMNS } } : { ...types[index], columns: { ...types[index].columns } })
  }
  const persist = (next: DocType[], done?: () => void) =>
    void track(save.mutateAsync(next)).then((r) => (r === undefined ? toast.error("Les types n'ont pas pu être enregistrés") : done?.()))

  return (
    <>
      <SettingsList
        title="Colonnes des devis"
        description="Modèles de mise en page proposés à la création d'un devis, avec les colonnes affichées."
        items={types.map((t, index) => ({ ...t, index }))}
        loading={query.isLoading}
        itemKey={(t) => t.key}
        itemLabel={(t) => t.title}
        itemMeta={(t) => [`Clé : ${t.key}`, visibleColumnLabels(t.columns)]}
        onAdd={() => open('new')}
        onEdit={(t) => open(t.index)}
        onDelete={types.length > 1 ? (t) => persist(types.filter((_, i) => i !== t.index)) : undefined}
      />
      <SettingsFormOverlay
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        title={editing === 'new' ? 'Nouveau type de devis' : 'Modifier le type de devis'}
        creating={editing === 'new'}
        pending={save.isPending}
        invalid={!draft.key.trim() || !draft.title.trim()}
        onSubmit={() => {
          if (editing === null) return
          const entry = docTypeEntry(draft.key, draft.title, draft.columns)
          persist(editing === 'new' ? [...types, entry] : types.map((t, i) => (i === editing ? entry : t)), () => setEditing(null))
        }}
      >
        <FieldGrid>
          <Field label="Clé (identifiant)" required>
            <TextInput value={draft.key} onChange={(e) => setDraft({ ...draft, key: e.target.value })} placeholder="ex. pro_forma" />
          </Field>
          <Field label="Titre affiché sur le document" required>
            <TextInput value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="ex. Pro forma" />
          </Field>
        </FieldGrid>
        <Section title="Colonnes visibles">
          <SwitchList
            options={ALL_COLUMNS.map((c) => ({ key: c.key, label: c.label, checked: draft.columns[c.key] !== false }))}
            onToggle={(key, checked) => setDraft({ ...draft, columns: { ...draft.columns, [key]: checked } })}
          />
        </Section>
      </SettingsFormOverlay>
    </>
  )
}

export function InvoiceColumnsSection({ track }: { track: Track }) {
  const query = useInvoiceColumnsSetting()
  const save = useSaveInvoiceColumns()
  const columns = invoiceColumns(query.data)
  return (
    <Section title="Colonnes des factures" description="Colonnes affichées sur les factures, proformas et avoirs.">
      {query.isLoading ? (
        <Skeleton rows={4} />
      ) : (
        <div className="flex flex-col gap-4">
          <SwitchList
            options={ALL_COLUMNS.map((c) => ({ key: c.key, label: c.label, checked: columns[c.key] }))}
            onToggle={(key, checked) => void track(save.mutateAsync({ ...columns, [key]: checked }))}
          />
          {missingMandatoryInvoiceColumns(columns) && (
            <Notice tone="warning" icon={AlertTriangle} title="Facture non conforme">
              Les colonnes Désignation, Prix unitaire et Total HT sont obligatoires sur les factures (art. 242 nonies A du CGI). Les masquer peut rendre vos factures non conformes.
            </Notice>
          )}
        </div>
      )}
    </Section>
  )
}
