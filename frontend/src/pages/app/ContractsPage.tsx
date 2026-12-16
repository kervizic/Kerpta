// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Contrats : liste filtrable (DataList) et consultation en overlay
// (informations, budget, devis lies, suivi). Assemblage de blocs. Filtre client lu
// dans l'adresse (/app/contrats?client=<id>), le reste attend le lot 2 (docs/usine/navigation/spec.md, D10).

import { useState } from 'react'
import { DataList, Page, Section, type FilterValues } from '@/components/blocks'
import { ClientFilterTag } from '@/components/app/clients/ClientFilterTag'
import { ContractOverlay } from '@/components/app/contracts/ContractOverlay'
import { CONTRACT_COLUMNS, toContractFilters } from '@/components/app/contracts/contractColumns'
import { useContractList } from '@/hooks/useContracts'
import { CONTRACT_PAGE_SIZE, type Contract } from '@/lib/contracts'
import { removeClientFilter, showBack } from '@/lib/navigation'
import { useAppNavigation } from '@/lib/navigationContext'

interface OverlayTarget {
  contractId: string
  seq: number
}

export default function ContractsPage() {
  const nav = useAppNavigation()
  const route = nav.route?.view === 'list' && nav.route.section === 'contrats' ? nav.route : null
  const clientId = route?.params.client
  const [filters, setFilters] = useState<FilterValues>({})
  const [page, setPage] = useState(1)
  const [overlay, setOverlay] = useState<OverlayTarget | null>(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const list = useContractList(page, { ...toContractFilters(filters), clientId })

  const open = (contractId: string) => {
    setOverlay((prev) => ({ contractId, seq: (prev?.seq ?? 0) + 1 }))
    setOverlayOpen(true)
  }

  return (
    <Page title="Contrats" onBack={showBack(route, nav.state) ? () => void nav.back() : undefined}>
      <Section>
        <DataList
          label="Liste des contrats"
          columns={CONTRACT_COLUMNS}
          rows={list.rows}
          rowKey={(c: Contract) => c.id}
          rowLabel={(c) => c.reference}
          onRowClick={(c) => open(c.id)}
          loading={list.isLoading}
          error={list.isError ? 'La liste des contrats n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun contrat trouvé', description: 'Modifiez les filtres pour élargir la recherche.' }}
          filters={filters}
          onFiltersChange={(f) => {
            setFilters(f)
            setPage(1)
          }}
          pagination={{ page, pageSize: CONTRACT_PAGE_SIZE, total: list.total, onPageChange: setPage }}
          toolbar={
            route &&
            clientId && (
              <ClientFilterTag
                clientId={clientId}
                onRemove={() => {
                  setPage(1)
                  nav.go(removeClientFilter(route).href, { replace: true })
                }}
              />
            )
          }
        />
      </Section>

      {overlay && <ContractOverlay key={overlay.seq} contractId={overlay.contractId} open={overlayOpen} onOpenChange={setOverlayOpen} />}
    </Page>
  )
}
