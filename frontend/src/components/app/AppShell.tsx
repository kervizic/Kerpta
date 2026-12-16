// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Coque de l'application (/app/$) : session, organisations, modules actifs,
// puis cadre (AppFrame) et routage par chemin (AppRoutes).

import { useEffect } from 'react'
import { useLocation } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { navigate } from '@/hooks/useRoute'
import { orgSwitchHref } from '@/lib/navigation'
import { NavigationProvider, useAppNavigation, useBrowserHost, useConfirmLeave } from '@/lib/navigationContext'
import { useAuthStore } from '@/stores/authStore'
import { useModuleStore } from '@/stores/moduleStore'
import { useThemeStore } from '@/stores/themeStore'
import { AppFrame } from './shell/AppFrame'
import { AppRoutes } from './shell/routes'
import type { NavRules } from './shell/nav'

export default function AppShell() {
  return (
    <NavigationProvider host={useBrowserHost()}>
      <Shell />
    </NavigationProvider>
  )
}

function Shell() {
  const { pathname: path } = useLocation()
  const nav = useAppNavigation()
  const confirmLeave = useConfirmLeave()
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

  // Changement d'organisation (N6, G) : liste de la section, sans filtre ; les identifiants de l'adresse sont ceux de l'organisation quittee.
  const selectOrg = async (orgId: string) => {
    if (!(await confirmLeave())) return
    setActiveOrg(orgId)
    const href = orgSwitchHref(nav.pathname)
    if (href !== nav.pathname + nav.search) nav.go(href, { replace: true, fresh: true, force: true })
  }

  // Deconnexion (N6, D20) : question si l'ecran est modifie.
  const logOut = async () => {
    if (await confirmLeave()) logout()
  }

  // L'organisation creee devient active (P6), puis arrivee sur le tableau de bord.
  const onOrganizationCreated = async (orgId: string) => {
    await fetchOrgs(orgId)
    navigate('/app')
  }

  // Session : sans jeton, retour a la connexion sans question (D20) ; sinon profil et organisations.
  useEffect(() => {
    if (!token) {
      navigate('/login', { ignoreBlocker: true })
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
      onNavigate={(href) => nav.go(href, { fresh: true })}
      navigate={(href) => nav.go(href)}
      user={user}
      orgs={orgs}
      activeOrgId={activeOrgId}
      onSelectOrg={(orgId) => void selectOrg(orgId)}
      rules={rules}
      theme={theme}
      onToggleTheme={toggleTheme}
      onLogout={() => void logOut()}
      modulesReady={modulesReady}
    >
      <AppRoutes
        path={path}
        activeOrgId={activeOrgId}
        hasOrgs={orgs.length > 0}
        isPlatformAdmin={isAdmin}
        onboardingAction={new URLSearchParams(window.location.search).get('action')}
        onOrganizationCreated={onOrganizationCreated}
      />
    </AppFrame>
  )
}
