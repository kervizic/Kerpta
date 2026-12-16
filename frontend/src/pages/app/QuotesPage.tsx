// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Devis selon l'adresse (docs/usine/navigation/spec.md) : liste filtrable
// (DataList) en /app/devis?client=&nom=&...&page=, actions groupees, import IA ;
// devis en /app/devis/<id>, creation en /app/devis/nouveau. Assemblage de blocs.

import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, FileDown, Plus, Upload } from 'lucide-react'
import { Button, DataList, IconButton, Page, Section, SwitchInput, Tabs, toast } from '@/components/blocks'
import { ImportOverlay } from '@/components/app/ImportOverlay'
import { ClientFilterTag } from '@/components/app/clients/ClientFilterTag'
import { QuoteOverlay } from '@/components/app/quotes/QuoteOverlay'
import { quoteColumns, toQuoteFilters } from '@/components/app/quotes/quoteColumns'
import { useQuoteDocumentTypes } from '@/hooks/useBilling'
import { useActiveOrgRole } from '@/hooks/useOrgScope'
import { useInvalidateQuotes, usePrefetchQuote, useQuoteBatch, useQuoteList, useQuotePdf } from '@/hooks/useQuotes'
import { useScreenLoad } from '@/hooks/useScreenData'
import {
  changeList,
  defaultVue,
  fromFilterValues,
  newHref,
  objectHref,
  removeClientFilter,
  showBack,
  toFilterValues,
  vueParam,
  type ListParams,
  type ListRoute,
  type Vue,
} from '@/lib/navigation'
import { actionAllowed } from '@/lib/connection'
import { useAppNavigation } from '@/lib/navigationContext'
import { QUOTE_PAGE_SIZE, type Quote } from '@/lib/quotes'

export default function QuotesPage() {
  const nav = useAppNavigation()
  const route = nav.route
  const mode = { kind: 'screen', onBack: () => void nav.back() } as const

  if (route?.view === 'object') return <QuoteOverlay key={route.id} quoteId={route.id} mode={mode} />
  if (route?.view === 'new') return <QuoteOverlay key="nouveau" quoteId={null} mode={mode} />
  return <QuoteList route={route?.view === 'list' ? route : { section: 'devis', view: 'list', params: {} }} />
}

function QuoteList({ route }: { route: ListRoute }) {
  const nav = useAppNavigation()
  const role = useActiveOrgRole()
  const { client, vue = defaultVue(role), archives = false, page = 1 } = route.params
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [importOpen, setImportOpen] = useState(false)

  const { types } = useQuoteDocumentTypes()
  const columns = useMemo(() => quoteColumns(types), [types])
  const filters = useMemo(() => toFilterValues('devis', route.params), [route.params])
  const list = useQuoteList({
    page,
    filters: { ...toQuoteFilters(filters), clientId: client },
    archived: archives,
    assigned: vue === 'moi' ? 'me' : 'all',
  })
  const load = useScreenLoad(list, 'La liste des devis n’a pas pu être chargée.')
  const batch = useQuoteBatch()
  const prefetchQuote = usePrefetchQuote()
  const downloadPdf = useQuotePdf()
  const invalidate = useInvalidateQuotes()

  const change = (patch: Partial<ListParams>) => nav.go(changeList(route, patch).href, { replace: true })
  const runBatch = async (action: () => Promise<unknown>, failure: string) => {
    try {
      await action()
      setSelected(new Set())
    } catch {
      toast.error(failure)
    }
  }

  return (
    <Page
      title="Devis"
      onBack={showBack(route, nav.state) ? () => void nav.back() : undefined}
      actions={
        <>
          <Button variant="secondary" leadingIcon={Upload} onClick={() => setImportOpen(true)}>
            Import IA
          </Button>
          <Button variant="primary" leadingIcon={Plus} onClick={() => nav.go(newHref('devis'))}>
            Nouveau devis
          </Button>
        </>
      }
    >
      <Section>
        <DataList
          label="Liste des devis"
          columns={columns}
          rows={list.rows}
          rowKey={(q: Quote) => q.id}
          rowLabel={(q) => q.number}
          onRowClick={(q) => nav.go(objectHref('devis', q.id), { focus: q.id })}
          onRowIntent={(q) => prefetchQuote(q.id)}
          focusKey={nav.state.kpFocus}
          rowActions={(q) => (
            <IconButton label={`Télécharger le PDF de ${q.number}`} icon={FileDown} disabled={!actionAllowed('pdf', load.offline)} onClick={() => void downloadPdf(q.id, `${q.number}.pdf`)} />
          )}
          loading={load.loading}
          error={load.error}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun devis trouvé', description: 'Modifiez les filtres ou créez un nouveau devis.' }}
          filters={filters}
          onFiltersChange={(next) => change(fromFilterValues('devis', next))}
          selection={{
            selected,
            onChange: setSelected,
            actions: [
              {
                label: 'PDF',
                icon: FileDown,
                onAction: (ids) => void runBatch(() => batch.pdf.mutateAsync(ids), 'Le téléchargement des PDF a échoué.'),
              },
              {
                label: archives ? 'Désarchiver' : 'Archiver',
                icon: archives ? ArchiveRestore : Archive,
                onAction: (ids) =>
                  void runBatch(() => batch.archive.mutateAsync({ ids, archive: !archives }), 'L’archivage a échoué.'),
              },
            ],
          }}
          pagination={{ page, pageSize: QUOTE_PAGE_SIZE, total: list.total, onPageChange: (p) => change({ page: p }) }}
          toolbar={
            <>
              {client && (
                <ClientFilterTag clientId={client} onRemove={() => nav.go(removeClientFilter(route).href, { replace: true })} />
              )}
              <Tabs<Vue>
                label="Devis affichés"
                items={[
                  { value: 'tous', label: 'Tous' },
                  { value: 'moi', label: 'Mes devis' },
                ]}
                value={vue}
                onValueChange={(v) => change({ vue: vueParam(v, role) })}
              />
              <SwitchInput
                label="Archivés"
                checked={archives}
                onCheckedChange={(v: boolean) => {
                  setSelected(new Set())
                  change({ archives: v || undefined })
                }}
              />
            </>
          }
        />
      </Section>

      <ImportOverlay
        open={importOpen}
        onOpenChange={setImportOpen}
        documentType="quote"
        onImported={() => void invalidate()}
      />
    </Page>
  )
}
