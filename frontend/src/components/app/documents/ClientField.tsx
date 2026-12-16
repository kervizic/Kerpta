// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Champ Client des documents : recherche dans les clients de l'organisation,
// « Voir le client » (lien vers sa fiche depuis un ecran, fiche empilee depuis une
// fenetre du lot 2) et « Nouveau client » a cote du champ.

import { Eye, UserPlus } from 'lucide-react'
import { AppLink, ComboboxInput, Field, IconButton } from '@/components/blocks'
import { useClientOptions, usePrefetchClient, type ClientOption } from '@/hooks/useClients'

export interface ClientFieldProps {
  value: string
  readOnly: boolean
  onSelect: (clientId: string, client: ClientOption | undefined) => void
  onView: (clientId: string) => void
  /** Si fournie, « Voir le client » est un lien vers cette adresse (onView ignore). */
  viewHref?: (clientId: string) => string
  onCreate?: () => void
  /** Libelle (defaut « Client ») et caractere obligatoire (defaut oui). */
  label?: string
  required?: boolean
}

export function ClientField({ value, readOnly, onSelect, onView, viewHref, onCreate, label = 'Client', required = true }: ClientFieldProps) {
  const clients = useClientOptions()
  const list = clients.data ?? []
  const prefetchClient = usePrefetchClient()
  return (
    <Field label={label} required={required}>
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
        {value &&
          (viewHref ? (
            <AppLink to={viewHref(value)} icon={Eye} label="Voir le client" onIntent={() => prefetchClient(value)} />
          ) : (
            <IconButton label="Voir le client" icon={Eye} onClick={() => onView(value)} />
          ))}
        {!readOnly && onCreate && <IconButton label="Nouveau client" icon={UserPlus} onClick={onCreate} />}
      </div>
    </Field>
  )
}
