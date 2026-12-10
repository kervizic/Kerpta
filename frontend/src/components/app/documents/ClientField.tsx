// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Champ Client des documents : recherche dans les clients de l'organisation,
// « Voir le client » et « Nouveau client » a cote du champ.

import { Eye, UserPlus } from 'lucide-react'
import { ComboboxInput, Field, IconButton } from '@/components/blocks'
import { useClientOptions, type ClientOption } from '@/hooks/useClients'

export interface ClientFieldProps {
  value: string
  readOnly: boolean
  onSelect: (clientId: string, client: ClientOption | undefined) => void
  onView: (clientId: string) => void
  onCreate?: () => void
}

export function ClientField({ value, readOnly, onSelect, onView, onCreate }: ClientFieldProps) {
  const clients = useClientOptions()
  const list = clients.data ?? []
  return (
    <Field label="Client" required>
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <ComboboxInput
            options={list.map((c) => ({ value: c.id, label: c.name }))}
            value={value}
            placeholder="Rechercher un client..."
            emptyText="Aucun client trouvé"
            disabled={readOnly}
            onValueChange={(id) => onSelect(id, list.find((c) => c.id === id))}
          />
        </div>
        {value && <IconButton label="Voir le client" icon={Eye} onClick={() => onView(value)} />}
        {!readOnly && onCreate && <IconButton label="Nouveau client" icon={UserPlus} onClick={onCreate} />}
      </div>
    </Field>
  )
}
