// Kerpta - Configuration TanStack Router
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { createRouter, createRoute, createRootRoute, Outlet } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
// Applique le theme enregistre des le premier rendu, y compris hors coque
import '@/stores/themeStore'
import { ShellSkeleton } from '@/components/app/shell/ShellSkeleton'

// ── Lazy imports ──────────────────────────────────────────────────────────────

const LandingPage = lazy(() => import('@/pages/LandingPage'))
const LoginPage = lazy(() => import('@/pages/LoginPage'))
const CallbackPage = lazy(() => import('@/pages/CallbackPage'))
const InvitePage = lazy(() => import('@/pages/InvitePage'))
const KitPage = lazy(() => import('@/pages/KitPage'))
const AppShell = lazy(() => import('@/components/app/AppShell'))

function LoadingScreen() {
  return (
    <div role="status" aria-label="Chargement" className="flex min-h-svh items-center justify-center bg-background">
      <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent motion-reduce:animate-none" />
    </div>
  )
}

// ── Root route ────────────────────────────────────────────────────────────────

const rootRoute = createRootRoute({
  component: () => (
    <Suspense fallback={<LoadingScreen />}>
      <Outlet />
    </Suspense>
  ),
})

// ── Routes publiques ──────────────────────────────────────────────────────────

const landingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <LandingPage />,
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: () => <LoginPage />,
})

const callbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/callback',
  component: () => <CallbackPage />,
})

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$token',
  component: function InviteRouteComponent() {
    const { token } = inviteRoute.useParams()
    return <InvitePage token={token} />
  },
})

// Kit de blocs (spec 19, etape 2) : public, hors navigation, retire a l'etape 7
const kitRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/kit',
  component: () => <KitPage />,
})

// ── Route app (layout avec sidebar) ───────────────────────────────────────────

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/app/$',
  // Cadre en squelette pendant le code de la coque : jamais de rond plein ecran sous /app (fluidite, B1.11).
  component: () => (
    <Suspense fallback={<ShellSkeleton />}>
      <AppShell />
    </Suspense>
  ),
})

// ── Route tree ────────────────────────────────────────────────────────────────

const routeTree = rootRoute.addChildren([
  landingRoute,
  loginRoute,
  callbackRoute,
  inviteRoute,
  kitRoute,
  appRoute,
])

// ── Router ────────────────────────────────────────────────────────────────────

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  // Position des listes rendue au Retour (navigation par adresse, docs/usine/navigation).
  scrollRestoration: true,
})

// Type registration
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
