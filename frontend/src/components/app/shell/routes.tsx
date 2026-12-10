// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Routage interne de /app/$ par correspondance de chemin (regles d'origine).
// Sans organisation, la garde affiche l'onboarding avant toute correspondance :
// aucune page metier n'est montee, donc aucun de ses appels n'est fait.
// Chaque page est remontee au changement d'organisation (key = organisation).

import { lazy, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react'
import { Construction, LayoutDashboard } from 'lucide-react'
import { EmptyState, Page, Skeleton } from '@/components/blocks'
import { initialOnboardingStep } from '@/lib/onboarding'
import { needsOnboarding } from './nav'

const ConfigApiKeysPage = lazy(() => import('@/pages/app/ConfigApiKeysPage'))
const OnboardingPage = lazy(() => import('@/pages/app/OnboardingPage'))
const OrgSettingsPage = lazy(() => import('@/pages/app/OrgSettingsPage'))
const ClientsPage = lazy(() => import('@/pages/app/ClientsPage'))
const CatalogPage = lazy(() => import('@/pages/app/CatalogPage'))
const QuotesPage = lazy(() => import('@/pages/app/QuotesPage'))
const ExecutionsPage = lazy(() => import('@/pages/app/ExecutionsPage'))
const ContractsPage = lazy(() => import('@/pages/app/ContractsPage'))
const InvoicesPage = lazy(() => import('@/pages/app/InvoicesPage'))
const ModulesPage = lazy(() => import('@/pages/app/ModulesPage'))
const InvoiceSettingsPage = lazy(() => import('@/pages/app/InvoiceSettingsPage'))
const DocumentSettingsPage = lazy(() => import('@/pages/app/DocumentSettingsPage'))
const StorageSettingsPage = lazy(() => import('@/pages/app/StorageSettingsPage'))
const ConfigAiPage = lazy(() => import('@/pages/app/ConfigAiPage'))
const ImportsPage = lazy(() => import('@/pages/app/ImportsPage'))

/** Pages exactes. */
type LazyPage = LazyExoticComponent<ComponentType>

const EXACT: Record<string, LazyPage> = {
  '/app/config/api-keys': ConfigApiKeysPage,
  '/app/config/stockage': StorageSettingsPage,
  '/app/config/documents': DocumentSettingsPage,
  '/app/config/facturation': InvoiceSettingsPage,
  '/app/config/ai': ConfigAiPage,
  '/app/org/settings': OrgSettingsPage,
  '/app/org/modules': ModulesPage,
  '/app/clients': ClientsPage,
  '/app/devis': QuotesPage,
  '/app/suivi': ExecutionsPage,
  '/app/imports': ImportsPage,
  '/app/factures': InvoicesPage,
}

/** Pages par prefixe (sous-chemins compris). */
const PREFIX: [string, LazyPage][] = [
  ['/app/catalogue', CatalogPage],
  ['/app/contrats', ContractsPage],
]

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

function PageFallback() {
  return (
    <div className="w-full p-6">
      <Skeleton rows={4} />
    </div>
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
  onOrganizationCreated: (orgId: string) => void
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
  const prefixed = PREFIX.find(([p]) => path.startsWith(p))?.[1]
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
  else content = <DashboardPlaceholder />

  return <Suspense fallback={<PageFallback />}>{content}</Suspense>
}

function DashboardPlaceholder() {
  return (
    <Page title="Tableau de bord">
      <EmptyState icon={LayoutDashboard} title="Tableau de bord" description="Les modules comptables arrivent bientôt." />
    </Page>
  )
}

function ModulePlaceholder({ title }: { title: string }) {
  return (
    <Page title={title}>
      <EmptyState icon={Construction} title={title} description="Ce module est en cours de développement." />
    </Page>
  )
}
