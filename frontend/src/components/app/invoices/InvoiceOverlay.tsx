// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Overlay facture : creation et modification d'un brouillon, consultation
// d'une facture emise (envoyer, marquer payee, creer un avoir, pieces
// jointes). Meme disposition que le devis : en-tete, lignes, options et
// recapitulatif, pied d'actions.

import { useState } from 'react'
import { Check, FileDown, FileMinus, Lock, Send, ShieldCheck } from 'lucide-react'
import {
  ConfirmDialog,
  ErrorState,
  IconButton,
  Notice,
  Overlay,
  Section,
  Skeleton,
  StatusBadge,
  toast,
} from '@/components/blocks'
import { AttachmentsSection } from '@/components/app/AttachmentsSection'
import {
  DocumentFooter,
  DocumentLinesSection,
  DocumentOptionsFields,
  DocumentSummarySection,
  ReadOnlyScope,
  useDocumentPanels,
} from '@/components/app/documents'
import { useBillingProfiles, useDocumentColumns, useOrgVatRegime } from '@/hooks/useBilling'
import { InvoiceFollowUpError, useInvoice, useInvoiceAction, useInvoicePdf, useSaveInvoice, type InvoiceAction } from '@/hooks/useInvoices'
import { useFetchProduct } from '@/hooks/useProducts'
import { httpError } from '@/lib/api'
import { resolveLineColumns } from '@/lib/documentLines'
import { invoiceActions, invoiceSourceLabel, isInvoiceEditable, vatExemptionState } from '@/lib/invoices'
import { calcTotals } from '@/lib/money'
import { documentErrors, hasDocumentErrors } from '@/lib/validation'
import { InvoiceHeaderFields } from './InvoiceHeaderFields'
import { useInvoiceForm } from './useInvoiceForm'
import { VatExemptionFields } from './VatExemptionFields'

type Pending = 'save' | 'validate' | 'pdf' | InvoiceAction | null

const ACTION_TEXT: Record<InvoiceAction, { success: string; failure: string }> = {
  send: { success: 'Facture envoyée', failure: 'L’envoi a échoué' },
  'mark-paid': { success: 'Facture marquée payée', failure: 'Le marquage du paiement a échoué' },
  'credit-note': { success: 'Avoir créé', failure: 'La création de l’avoir a échoué' },
}

export interface InvoiceOverlayProps {
  /** null : nouvelle facture. */
  invoiceId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function InvoiceOverlay({ invoiceId, open, onOpenChange }: InvoiceOverlayProps) {
  const detail = useInvoice(invoiceId)
  const profiles = useBillingProfiles()
  const globalColumns = useDocumentColumns()
  const vatRegime = useOrgVatRegime()
  const { form, patch, selectClient, selectProfile, setIssueDate, refreshLine } = useInvoiceForm(invoiceId, detail.data, profiles.data)
  const save = useSaveInvoice()
  const action = useInvoiceAction()
  const downloadPdf = useInvoicePdf()
  const fetchProduct = useFetchProduct()
  const panels = useDocumentPanels()
  const [pending, setPending] = useState<Pending>(null)
  const [confirmCredit, setConfirmCredit] = useState(false)

  const status = detail.data?.status
  const readOnly = Boolean(invoiceId) && !isInvoiceEditable(status)
  const can = invoiceActions(status ?? 'draft')
  const close = () => onOpenChange(false)
  const editProfile = (id: string) => {
    const p = profiles.data?.find((x) => x.id === id)
    if (p) panels.editProfile(p)
  }

  async function submit(validate: boolean) {
    if (!form?.clientId) return
    setPending(validate ? 'validate' : 'save')
    try {
      await save.mutateAsync({ invoiceId, form, validate })
      toast.success(validate ? 'Facture validée' : 'Facture enregistrée')
      close()
    } catch (err) {
      if (err instanceof InvoiceFollowUpError) {
        toast.error('Facture enregistrée, mais la validation a échoué', httpError(err.original, 'Réessayez depuis la facture.'))
        close()
      } else {
        toast.error('La facture n’a pas pu être enregistrée', httpError(err, 'Vérifiez les champs puis réessayez.'))
      }
    } finally {
      setPending(null)
    }
  }

  async function run(kind: InvoiceAction) {
    if (!invoiceId) return
    setPending(kind)
    try {
      await action.mutateAsync({ id: invoiceId, action: kind })
      toast.success(ACTION_TEXT[kind].success)
      setConfirmCredit(false)
    } catch (err) {
      toast.error(ACTION_TEXT[kind].failure, httpError(err, 'Réessayez.'))
    } finally {
      setPending(null)
    }
  }

  async function pdf() {
    if (!invoiceId) return
    setPending('pdf')
    try {
      await (readOnly ? downloadPdf(invoiceId, 'facture.pdf') : downloadPdf(invoiceId, 'proforma.pdf', true))
    } catch {
      toast.error('Le téléchargement du PDF a échoué.')
    } finally {
      setPending(null)
    }
  }

  async function onRefreshLine(lineKey: string) {
    const productId = form?.lines.find((l) => l.key === lineKey)?.product_id
    if (!productId) return
    try {
      refreshLine(lineKey, await fetchProduct(productId))
    } catch {
      toast.warning('Article introuvable', 'Il a peut-être été supprimé du catalogue.')
    }
  }

  const title = !invoiceId ? 'Nouvelle facture' : readOnly ? 'Consulter la facture' : 'Modifier la facture'
  const totals = calcTotals(form?.lines ?? [], form?.discountType ?? 'none', form?.discountValue ?? '')
  const errors =
    form && !readOnly
      ? documentErrors({
          lines: form.lines,
          discountType: form.discountType,
          discountValue: form.discountValue,
          linesHT: totals.subtotalHT + totals.discountAmount,
          issueDate: form.issueDate,
          dueDate: form.dueDate,
        })
      : null
  const exemption = vatExemptionState({
    lines: form?.lines ?? [],
    reason: form?.vatExemptionReason ?? '',
    text: form?.vatExemptionText ?? '',
    franchise: vatRegime.data?.vat_regime === 'none',
    readOnly,
  })
  const locked = !form?.clientId || hasDocumentErrors(errors) || Boolean(exemption.referenceError)

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      title={title}
      description={detail.data?.number || detail.data?.proforma_number || undefined}
      status={status ? <StatusBadge kind="invoice" status={status} /> : undefined}
      actions={
        form &&
        invoiceId && (
          <IconButton
            label={readOnly ? 'Télécharger le PDF' : 'Télécharger le PDF proforma'}
            icon={FileDown}
            loading={pending === 'pdf'}
            disabled={pending !== null}
            onClick={() => void pdf()}
          />
        )
      }
      footer={
        form && (
          <DocumentFooter
            closeLabel={readOnly ? 'Fermer' : 'Annuler'}
            onClose={close}
            pending={pending}
            actions={
              readOnly
                ? [
                    can.creditNote && { key: 'credit-note', label: 'Créer un avoir', icon: FileMinus, onClick: () => setConfirmCredit(true) },
                    can.markPaid && { key: 'mark-paid', label: 'Marquer payée', icon: Check, variant: 'primary', onClick: () => void run('mark-paid') },
                    can.send && { key: 'send', label: 'Envoyer', icon: Send, variant: 'primary', onClick: () => void run('send') },
                  ]
                : [
                    { key: 'save', label: 'Enregistrer', disabled: locked, onClick: () => void submit(false) },
                    { key: 'validate', label: 'Valider', icon: ShieldCheck, variant: 'primary', disabled: locked || Boolean(exemption.error), onClick: () => void submit(true) },
                  ]
            }
          />
        )
      }
    >
      {!form ? (
        detail.isError ? (
          <ErrorState title="La facture n’a pas pu être chargée" onRetry={() => void detail.refetch()} />
        ) : (
          <Skeleton rows={8} />
        )
      ) : (
        <>
          {readOnly && (
            <Notice tone="neutral" icon={Lock} title="Facture non modifiable">
              Une facture validée ne peut plus être modifiée (obligation légale française).
            </Notice>
          )}

          <ReadOnlyScope active={readOnly}>
          <Section title="En-tête">
            <InvoiceHeaderFields
              form={form}
              readOnly={readOnly}
              profiles={profiles.data ?? []}
              sourceLabel={detail.data ? invoiceSourceLabel(detail.data) : null}
              onPatch={patch}
              onSelectClient={selectClient}
              onSelectProfile={selectProfile}
              onIssueDate={setIssueDate}
              onViewClient={panels.viewClient}
              onNewClient={() => panels.newClient((clientId) => patch({ clientId }))}
              onEditProfile={editProfile}
              onNewProfile={() => panels.editProfile(null)}
              dueError={errors?.date ?? undefined}
            />
          </Section>

          <DocumentLinesSection
            lines={form.lines}
            onChange={(lines) => patch({ lines })}
            readOnly={readOnly}
            clientId={form.clientId}
            columns={resolveLineColumns(globalColumns.data, undefined)}
            onEditProduct={panels.editProduct}
            onRefreshProduct={(key) => void onRefreshLine(key)}
            errors={errors?.lines}
            zeroVatNotice={false}
          >
            <VatExemptionFields form={form} state={exemption} onPatch={patch} />
          </DocumentLinesSection>

          <DocumentSummarySection
            totals={totals}
            discount={{ type: form.discountType, value: form.discountValue }}
            showVatBreakdown
          >
            <DocumentOptionsFields
              values={{ discountType: form.discountType, discountValue: form.discountValue, notes: form.notes, footer: form.footer }}
              readOnly={readOnly}
              onPatch={patch}
              discountError={errors?.discount ?? undefined}
            />
          </DocumentSummarySection>

          </ReadOnlyScope>
          {readOnly && invoiceId && <AttachmentsSection parentType="invoice" parentId={invoiceId} />}
        </>
      )}

      <ConfirmDialog
        open={confirmCredit}
        onOpenChange={setConfirmCredit}
        title="Créer un avoir"
        description="Un avoir reprenant cette facture sera créé en brouillon."
        confirmLabel="Créer l’avoir"
        pending={pending === 'credit-note'}
        onConfirm={() => void run('credit-note')}
      />

      {panels.element}
    </Overlay>
  )
}
