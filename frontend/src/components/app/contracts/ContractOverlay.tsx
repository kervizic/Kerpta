// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Overlay contrat (consultation) : informations, budget, devis lies et
// section Suivi (documents d'execution du contrat, spec 18). Un devis ou un
// document de suivi s'ouvre par-dessus, dans son propre overlay.
// Meme disposition que les documents : en-tete, sections, pied.

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import {
  Button,
  ConfirmDialog,
  DataList,
  DescriptionList,
  ErrorState,
  Field,
  Meter,
  Money,
  Overlay,
  Section,
  Skeleton,
  StatusBadge,
  TextInput,
  toast,
  DateText,
} from '@/components/blocks'
import { DocumentFooter } from '@/components/app/documents'
import { ExecutionOverlay } from '@/components/app/executions/ExecutionOverlay'
import { executionColumns } from '@/components/app/executions/executionColumns'
import { QuoteOverlay } from '@/components/app/quotes/QuoteOverlay'
import { useQuoteDocumentTypes } from '@/hooks/useBilling'
import { useContract, useContractQuotes } from '@/hooks/useContracts'
import { useContractExecutions, useCreateFromContract } from '@/hooks/useExecutions'
import { httpError } from '@/lib/api'
import { canCreateSituation, contractProgress, contractTypeLabel, renewalLabel } from '@/lib/contracts'
import { EXECUTION_PAGE_SIZE, type Execution } from '@/lib/executions'
import { toAmount } from '@/lib/money'
import { contractQuoteColumns } from './contractColumns'

type Stacked = { kind: 'quote' | 'execution'; id: string; seq: number } | null

export interface ContractOverlayProps {
  contractId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ContractOverlay({ contractId, open, onOpenChange }: ContractOverlayProps) {
  const contract = useContract(contractId)
  const quotes = useContractQuotes(contractId)
  const [execPage, setExecPage] = useState(1)
  const executions = useContractExecutions(contractId, execPage)
  const createSituation = useCreateFromContract()
  const { types } = useQuoteDocumentTypes()
  const quoteColumns = useMemo(() => contractQuoteColumns(Object.fromEntries(types.map((t) => [t.key, t.title]))), [types])
  const execColumns = useMemo(() => executionColumns(false), [])
  const [stacked, setStacked] = useState<Stacked>(null)
  const [stackedOpen, setStackedOpen] = useState(false)
  const [askPeriod, setAskPeriod] = useState(false)
  const [period, setPeriod] = useState('')

  const c = contract.data
  const openStacked = (kind: 'quote' | 'execution', id: string) => {
    setStacked((prev) => ({ kind, id, seq: (prev?.seq ?? 0) + 1 }))
    setStackedOpen(true)
  }

  async function onCreateSituation() {
    try {
      const created = await createSituation.mutateAsync({ contractId, periodLabel: period.trim() })
      toast.success(`Situation ${created.number} créée`)
      setAskPeriod(false)
      setPeriod('')
      openStacked('execution', created.id)
    } catch (err) {
      toast.error('La situation n’a pas pu être créée', httpError(err, 'Réessayez.'))
    }
  }

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      title={c ? (c.title ? `${c.reference} - ${c.title}` : c.reference) : 'Contrat'}
      description={c ? `${contractTypeLabel(c.contract_type)} · ${c.client_name || 'Sans client'}` : undefined}
      status={c ? <StatusBadge kind="contract" status={c.status} /> : undefined}
      footer={<DocumentFooter closeLabel="Fermer" onClose={() => onOpenChange(false)} actions={[]} pending={null} />}
    >
      {!c ? (
        contract.isError ? (
          <ErrorState title="Contrat introuvable" onRetry={() => void contract.refetch()} />
        ) : (
          <Skeleton rows={8} />
        )
      ) : (
        <>
          <Section title="Informations">
            <DescriptionList
              columns={3}
              items={[
                { label: 'Début', value: c.start_date && <DateText value={c.start_date} /> },
                { label: 'Fin', value: c.end_date && <DateText value={c.end_date} /> },
                { label: 'Renouvellement', value: renewalLabel(c) },
                { label: 'Devis', value: c.quote_count },
                { label: 'Documents de suivi', value: c.execution_count },
                { label: 'Factures', value: c.invoice_count },
                c.notes ? { label: 'Notes', value: c.notes, wide: true } : null,
              ]}
            />
          </Section>

          <Section title="Budget">
            <div className="flex flex-col gap-4">
              <DescriptionList
                columns={3}
                items={[
                  { label: 'Budget total', value: <Money value={toAmount(c.total_budget)} /> },
                  { label: 'Facturé', value: <Money value={toAmount(c.total_invoiced)} /> },
                  { label: 'Restant', value: <Money value={toAmount(c.remaining)} /> },
                ]}
              />
              <Meter value={contractProgress(c)} label="Part du budget facturée" />
            </div>
          </Section>

          <Section title={`Devis liés (${quotes.data?.length ?? 0})`}>
            <DataList
              label="Devis liés au contrat"
              columns={quoteColumns}
              rows={quotes.data ?? []}
              rowKey={(q) => q.id}
              rowLabel={(q) => q.number}
              onRowClick={(q) => openStacked('quote', q.id)}
              loading={quotes.isLoading}
              error={quotes.isError ? 'Les devis du contrat n’ont pas pu être chargés.' : null}
              onRetry={() => void quotes.refetch()}
              empty={{ title: 'Aucun devis lié' }}
            />
          </Section>

          <Section
            title={`Suivi (${executions.total})`}
            description="Commandes, bons de livraison, attachements et situations du contrat."
            actions={
              canCreateSituation(c) && (
                <Button variant="secondary" leadingIcon={Plus} onClick={() => setAskPeriod(true)}>
                  Nouvelle situation
                </Button>
              )
            }
          >
            <DataList
              label="Documents d’exécution du contrat"
              columns={execColumns}
              rows={executions.rows}
              rowKey={(e: Execution) => e.id}
              rowLabel={(e) => e.number}
              onRowClick={(e) => openStacked('execution', e.id)}
              loading={executions.isLoading}
              error={executions.isError ? 'Les documents de suivi n’ont pas pu être chargés.' : null}
              onRetry={() => void executions.refetch()}
              empty={{ title: 'Aucun document de suivi' }}
              pagination={{
                page: execPage,
                pageSize: EXECUTION_PAGE_SIZE,
                total: executions.total,
                totalPages: executions.totalPages,
                onPageChange: setExecPage,
              }}
            />
          </Section>
        </>
      )}

      <ConfirmDialog
        open={askPeriod}
        onOpenChange={setAskPeriod}
        title="Nouvelle situation"
        description="Une situation d’avancement est créée en brouillon à partir des lignes du contrat."
        confirmLabel="Créer la situation"
        pending={createSituation.isPending}
        onConfirm={() => void onCreateSituation()}
      >
        <Field label="Période" description="ex. Mars 2026">
          <TextInput autoFocus value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
      </ConfirmDialog>

      {stacked?.kind === 'quote' && (
        <QuoteOverlay
          key={stacked.seq}
          quoteId={stacked.id}
          mode={{ kind: 'window', open: stackedOpen, onOpenChange: setStackedOpen, size: 'full' }}
        />
      )}
      {stacked?.kind === 'execution' && (
        <ExecutionOverlay key={stacked.seq} executionId={stacked.id} open={stackedOpen} onOpenChange={setStackedOpen} />
      )}
    </Overlay>
  )
}
