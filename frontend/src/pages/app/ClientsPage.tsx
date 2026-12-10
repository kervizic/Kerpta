// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Clients : liste paginee avec recherche (nom ou SIRET), fiche client
// et creation en overlay. Assemblage de blocs.

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button, DataList, Page, Section, type FilterValues } from '@/components/blocks'
import { ClientCreateOverlay } from '@/components/app/clients/ClientCreateOverlay'
import { ClientOverlay } from '@/components/app/clients/ClientOverlay'
import { CLIENT_COLUMNS, clientSearch } from '@/components/app/clients/clientColumns'
import { useClientList } from '@/hooks/useClients'
import { CLIENT_PAGE_SIZE, type Client } from '@/lib/clients'

/** Overlay ouvert : fiche d'un client ou creation ; `seq` remonte l'overlay a chaque ouverture. */
type Target = { kind: 'client'; id: string; seq: number } | { kind: 'new'; seq: number }

export default function ClientsPage() {
  const [filters, setFilters] = useState<FilterValues>({})
  const [page, setPage] = useState(1)
  const [target, setTarget] = useState<Target | null>(null)
  const [open, setOpen] = useState(false)

  const query = useMemo(() => ({ page, search: clientSearch(filters) }), [page, filters])
  const list = useClientList(query)

  const show = (next: { kind: 'client'; id: string } | { kind: 'new' }) => {
    setTarget((prev) => ({ ...next, seq: (prev?.seq ?? 0) + 1 }))
    setOpen(true)
  }

  return (
    <Page
      title="Clients"
      actions={
        <Button variant="primary" leadingIcon={Plus} onClick={() => show({ kind: 'new' })}>
          Nouveau client
        </Button>
      }
    >
      <Section>
        <DataList
          label="Liste des clients"
          columns={CLIENT_COLUMNS}
          rows={list.rows}
          rowKey={(c: Client) => c.id}
          rowLabel={(c) => c.name}
          onRowClick={(c) => show({ kind: 'client', id: c.id })}
          loading={list.isLoading}
          error={list.isError ? 'La liste des clients n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun client trouvé', description: 'Modifiez la recherche ou créez un nouveau client.' }}
          filters={filters}
          onFiltersChange={(next) => {
            setFilters(next)
            setPage(1)
          }}
          pagination={{ page, pageSize: CLIENT_PAGE_SIZE, total: list.total, onPageChange: setPage }}
        />
      </Section>

      {target?.kind === 'client' && <ClientOverlay key={target.seq} clientId={target.id} open={open} onOpenChange={setOpen} />}
      {target?.kind === 'new' && (
        <ClientCreateOverlay key={target.seq} open={open} onOpenChange={setOpen} onCreated={() => setOpen(false)} />
      )}
    </Page>
  )
}
