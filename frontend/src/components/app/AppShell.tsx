// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Coque de l'application (/app/$) : session, organisations, modules actifs,
// puis cadre (AppFrame) et routage par chemin (AppRoutes). Le cadre s'affiche
// sans attendre la liste des societes ; la page se monte des que la societe
// active est connue de l'appareil (docs/usine/fluidite/spec.md, B1.11).

import { useEffect, useReducer } from 'react'
import { useLocation } from '@tanstack/react-router'
import { navigate } from '@/hooks/useRoute'
import { clearAllDeviceData, getRetention, setRetention } from '@/lib/deviceCache'
import { orgSwitchHref } from '@/lib/navigation'
import { NavigationProvider, useAppNavigation, useBrowserHost, useConfirmLeave } from '@/lib/navigationContext'
import { useAuthStore } from '@/stores/authStore'
import { useModuleStore } from '@/stores/moduleStore'
import { useThemeStore } from '@/stores/themeStore'
import { AppFrame } from './shell/AppFrame'
import { AppRoutes, PageFallback, preloadPages } from './shell/routes'
import { shellContent, sidebarHrefs, type NavRules } from './shell/nav'

/** Delai apres le premier affichage avant de precharger le code des pages de la barre laterale. */
const PRELOAD_DELAY_MS = 1_000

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
  // Reglage de l'appareil pour l'utilisateur courant, relu apres chaque choix (fluidite, B2.1).
  const [, refreshRetention] = useReducer((n: number) => n + 1, 0)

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

  const activeOrg = orgs?.find((o) => o.org_id === activeOrgId) ?? orgs?.[0]
  const rules: NavRules = {
    // Cle absente = module actif (regle du moduleStore).
    isEnabled: (key) => modules[key] ?? true,
    // Permissions pas encore chargees : tout est autorise (regle du authStore).
    hasPermission: (perm) => !permissions || permissions.includes(perm),
    role: activeOrg?.role,
    isPlatformAdmin: isAdmin,
  }

  // Code des pages visibles telecharge en arriere-plan, une fois societes et modules connus.
  const navReady = orgs !== null && modulesReady
  useEffect(() => {
    if (!navReady) return
    const timer = setTimeout(() => preloadPages(sidebarHrefs(rules)), PRELOAD_DELAY_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une fois, a l'arrivee des regles de navigation
  }, [navReady])

  if (!token) return null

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
      retention={user ? getRetention(user.id) : undefined}
      onRetentionChange={
        user
          ? (r) => {
              setRetention(user.id, r)
              refreshRetention()
            }
          : undefined
      }
      onClearDeviceData={clearAllDeviceData}
      modulesReady={modulesReady}
    >
      {shellContent(orgs, activeOrgId) === 'waiting' ? (
        <PageFallback path={path} />
      ) : (
        <AppRoutes
          path={path}
          activeOrgId={activeOrgId}
          // Societes pas encore recues : la societe active de l'appareil vaut appartenance (pickActiveOrg corrige ensuite).
          hasOrgs={orgs === null || orgs.length > 0}
          isPlatformAdmin={isAdmin}
          onboardingAction={new URLSearchParams(window.location.search).get('action')}
          onOrganizationCreated={onOrganizationCreated}
        />
      )}
    </AppFrame>
  )
}
