// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Routage interne de /app/$ par correspondance de chemin (regles d'origine).
// Sans organisation, la garde affiche l'onboarding avant toute correspondance :
// aucune page metier n'est montee, donc aucun de ses appels n'est fait.
// Chaque page est remontee au changement d'organisation (key = organisation).

import { lazy, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react'
import { Construction } from 'lucide-react'
import { EmptyState, Page, Section, Skeleton } from '@/components/blocks'
import { initialOnboardingStep } from '@/lib/onboarding'
import { needsOnboarding, pageTitleFor } from './nav'

/** Code de chaque page, charge a la demande ; le meme import sert au prechargement (preloadPages). */
const PAGE_IMPORTS: Record<string, () => Promise<{ default: ComponentType }>> = {
  '/app': () => import('@/pages/app/DashboardPage'),
  '/app/config/api-keys': () => import('@/pages/app/ConfigApiKeysPage'),
  '/app/org/settings': () => import('@/pages/app/OrgSettingsPage'),
  '/app/clients': () => import('@/pages/app/ClientsPage'),
  '/app/catalogue': () => import('@/pages/app/CatalogPage'),
  '/app/devis': () => import('@/pages/app/QuotesPage'),
  '/app/suivi': () => import('@/pages/app/ExecutionsPage'),
  '/app/contrats': () => import('@/pages/app/ContractsPage'),
  '/app/factures': () => import('@/pages/app/InvoicesPage'),
  '/app/org/modules': () => import('@/pages/app/ModulesPage'),
  '/app/config/facturation': () => import('@/pages/app/InvoiceSettingsPage'),
  '/app/config/documents': () => import('@/pages/app/DocumentSettingsPage'),
  '/app/config/stockage': () => import('@/pages/app/StorageSettingsPage'),
  '/app/config/ai': () => import('@/pages/app/ConfigAiPage'),
  '/app/imports': () => import('@/pages/app/ImportsPage'),
}

/** Telecharge en arriere-plan le code des pages donnees (celles de la barre laterale), sans rien afficher. */
export function preloadPages(hrefs: readonly string[]): void {
  for (const href of hrefs) void PAGE_IMPORTS[href]?.().catch(() => undefined)
}

type LazyPage = LazyExoticComponent<ComponentType>

const page = (href: string): LazyPage => lazy(PAGE_IMPORTS[href])
const DashboardPage = page('/app')
const OnboardingPage = lazy(() => import('@/pages/app/OnboardingPage'))

/** Pages exactes. */
const EXACT: Record<string, LazyPage> = Object.fromEntries(
  [
    '/app/config/api-keys',
    '/app/config/stockage',
    '/app/config/documents',
    '/app/config/facturation',
    '/app/config/ai',
    '/app/org/settings',
    '/app/org/modules',
    '/app/suivi',
    '/app/imports',
  ].map((href): [string, LazyPage] => [href, page(href)]),
)

/** Pages par prefixe (sous-chemins compris). */
const PREFIX: [string, LazyPage][] = ['/app/catalogue', '/app/contrats', '/app/clients', '/app/devis', '/app/factures'].map(
  (href): [string, LazyPage] => [href, page(href)],
)

/** Modules annonces, pas encore developpes. */
const PLACEHOLDERS: [string, string][] = [
  ['/app/fournisseurs', 'Fournisseurs'],
  ['/app/devis-fournisseur', 'Devis fournisseur'],
  ['/app/bons-commande', 'Bons de commande'],
  ['/app/achats', "Factures d'achat"],
  ['/app/frais', 'Notes de frais'],
  ['/app/salaries', 'Salariés'],
  ['/app/paie', 'Bulletins de paie'],
  ['/app/journal', 'Journal'],
  ['/app/grand-livre', 'Grand livre'],
  ['/app/balance', 'Balance'],
  ['/app/tva', 'TVA'],
]

const matches = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/')

/** Pendant le telechargement du code d'une page (ou l'attente des societes) : gabarit de page titre, contenu en squelette. */
export function PageFallback({ path }: { path: string }) {
  return (
    <Page title={pageTitleFor(path)}>
      <Section>
        <Skeleton rows={4} />
      </Section>
    </Page>
  )
}

export interface AppRoutesProps {
  path: string
  activeOrgId: string | null
  hasOrgs: boolean
  isPlatformAdmin: boolean | null
  /** Etape d'onboarding demandee (?action=create|join). */
  onboardingAction: string | null
  /** Organisation creee depuis l'onboarding. */
  onOrganizationCreated: (orgId: string) => unknown
}

export function AppRoutes({
  path,
  activeOrgId,
  hasOrgs,
  isPlatformAdmin,
  onboardingAction,
  onOrganizationCreated,
}: AppRoutesProps) {
  const key = activeOrgId ?? undefined
  const Exact: LazyPage | undefined = EXACT[path]
  const prefixed = PREFIX.find(([p]) => matches(path, p))?.[1]
  const placeholder = PLACEHOLDERS.find(([p]) => matches(path, p))?.[1]

  let content: ReactNode
  if (needsOnboarding(path, hasOrgs, isPlatformAdmin) || path === '/app/onboarding')
    content = (
      // key : le selecteur change ?action= sans changer de chemin, l'etape doit repartir.
      <OnboardingPage
        key={onboardingAction ?? ''}
        initialStep={initialOnboardingStep(onboardingAction)}
        onCreated={onOrganizationCreated}
      />
    )
  else if (Exact) content = <Exact key={key} />
  else if (prefixed) {
    const Prefixed = prefixed
    content = <Prefixed key={key} />
  } else if (placeholder) content = <ModulePlaceholder title={placeholder} />
  else content = <DashboardPage key={key} />

  return <Suspense fallback={<PageFallback path={path} />}>{content}</Suspense>
}

function ModulePlaceholder({ title }: { title: string }) {
  return (
    <Page title={title}>
      <EmptyState icon={Construction} title={title} description="Ce module est en cours de développement." />
    </Page>
  )
}
