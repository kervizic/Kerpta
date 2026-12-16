// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Facture ou avoir : creation et modification d'un brouillon, consultation
// d'une facture emise (envoyer, marquer payee, creer un avoir, pieces
// jointes). Meme disposition que le devis : en-tete, lignes, options et
// recapitulatif, pied d'actions. Ecran /app/factures/<id> ou
// /app/factures/nouveau (garde de modification, retour d'ou l'on vient apres
// une action ; « Nouveau client » ouvre son ecran, saisie mise de cote, N9 ;
// docs/usine/navigation/spec.md).

import { useState } from 'react'
import { Check, FileDown, FileMinus, Lock, Send, ShieldCheck } from 'lucide-react'
import {
  ConfirmDialog,
  ErrorState,
  IconButton,
  Notice,
  Section,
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
import { DocumentSkeleton } from '@/components/app/documents/DocumentSkeleton'
import { ObjectFrame, type ObjectFrameMode } from '@/components/app/documents/ObjectFrame'
import { useBillingProfiles, useDocumentColumns, useOrgVatRegime } from '@/hooks/useBilling'
import {
  InvoiceFollowUpError,
  useInvoice,
  useInvoiceAction,
  useInvoicePdf,
  useInvoiceStart,
  useSaveInvoice,
  type InvoiceAction,
} from '@/hooks/useInvoices'
import { useFetchProduct } from '@/hooks/useProducts'
import { useScreenLoad } from '@/hooks/useScreenData'
import { httpError } from '@/lib/api'
import { actionAllowed, canEditDocument } from '@/lib/connection'
import { resolveLineColumns } from '@/lib/documentLines'
import {
  buildInvoicePayload,
  invoiceActions,
  invoiceSourceLabel,
  invoiceTitle,
  invoiceToForm,
  isInvoiceEditable,
  vatExemptionState,
  type InvoiceForm,
} from '@/lib/invoices'
import { calcTotals } from '@/lib/money'
import { isDirty, objectHref } from '@/lib/navigation'
import { LeaveGuard, useAppNavigation, useDocumentDraft } from '@/lib/navigationContext'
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
  /** Ecran seulement : plus aucune fenetre de facture (lot 1). */
  mode: Extract<ObjectFrameMode, { kind: 'screen' }>
}

export function InvoiceOverlay({ invoiceId, mode }: InvoiceOverlayProps) {
  const detail = useInvoice(invoiceId)
  const load = useScreenLoad(detail, 'Facture introuvable')
  const start = useInvoiceStart(invoiceId)
  const profiles = useBillingProfiles()
  const globalColumns = useDocumentColumns()
  const vatRegime = useOrgVatRegime()
  const { draft, createClient } = useDocumentDraft<InvoiceForm>('invoice', invoiceId)
  const { form, baseline, patch, selectClient, selectProfile, setIssueDate, refreshLine } = useInvoiceForm(
    invoiceId,
    load.confirmed ? detail.data : undefined,
    profiles.data,
    draft,
  )
  const save = useSaveInvoice()
  const action = useInvoiceAction()
  const downloadPdf = useInvoicePdf()
  const fetchProduct = useFetchProduct()
  const panels = useDocumentPanels('screen')
  const nav = useAppNavigation()
  const [pending, setPending] = useState<Pending>(null)
  const [confirmCredit, setConfirmCredit] = useState(false)

  const status = detail.data?.status
  // Formulaire construit seulement sur la version du serveur de l'onglet (B1.7) ; avant, lecture de la donnee disponible.
  const view = form ?? (detail.data ? invoiceToForm(detail.data) : null)
  const statusLocked = Boolean(invoiceId) && !isInvoiceEditable(status)
  const readOnly = !canEditDocument({ isNew: !invoiceId, editableStatus: !statusLocked, confirmed: form !== null, offline: false })
  const inputLocked = readOnly || load.offline
  const dirty = isDirty(baseline, form, readOnly, buildInvoicePayload)
  const can = invoiceActions(status ?? 'draft')
  /** Apres une action : ecran d'origine, sans garde. */
  const close = () => void nav.back({ force: true })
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
      const created = await action.mutateAsync({ id: invoiceId, action: kind })
      toast.success(ACTION_TEXT[kind].success)
      setConfirmCredit(false)
      // Avoir : l'avoir cree s'ouvre, Retour ramene a la facture.
      if (kind === 'credit-note' && created?.id) nav.go(objectHref('factures', created.id), { force: true })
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
      await (statusLocked ? downloadPdf(invoiceId, 'facture.pdf') : downloadPdf(invoiceId, 'proforma.pdf', true))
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

  const title = !invoiceId ? 'Nouvelle facture' : detail.data ? invoiceTitle(detail.data) : start.title
  const badgeStatus = status ?? start.status
  const totals = calcTotals(view?.lines ?? [], view?.discountType ?? 'none', view?.discountValue ?? '')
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
    lines: view?.lines ?? [],
    reason: view?.vatExemptionReason ?? '',
    text: view?.vatExemptionText ?? '',
    franchise: vatRegime.data?.vat_regime === 'none',
    readOnly: inputLocked,
  })
  const locked = !form?.clientId || hasDocumentErrors(errors) || Boolean(exemption.referenceError)

  return (
    <ObjectFrame
      mode={mode}
      title={title}
      status={badgeStatus ? <StatusBadge kind="invoice" status={badgeStatus} /> : undefined}
      actions={
        view &&
        invoiceId && (
          <IconButton
            label={statusLocked ? 'Télécharger le PDF' : 'Télécharger le PDF proforma'}
            icon={FileDown}
            loading={pending === 'pdf'}
            disabled={pending !== null || !actionAllowed('pdf', load.offline)}
            onClick={() => void pdf()}
          />
        )
      }
      footer={
        // Barre d'actions presente des l'ouverture, vide tant que la facture n'est pas chargee.
        <DocumentFooter
          pending={pending}
          actions={
            // Facture modifiable pas encore relue aupres du serveur : actions a venir (B1.7).
            !view || (!form && !statusLocked)
              ? []
              : readOnly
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
      }
    >
      {!view ? (
        load.error ? (
          <ErrorState title={load.error} description={load.state === 'offline-empty' ? null : undefined} onRetry={() => void detail.refetch()} />
        ) : (
          <DocumentSkeleton start={start} />
        )
      ) : (
        <>
          {statusLocked && (
            <Notice tone="neutral" icon={Lock} title="Facture non modifiable">
              Une facture validée ne peut plus être modifiée (obligation légale française).
            </Notice>
          )}

          <ReadOnlyScope active={inputLocked}>
          <Section title="En-tête">
            <InvoiceHeaderFields
              form={view}
              readOnly={inputLocked}
              profiles={profiles.data ?? []}
              sourceLabel={detail.data ? invoiceSourceLabel(detail.data) : null}
              quoteId={detail.data?.quote_id}
              creditNoteFor={detail.data?.credit_note_for ?? null}
              onPatch={patch}
              onSelectClient={selectClient}
              onSelectProfile={selectProfile}
              onIssueDate={setIssueDate}
              onViewClient={panels.viewClient}
              viewClientHref={panels.clientHref}
              onNewClient={() => form && createClient(form, baseline ?? form, dirty)}
              onEditProfile={editProfile}
              onNewProfile={() => panels.editProfile(null)}
              dueError={errors?.date ?? undefined}
            />
          </Section>

          <DocumentLinesSection
            lines={view.lines}
            onChange={(lines) => patch({ lines })}
            readOnly={inputLocked}
            clientId={view.clientId}
            columns={resolveLineColumns(globalColumns.data, undefined)}
            onEditProduct={panels.editProduct}
            onRefreshProduct={(key) => void onRefreshLine(key)}
            errors={errors?.lines}
            zeroVatNotice={false}
          >
            <VatExemptionFields form={view} state={exemption} onPatch={patch} />
          </DocumentLinesSection>

          <DocumentSummarySection
            totals={totals}
            discount={{ type: view.discountType, value: view.discountValue }}
            showVatBreakdown
          >
            <DocumentOptionsFields
              values={{ discountType: view.discountType, discountValue: view.discountValue, notes: view.notes, footer: view.footer }}
              readOnly={inputLocked}
              onPatch={patch}
              discountError={errors?.discount ?? undefined}
            />
          </DocumentSummarySection>

          </ReadOnlyScope>
          {statusLocked && invoiceId && <AttachmentsSection parentType="invoice" parentId={invoiceId} />}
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
      <LeaveGuard dirty={dirty} onAsk={panels.close} />
    </ObjectFrame>
  )
}
