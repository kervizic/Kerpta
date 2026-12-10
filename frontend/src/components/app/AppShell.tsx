// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Coque de l'application (/app/$) : session, organisations, modules actifs,
// puis cadre (AppFrame) et routage par chemin (AppRoutes).

import { useEffect } from 'react'
import { useLocation } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { navigate } from '@/hooks/useRoute'
import { useAuthStore } from '@/stores/authStore'
import { useModuleStore } from '@/stores/moduleStore'
import { useThemeStore } from '@/stores/themeStore'
import { AppFrame } from './shell/AppFrame'
import { AppRoutes } from './shell/routes'
import type { NavRules } from './shell/nav'

export default function AppShell() {
  const { pathname: path } = useLocation()
  const token = useAuthStore((s) => s.token)
  const user = useAuthStore((s) => s.user)
  const orgs = useAuthStore((s) => s.orgs)
  const activeOrgId = useAuthStore((s) => s.activeOrgId)
  const isAdmin = useAuthStore((s) => s.isAdmin)
  const permissions = useAuthStore((s) => s.permissions)
  const { fetchMe, fetchOrgs, setActiveOrg, logout } = useAuthStore.getState()
  const modules = useModuleStore((s) => s.config)
  const loadModules = useModuleStore((s) => s.loadModules)
  const modulesReady = useModuleStore((s) => s.orgId === activeOrgId && !s.loading)
  const { theme, toggle: toggleTheme } = useThemeStore()

  // L'organisation creee devient active (P6), puis arrivee sur le tableau de bord.
  const onOrganizationCreated = async (orgId: string) => {
    await fetchOrgs(orgId)
    navigate('/app')
  }

  // Session : sans jeton, retour a la connexion ; sinon profil et organisations.
  useEffect(() => {
    if (!token) {
      navigate('/login')
      return
    }
    void fetchMe()
    void fetchOrgs()
  }, [token, fetchMe, fetchOrgs])

  // Modules actifs de l'organisation courante.
  useEffect(() => {
    if (activeOrgId) void loadModules(activeOrgId)
  }, [activeOrgId, loadModules])

  if (!token) return null

  if (orgs === null) {
    return (
      <div role="status" aria-label="Chargement" className="flex min-h-svh items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" strokeWidth={1.5} aria-hidden />
      </div>
    )
  }

  const activeOrg = orgs.find((o) => o.org_id === activeOrgId) ?? orgs[0]
  const rules: NavRules = {
    // Cle absente = module actif (regle du moduleStore).
    isEnabled: (key) => modules[key] ?? true,
    // Permissions pas encore chargees : tout est autorise (regle du authStore).
    hasPermission: (perm) => !permissions || permissions.includes(perm),
    role: activeOrg?.role,
    isPlatformAdmin: isAdmin,
  }

  return (
    <AppFrame
      path={path}
      onNavigate={navigate}
      user={user}
      orgs={orgs}
      activeOrgId={activeOrgId}
      onSelectOrg={setActiveOrg}
      rules={rules}
      theme={theme}
      onToggleTheme={toggleTheme}
      onLogout={logout}
      modulesReady={modulesReady}
    >
      <AppRoutes
        path={path}
        activeOrgId={activeOrgId}
        hasOrgs={orgs.length > 0}
        isPlatformAdmin={isAdmin}
        onboardingAction={new URLSearchParams(window.location.search).get('action')}
        onOrganizationCreated={(orgId) => void onOrganizationCreated(orgId)}
      />
    </AppFrame>
  )
}
