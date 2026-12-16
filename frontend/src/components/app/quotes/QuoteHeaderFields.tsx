// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete du devis : client, type de document, dates, profil de facturation.

import { DateInput, Field, FieldGrid, SelectInput } from '@/components/blocks'
import { ClientField, ProfileField } from '@/components/app/documents'
import type { BillingProfile, QuoteDocumentType } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import { quoteTypeOptions, type QuoteForm } from '@/lib/quotes'

export interface QuoteHeaderFieldsProps {
  form: QuoteForm
  readOnly: boolean
  types: readonly QuoteDocumentType[]
  /** Type enregistre du devis ouvert (null : nouveau devis). */
  savedType: string | null
  profiles: readonly BillingProfile[]
  onPatch: (changes: Partial<QuoteForm>) => void
  onSelectClient: (clientId: string, client: ClientOption | undefined) => void
  onSelectProfile: (profileId: string) => void
  onViewClient: (clientId: string) => void
  /** Ecran : « Voir le client » en lien vers sa fiche. */
  viewClientHref?: (clientId: string) => string
  onNewClient: () => void
  expiryError?: string
}

export function QuoteHeaderFields({
  form,
  readOnly,
  types,
  savedType,
  profiles,
  onPatch,
  onSelectClient,
  onSelectProfile,
  onViewClient,
  viewClientHref,
  onNewClient,
  expiryError,
}: QuoteHeaderFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      <FieldGrid>
        <ClientField
          value={form.clientId}
          readOnly={readOnly}
          onSelect={onSelectClient}
          onView={onViewClient}
          viewHref={viewClientHref}
          onCreate={onNewClient}
        />
        <Field label="Type de document">
          <SelectInput
            options={quoteTypeOptions(types, savedType)}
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
        <Field label="Date d’expiration" error={expiryError}>
          <DateInput
            value={form.expiryDate}
            clearable={!readOnly}
            placeholder="Aucune"
            disabled={readOnly}
            onValueChange={(expiryDate) => onPatch({ expiryDate })}
          />
        </Field>
        <ProfileField value={form.billingProfileId} profiles={profiles} readOnly={readOnly} onSelect={onSelectProfile} />
      </FieldGrid>
    </div>
  )
}
