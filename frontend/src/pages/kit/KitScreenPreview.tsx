// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercus publics /kit?ecran=devis|factures|...|reglages-<page>|onboarding|tableau-de-bord :
// la VRAIE coque (AppFrame) et la VRAIE page, alimentees par l'adaptateur factice
// (pages/kit/previewApi.ts) et un cache TanStack Query isole. Aucun appel reseau, aucune
// donnee reelle. Les ecrans de la navigation (PREVIEW_PATHS) se relient entre eux a l'adresse
// /kit?ecran=<ecran>&adresse=<adresse de l'application> ; tout autre lien interne : un message.
// Etat choisi par &etat= (onboarding : choix, creation, rejoindre ; tableau de bord : documents,
// vide, erreur). Refuse de s'afficher ailleurs que sur /kit.

import { useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppFrame } from '@/components/app/shell/AppFrame'
import { toast } from '@/components/blocks'
import CatalogPage from '@/pages/app/CatalogPage'
import ClientsPage from '@/pages/app/ClientsPage'
import ImportsPage from '@/pages/app/ImportsPage'
import ContractsPage from '@/pages/app/ContractsPage'
import ExecutionsPage from '@/pages/app/ExecutionsPage'
import InvoicesPage from '@/pages/app/InvoicesPage'
import QuotesPage from '@/pages/app/QuotesPage'
import DashboardPage from '@/pages/app/DashboardPage'
import OnboardingPage from '@/pages/app/OnboardingPage'
import ModulesPage from '@/pages/app/ModulesPage'
import StorageSettingsPage from '@/pages/app/StorageSettingsPage'
import ConfigApiKeysPage from '@/pages/app/ConfigApiKeysPage'
import ConfigAiPage from '@/pages/app/ConfigAiPage'
import InvoiceSettingsPage from '@/pages/app/InvoiceSettingsPage'
import DocumentSettingsPage from '@/pages/app/DocumentSettingsPage'
import OrgSettingsPage from '@/pages/app/OrgSettingsPage'
import { ApiProvider, type ApiAdapter } from '@/lib/apiContext'
import { NavigationProvider, useAppNavigation, useBrowserHost, type HrefMapping } from '@/lib/navigationContext'
import type { OnboardingStep } from '@/lib/onboarding'
import type { AuthUser, OrgMembership } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import { PREVIEW_PATH, PREVIEW_PATHS, pickState, previewAppHref, previewHref } from './preview'
import { createPreviewApi } from './previewApi'
import { PreviewLinkGuard } from './PreviewLinkGuard'

const USER: AuthUser = { id: 'u-demo', email: 'claire.martin@exemple.fr', name: 'Claire Martin' }

const ORGS: OrgMembership[] = [
  { org_id: 'o-demo', org_name: 'Atelier Martin Rénovation', org_siret: null, org_siren: null, org_logo_url: null, org_logo_thumb: null, role: 'owner', joined_at: null },
  { org_id: 'o-demo-2', org_name: 'SCI Les Tilleuls', org_siret: null, org_siren: null, org_logo_url: null, org_logo_thumb: null, role: 'commercial', joined_at: null },
]

const etat = () => new URLSearchParams(window.location.search).get('etat')

/** Onboarding : etape de depart selon &etat= (choix par defaut). */
const ONBOARDING_STEPS: Record<string, OnboardingStep> = { choix: 'choice', creation: 'create', rejoindre: 'join' }

function OnboardingPreview() {
  return (
    <OnboardingPage
      initialStep={pickState(ONBOARDING_STEPS, etat())}
      onCreated={() => toast.info('Structure créée (simulation)', 'Aperçu : aucune organisation n’est créée ni activée.')}
    />
  )
}

/** Remplace la reponse des listes `urls` (les autres routes restent simulees normalement). */
function overrideLists(api: ApiAdapter, urls: string[], reply: () => Promise<unknown>): ApiAdapter {
  return {
    ...api,
    get: <T,>(url: string, params?: Record<string, unknown>) => (urls.includes(url) ? (reply() as Promise<T>) : api.get<T>(url, params)),
  }
}

const EMPTY_LIST = { items: [], total: 0, page: 1, page_size: 25, total_pages: 1 }

/** Tableau de bord selon &etat= : documents (defaut), vide, erreur (/invoices refuse, /quotes normal). */
const DASHBOARD_STATES: Record<string, (api: ApiAdapter) => ApiAdapter> = {
  documents: (api) => api,
  vide: (api) => overrideLists(api, ['/invoices', '/quotes'], () => Promise.resolve(EMPTY_LIST)),
  erreur: (api) => overrideLists(api, ['/invoices'], () => Promise.reject(new Error('Aperçu : erreur simulée'))),
}

/** Ecrans simules : valeur de ?ecran= -> chemin affiche dans la coque et page. */
export const PREVIEW_SCREENS = {
  devis: { path: PREVIEW_PATHS.devis, Page: QuotesPage },
  factures: { path: PREVIEW_PATHS.factures, Page: InvoicesPage },
  suivi: { path: PREVIEW_PATHS.suivi, Page: ExecutionsPage },
  contrats: { path: PREVIEW_PATHS.contrats, Page: ContractsPage },
  clients: { path: PREVIEW_PATHS.clients, Page: ClientsPage },
  catalogue: { path: '/app/catalogue', Page: CatalogPage },
  imports: { path: '/app/imports', Page: ImportsPage },
  'reglages-modules': { path: '/app/org/modules', Page: ModulesPage },
  'reglages-stockage': { path: '/app/config/stockage', Page: StorageSettingsPage },
  'reglages-cles-api': { path: '/app/config/api-keys', Page: ConfigApiKeysPage },
  'reglages-structure': { path: '/app/org/settings', Page: OrgSettingsPage },
  'reglages-vente': { path: '/app/config/facturation', Page: InvoiceSettingsPage },
  'reglages-documents': { path: '/app/config/documents', Page: DocumentSettingsPage },
  'reglages-ia': { path: '/app/config/ai', Page: ConfigAiPage },
  onboarding: { path: '/app/onboarding', Page: OnboardingPreview },
  'tableau-de-bord': { path: PREVIEW_PATHS['tableau-de-bord'], Page: DashboardPage },
} as const

export type PreviewScreen = keyof typeof PREVIEW_SCREENS

const unavailable = (what: string) => toast.info(`${what} : indisponible dans l’aperçu`)

/** Ecran affiche : celui de ?ecran= s'il est simule, sinon celui de l'ouverture. */
function screenOf(search: string, initial: PreviewScreen): PreviewScreen {
  const ecran = new URLSearchParams(search).get('ecran') ?? ''
  return Object.hasOwn(PREVIEW_SCREENS, ecran) ? (ecran as PreviewScreen) : initial
}

/** Navigation entre apercus par le vrai historique (Retour et Suivant du navigateur) : ecrans de la
 * navigation a l'adresse de &adresse=, autres ecrans a leur chemin fixe ; ailleurs, un message. */
function previewMapping(initial: PreviewScreen): HrefMapping {
  return {
    appHref: (search) =>
      Object.hasOwn(PREVIEW_PATHS, new URLSearchParams(search).get('ecran') ?? '')
        ? previewAppHref(search)
        : PREVIEW_SCREENS[screenOf(search, initial)].path,
    realHref: previewHref,
    unavailable: (appHref) => unavailable(`Navigation vers ${appHref}`),
  }
}

/** Coque de l'apercu : barre laterale et liens de page passent par la navigation de l'apercu. */
function PreviewFrame({ children }: { children: ReactNode }) {
  const nav = useAppNavigation()
  const { theme, toggle } = useThemeStore()
  return (
    <AppFrame
      path={nav.pathname}
      onNavigate={(href) => nav.go(href, { fresh: true })}
      navigate={(href) => nav.go(href)}
      user={USER}
      orgs={ORGS}
      activeOrgId="o-demo"
      onSelectOrg={() => unavailable('Changement d’organisation')}
      rules={{ isEnabled: () => true, hasPermission: () => true, role: 'owner', isPlatformAdmin: true }}
      theme={theme}
      onToggleTheme={toggle}
      onLogout={() => unavailable('Déconnexion')}
    >
      {children}
    </AppFrame>
  )
}

export default function KitScreenPreview({ screen }: { screen: PreviewScreen }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } }),
  )
  const [api] = useState(() =>
    screen === 'tableau-de-bord' ? pickState(DASHBOARD_STATES, etat())(createPreviewApi()) : createPreviewApi(),
  )
  const [mapping] = useState(() => previewMapping(screen))
  const host = useBrowserHost(mapping)

  if (window.location.pathname !== PREVIEW_PATH) return null

  const { Page } = PREVIEW_SCREENS[screenOf(window.location.search, screen)]

  return (
    <PreviewLinkGuard>
      <QueryClientProvider client={client}>
        <ApiProvider api={api}>
          <NavigationProvider host={host}>
            <PreviewFrame>
              <Page />
            </PreviewFrame>
          </NavigationProvider>
        </ApiProvider>
      </QueryClientProvider>
    </PreviewLinkGuard>
  )
}
