// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Import IA : liste des imports (recherche, filtre de statut, liste
// rafraichie toutes les 5 s pendant une extraction), envoi d'un document et
// detail en overlay (mapping des lignes, validation). Assemblage de blocs.

import { useMemo, useState } from 'react'
import { Upload } from 'lucide-react'
import { Button, DataList, Page, Section, toast, type FilterValues } from '@/components/blocks'
import { ImportOverlay } from '@/components/app/ImportOverlay'
import { ImportDetailOverlay } from '@/components/app/imports/ImportDetailOverlay'
import { IMPORT_COLUMNS, importSearch, importStatuses } from '@/components/app/imports/importColumns'
import { useImportList } from '@/hooks/useImports'
import { IMPORT_PAGE_SIZE, isExtracting, type ImportItem } from '@/lib/imports'

export default function ImportsPage() {
  const [filters, setFilters] = useState<FilterValues>({})
  const [page, setPage] = useState(1)
  const [target, setTarget] = useState<{ id: string; seq: number } | null>(null)
  const [open, setOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)

  const query = useMemo(() => ({ page, search: importSearch(filters), statuses: importStatuses(filters) }), [page, filters])
  const list = useImportList(query)

  const show = (item: ImportItem) => {
    if (isExtracting(item)) {
      toast.info('Extraction en cours', 'Le document sera consultable à la fin de l’extraction.')
      return
    }
    setTarget((prev) => ({ id: item.id, seq: (prev?.seq ?? 0) + 1 }))
    setOpen(true)
  }

  return (
    <Page
      title="Import IA"
      actions={
        <Button variant="primary" leadingIcon={Upload} onClick={() => setUploadOpen(true)}>
          Importer
        </Button>
      }
    >
      <Section>
        <DataList
          label="Liste des imports"
          columns={IMPORT_COLUMNS}
          rows={list.rows}
          rowKey={(i: ImportItem) => i.id}
          rowLabel={(i) => i.source_filename || 'Import'}
          onRowClick={show}
          loading={list.isLoading}
          error={list.isError ? 'La liste des imports n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun import trouvé', description: 'Importez un PDF ou une photo : l’IA en extrait les données.' }}
          filters={filters}
          onFiltersChange={(next) => {
            setFilters(next)
            setPage(1)
          }}
          pagination={{ page, pageSize: IMPORT_PAGE_SIZE, total: list.total, onPageChange: setPage }}
        />
      </Section>

      {target && <ImportDetailOverlay key={target.seq} importId={target.id} open={open} onOpenChange={setOpen} />}
      <ImportOverlay open={uploadOpen} onOpenChange={setUploadOpen} documentType="order" onImported={() => setPage(1)} />
    </Page>
  )
}
