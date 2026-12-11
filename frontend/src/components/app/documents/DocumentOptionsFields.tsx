// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Options communes des documents : remise globale, notes internes, pied de page.
// Chaque option n'apparait que si le document la porte.

import { Field, FieldGrid, MoneyInput, SelectInput, TextareaInput } from '@/components/blocks'
import type { GlobalDiscountType } from '@/lib/money'

const DISCOUNT_OPTIONS: { value: GlobalDiscountType; label: string }[] = [
  { value: 'none', label: 'Aucune' },
  { value: 'percent', label: 'Pourcentage' },
  { value: 'fixed', label: 'Montant fixe' },
]

export interface DocumentOptions {
  discountType?: GlobalDiscountType
  discountValue?: string
  notes?: string
  footer?: string
}

export interface DocumentOptionsFieldsProps {
  values: DocumentOptions
  readOnly: boolean
  onPatch: (changes: DocumentOptions) => void
  /** Libelle des notes (« Notes internes » par defaut). */
  notesLabel?: string
  /** Erreur de la remise globale, sous le taux ou le montant. */
  discountError?: string
}

export function DocumentOptionsFields({ values, readOnly, onPatch, notesLabel = 'Notes internes', discountError }: DocumentOptionsFieldsProps) {
  const { discountType, discountValue, notes, footer } = values
  return (
    <>
      {discountType !== undefined && (
        <FieldGrid>
          <Field label="Remise globale">
            <SelectInput
              options={DISCOUNT_OPTIONS}
              value={discountType}
              disabled={readOnly}
              onValueChange={(v) => onPatch({ discountType: v as GlobalDiscountType })}
            />
          </Field>
          {discountType !== 'none' && (
            <Field label={discountType === 'percent' ? 'Taux de remise' : 'Montant de la remise'} error={discountError}>
              <MoneyInput
                suffix={discountType === 'percent' ? '%' : '€'}
                value={discountValue ?? ''}
                disabled={readOnly}
                aria-invalid={discountError ? true : undefined}
                onValueChange={(v) => onPatch({ discountValue: v })}
              />
            </Field>
          )}
        </FieldGrid>
      )}
      {notes !== undefined && (
        <Field label={notesLabel} description={notesLabel === 'Notes internes' ? 'Visibles uniquement par vous.' : undefined}>
          <TextareaInput rows={2} value={notes} disabled={readOnly} onChange={(e) => onPatch({ notes: e.target.value })} />
        </Field>
      )}
      {footer !== undefined && (
        <Field label="Pied de page" description="Texte imprimé en bas du document.">
          <TextareaInput rows={2} value={footer} disabled={readOnly} onChange={(e) => onPatch({ footer: e.target.value })} />
        </Field>
      )}
    </>
  )
}
