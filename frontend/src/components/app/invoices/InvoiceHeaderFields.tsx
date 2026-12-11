// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete de la facture : client, profil, dates, reglement, references, et
// document d'execution source quand l'API le fournit.

import { DateInput, DescriptionList, Field, FieldGrid, NO_VALUE, SelectInput, TextInput } from '@/components/blocks'
import { ClientField, ProfileField } from '@/components/app/documents'
import type { BillingProfile } from '@/hooks/useBilling'
import { usePaymentMethods } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import { useExecution } from '@/hooks/useExecutions'
import { execTypeLabel } from '@/lib/executions'
import type { InvoiceForm } from '@/lib/invoices'

export interface InvoiceHeaderFieldsProps {
  form: InvoiceForm
  readOnly: boolean
  profiles: readonly BillingProfile[]
  /** Document d'execution source (absent de la reponse de l'API a ce jour). */
  executionId?: string | null
  onPatch: (changes: Partial<InvoiceForm>) => void
  onSelectClient: (clientId: string, client: ClientOption | undefined) => void
  onSelectProfile: (profileId: string) => void
  onIssueDate: (date: string) => void
  onViewClient: (clientId: string) => void
  onNewClient: () => void
  onEditProfile: (profileId: string) => void
  onNewProfile: () => void
  dueError?: string
}

export function InvoiceHeaderFields({
  form,
  readOnly,
  profiles,
  executionId,
  onPatch,
  onSelectClient,
  onSelectProfile,
  onIssueDate,
  onViewClient,
  onNewClient,
  onEditProfile,
  onNewProfile,
  dueError,
}: InvoiceHeaderFieldsProps) {
  const methods = usePaymentMethods()
  const source = useExecution(executionId)
  const methodOptions = [
    { value: NO_VALUE, label: 'Non spécifié' },
    ...(methods.data ?? []).map((m) => ({ value: m.label, label: m.label })),
  ]
  if (form.paymentMethod && !methodOptions.some((o) => o.value === form.paymentMethod)) {
    methodOptions.push({ value: form.paymentMethod, label: form.paymentMethod })
  }
  return (
    <div className="flex flex-col gap-4">
      {source.data && (
        <DescriptionList
          columns={2}
          items={[{ label: 'Document d’exécution source', value: `${execTypeLabel(source.data.exec_type)} ${source.data.number}` }]}
        />
      )}
      <FieldGrid>
        <ClientField value={form.clientId} readOnly={readOnly} onSelect={onSelectClient} onView={onViewClient} onCreate={onNewClient} />
        <ProfileField
          value={form.billingProfileId}
          profiles={profiles}
          readOnly={readOnly}
          onSelect={onSelectProfile}
          onEdit={onEditProfile}
          onCreate={onNewProfile}
        />
      </FieldGrid>
      <FieldGrid columns={3}>
        <Field label="Date d’émission">
          <DateInput value={form.issueDate} disabled={readOnly} onValueChange={onIssueDate} />
        </Field>
        <Field label="Date d’échéance" error={dueError}>
          <DateInput
            value={form.dueDate}
            clearable={!readOnly}
            placeholder="Aucune"
            disabled={readOnly}
            onValueChange={(dueDate) => onPatch({ dueDate })}
          />
        </Field>
        <Field label="Mode de règlement">
          <SelectInput
            options={methodOptions}
            value={form.paymentMethod || NO_VALUE}
            disabled={readOnly}
            onValueChange={(v) => onPatch({ paymentMethod: v === NO_VALUE ? '' : v })}
          />
        </Field>
      </FieldGrid>
      <FieldGrid>
        <Field label="Référence client">
          <TextInput
            value={form.customerReference}
            placeholder="N° devis, contrat, marché..."
            disabled={readOnly}
            onChange={(e) => onPatch({ customerReference: e.target.value })}
          />
        </Field>
        <Field label="N° de commande">
          <TextInput
            value={form.purchaseOrderNumber}
            placeholder="N° bon de commande"
            disabled={readOnly}
            onChange={(e) => onPatch({ purchaseOrderNumber: e.target.value })}
          />
        </Field>
      </FieldGrid>
    </div>
  )
}
