// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Clients selon l'adresse (docs/usine/navigation/spec.md) : liste paginee avec
// recherche (nom ou SIRET) en /app/clients?nom=&page=, fiche en /app/clients/<id>,
// creation en /app/clients/nouveau. Assemblage de blocs.

import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import { Button, DataList, Page, Section } from '@/components/blocks'
import { ClientCreateOverlay } from '@/components/app/clients/ClientCreateOverlay'
import { ClientOverlay } from '@/components/app/clients/ClientOverlay'
import { CLIENT_COLUMNS } from '@/components/app/clients/clientColumns'
import { useClientList, usePrefetchClient } from '@/hooks/useClients'
import { useScreenLoad } from '@/hooks/useScreenData'
import { CLIENT_PAGE_SIZE, type Client } from '@/lib/clients'
import { changeList, fromFilterValues, newHref, objectHref, showBack, toFilterValues, type ListParams, type ListRoute } from '@/lib/navigation'
import { useAppNavigation } from '@/lib/navigationContext'

export default function ClientsPage() {
  const nav = useAppNavigation()
  const route = nav.route
  const back = () => void nav.back()

  if (route?.view === 'object') return <ClientOverlay key={route.id} clientId={route.id} mode={{ kind: 'screen', onBack: back }} />
  if (route?.view === 'new')
    return <ClientCreateOverlay mode={{ kind: 'screen', onBack: back }} onCreated={() => void nav.back({ force: true })} />
  return <ClientList route={route?.view === 'list' ? route : { section: 'clients', view: 'list', params: {} }} />
}

function ClientList({ route }: { route: ListRoute }) {
  const nav = useAppNavigation()
  const { nom, page = 1 } = route.params
  const list = useClientList(useMemo(() => ({ page, search: nom ?? '' }), [page, nom]))
  const load = useScreenLoad(list, 'La liste des clients n’a pas pu être chargée.')
  const prefetchClient = usePrefetchClient()
  const filters = useMemo(() => toFilterValues('clients', { nom }), [nom])
  const change = (patch: Partial<ListParams>) => nav.go(changeList(route, patch).href, { replace: true })

  return (
    <Page
      title="Clients"
      onBack={showBack(route, nav.state) ? () => void nav.back() : undefined}
      actions={
        <Button variant="primary" leadingIcon={Plus} onClick={() => nav.go(newHref('clients'))}>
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
          onRowClick={(c) => nav.go(objectHref('clients', c.id), { focus: c.id })}
          onRowIntent={(c) => prefetchClient(c.id)}
          focusKey={nav.state.kpFocus}
          loading={load.loading}
          error={load.error}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun client trouvé', description: 'Modifiez la recherche ou créez un nouveau client.' }}
          filters={filters}
          onFiltersChange={(next) => change(fromFilterValues('clients', next))}
          pagination={{ page, pageSize: CLIENT_PAGE_SIZE, total: list.total, onPageChange: (p) => change({ page: p }) }}
        />
      </Section>
    </Page>
  )
}
