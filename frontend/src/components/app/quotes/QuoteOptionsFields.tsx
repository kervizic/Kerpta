// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Options du devis : remise globale, notes internes, pied de page.

import { Field, FieldGrid, MoneyInput, SelectInput, TextareaInput } from '@/components/blocks'
import type { GlobalDiscountType } from '@/lib/money'
import type { QuoteForm } from '@/lib/quotes'

const DISCOUNT_OPTIONS: { value: GlobalDiscountType; label: string }[] = [
  { value: 'none', label: 'Aucune' },
  { value: 'percent', label: 'Pourcentage' },
  { value: 'fixed', label: 'Montant fixe' },
]

export interface QuoteOptionsFieldsProps {
  form: QuoteForm
  readOnly: boolean
  onPatch: (changes: Partial<QuoteForm>) => void
}

export function QuoteOptionsFields({ form, readOnly, onPatch }: QuoteOptionsFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      <FieldGrid>
        <Field label="Remise globale">
          <SelectInput
            options={DISCOUNT_OPTIONS}
            value={form.discountType}
            disabled={readOnly}
            onValueChange={(v) => onPatch({ discountType: v as GlobalDiscountType })}
          />
        </Field>
        {form.discountType !== 'none' && (
          <Field label={form.discountType === 'percent' ? 'Taux de remise' : 'Montant de la remise'}>
            <MoneyInput
              suffix={form.discountType === 'percent' ? '%' : '€'}
              value={form.discountValue}
              disabled={readOnly}
              onValueChange={(discountValue) => onPatch({ discountValue })}
            />
          </Field>
        )}
      </FieldGrid>
      <Field label="Notes internes" description="Visibles uniquement par vous.">
        <TextareaInput rows={2} value={form.notes} disabled={readOnly} onChange={(e) => onPatch({ notes: e.target.value })} />
      </Field>
      <Field label="Pied de page" description="Texte imprimé en bas du document.">
        <TextareaInput rows={2} value={form.footer} disabled={readOnly} onChange={(e) => onPatch({ footer: e.target.value })} />
      </Field>
    </div>
  )
}
