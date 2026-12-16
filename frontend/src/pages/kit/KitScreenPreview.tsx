// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercus publics /kit?ecran=devis|factures|...|reglages-<page>|onboarding|tableau-de-bord :
// la VRAIE coque (AppFrame) et la VRAIE page, alimentees par l'adaptateur factice
// (pages/kit/previewApi.ts) et un cache TanStack Query isole. Aucun appel reseau, aucune
// donnee reelle, liens internes neutralises. Etat choisi par &etat= (onboarding : choix,
// creation, rejoindre ; tableau de bord : documents, vide, erreur). Refuse de s'afficher
// ailleurs que sur /kit.

import { useMemo, useState } from 'react'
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
import type { EntryState } from '@/lib/navigation'
import { NavigationProvider, type NavigationHost } from '@/lib/navigationContext'
import type { OnboardingStep } from '@/lib/onboarding'
import type { AuthUser, OrgMembership } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import { PREVIEW_PATH, pickState } from './preview'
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
  devis: { path: '/app/devis', label: 'Devis', Page: QuotesPage },
  factures: { path: '/app/factures', label: 'Factures', Page: InvoicesPage },
  suivi: { path: '/app/suivi', label: 'Suivi', Page: ExecutionsPage },
  contrats: { path: '/app/contrats', label: 'Contrats', Page: ContractsPage },
  clients: { path: '/app/clients', label: 'Clients', Page: ClientsPage },
  catalogue: { path: '/app/catalogue', label: 'Catalogue', Page: CatalogPage },
  imports: { path: '/app/imports', label: 'Import IA', Page: ImportsPage },
  'reglages-modules': { path: '/app/org/modules', label: 'Modules', Page: ModulesPage },
  'reglages-stockage': { path: '/app/config/stockage', label: 'Stockage', Page: StorageSettingsPage },
  'reglages-cles-api': { path: '/app/config/api-keys', label: 'Clés API', Page: ConfigApiKeysPage },
  'reglages-structure': { path: '/app/org/settings', label: 'Ma structure', Page: OrgSettingsPage },
  'reglages-vente': { path: '/app/config/facturation', label: 'Vente', Page: InvoiceSettingsPage },
  'reglages-documents': { path: '/app/config/documents', label: 'Documents', Page: DocumentSettingsPage },
  'reglages-ia': { path: '/app/config/ai', label: 'Intelligence artificielle', Page: ConfigAiPage },
  onboarding: { path: '/app/onboarding', label: 'Onboarding', Page: OnboardingPreview },
  'tableau-de-bord': { path: '/app', label: 'Tableau de bord', Page: DashboardPage },
} as const

export type PreviewScreen = keyof typeof PREVIEW_SCREENS

/** Historique simule, limite aux adresses de l'ecran (sa liste, ses objets) ; les liens vers ailleurs restent
 * neutralises par PreviewLinkGuard. Hote minimal : les liens entre ecrans d'apercu viennent ensuite (plan, T7). */
function usePreviewHost(path: string): NavigationHost {
  const [entries, setEntries] = useState<{ href: string; state: EntryState }[]>([{ href: path, state: {} }])
  const { href, state } = entries[entries.length - 1]
  return useMemo(() => {
    const inScreen = (to: string) => {
      const p = to.split('?')[0]
      return p === path || (path !== '/app' && p.startsWith(path + '/'))
    }
    const [pathname, query] = href.split('?')
    return {
      pathname,
      search: query ? `?${query}` : '',
      state,
      push: (to, next) => {
        if (inScreen(to)) setEntries((e) => [...e, { href: to, state: next }])
      },
      replace: (to, next) => {
        if (inScreen(to)) setEntries((e) => [...e.slice(0, -1), { href: to, state: next }])
      },
      back: () => setEntries((e) => (e.length > 1 ? e.slice(0, -1) : e)),
      hrefFor: (to) => to,
    }
  }, [path, href, state])
}

export default function KitScreenPreview({ screen }: { screen: PreviewScreen }) {
  const { path, label, Page } = PREVIEW_SCREENS[screen]
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } }),
  )
  const [api] = useState(() =>
    screen === 'tableau-de-bord' ? pickState(DASHBOARD_STATES, etat())(createPreviewApi()) : createPreviewApi(),
  )
  const { theme, toggle } = useThemeStore()
  const host = usePreviewHost(path)

  if (window.location.pathname !== PREVIEW_PATH) return null

  const preview = (what: string) => toast.info(`${what} : indisponible dans l’aperçu`, `Seul l’écran ${label} est simulé.`)

  return (
    <PreviewLinkGuard>
      <QueryClientProvider client={client}>
        <ApiProvider api={api}>
          <NavigationProvider host={host}>
            <AppFrame
              path={path}
              onNavigate={(href) => preview(`Navigation vers ${href}`)}
              user={USER}
              orgs={ORGS}
              activeOrgId="o-demo"
              onSelectOrg={() => preview('Changement d’organisation')}
              rules={{ isEnabled: () => true, hasPermission: () => true, role: 'owner', isPlatformAdmin: true }}
              theme={theme}
              onToggleTheme={toggle}
              onLogout={() => preview('Déconnexion')}
            >
              <Page />
            </AppFrame>
          </NavigationProvider>
        </ApiProvider>
      </QueryClientProvider>
    </PreviewLinkGuard>
  )
}
