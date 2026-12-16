// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Devis : creation, modification ou consultation selon le statut. En-tete,
// lignes (LineEditor), options, recapitulatif (Totals), pieces jointes, puis
// actions : enregistrer, envoyer, PDF, accepter, facturer, dupliquer.
// Ecran /app/devis/<id> ou /app/devis/nouveau (garde de modification, retour
// d'ou l'on vient apres une action ; « Nouveau client » ouvre son ecran, saisie
// mise de cote, N9), ou fenetre depuis un ecran du lot 2 (docs/usine/navigation/spec.md).

import { useState } from 'react'
import { Check, Copy, FileDown, Receipt, Send } from 'lucide-react'
import { ErrorState, IconButton, Section, StatusBadge, toast } from '@/components/blocks'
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
import { useBillingProfiles, useDocumentColumns, useQuoteDocumentTypes } from '@/hooks/useBilling'
import { useFetchProduct } from '@/hooks/useProducts'
import { useScreenLoad } from '@/hooks/useScreenData'
import {
  QuoteFollowUpError,
  useDuplicateQuote,
  useQuote,
  useQuotePdf,
  useQuoteStart,
  useSaveQuote,
  type QuoteFollowUp,
} from '@/hooks/useQuotes'
import { httpError } from '@/lib/api'
import { actionAllowed, canEditDocument } from '@/lib/connection'
import { resolveLineColumns } from '@/lib/documentLines'
import { calcTotals } from '@/lib/money'
import { isDirty, objectHref } from '@/lib/navigation'
import { LeaveGuard, useAppNavigation, useDocumentDraft } from '@/lib/navigationContext'
import { buildQuotePayload, isQuoteEditable, quoteTitle, quoteToForm, type QuoteForm } from '@/lib/quotes'
import { documentErrors, hasDocumentErrors } from '@/lib/validation'
import { QuoteDecisionDialog, type QuoteDecision } from './QuoteDecisionDialog'
import { QuoteHeaderFields } from './QuoteHeaderFields'
import { useQuoteForm } from './useQuoteForm'

/** Action en cours (bouton en chargement). */
type QuoteAction = 'save' | 'pdf' | 'send' | 'accept' | 'invoice' | 'duplicate' | null

const SUCCESS: Record<'save' | 'pdf' | 'send' | QuoteDecision, string> = {
  save: 'Devis enregistré',
  pdf: 'Devis enregistré, téléchargement du PDF',
  send: 'Devis envoyé',
  accept: 'Devis accepté, commande créée',
  invoice: 'Devis facturé',
}

const FOLLOW_UP_FAILURE: Record<'pdf' | 'send' | QuoteDecision, string> = {
  pdf: 'le téléchargement du PDF a échoué',
  send: 'l’envoi a échoué',
  accept: 'l’acceptation a échoué',
  invoice: 'la facturation a échoué',
}

export interface QuoteOverlayProps {
  /** null : nouveau devis. */
  quoteId: string | null
  /** Ecran (Retour) ou fenetre depuis un ecran du lot 2 (Fermer, Annuler). */
  mode: ObjectFrameMode
}

export function QuoteOverlay({ quoteId, mode }: QuoteOverlayProps) {
  const detail = useQuote(quoteId)
  const load = useScreenLoad(detail, 'Devis introuvable')
  const start = useQuoteStart(quoteId)
  const profiles = useBillingProfiles()
  const { types } = useQuoteDocumentTypes()
  const globalColumns = useDocumentColumns()
  const { draft, createClient } = useDocumentDraft<QuoteForm>('quote', quoteId)
  const { form, baseline, patch, selectClient, selectProfile, refreshLine } = useQuoteForm(quoteId, load.confirmed ? detail.data : undefined, profiles.data, draft)
  const fetchProduct = useFetchProduct()
  const save = useSaveQuote()
  const duplicate = useDuplicateQuote()
  const downloadPdf = useQuotePdf()
  const [pending, setPending] = useState<QuoteAction>(null)
  const [decision, setDecision] = useState<QuoteDecision | null>(null)
  const panels = useDocumentPanels(mode.kind)
  const nav = useAppNavigation()

  const status = detail.data?.status
  // Formulaire construit seulement sur la version du serveur de l'onglet (B1.7) ; avant, lecture de la donnee disponible.
  const view = form ?? (detail.data ? quoteToForm(detail.data) : null)
  const readOnly = !canEditDocument({ isNew: !quoteId, editableStatus: isQuoteEditable(status), confirmed: form !== null, offline: false })
  const locked = readOnly || load.offline
  const dirty = isDirty(baseline, form, readOnly, buildQuotePayload)
  /** Apres une action : ecran d'origine (sans garde), ou fenetre fermee. */
  const close = () => (mode.kind === 'screen' ? void nav.back({ force: true }) : mode.onOpenChange(false))

  async function submit(action: 'save' | 'pdf' | 'send' | QuoteDecision, followUp: QuoteFollowUp) {
    if (!form?.clientId) return
    setPending(action)
    try {
      const saved = await save.mutateAsync({ quoteId, form, followUp })
      toast.success(SUCCESS[action])
      setDecision(null)
      // Facturer : la facture creee s'ouvre, Retour ramene au devis.
      if (saved.invoiceId) nav.go(objectHref('factures', saved.invoiceId), { force: true })
      else close()
    } catch (err) {
      if (err instanceof QuoteFollowUpError && action !== 'save') {
        // Le devis est bien enregistre : on ferme pour ne pas le recreer.
        toast.error(`Devis enregistré, mais ${FOLLOW_UP_FAILURE[action]}`, httpError(err.original, 'Réessayez depuis la liste.'))
        setDecision(null)
        close()
      } else {
        toast.error('Le devis n’a pas pu être enregistré', httpError(err, 'Vérifiez les champs puis réessayez.'))
      }
    } finally {
      setPending(null)
    }
  }

  async function onDuplicate() {
    if (!quoteId) return
    setPending('duplicate')
    try {
      await duplicate.mutateAsync(quoteId)
      toast.success('Devis dupliqué')
      close()
    } catch (err) {
      toast.error('La duplication a échoué', httpError(err, 'Réessayez.'))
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

  const title = !quoteId ? 'Nouveau devis' : detail.data ? quoteTitle(detail.data) : start.title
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
          expiryDate: form.expiryDate,
        })
      : null
  const blocked = !form?.clientId || hasDocumentErrors(errors)

  return (
    <ObjectFrame
      mode={mode}
      title={title}
      status={badgeStatus ? <StatusBadge kind="quote" status={badgeStatus} /> : undefined}
      actions={
        view && (
          <IconButton
            label={readOnly ? 'Télécharger le PDF' : 'Enregistrer et télécharger le PDF'}
            icon={FileDown}
            loading={pending === 'pdf'}
            disabled={pending !== null || (!readOnly && blocked) || !actionAllowed('pdf', load.offline)}
            onClick={() => {
              if (readOnly && quoteId) void downloadPdf(quoteId, 'devis.pdf')
              else void submit('pdf', { kind: 'pdf' })
            }}
          />
        )
      }
      footer={
        // Barre d'actions presente des l'ouverture, vide tant que le devis n'est pas charge.
        <DocumentFooter
          closeLabel={mode.kind === 'window' ? (readOnly ? 'Fermer' : 'Annuler') : undefined}
          onClose={mode.kind === 'window' ? close : undefined}
          pending={pending}
          actions={
            // Devis modifiable pas encore relu aupres du serveur : actions a venir (B1.7).
            !view || (!form && isQuoteEditable(status))
              ? []
              : readOnly
              ? [{ key: 'duplicate', label: 'Dupliquer', icon: Copy, variant: 'primary', onClick: () => void onDuplicate() }]
              : [
                  { key: 'accept', label: 'Accepter', icon: Check, disabled: blocked, onClick: () => setDecision('accept') },
                  { key: 'invoice', label: 'Facturer', icon: Receipt, disabled: blocked, onClick: () => setDecision('invoice') },
                  { key: 'send', label: 'Envoyer', icon: Send, disabled: blocked, onClick: () => void submit('send', { kind: 'send' }) },
                  { key: 'save', label: 'Enregistrer', variant: 'primary', disabled: blocked, onClick: () => void submit('save', { kind: 'none' }) },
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
          <ReadOnlyScope active={locked}>
          <Section title="En-tête">
            <QuoteHeaderFields
              form={view}
              readOnly={locked}
              types={types}
              savedType={detail.data?.document_type ?? null}
              profiles={profiles.data ?? []}
              onPatch={patch}
              onSelectClient={selectClient}
              onSelectProfile={selectProfile}
              onViewClient={panels.viewClient}
              viewClientHref={panels.clientHref}
              onNewClient={() => {
                if (!form) return
                if (mode.kind === 'screen') createClient(form, baseline ?? form, dirty)
                else panels.newClient((clientId) => patch({ clientId }))
              }}
              expiryError={errors?.date ?? undefined}
            />
          </Section>

          <DocumentLinesSection
            lines={view.lines}
            onChange={(lines) => patch({ lines })}
            readOnly={locked}
            clientId={view.clientId}
            columns={resolveLineColumns(globalColumns.data, types.find((t) => t.key === view.documentType)?.columns)}
            onEditProduct={panels.editProduct}
            onRefreshProduct={(key) => void onRefreshLine(key)}
            errors={errors?.lines}
          />

          <DocumentSummarySection
            totals={totals}
            discount={{ type: view.discountType, value: view.discountValue }}
          >
            <DocumentOptionsFields
              values={{ discountType: view.discountType, discountValue: view.discountValue, notes: view.notes, footer: view.footer }}
              readOnly={locked}
              onPatch={patch}
              discountError={errors?.discount ?? undefined}
            />
          </DocumentSummarySection>

          </ReadOnlyScope>
          {quoteId && !isQuoteEditable(status) && <AttachmentsSection parentType="quote" parentId={quoteId} />}
        </>
      )}

      <QuoteDecisionDialog
        decision={decision}
        pending={pending === 'accept' || pending === 'invoice'}
        onCancel={() => setDecision(null)}
        onConfirm={(d, clientReference) =>
          void submit(d, d === 'accept' ? { kind: 'accept', clientReference } : { kind: 'invoice', clientReference })
        }
      />

      {panels.element}
      {mode.kind === 'screen' && <LeaveGuard dirty={dirty} onAsk={panels.close} />}
    </ObjectFrame>
  )
}
