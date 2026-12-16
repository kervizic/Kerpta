// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Tableau de bord (option A) : factures a encaisser, devis en attente et
// documents a finaliser. Des documents et leur nombre, aucun montant agrege.
// Chaque section suit la visibilite de son entree dans la barre laterale.
// Lignes et « Nouveau » ouvrent l'ecran du document ; « A finaliser » mene a la
// liste filtree par statut (docs/usine/navigation/spec.md, D12).

import type { ReactNode } from 'react'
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
import { useAccess } from '@/components/app/shell/access'
import { isNavItemVisible } from '@/components/app/shell/nav'
import { useInvoiceCount, usePrefetchInvoice, useReceivables } from '@/hooks/useInvoices'
import { usePendingQuotes, usePrefetchQuote, useQuoteCount } from '@/hooks/useQuotes'
import { loadView, useScreenData } from '@/hooks/useScreenData'
import { countLabel } from '@/lib/dashboard'
import type { Invoice } from '@/lib/invoices'
import { listHref, newHref, objectHref, todoHref } from '@/lib/navigation'
import { useAppNavigation } from '@/lib/navigationContext'
import type { Quote } from '@/lib/quotes'
import { useOffline } from '@/stores/connectionStore'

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
  const nav = useAppNavigation()
  const prefetchInvoice = usePrefetchInvoice()
  const prefetchQuote = usePrefetchQuote()
  const showQuotes = isNavItemVisible(access, '/app/devis')
  const showInvoices = isNavItemVisible(access, '/app/factures')
  const quotesOn = access.modulesReady && showQuotes
  const invoicesOn = access.modulesReady && showInvoices

  const receivables = useReceivables(invoicesOn)
  const pending = usePendingQuotes(quotesOn)
  const draftQuotes = useQuoteCount('draft', quotesOn)
  const draftInvoices = useInvoiceCount('draft', invoicesOn)
  const validatedInvoices = useInvoiceCount('validated', invoicesOn)
  const offline = useOffline()
  useScreenData([...receivables.results, ...pending.results])
  const receivablesView = loadView(receivables.results.every((r) => r.data), receivables.isError, offline, 'Les factures à encaisser n’ont pas pu être chargées.')
  const pendingView = loadView(pending.results.every((r) => r.data), pending.isError, offline, 'Les devis en attente n’ont pas pu être chargés.')

  const toDo: ToDo[] = [
    ...(quotesOn ? [{ label: 'Devis en brouillon', href: todoHref('draft-quotes'), count: draftQuotes, singular: 'devis', plural: 'devis' }] : []),
    ...(invoicesOn
      ? [
          { label: 'Factures en brouillon', href: todoHref('draft-invoices'), count: draftInvoices, singular: 'facture', plural: 'factures' },
          {
            label: 'Factures validées non envoyées',
            href: todoHref('validated-invoices'),
            count: validatedInvoices,
            singular: 'facture',
            plural: 'factures',
          },
        ]
      : []),
  ]

  const toDoView = loadView(
    toDo.every((c) => c.count.count !== undefined),
    toDo.some((c) => c.count.isError),
    offline,
    'Les documents à finaliser n’ont pas pu être comptés.',
  )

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
              receivablesView.state === 'ready' && !receivables.isError
                ? countLabel(receivables.count, 'facture à encaisser', 'factures à encaisser')
                : undefined
            }
            actions={
              <Button variant="tertiary" onClick={() => nav.go(listHref('factures'))}>
                Voir les factures
              </Button>
            }
          >
            <DataList
              label="Factures à encaisser"
              columns={receivableColumns()}
              rows={receivables.rows}
              rowKey={(inv: Invoice) => inv.id}
              onRowClick={(inv) => nav.go(objectHref('factures', inv.id), { focus: inv.id })}
              onRowIntent={(inv) => prefetchInvoice(inv.id)}
              focusKey={nav.state.kpFocus}
              loading={receivablesView.loading}
              error={receivablesView.error}
              onRetry={receivables.refetch}
              empty={{ title: 'Aucune facture à encaisser', description: 'Les factures envoyées et non payées apparaîtront ici.' }}
            />
          </Section>
        )}
        {showQuotes && (
          <Section
            title="Devis en attente de réponse"
            description={
              pendingView.state === 'ready' && !pending.isError ? countLabel(pending.count, 'devis en attente', 'devis en attente') : undefined
            }
            actions={
              <Button variant="tertiary" onClick={() => nav.go(listHref('devis'))}>
                Voir les devis
              </Button>
            }
          >
            <DataList
              label="Devis en attente de réponse"
              columns={pendingQuoteColumns()}
              rows={pending.rows}
              rowKey={(q: Quote) => q.id}
              onRowClick={(q) => nav.go(objectHref('devis', q.id), { focus: q.id })}
              onRowIntent={(q) => prefetchQuote(q.id)}
              focusKey={nav.state.kpFocus}
              loading={pendingView.loading}
              error={pendingView.error}
              onRetry={pending.refetch}
              empty={{ title: 'Aucun devis en attente', description: 'Les devis envoyés au client apparaîtront ici.' }}
            />
          </Section>
        )}
        <Section title="À finaliser">
          {toDoView.error ? (
            <ErrorState
              description={toDoView.error}
              onRetry={() => toDo.filter((c) => c.count.isError).forEach((c) => void c.count.refetch())}
            />
          ) : (
            // En attente des nombres : memes libelles sur trois colonnes, nombre en squelette (pas de saut).
            <DescriptionList
              columns={3}
              items={toDo.map((c) => ({
                label: c.label,
                value:
                  c.count.count === undefined ? (
                    <Skeleton rows={1} className="w-24 py-2.5" />
                  ) : (
                    <Button variant="tertiary" onClick={() => nav.go(c.href)}>
                      {countLabel(c.count.count, c.singular, c.plural)}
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
              <Button variant="secondary" leadingIcon={Plus} onClick={() => nav.go(newHref('devis'))}>
                Nouveau devis
              </Button>
            )}
            {showInvoices && (
              <Button variant="primary" leadingIcon={Plus} onClick={() => nav.go(newHref('factures'))}>
                Nouvelle facture
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {content}
    </Page>
  )
}
