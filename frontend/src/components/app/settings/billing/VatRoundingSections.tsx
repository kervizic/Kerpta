// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Taux de TVA (liste entiere enregistree par PATCH a chaque ajout,
// modification ou retrait ; au moins un taux) et arrondis (enregistres au choix).

import { useState } from 'react'
import { Field, FieldGrid, MoneyInput, SaveIndicator, Section, SelectInput, SettingsList, Skeleton, TextInput, toast, useSaveStatus } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { useRounding, useSaveRounding, useSaveVatRates, useVatRateList } from '@/hooks/useBilling'
import { DECIMAL_OPTIONS, ROUNDING_FIELDS, removeVatRate, upsertVatRate, type VatRateItem } from '@/lib/billing'
import { formatRate } from '@/lib/money'
import { vatRateError } from '@/lib/validation'

export function VatRatesSection() {
  const query = useVatRateList()
  const save = useSaveVatRates()
  const rates = query.data ?? []
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [form, setForm] = useState<VatRateItem>({ rate: '', label: '' })
  const open = (index: number | 'new') => {
    setEditing(index)
    setForm(index === 'new' ? { rate: '', label: '' } : rates[index])
  }
  const others = rates.filter((_, i) => i !== editing).map((r) => r.rate)
  const rateError = vatRateError(form.rate, others)
  const persist = (next: VatRateItem[], done?: () => void) =>
    save.mutate(next, { onSuccess: done, onError: () => toast.error("Les taux n'ont pas pu être enregistrés") })

  return (
    <>
      <SettingsList
        title="Taux de TVA"
        description="Taux proposés dans les devis et factures. Au moins un taux est requis."
        items={rates.map((r, index) => ({ ...r, index }))}
        loading={query.isLoading}
        error={query.isError ? 'Les taux n’ont pas pu être chargés.' : null}
        onRetry={() => void query.refetch()}
        itemKey={(r) => String(r.index)}
        itemLabel={(r) => `${formatRate(parseFloat(r.rate) || 0)}`}
        itemMeta={(r) => r.label}
        emptyTitle="Aucun taux"
        onAdd={() => open('new')}
        onEdit={(r) => open(r.index)}
        onDelete={rates.length > 1 ? (r) => persist(removeVatRate(rates, r.index)) : undefined}
      />
      <SettingsFormOverlay
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        title={editing === 'new' ? 'Nouveau taux de TVA' : 'Modifier le taux'}
        creating={editing === 'new'}
        pending={save.isPending}
        invalid={rateError !== null}
        onSubmit={() => editing !== null && persist(upsertVatRate(rates, editing === 'new' ? null : editing, form), () => setEditing(null))}
      >
        <FieldGrid>
          <Field label="Taux" required error={form.rate.trim() ? (rateError ?? undefined) : undefined}>
            <MoneyInput suffix="%" value={form.rate} onValueChange={(rate) => setForm({ ...form, rate })} />
          </Field>
          <Field label="Libellé">
            <TextInput value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Normal, réduit..." />
          </Field>
        </FieldGrid>
      </SettingsFormOverlay>
    </>
  )
}

export function RoundingSection() {
  const query = useRounding()
  const save = useSaveRounding()
  const { status, track } = useSaveStatus()
  const config = query.data
  return (
    <Section
      title="Arrondis"
      description="Précision des quantités et des prix sur les documents et dans les calculs."
      actions={<SaveIndicator status={status} />}
    >
      {query.isLoading && <Skeleton rows={2} />}
      {config && (
        <FieldGrid>
          {ROUNDING_FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <SelectInput
                options={DECIMAL_OPTIONS}
                value={String(config[f.key])}
                onValueChange={(v) => void track(save.mutateAsync({ ...config, [f.key]: parseInt(v) }))}
              />
            </Field>
          ))}
        </FieldGrid>
      )}
    </Section>
  )
}
