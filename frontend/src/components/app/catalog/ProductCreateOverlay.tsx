// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Creation d'un article (POST /catalog/products) : designation, reference,
// unite, prix HT, TVA. L'article cree s'ouvre ensuite dans sa fiche.

import { useState } from 'react'
import { Button, Field, FieldGrid, MoneyInput, Notice, Overlay, SelectInput, TextInput } from '@/components/blocks'
import { UnitCombobox } from '@/components/app/UnitCombobox'
import { useVatRates } from '@/hooks/useBilling'
import { useCreateProduct } from '@/hooks/useProducts'
import { httpError } from '@/lib/api'
import { emptyNewProduct, type NewProductForm } from '@/lib/catalog'
import { formatRate } from '@/lib/money'

export interface ProductCreateOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (id: string) => void
}

export function ProductCreateOverlay({ open, onOpenChange, onCreated }: ProductCreateOverlayProps) {
  const [form, setForm] = useState<NewProductForm>(emptyNewProduct)
  const [error, setError] = useState('')
  const create = useCreateProduct()
  const vatOptions = useVatRates().map((r) => ({ value: String(r), label: `TVA ${formatRate(r)}` }))
  const set = (patch: Partial<NewProductForm>) => setForm((f) => ({ ...f, ...patch }))

  async function submit() {
    setError('')
    try {
      const created = await create.mutateAsync(form)
      onCreated(created.id)
    } catch (err) {
      setError(httpError(err, 'L’article n’a pas pu être créé.'))
    }
  }

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title="Nouvel article"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button variant="primary" loading={create.isPending} disabled={!form.name.trim()} onClick={() => void submit()}>
            Créer
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (form.name.trim()) void submit()
        }}
      >
        {error && <Notice tone="danger">{error}</Notice>}
        <Field label="Désignation" required>
          <TextInput autoFocus placeholder="Nom de l’article" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <FieldGrid>
          <Field label="Référence">
            <TextInput placeholder="Réf." value={form.reference} onChange={(e) => set({ reference: e.target.value })} />
          </Field>
          <Field label="Unité">
            <UnitCombobox value={form.unit} onValueChange={(unit) => set({ unit })} />
          </Field>
          <Field label="Prix unitaire HT">
            <MoneyInput value={form.unitPrice} onValueChange={(unitPrice) => set({ unitPrice })} />
          </Field>
          <Field label="TVA">
            <SelectInput options={vatOptions} value={form.vatRate} onValueChange={(vatRate) => set({ vatRate })} />
          </Field>
        </FieldGrid>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Overlay>
  )
}
