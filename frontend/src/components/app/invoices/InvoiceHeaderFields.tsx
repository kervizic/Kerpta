// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete de la facture : client, profil, dates, reglement, references ;
// liens « Devis d'origine » et « Facture d'origine » (absents si l'origine est
// illisible) et document d'execution source quand la facture en a un.

import { AppLink, DateInput, DescriptionList, Field, FieldGrid, NO_VALUE, SelectInput, TextInput } from '@/components/blocks'
import { ClientField, ProfileField } from '@/components/app/documents'
import type { BillingProfile } from '@/hooks/useBilling'
import { usePaymentMethods } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import { useInvoice, usePrefetchInvoice } from '@/hooks/useInvoices'
import { usePrefetchQuote, useQuote } from '@/hooks/useQuotes'
import { invoiceNumber, type InvoiceForm } from '@/lib/invoices'
import { objectHref } from '@/lib/navigation'

export interface InvoiceHeaderFieldsProps {
  form: InvoiceForm
  readOnly: boolean
  profiles: readonly BillingProfile[]
  /** Libelle du document d'execution source (invoiceSourceLabel) ; ligne absente sans source. */
  sourceLabel?: string | null
  /** Facture creee depuis un devis : ligne « Devis d'origine ». */
  quoteId?: string | null
  /** Avoir : ligne « Facture d'origine ». */
  creditNoteFor?: string | null
  onPatch: (changes: Partial<InvoiceForm>) => void
  onSelectClient: (clientId: string, client: ClientOption | undefined) => void
  onSelectProfile: (profileId: string) => void
  onIssueDate: (date: string) => void
  onViewClient: (clientId: string) => void
  /** Ecran : « Voir le client » en lien vers sa fiche. */
  viewClientHref?: (clientId: string) => string
  onNewClient: () => void
  onEditProfile: (profileId: string) => void
  onNewProfile: () => void
  dueError?: string
}

export function InvoiceHeaderFields({
  form,
  readOnly,
  profiles,
  sourceLabel,
  quoteId = null,
  creditNoteFor = null,
  onPatch,
  onSelectClient,
  onSelectProfile,
  onIssueDate,
  onViewClient,
  viewClientHref,
  onNewClient,
  onEditProfile,
  onNewProfile,
  dueError,
}: InvoiceHeaderFieldsProps) {
  const methods = usePaymentMethods()
  const origin = useQuote(quoteId).data
  const originalInvoice = useInvoice(creditNoteFor).data
  const prefetchQuote = usePrefetchQuote()
  const prefetchInvoice = usePrefetchInvoice()
  const methodOptions = [
    { value: NO_VALUE, label: 'Non spécifié' },
    ...(methods.data ?? []).map((m) => ({ value: m.label, label: m.label })),
  ]
  if (form.paymentMethod && !methodOptions.some((o) => o.value === form.paymentMethod)) {
    methodOptions.push({ value: form.paymentMethod, label: form.paymentMethod })
  }
  return (
    <div className="flex flex-col gap-4">
      {(origin || originalInvoice || sourceLabel) && (
        <DescriptionList
          columns={2}
          items={[
            origin && {
              label: 'Devis d’origine',
              value: (
                <AppLink to={objectHref('devis', origin.id)} onIntent={() => prefetchQuote(origin.id)}>
                  {origin.number}
                </AppLink>
              ),
            },
            originalInvoice && {
              label: 'Facture d’origine',
              value: (
                <AppLink to={objectHref('factures', originalInvoice.id)} onIntent={() => prefetchInvoice(originalInvoice.id)}>
                  {invoiceNumber(originalInvoice)}
                </AppLink>
              ),
            },
            sourceLabel ? { label: 'Document d’exécution source', value: sourceLabel } : null,
          ]}
        />
      )}
      <FieldGrid>
        <ClientField
          value={form.clientId}
          readOnly={readOnly}
          onSelect={onSelectClient}
          onView={onViewClient}
          viewHref={viewClientHref}
          onCreate={onNewClient}
        />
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
