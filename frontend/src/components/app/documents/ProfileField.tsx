// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Champ Profil de facturation des documents : « Aucun », suffixe « (défaut) »,
// et, si fournis, « Modifier le profil » et « Nouveau profil ».

import { Pencil, Plus } from 'lucide-react'
import { Field, IconButton, SelectInput } from '@/components/blocks'
import type { BillingProfile } from '@/hooks/useBilling'

const NO_PROFILE = '__none__'

export interface ProfileFieldProps {
  value: string
  profiles: readonly BillingProfile[]
  readOnly: boolean
  onSelect: (profileId: string) => void
  onEdit?: (profileId: string) => void
  onCreate?: () => void
}

export function ProfileField({ value, profiles, readOnly, onSelect, onEdit, onCreate }: ProfileFieldProps) {
  const options = [
    { value: NO_PROFILE, label: 'Aucun' },
    ...profiles.map((p) => ({ value: p.id, label: p.is_default ? `${p.name} (défaut)` : p.name })),
  ]
  return (
    <Field label="Profil de facturation">
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <SelectInput
            options={options}
            value={value || NO_PROFILE}
            disabled={readOnly}
            onValueChange={(id) => onSelect(id === NO_PROFILE ? '' : id)}
          />
        </div>
        {!readOnly && value && onEdit && <IconButton label="Modifier le profil" icon={Pencil} onClick={() => onEdit(value)} />}
        {!readOnly && onCreate && <IconButton label="Nouveau profil" icon={Plus} onClick={onCreate} />}
      </div>
    </Field>
  )
}
