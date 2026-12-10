// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercus publics /kit?ecran=devis|factures|...|reglages-<page> : la VRAIE coque
// (AppFrame) et la VRAIE page, alimentees par l'adaptateur factice (pages/kit/previewApi.ts)
// et un cache TanStack Query isole. Aucun appel reseau, aucune donnee reelle.
// Refuse de s'afficher ailleurs que sur /kit.

import { useState } from 'react'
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
import ModulesPage from '@/pages/app/ModulesPage'
import StorageSettingsPage from '@/pages/app/StorageSettingsPage'
import ConfigApiKeysPage from '@/pages/app/ConfigApiKeysPage'
import ConfigAiPage from '@/pages/app/ConfigAiPage'
import InvoiceSettingsPage from '@/pages/app/InvoiceSettingsPage'
import DocumentSettingsPage from '@/pages/app/DocumentSettingsPage'
import OrgSettingsPage from '@/pages/app/OrgSettingsPage'
import { ApiProvider } from '@/lib/apiContext'
import type { AuthUser, OrgMembership } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import { createPreviewApi } from './previewApi'

const USER: AuthUser = { id: 'u-demo', email: 'claire.martin@exemple.fr', name: 'Claire Martin' }

const ORGS: OrgMembership[] = [
  { org_id: 'o-demo', org_name: 'Atelier Martin Rénovation', org_siret: null, org_siren: null, org_logo_url: null, org_logo_thumb: null, role: 'owner', joined_at: null },
  { org_id: 'o-demo-2', org_name: 'SCI Les Tilleuls', org_siret: null, org_siren: null, org_logo_url: null, org_logo_thumb: null, role: 'commercial', joined_at: null },
]

/** Seul chemin autorise : l'apercu ne peut pas s'activer dans /app. */
export const PREVIEW_PATH = '/kit'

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
} as const

export type PreviewScreen = keyof typeof PREVIEW_SCREENS

export default function KitScreenPreview({ screen }: { screen: PreviewScreen }) {
  const { path, label, Page } = PREVIEW_SCREENS[screen]
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } }),
  )
  const [api] = useState(createPreviewApi)
  const { theme, toggle } = useThemeStore()

  if (window.location.pathname !== PREVIEW_PATH) return null

  const preview = (what: string) => toast.info(`${what} : indisponible dans l’aperçu`, `Seul l’écran ${label} est simulé.`)

  return (
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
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
      </ApiProvider>
    </QueryClientProvider>
  )
}
