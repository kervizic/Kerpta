// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Factures selon l'adresse (docs/usine/navigation/spec.md) : liste
// filtrable (DataList) en /app/factures?client=&nom=&...&paye=&page=, actions
// groupees, import IA ; facture ou avoir en /app/factures/<id>, creation en
// /app/factures/nouveau. Assemblage de blocs.

import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, FileDown, Plus, Upload } from 'lucide-react'
import { Button, DataList, IconButton, Page, Section, SwitchInput, Tabs, toast } from '@/components/blocks'
import { ImportOverlay } from '@/components/app/ImportOverlay'
import { ClientFilterTag } from '@/components/app/clients/ClientFilterTag'
import { InvoiceOverlay } from '@/components/app/invoices/InvoiceOverlay'
import { INVOICE_COLUMNS, toInvoiceFilters } from '@/components/app/invoices/invoiceColumns'
import { useInvalidateInvoices, useInvoiceBatch, useInvoiceList, useInvoicePdf, usePrefetchInvoice } from '@/hooks/useInvoices'
import { useScreenLoad } from '@/hooks/useScreenData'
import { useActiveOrgRole } from '@/hooks/useOrgScope'
import { INVOICE_PAGE_SIZE, invoicePdfLabel, invoicePdfName, invoiceRef, type Invoice } from '@/lib/invoices'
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

export default function InvoicesPage() {
  const nav = useAppNavigation()
  const route = nav.route
  const mode = { kind: 'screen', onBack: () => void nav.back() } as const

  if (route?.view === 'object') return <InvoiceOverlay key={route.id} invoiceId={route.id} mode={mode} />
  if (route?.view === 'new') return <InvoiceOverlay key="nouveau" invoiceId={null} mode={mode} />
  return <InvoiceList route={route?.view === 'list' ? route : { section: 'factures', view: 'list', params: {} }} />
}

function InvoiceList({ route }: { route: ListRoute }) {
  const nav = useAppNavigation()
  const role = useActiveOrgRole()
  const { client, vue = defaultVue(role), archives = false, page = 1 } = route.params
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [importOpen, setImportOpen] = useState(false)

  const filters = useMemo(() => toFilterValues('factures', route.params), [route.params])
  const list = useInvoiceList({
    page,
    filters: { ...toInvoiceFilters(filters), clientId: client },
    archived: archives,
    assigned: vue === 'moi' ? 'me' : 'all',
  })
  const load = useScreenLoad(list, 'La liste des factures n’a pas pu être chargée.')
  const batch = useInvoiceBatch()
  const prefetchInvoice = usePrefetchInvoice()
  const downloadPdf = useInvoicePdf()
  const invalidate = useInvalidateInvoices()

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
      title="Factures"
      onBack={showBack(route, nav.state) ? () => void nav.back() : undefined}
      actions={
        <>
          <Button variant="secondary" leadingIcon={Upload} onClick={() => setImportOpen(true)}>
            Import IA
          </Button>
          <Button variant="primary" leadingIcon={Plus} onClick={() => nav.go(newHref('factures'))}>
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
          rowLabel={invoiceRef}
          onRowClick={(inv) => nav.go(objectHref('factures', inv.id), { focus: inv.id })}
          onRowIntent={(inv) => prefetchInvoice(inv.id)}
          focusKey={nav.state.kpFocus}
          rowActions={(inv) => (
            <IconButton
              label={invoicePdfLabel(inv)}
              icon={FileDown}
              disabled={!actionAllowed('pdf', load.offline)}
              onClick={() => void downloadPdf(inv.id, invoicePdfName(inv)).catch(() => toast.error('Le téléchargement du PDF a échoué.'))}
            />
          )}
          loading={load.loading}
          error={load.error}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucune facture trouvée', description: 'Modifiez les filtres ou créez une nouvelle facture.' }}
          filters={filters}
          onFiltersChange={(next) => change(fromFilterValues('factures', next))}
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
          pagination={{ page, pageSize: INVOICE_PAGE_SIZE, total: list.total, onPageChange: (p) => change({ page: p }) }}
          toolbar={
            <>
              {client && (
                <ClientFilterTag clientId={client} onRemove={() => nav.go(removeClientFilter(route).href, { replace: true })} />
              )}
              <Tabs<Vue>
                label="Factures affichées"
                items={[
                  { value: 'tous', label: 'Toutes' },
                  { value: 'moi', label: 'Mes factures' },
                ]}
                value={vue}
                onValueChange={(v) => change({ vue: vueParam(v, role) })}
              />
              <SwitchInput
                label="Archivées"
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

      <ImportOverlay open={importOpen} onOpenChange={setImportOpen} documentType="invoice" onImported={() => void invalidate()} />
    </Page>
  )
}
