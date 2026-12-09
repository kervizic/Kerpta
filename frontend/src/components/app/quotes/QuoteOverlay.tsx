// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Overlay devis : creation, modification ou consultation selon le statut.
// En-tete, lignes (LineEditor), options, recapitulatif (Totals), pieces
// jointes, puis actions : enregistrer, envoyer, PDF, accepter, facturer,
// dupliquer.

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FileDown } from 'lucide-react'
import {
  ErrorState,
  IconButton,
  LegacyLayer,
  LineEditor,
  Overlay,
  Section,
  Skeleton,
  StatusBadge,
  ToneBadge,
  Totals,
  toast,
} from '@/components/blocks'
import ClientPanel from '@/components/app/ClientPanel'
import { AttachmentsSection } from '@/components/app/AttachmentsSection'
import { CreateClientForm } from '@/pages/app/ClientsPage'
import { ProductDetailModal } from '@/pages/app/CatalogPage'
import { useBillingProfiles, useDocumentColumns, useQuoteDocumentTypes, useUnits, useVatRates } from '@/hooks/useBilling'
import { useClientOptions } from '@/hooks/useClients'
import { useFetchProduct, useProductSearch } from '@/hooks/useProducts'
import {
  QuoteFollowUpError,
  useDuplicateQuote,
  useQuote,
  useQuotePdf,
  useSaveQuote,
  type QuoteFollowUp,
} from '@/hooks/useQuotes'
import { httpError } from '@/lib/api'
import { useApi } from '@/lib/apiContext'
import { countNewArticles, resolveLineColumns } from '@/lib/documentLines'
import { calcTotals } from '@/lib/money'
import { isQuoteEditable } from '@/lib/quotes'
import { QuoteDecisionDialog, type QuoteDecision } from './QuoteDecisionDialog'
import { QuoteFooter, type QuoteAction } from './QuoteFooter'
import { QuoteHeaderFields } from './QuoteHeaderFields'
import { QuoteOptionsFields } from './QuoteOptionsFields'
import { useQuoteForm } from './useQuoteForm'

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

type Legacy = { kind: 'client'; id: string } | { kind: 'new-client' } | { kind: 'product'; id: string } | null

export interface QuoteOverlayProps {
  /** null : nouveau devis. */
  quoteId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function QuoteOverlay({ quoteId, open, onOpenChange }: QuoteOverlayProps) {
  const qc = useQueryClient()
  const detail = useQuote(quoteId)
  const profiles = useBillingProfiles()
  const { types } = useQuoteDocumentTypes()
  const clients = useClientOptions()
  const globalColumns = useDocumentColumns()
  const vatRates = useVatRates()
  const units = useUnits()
  const { form, patch, selectClient, selectProfile, refreshLine } = useQuoteForm(quoteId, detail.data, profiles.data)
  const products = useProductSearch(form?.clientId || null)
  const fetchProduct = useFetchProduct()
  const save = useSaveQuote()
  const duplicate = useDuplicateQuote()
  const downloadPdf = useQuotePdf()
  const [pending, setPending] = useState<QuoteAction>(null)
  const [decision, setDecision] = useState<QuoteDecision | null>(null)
  const [legacy, setLegacyState] = useState<Legacy>(null)
  const api = useApi()
  // Les anciens panneaux appellent l'API en direct : jamais dans l'apercu /kit.
  const setLegacy = (next: Legacy) =>
    next && api.preview ? toast.info('Indisponible dans l’aperçu', 'Ce panneau sera réécrit à l’étape 4.') : setLegacyState(next)

  const status = detail.data?.status
  const readOnly = Boolean(quoteId) && !isQuoteEditable(status)
  const close = () => onOpenChange(false)

  async function submit(action: 'save' | 'pdf' | 'send' | QuoteDecision, followUp: QuoteFollowUp) {
    if (!form?.clientId) return
    setPending(action)
    try {
      await save.mutateAsync({ quoteId, form, followUp })
      toast.success(SUCCESS[action])
      setDecision(null)
      close()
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

  const title = !quoteId ? 'Nouveau devis' : readOnly ? 'Consulter le devis' : 'Modifier le devis'
  const newArticles = form ? countNewArticles(form.lines) : 0

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      title={title}
      description={detail.data?.number}
      status={status ? <StatusBadge kind="quote" status={status} /> : undefined}
      actions={
        form && (
          <IconButton
            label={readOnly ? 'Télécharger le PDF' : 'Enregistrer et télécharger le PDF'}
            icon={FileDown}
            loading={pending === 'pdf'}
            disabled={pending !== null || (!readOnly && !form.clientId)}
            onClick={() => {
              if (readOnly && quoteId) void downloadPdf(quoteId, 'devis.pdf')
              else void submit('pdf', { kind: 'pdf' })
            }}
          />
        )
      }
      footer={
        form && (
          <QuoteFooter
            readOnly={readOnly}
            pending={pending}
            canSave={Boolean(form.clientId)}
            onCancel={close}
            onSave={(action) => void submit(action, action === 'save' ? { kind: 'none' } : { kind: 'send' })}
            onDecision={setDecision}
            onDuplicate={() => void onDuplicate()}
          />
        )
      }
    >
      {!form ? (
        detail.isError ? (
          <ErrorState title="Le devis n’a pas pu être chargé" onRetry={() => void detail.refetch()} />
        ) : (
          <Skeleton rows={8} />
        )
      ) : (
        <>
          <Section title="En-tête">
            <QuoteHeaderFields
              form={form}
              readOnly={readOnly}
              clients={clients.data ?? []}
              types={types}
              profiles={profiles.data ?? []}
              onPatch={patch}
              onSelectClient={selectClient}
              onSelectProfile={selectProfile}
              onViewClient={() => setLegacy({ kind: 'client', id: form.clientId })}
              onNewClient={() => setLegacy({ kind: 'new-client' })}
            />
          </Section>

          <Section
            title="Lignes"
            actions={
              newArticles > 0 && (
                <ToneBadge tone="brand">
                  {newArticles > 1 ? `${newArticles} nouveaux articles seront créés` : '1 nouvel article sera créé'}
                </ToneBadge>
              )
            }
          >
            <LineEditor
              lines={form.lines}
              onChange={(lines) => patch({ lines })}
              vatFormula="quote"
              columns={resolveLineColumns(globalColumns.data, types.find((t) => t.key === form.documentType)?.columns)}
              vatRates={vatRates}
              units={units}
              products={products.products}
              onProductQuery={products.onQuery}
              readOnly={readOnly}
              onEditProduct={(id) => setLegacy({ kind: 'product', id })}
              onRefreshProduct={(key) => void onRefreshLine(key)}
            />
          </Section>

          <Section title="Options et récapitulatif">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <QuoteOptionsFields form={form} readOnly={readOnly} onPatch={patch} />
              <Totals
                totals={calcTotals(form.lines, form.discountType, form.discountValue, 'quote')}
                discount={{ type: form.discountType, value: form.discountValue }}
              />
            </div>
          </Section>

          {readOnly && quoteId && <AttachmentsSection parentType="quote" parentId={quoteId} />}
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

      {legacy?.kind === 'client' && (
        <LegacyLayer title="Fiche client" onClose={() => setLegacy(null)}>
          <ClientPanel clientId={legacy.id} compact onClose={() => setLegacy(null)} />
        </LegacyLayer>
      )}
      {legacy?.kind === 'new-client' && (
        <LegacyLayer title="Nouveau client" onClose={() => setLegacy(null)}>
          <CreateClientForm
            onClose={() => setLegacy(null)}
            onCreated={(id) => {
              setLegacy(null)
              void qc.invalidateQueries({ queryKey: ['clients'] })
              patch({ clientId: id })
            }}
          />
        </LegacyLayer>
      )}
      {legacy?.kind === 'product' && (
        <LegacyLayer title="Fiche article" onClose={() => setLegacy(null)}>
          <ProductDetailModal productId={legacy.id} onClose={() => setLegacy(null)} />
        </LegacyLayer>
      )}
    </Overlay>
  )
}
