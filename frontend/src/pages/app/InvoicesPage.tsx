// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Factures : liste filtrable (DataList), actions groupees, import IA,
// creation, modification et consultation en overlay. Assemblage de blocs.

import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, FileDown, Plus, Upload } from 'lucide-react'
import { Button, DataList, IconButton, Page, Section, SwitchInput, Tabs, toast, type FilterValues } from '@/components/blocks'
import { ImportOverlay } from '@/components/app/ImportOverlay'
import { InvoiceOverlay } from '@/components/app/invoices/InvoiceOverlay'
import { INVOICE_COLUMNS, toInvoiceFilters } from '@/components/app/invoices/invoiceColumns'
import { useInvalidateInvoices, useInvoiceBatch, useInvoiceList, useInvoicePdf } from '@/hooks/useInvoices'
import { useActiveOrgRole } from '@/hooks/useOrgScope'
import { INVOICE_PAGE_SIZE, invoiceNumber, invoicePdfName, type Invoice } from '@/lib/invoices'

type Scope = 'all' | 'me'

/** Overlay ouvert : creation ou facture existante ; `seq` remonte le formulaire a chaque ouverture. */
interface OverlayTarget {
  invoiceId: string | null
  seq: number
}

/** ?open=<id> : facture ouverte d'emblee (redirection depuis « Facturer » d'un devis). */
function initialTarget(): OverlayTarget | null {
  const id = new URLSearchParams(window.location.search).get('open')
  return id ? { invoiceId: id, seq: 1 } : null
}

export default function InvoicesPage() {
  const role = useActiveOrgRole()
  const [scope, setScope] = useState<Scope>(role === 'commercial' ? 'me' : 'all')
  const [archived, setArchived] = useState(false)
  const [filters, setFilters] = useState<FilterValues>({})
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [overlay, setOverlay] = useState<OverlayTarget | null>(initialTarget)
  const [overlayOpen, setOverlayOpen] = useState(overlay !== null)
  const [importOpen, setImportOpen] = useState(false)

  const query = useMemo(() => ({ page, filters: toInvoiceFilters(filters), archived, assigned: scope }), [page, filters, archived, scope])
  const list = useInvoiceList(query)
  const batch = useInvoiceBatch()
  const downloadPdf = useInvoicePdf()
  const invalidate = useInvalidateInvoices()

  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }
  const open = (invoiceId: string | null) => {
    setOverlay((prev) => ({ invoiceId, seq: (prev?.seq ?? 0) + 1 }))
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
      title="Factures"
      actions={
        <>
          <Button variant="secondary" leadingIcon={Upload} onClick={() => setImportOpen(true)}>
            Import IA
          </Button>
          <Button variant="primary" leadingIcon={Plus} onClick={() => open(null)}>
            Nouvelle facture
          </Button>
        </>
      }
    >
      <Section>
        <DataList
          label="Liste des factures"
          columns={INVOICE_COLUMNS}
          rows={list.rows}
          rowKey={(inv: Invoice) => inv.id}
          rowLabel={invoiceNumber}
          onRowClick={(inv) => open(inv.id)}
          rowActions={(inv) => (
            <IconButton
              label={`Télécharger le PDF de ${invoiceNumber(inv)}`}
              icon={FileDown}
              onClick={() => void downloadPdf(inv.id, invoicePdfName(inv)).catch(() => toast.error('Le téléchargement du PDF a échoué.'))}
            />
          )}
          loading={list.isLoading}
          error={list.isError ? 'La liste des factures n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucune facture trouvée', description: 'Modifiez les filtres ou créez une nouvelle facture.' }}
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
                label: archived ? 'Désarchiver' : 'Archiver',
                icon: archived ? ArchiveRestore : Archive,
                onAction: (ids) =>
                  void runBatch(() => batch.archive.mutateAsync({ ids, archive: !archived }), 'L’archivage a échoué.'),
              },
            ],
          }}
          pagination={{ page, pageSize: INVOICE_PAGE_SIZE, total: list.total, onPageChange: setPage }}
          toolbar={
            <>
              <Tabs
                label="Factures affichées"
                items={[
                  { value: 'all', label: 'Toutes' },
                  { value: 'me', label: 'Mes factures' },
                ]}
                value={scope}
                onValueChange={resetPage(setScope)}
              />
              <SwitchInput
                label="Archivées"
                checked={archived}
                onCheckedChange={resetPage((v: boolean) => {
                  setArchived(v)
                  setSelected(new Set())
                })}
              />
            </>
          }
        />
      </Section>

      {overlay && (
        <InvoiceOverlay key={overlay.seq} invoiceId={overlay.invoiceId} open={overlayOpen} onOpenChange={setOverlayOpen} />
      )}
      <ImportOverlay open={importOpen} onOpenChange={setImportOpen} documentType="invoice" onImported={() => void invalidate()} />
    </Page>
  )
}
