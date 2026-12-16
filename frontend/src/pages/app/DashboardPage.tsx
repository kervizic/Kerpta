// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Tableau de bord (option A) : factures a encaisser, devis en attente et
// documents a finaliser. Des documents et leur nombre, aucun montant agrege.
// Chaque section suit la visibilite de son entree dans la barre laterale.

import { useState, type ReactNode } from 'react'
import { LayoutDashboard, Plus } from 'lucide-react'
import {
  Button,
  DataList,
  DescriptionList,
  EmptyState,
  ErrorState,
  Page,
  Section,
  Skeleton,
} from '@/components/blocks'
import { pendingQuoteColumns, receivableColumns } from '@/components/app/dashboard/columns'
import { InvoiceOverlay } from '@/components/app/invoices/InvoiceOverlay'
import { QuoteOverlay } from '@/components/app/quotes/QuoteOverlay'
import { useAccess } from '@/components/app/shell/access'
import { isNavItemVisible } from '@/components/app/shell/nav'
import { useInvoiceCount, useReceivables } from '@/hooks/useInvoices'
import { usePendingQuotes, useQuoteCount } from '@/hooks/useQuotes'
import { countLabel } from '@/lib/dashboard'
import type { Invoice } from '@/lib/invoices'
import type { Quote } from '@/lib/quotes'

/** Fenetre ouverte : creation (id null) ou document existant ; `seq` remonte le formulaire a chaque ouverture. */
interface OverlayTarget {
  kind: 'quote' | 'invoice'
  id: string | null
  seq: number
}

/** Nombre de « À finaliser » et la page qui liste ces documents. */
interface ToDo {
  label: string
  href: string
  count: { count: number | undefined; isError: boolean; refetch: () => unknown }
  singular: string
  plural: string
}

export default function DashboardPage() {
  const access = useAccess()
  const showQuotes = isNavItemVisible(access, '/app/devis')
  const showInvoices = isNavItemVisible(access, '/app/factures')
  const quotesOn = access.modulesReady && showQuotes
  const invoicesOn = access.modulesReady && showInvoices

  const receivables = useReceivables(invoicesOn)
  const pending = usePendingQuotes(quotesOn)
  const draftQuotes = useQuoteCount('draft', quotesOn)
  const draftInvoices = useInvoiceCount('draft', invoicesOn)
  const validatedInvoices = useInvoiceCount('validated', invoicesOn)

  const [overlay, setOverlay] = useState<OverlayTarget | null>(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const open = (kind: OverlayTarget['kind'], id: string | null) => {
    setOverlay((prev) => ({ kind, id, seq: (prev?.seq ?? 0) + 1 }))
    setOverlayOpen(true)
  }

  const toDo: ToDo[] = [
    ...(quotesOn ? [{ label: 'Devis en brouillon', href: '/app/devis', count: draftQuotes, singular: 'devis', plural: 'devis' }] : []),
    ...(invoicesOn
      ? [
          { label: 'Factures en brouillon', href: '/app/factures', count: draftInvoices, singular: 'facture', plural: 'factures' },
          {
            label: 'Factures validées non envoyées',
            href: '/app/factures',
            count: validatedInvoices,
            singular: 'facture',
            plural: 'factures',
          },
        ]
      : []),
  ]

  let content: ReactNode
  if (!access.modulesReady)
    content = (
      <Section>
        <Skeleton rows={4} />
      </Section>
    )
  else if (!showQuotes && !showInvoices)
    content = (
      <EmptyState
        icon={LayoutDashboard}
        title="Rien à afficher pour l’instant"
        description="Le tableau de bord présente vos devis et vos factures : ces modules sont désactivés ou votre rôle n’y donne pas accès."
      />
    )
  else
    content = (
      <>
        {showInvoices && (
          <Section
            title="Factures à encaisser"
            description={
              !receivables.isLoading && !receivables.isError
                ? countLabel(receivables.count, 'facture à encaisser', 'factures à encaisser')
                : undefined
            }
            actions={
              <Button variant="tertiary" onClick={() => access.navigate('/app/factures')}>
                Voir les factures
              </Button>
            }
          >
            <DataList
              label="Factures à encaisser"
              columns={receivableColumns()}
              rows={receivables.rows}
              rowKey={(inv: Invoice) => inv.id}
              onRowClick={(inv) => open('invoice', inv.id)}
              loading={receivables.isLoading}
              error={receivables.isError ? 'Les factures à encaisser n’ont pas pu être chargées.' : null}
              onRetry={receivables.refetch}
              empty={{ title: 'Aucune facture à encaisser', description: 'Les factures envoyées et non payées apparaîtront ici.' }}
            />
          </Section>
        )}
        {showQuotes && (
          <Section
            title="Devis en attente de réponse"
            description={
              !pending.isLoading && !pending.isError ? countLabel(pending.count, 'devis en attente', 'devis en attente') : undefined
            }
            actions={
              <Button variant="tertiary" onClick={() => access.navigate('/app/devis')}>
                Voir les devis
              </Button>
            }
          >
            <DataList
              label="Devis en attente de réponse"
              columns={pendingQuoteColumns()}
              rows={pending.rows}
              rowKey={(q: Quote) => q.id}
              onRowClick={(q) => open('quote', q.id)}
              loading={pending.isLoading}
              error={pending.isError ? 'Les devis en attente n’ont pas pu être chargés.' : null}
              onRetry={pending.refetch}
              empty={{ title: 'Aucun devis en attente', description: 'Les devis envoyés au client apparaîtront ici.' }}
            />
          </Section>
        )}
        <Section title="À finaliser">
          {toDo.some((c) => c.count.isError) ? (
            <ErrorState
              description="Les documents à finaliser n’ont pas pu être comptés."
              onRetry={() => toDo.filter((c) => c.count.isError).forEach((c) => void c.count.refetch())}
            />
          ) : toDo.some((c) => c.count.count === undefined) ? (
            <Skeleton rows={toDo.length} />
          ) : (
            <DescriptionList
              columns={3}
              items={toDo.map((c) => ({
                label: c.label,
                value: (
                  <Button variant="tertiary" onClick={() => access.navigate(c.href)}>
                    {countLabel(c.count.count ?? 0, c.singular, c.plural)}
                  </Button>
                ),
              }))}
            />
          )}
        </Section>
      </>
    )

  return (
    <Page
      title="Tableau de bord"
      actions={
        access.modulesReady && (showQuotes || showInvoices) ? (
          <>
            {showQuotes && (
              <Button variant="secondary" leadingIcon={Plus} onClick={() => open('quote', null)}>
                Nouveau devis
              </Button>
            )}
            {showInvoices && (
              <Button variant="primary" leadingIcon={Plus} onClick={() => open('invoice', null)}>
                Nouvelle facture
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {content}

      {overlay?.kind === 'quote' && (
        <QuoteOverlay
          key={overlay.seq}
          quoteId={overlay.id}
          mode={{ kind: 'window', open: overlayOpen, onOpenChange: setOverlayOpen, size: 'full' }}
        />
      )}
      {overlay?.kind === 'invoice' && (
        <InvoiceOverlay
          key={overlay.seq}
          invoiceId={overlay.id}
          mode={{ kind: 'window', open: overlayOpen, onOpenChange: setOverlayOpen, size: 'full' }}
        />
      )}
    </Page>
  )
}
