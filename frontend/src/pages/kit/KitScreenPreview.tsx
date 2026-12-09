// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu public /kit?ecran=devis : la VRAIE coque (AppFrame) et la VRAIE
// page Devis, alimentees par l'adaptateur factice (pages/kit/previewApi.ts)
// et un cache TanStack Query isole. Aucun appel reseau, aucune donnee reelle.
// Refuse de s'afficher ailleurs que sur /kit.

import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppFrame } from '@/components/app/shell/AppFrame'
import { toast } from '@/components/blocks'
import QuotesPage from '@/pages/app/QuotesPage'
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

export default function KitScreenPreview() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: Infinity } } }),
  )
  const [api] = useState(createPreviewApi)
  const { theme, toggle } = useThemeStore()

  if (window.location.pathname !== PREVIEW_PATH) return null

  const preview = (what: string) => toast.info(`${what} : indisponible dans l’aperçu`, 'Seul l’écran Devis est simulé.')

  return (
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <AppFrame
          path="/app/devis"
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
          <QuotesPage />
        </AppFrame>
      </ApiProvider>
    </QueryClientProvider>
  )
}
