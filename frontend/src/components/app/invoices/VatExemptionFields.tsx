// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Motif de la TVA a 0 % sous les lignes de la facture (et de l'avoir), avec la
// reference de l'exoneration pour « Autre operation exoneree ». Regles :
// vatExemptionState (lib/invoices).

import { Field, FieldGrid, NO_VALUE, SelectInput, TextInput } from '@/components/blocks'
import { VAT_EXEMPTION_OPTIONS, type InvoiceForm, type VatExemptionState } from '@/lib/invoices'

const OPTIONS = [{ value: NO_VALUE, label: 'Non choisi' }, ...VAT_EXEMPTION_OPTIONS]

export interface VatExemptionFieldsProps {
  form: Pick<InvoiceForm, 'vatExemptionReason' | 'vatExemptionText'>
  state: VatExemptionState
  onPatch: (changes: Partial<InvoiceForm>) => void
}

export function VatExemptionFields({ form, state, onPatch }: VatExemptionFieldsProps) {
  if (!state.visible) return null
  return (
    <FieldGrid>
      <Field
        label="Motif de la TVA à 0 %"
        description={
          !state.readOnly &&
          "Autoliquidation : sous-traitance du bâtiment, ou prestation de services à un professionnel d'un autre pays de l'UE."
        }
        error={state.showReference ? undefined : (state.error ?? undefined)}
      >
        {state.readOnly ? (
          <TextInput value={state.label} disabled />
        ) : (
          <SelectInput
            options={OPTIONS}
            value={form.vatExemptionReason || NO_VALUE}
            onValueChange={(v) => onPatch({ vatExemptionReason: v === NO_VALUE ? '' : v })}
          />
        )}
      </Field>
      {state.showReference && (
        <Field label="Référence de l'exonération" error={state.referenceError ?? state.error ?? undefined}>
          <TextInput
            value={form.vatExemptionText}
            placeholder="Exonération de TVA, article 261, 4, 4° du CGI"
            disabled={state.readOnly}
            onChange={(e) => onPatch({ vatExemptionText: e.target.value })}
          />
        </Field>
      )}
    </FieldGrid>
  )
}
