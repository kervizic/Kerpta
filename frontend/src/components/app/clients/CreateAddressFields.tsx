// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Adresse saisie a la creation d'un client, avec suggestions de la Base
// adresse nationale (France sans SIREN, 3 caracteres, 300 ms).

import { Field, FieldGrid, SuggestInput, TextInput } from '@/components/blocks'
import { useAddressSuggestions } from '@/hooks/useClients'
import type { AddressForm } from '@/lib/clients'

export interface CreateAddressFieldsProps {
  address: AddressForm
  /** Suggestions actives (France, pas d'etablissement INSEE). */
  suggest: boolean
  onChange: (address: AddressForm) => void
}

export function CreateAddressFields({ address, suggest, onChange }: CreateAddressFieldsProps) {
  const suggestions = useAddressSuggestions(address.voie, suggest)
  const set = (key: keyof AddressForm) => (e: { target: { value: string } }) => {
    const next = { ...address }
    next[key] = e.target.value
    onChange(next)
  }
  return (
    <div className="flex flex-col gap-4">
      <Field label="Adresse">
        <SuggestInput
          value={address.voie}
          onValueChange={(voie) => onChange({ ...address, voie })}
          suggestions={suggestions.map((s) => ({ value: s.label, label: s.label }))}
          onPick={(o) => {
            const s = suggestions.find((x) => x.label === o.value)
            if (s) onChange({ voie: s.voie, complement: '', code_postal: s.code_postal, commune: s.commune, pays: 'France' })
          }}
        />
      </Field>
      <Field label="Complément d’adresse">
        <TextInput value={address.complement} onChange={set('complement')} />
      </Field>
      <FieldGrid>
        <Field label="Code postal">
          <TextInput value={address.code_postal} onChange={set('code_postal')} />
        </Field>
        <Field label="Ville">
          <TextInput value={address.commune} onChange={set('commune')} />
        </Field>
      </FieldGrid>
      <Field label="Pays">
        <TextInput value={address.pays} onChange={set('pays')} />
      </Field>
    </div>
  )
}
