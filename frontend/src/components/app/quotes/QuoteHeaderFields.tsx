// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete du devis : client, type de document, dates, profil de facturation.

import { Eye, UserPlus } from 'lucide-react'
import { ComboboxInput, DateInput, Field, FieldGrid, IconButton, SelectInput } from '@/components/blocks'
import type { BillingProfile, QuoteDocumentType } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import type { QuoteForm } from '@/lib/quotes'

const NO_PROFILE = '__none__'

export interface QuoteHeaderFieldsProps {
  form: QuoteForm
  readOnly: boolean
  clients: readonly ClientOption[]
  types: readonly QuoteDocumentType[]
  profiles: readonly BillingProfile[]
  onPatch: (changes: Partial<QuoteForm>) => void
  onSelectClient: (clientId: string, client: ClientOption | undefined) => void
  onSelectProfile: (profileId: string) => void
  onViewClient: () => void
  onNewClient: () => void
}

export function QuoteHeaderFields({
  form,
  readOnly,
  clients,
  types,
  profiles,
  onPatch,
  onSelectClient,
  onSelectProfile,
  onViewClient,
  onNewClient,
}: QuoteHeaderFieldsProps) {
  const clientOptions = clients.map((c) => ({ value: c.id, label: c.name }))
  const profileOptions = [
    { value: NO_PROFILE, label: 'Aucun' },
    ...profiles.map((p) => ({ value: p.id, label: p.is_default ? `${p.name} (défaut)` : p.name })),
  ]
  return (
    <div className="flex flex-col gap-4">
      <FieldGrid>
        <Field label="Client" required>
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <ComboboxInput
                options={clientOptions}
                value={form.clientId}
                placeholder="Rechercher un client..."
                emptyText="Aucun client trouvé"
                disabled={readOnly}
                onValueChange={(id) => onSelectClient(id, clients.find((c) => c.id === id))}
              />
            </div>
            {form.clientId && <IconButton label="Voir le client" icon={Eye} onClick={onViewClient} />}
            {!readOnly && <IconButton label="Nouveau client" icon={UserPlus} onClick={onNewClient} />}
          </div>
        </Field>
        <Field label="Type de document">
          <SelectInput
            options={types.map((t) => ({ value: t.key, label: t.title }))}
            value={form.documentType}
            disabled={readOnly}
            onValueChange={(documentType) => onPatch({ documentType })}
          />
        </Field>
      </FieldGrid>
      <FieldGrid columns={3}>
        <Field label="Date d’émission">
          <DateInput value={form.issueDate} disabled={readOnly} onValueChange={(issueDate) => onPatch({ issueDate })} />
        </Field>
        <Field label="Date d’expiration">
          <DateInput
            value={form.expiryDate}
            clearable={!readOnly}
            placeholder="Aucune"
            disabled={readOnly}
            onValueChange={(expiryDate) => onPatch({ expiryDate })}
          />
        </Field>
        <Field label="Profil de facturation">
          <SelectInput
            options={profileOptions}
            value={form.billingProfileId || NO_PROFILE}
            disabled={readOnly}
            onValueChange={(id) => onSelectProfile(id === NO_PROFILE ? '' : id)}
          />
        </Field>
      </FieldGrid>
    </div>
  )
}
