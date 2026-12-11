// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Overlay d'un document d'execution (commande, bon de livraison, attachement,
// situation) : creation, modification d'un brouillon, consultation. Meme
// disposition que le devis et la facture : en-tete, chaine documentaire,
// lignes, notes et recapitulatif, pied d'actions.

import { useState } from 'react'
import { Archive, Copy, ReceiptText, ShieldCheck, Trash2 } from 'lucide-react'
import {
  ConfirmDialog,
  ErrorState,
  Notice,
  Overlay,
  ProgressLineEditor,
  Section,
  Skeleton,
  StatusBadge,
  toast,
} from '@/components/blocks'
import {
  DocumentFooter,
  DocumentLinesSection,
  DocumentOptionsFields,
  DocumentSummarySection,
  ReadOnlyScope,
  useDocumentPanels,
} from '@/components/app/documents'
import { useVatRates } from '@/hooks/useBilling'
import { ExecutionFollowUpError, useExecution, useExecutionActions, useSaveExecution } from '@/hooks/useExecutions'
import { httpError } from '@/lib/api'
import {
  canEditProgressLines,
  emptyExecutionForm,
  executionChain,
  executionToForm,
  execTypeLabel,
  isExecutionEditable,
  type ExecutionForm,
} from '@/lib/executions'
import { calcProgressTotals, calcTotals, toAmount } from '@/lib/money'
import { documentErrors, hasDocumentErrors } from '@/lib/validation'
import { DocumentChain } from './DocumentChain'
import { ExecutionHeaderFields } from './ExecutionHeaderFields'

type Pending = 'save' | 'validate' | 'invoice' | 'duplicate' | 'archive' | 'delete' | null

export interface ExecutionOverlayProps {
  /** null : nouveau document. */
  executionId: string | null
  /** Type propose a la creation (onglet actif de la liste). */
  defaultType?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ExecutionOverlay({ executionId, defaultType = 'order', open, onOpenChange }: ExecutionOverlayProps) {
  const detail = useExecution(executionId)
  const save = useSaveExecution()
  const actions = useExecutionActions()
  const vatRates = useVatRates()
  const panels = useDocumentPanels()
  const [form, setForm] = useState<ExecutionForm | null>(() => (executionId ? null : emptyExecutionForm(defaultType)))
  const [pending, setPending] = useState<Pending>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Modification : le formulaire part du document charge (une seule fois).
  if (executionId && detail.data && !form) setForm(executionToForm(detail.data))

  const creating = executionId === null
  const status = detail.data?.status
  const readOnly = !creating && !isExecutionEditable(status)
  const progress = form?.execType === 'progress'
  const linesReadOnly = readOnly || (progress && !canEditProgressLines(creating))
  const patch = (changes: Partial<ExecutionForm>) => setForm((f) => (f ? { ...f, ...changes } : f))
  const close = () => onOpenChange(false)
  // Situation : lignes d'avancement, sans remise de ligne.
  const errors = form && !linesReadOnly && !progress ? documentErrors({ lines: form.lines }) : null
  const blocked = !form?.clientId || hasDocumentErrors(errors)

  async function submit(validate: boolean) {
    if (!form?.clientId) return
    setPending(validate ? 'validate' : 'save')
    try {
      await save.mutateAsync({ id: executionId, form, validate })
      toast.success(validate ? 'Document validé' : 'Document enregistré')
      close()
    } catch (err) {
      if (err instanceof ExecutionFollowUpError) {
        toast.error('Document enregistré, mais la validation a échoué', httpError(err.original, 'Réessayez depuis le document.'))
        close()
      } else {
        toast.error('Le document n’a pas pu être enregistré', httpError(err, 'Vérifiez les champs puis réessayez.'))
      }
    } finally {
      setPending(null)
    }
  }

  /** Action sur le document existant ; `closeAfter` pour celles qui le font disparaitre. */
  async function run(kind: Exclude<Pending, 'save' | 'validate' | null>, closeAfter: boolean) {
    if (!executionId) return
    setPending(kind)
    try {
      if (kind === 'invoice') {
        const res = await actions.invoice.mutateAsync(executionId)
        const numbers = (res?.invoices ?? []).map((i) => i.invoice_number).filter(Boolean)
        toast.success(numbers.length > 0 ? `Facture créée : ${numbers.join(', ')}` : 'Facture créée')
      } else if (kind === 'duplicate') {
        await actions.duplicate.mutateAsync(executionId)
        toast.success('Document dupliqué')
      } else if (kind === 'archive') {
        await actions.archive.mutateAsync([executionId])
        toast.success('Document archivé')
      } else {
        await actions.remove.mutateAsync(executionId)
        toast.success('Brouillon supprimé')
      }
      setConfirmDelete(false)
      if (closeAfter) close()
    } catch (err) {
      toast.error('L’action a échoué', httpError(err, 'Réessayez.'))
    } finally {
      setPending(null)
    }
  }

  const d = detail.data
  const title = creating ? 'Nouveau document d’exécution' : d ? execTypeLabel(d.exec_type) : 'Document d’exécution'
  // Situation : totaux recalcules depuis les lignes (TVA comprise), le backend
  // enregistre une TVA nulle alors que la facture issue l'applique.
  const totals =
    form && progress
      ? calcProgressTotals(form.progressLines)
      : readOnly && d
        ? { subtotalHT: toAmount(d.subtotal_ht), totalVAT: toAmount(d.total_vat), totalTTC: toAmount(d.total_ttc), discountAmount: 0, vatByRate: {} }
        : calcTotals(form?.lines ?? [], 'none', '')

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      title={title}
      description={d?.number}
      status={status ? <StatusBadge kind="execution" status={status} /> : undefined}
      footer={
        form && (
          <DocumentFooter
            closeLabel={readOnly ? 'Fermer' : 'Annuler'}
            onClose={close}
            pending={pending}
            actions={[
              !creating && !readOnly && { key: 'delete', label: 'Supprimer', icon: Trash2, variant: 'danger', onClick: () => setConfirmDelete(true) },
              !creating && { key: 'archive', label: 'Archiver', icon: Archive, onClick: () => void run('archive', true) },
              !creating && { key: 'duplicate', label: 'Dupliquer', icon: Copy, onClick: () => void run('duplicate', true) },
              !readOnly && { key: 'save', label: 'Enregistrer', disabled: blocked, onClick: () => void submit(false) },
              !readOnly && {
                key: 'validate',
                label: 'Valider',
                icon: ShieldCheck,
                variant: 'primary',
                disabled: blocked,
                onClick: () => void submit(true),
              },
              status === 'validated' && {
                key: 'invoice',
                label: 'Facturer',
                icon: ReceiptText,
                variant: 'primary',
                onClick: () => void run('invoice', false),
              },
            ]}
          />
        )
      }
    >
      {!form ? (
        detail.isError ? (
          <ErrorState title="Le document n’a pas pu être chargé" onRetry={() => void detail.refetch()} />
        ) : (
          <Skeleton rows={8} />
        )
      ) : (
        <>
          <ReadOnlyScope active={readOnly}>
          <Section title="En-tête">
            <ExecutionHeaderFields
              form={form}
              detail={d}
              readOnly={readOnly}
              creating={creating}
              onPatch={patch}
              onViewClient={panels.viewClient}
              onNewClient={() => panels.newClient((clientId) => patch({ clientId }))}
            />
          </Section>

          {d && executionChain(d).length > 1 && (
            <Section title="Chaîne documentaire">
              <DocumentChain steps={executionChain(d)} />
            </Section>
          )}

          {progress ? (
            <Section title="Lignes">
              {!readOnly && linesReadOnly && (
                <Notice tone="warning" title="Pourcentages non modifiables ici">
                  L’enregistrement d’une situation existante effacerait les pourcentages précédents du contrat. Modifiez la période
                  ou les notes, puis validez.
                </Notice>
              )}
              <ProgressLineEditor
                lines={form.progressLines}
                onChange={(progressLines) => patch({ progressLines })}
                readOnly={linesReadOnly}
                vatRates={vatRates}
              />
            </Section>
          ) : (
            <DocumentLinesSection
              lines={form.lines}
              onChange={(lines) => patch({ lines })}
              readOnly={readOnly}
              clientId={form.clientId}
              createsArticles={false}
              onEditProduct={panels.editProduct}
              errors={errors?.lines}
            />
          )}

          <DocumentSummarySection totals={totals} title="Notes et récapitulatif">
            <DocumentOptionsFields values={{ notes: form.notes }} readOnly={readOnly} onPatch={patch} notesLabel="Notes" />
          </DocumentSummarySection>
          </ReadOnlyScope>
        </>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Supprimer ce brouillon ?"
        description={d ? `${execTypeLabel(d.exec_type)} ${d.number} sera supprimé définitivement.` : undefined}
        confirmLabel="Supprimer"
        destructive
        pending={pending === 'delete'}
        onConfirm={() => void run('delete', true)}
      />

      {panels.element}
    </Overlay>
  )
}
