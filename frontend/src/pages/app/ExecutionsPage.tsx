// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Suivi (documents d'execution : commandes, bons de livraison,
// attachements, situations) : onglets de type, liste filtrable, creation,
// modification et consultation en overlay. Assemblage de blocs. Filtre client lu
// dans l'adresse (/app/suivi?client=<id>), le reste attend le lot 2 (docs/usine/navigation/spec.md, D10).

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button, DataList, Page, Section, Tabs, type FilterValues } from '@/components/blocks'
import { ClientFilterTag } from '@/components/app/clients/ClientFilterTag'
import { ExecutionOverlay } from '@/components/app/executions/ExecutionOverlay'
import { executionColumns } from '@/components/app/executions/executionColumns'
import { useExecutionList } from '@/hooks/useExecutions'
import { EXECUTION_PAGE_SIZE, EXEC_TYPES, type Execution } from '@/lib/executions'
import { removeClientFilter, showBack } from '@/lib/navigation'
import { useAppNavigation } from '@/lib/navigationContext'

const TYPE_TABS = [{ value: '', label: 'Tous' }, ...EXEC_TYPES]

interface OverlayTarget {
  executionId: string | null
  seq: number
}

export default function ExecutionsPage() {
  const nav = useAppNavigation()
  const route = nav.route?.view === 'list' && nav.route.section === 'suivi' ? nav.route : null
  const clientId = route?.params.client
  const [type, setType] = useState('')
  const [filters, setFilters] = useState<FilterValues>({})
  const [page, setPage] = useState(1)
  const [overlay, setOverlay] = useState<OverlayTarget | null>(null)
  const [overlayOpen, setOverlayOpen] = useState(false)

  const columns = useMemo(() => executionColumns(true), [])
  const text = (k: string) => (typeof filters[k] === 'string' ? (filters[k] as string) : '')
  const list = useExecutionList({ page, type, status: text('status'), search: text('number'), clientId })

  const open = (executionId: string | null) => {
    setOverlay((prev) => ({ executionId, seq: (prev?.seq ?? 0) + 1 }))
    setOverlayOpen(true)
  }

  return (
    <Page
      title="Suivi"
      subtitle="Commandes, bons de livraison, attachements et situations."
      onBack={showBack(route, nav.state) ? () => void nav.back() : undefined}
      actions={
        <Button variant="primary" leadingIcon={Plus} onClick={() => open(null)}>
          Nouveau document
        </Button>
      }
    >
      <Section>
        <DataList
          label="Documents d’exécution"
          columns={columns}
          rows={list.rows}
          rowKey={(e: Execution) => e.id}
          rowLabel={(e) => e.number}
          onRowClick={(e) => open(e.id)}
          loading={list.isLoading}
          error={list.isError ? 'La liste des documents n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun document', description: 'Modifiez les filtres ou créez un document d’exécution.' }}
          filters={filters}
          onFiltersChange={(f) => {
            setFilters(f)
            setPage(1)
          }}
          pagination={{ page, pageSize: EXECUTION_PAGE_SIZE, total: list.total, totalPages: list.totalPages, onPageChange: setPage }}
          toolbar={
            <>
              {route && clientId && (
                <ClientFilterTag
                  clientId={clientId}
                  onRemove={() => {
                    setPage(1)
                    nav.go(removeClientFilter(route).href, { replace: true })
                  }}
                />
              )}
              <Tabs
                label="Type de document"
                items={TYPE_TABS}
                value={type}
                onValueChange={(v) => {
                  setType(v)
                  setPage(1)
                }}
              />
            </>
          }
        />
      </Section>

      {overlay && (
        <ExecutionOverlay
          key={overlay.seq}
          executionId={overlay.executionId}
          defaultType={type || 'order'}
          open={overlayOpen}
          onOpenChange={setOverlayOpen}
        />
      )}
    </Page>
  )
}
