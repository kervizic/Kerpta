// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ecran Catalogue : liste paginee des articles (recherche, archives inclus a
// la demande), fiche article et creation en overlay. Assemblage de blocs.
// /app/catalogue/{id} ouvre directement la fiche de l'article.

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button, DataList, Page, Section, SwitchInput, type FilterValues } from '@/components/blocks'
import { ProductCreateOverlay } from '@/components/app/catalog/ProductCreateOverlay'
import { ProductOverlay } from '@/components/app/catalog/ProductOverlay'
import { productColumns, productSearch } from '@/components/app/catalog/productColumns'
import { useProductList } from '@/hooks/useProducts'
import { CATALOG_PAGE_SIZE, productIdFromPath, type Product } from '@/lib/catalog'

/** Overlay ouvert : fiche d'un article ou creation ; `seq` remonte l'overlay a chaque ouverture. */
type Target = { kind: 'product'; id: string; seq: number } | { kind: 'new'; seq: number }

function initialTarget(): Target | null {
  const id = productIdFromPath(window.location.pathname)
  return id ? { kind: 'product', id, seq: 1 } : null
}

export default function CatalogPage() {
  const [filters, setFilters] = useState<FilterValues>({})
  const [archived, setArchived] = useState(false)
  const [page, setPage] = useState(1)
  const [target, setTarget] = useState<Target | null>(initialTarget)
  const [open, setOpen] = useState(target !== null)

  const query = useMemo(() => ({ page, search: productSearch(filters), archived }), [page, filters, archived])
  const list = useProductList(query)

  const show = (next: { kind: 'product'; id: string } | { kind: 'new' }) => {
    setTarget((prev) => ({ ...next, seq: (prev?.seq ?? 0) + 1 }))
    setOpen(true)
  }

  return (
    <Page
      title="Catalogue"
      actions={
        <Button variant="primary" leadingIcon={Plus} onClick={() => show({ kind: 'new' })}>
          Nouvel article
        </Button>
      }
    >
      <Section>
        <DataList
          label="Liste des articles"
          columns={productColumns(archived)}
          rows={list.rows}
          rowKey={(p: Product) => p.id}
          rowLabel={(p) => p.name}
          onRowClick={(p) => show({ kind: 'product', id: p.id })}
          loading={list.isLoading}
          error={list.isError ? 'La liste des articles n’a pas pu être chargée.' : null}
          onRetry={() => void list.refetch()}
          empty={{ title: 'Aucun article trouvé', description: 'Modifiez la recherche ou créez un nouvel article.' }}
          filters={filters}
          onFiltersChange={(next) => {
            setFilters(next)
            setPage(1)
          }}
          pagination={{ page, pageSize: CATALOG_PAGE_SIZE, total: list.total, onPageChange: setPage }}
          toolbar={
            <SwitchInput
              label="Inclure les archives"
              checked={archived}
              onCheckedChange={(v) => {
                setArchived(v)
                setPage(1)
              }}
            />
          }
        />
      </Section>

      {target?.kind === 'product' && <ProductOverlay key={target.seq} productId={target.id} open={open} onOpenChange={setOpen} />}
      {target?.kind === 'new' && (
        <ProductCreateOverlay
          key={target.seq}
          open={open}
          onOpenChange={setOpen}
          onCreated={(id) => setTarget((prev) => ({ kind: 'product', id, seq: (prev?.seq ?? 0) + 1 }))}
        />
      )}
    </Page>
  )
}
