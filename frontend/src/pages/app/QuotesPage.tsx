// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Devis : liste filtrable (DataList), actions groupees, import IA,
// creation et modification en overlay. Assemblage de blocs uniquement.

import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, FileDown, Plus, Upload } from 'lucide-react'
import { Button, DataList, IconButton, Page, Section, Tabs, toast, type FilterValues } from '@/components/blocks'
import { ImportOverlay } from '@/components/app/ImportOverlay'
import { QuoteOverlay } from '@/components/app/quotes/QuoteOverlay'
import { quoteColumns, toQuoteFilters } from '@/components/app/quotes/quoteColumns'
import { useQuoteDocumentTypes } from '@/hooks/useBilling'
import { useActiveOrgRole } from '@/hooks/useOrgScope'
import { useInvalidateQuotes, useQuoteBatch, useQuoteList, useQuotePdf } from '@/hooks/useQuotes'
import { QUOTE_PAGE_SIZE, type Quote } from '@/lib/quotes'

type Scope = 'all' | 'me'
type Archived = 'active' | 'archived'

/** Overlay ouvert : creation ou devis existant ; `seq` remonte le formulaire a chaque ouverture. */
interface OverlayTarget {
  quoteId: string | null
  seq: number
}

export default function QuotesPage() {
  const role = useActiveOrgRole()
  const [scope, setScope] = useState<Scope>(role === 'commercial' ? 'me' : 'all')
  const [archived, setArchived] = useState<Archived>('active')
  const [filters, setFilters] = useState<FilterValues>({})
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [overlay, setOverlay] = useState<OverlayTarget | null>(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const { types } = useQuoteDocumentTypes()
  const columns = useMemo(() => quoteColumns(types), [types])
  const list = useQuoteList({ page, filters: toQuoteFilters(filters), archived: archived === 'archived', assigned: scope })
  const batch = useQuoteBatch()
  const downloadPdf = useQuotePdf()
  const invalidate = useInvalidateQuotes()

  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }
  const open = (quoteId: string | null) => {
    setOverlay((prev) => ({ quoteId, seq: (prev?.seq ?? 0) + 1 }))
    setOverlayOpen(true)
  }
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
      actions={
        <>
          <Button variant="secondary" leadingIcon={Upload} onClick={() => setImportOpen(true)}>
            Import IA
          </Button>
          <Button variant="primary" leadingIcon={Plus} onClick={() => open(null)}>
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
          onRowClick={(q) => open(q.id)}
          rowActions={(q) => (
            <IconButton label={`Télécharger le PDF de ${q.number}`} icon={FileDown} onClick={() => void downloadPdf(q.id, `${q.number}.pdf`)} />
          )}
          loading={list.isLoading}
          error={list.isError ? 'La liste des devis n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun devis trouvé', description: 'Modifiez les filtres ou créez un nouveau devis.' }}
          filters={filters}
          onFiltersChange={resetPage(setFilters)}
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
                label: archived === 'archived' ? 'Désarchiver' : 'Archiver',
                icon: archived === 'archived' ? ArchiveRestore : Archive,
                onAction: (ids) =>
                  void runBatch(() => batch.archive.mutateAsync({ ids, archive: archived !== 'archived' }), 'L’archivage a échoué.'),
              },
            ],
          }}
          pagination={{ page, pageSize: QUOTE_PAGE_SIZE, total: list.total, onPageChange: setPage }}
          toolbar={
            <>
              <Tabs
                label="Devis affichés"
                items={[
                  { value: 'all', label: 'Tous' },
                  { value: 'me', label: 'Mes devis' },
                ]}
                value={scope}
                onValueChange={resetPage(setScope)}
              />
              <Tabs
                label="Archivage"
                items={[
                  { value: 'active', label: 'En cours' },
                  { value: 'archived', label: 'Archivés' },
                ]}
                value={archived}
                onValueChange={resetPage((v: Archived) => {
                  setArchived(v)
                  setSelected(new Set())
                })}
              />
            </>
          }
        />
      </Section>

      {overlay && (
        <QuoteOverlay
          key={overlay.seq}
          quoteId={overlay.quoteId}
          open={overlayOpen}
          onOpenChange={setOverlayOpen}
        />
      )}
      <ImportOverlay
        open={importOpen}
        onOpenChange={setImportOpen}
        documentType="quote"
        onImported={() => void invalidate()}
      />
    </Page>
  )
}
