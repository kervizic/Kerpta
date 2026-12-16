// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cadre de l'application : barre laterale (repliable en desktop, tiroir sous
// 1024 px), zone principale et notifications.

import { useEffect, type ReactNode } from 'react'
import { SidebarInset, SidebarProvider, useSidebar } from '@/components/ui/sidebar'
import { SidebarInsetTopbar } from '@/components/sidebar-app/inset-topbar'
import { Toaster } from '@/components/blocks'
import { Logo } from './Logo'
import { Sidebar, type SidebarProps } from './Sidebar'
import { AccessProvider } from './access'
import { ConnectionMention } from './ConnectionMention'

/** Sous cette largeur, la barre laterale devient un tiroir (comme l'ancien point lg). */
export const SHELL_MOBILE_BREAKPOINT = 1024

export interface AppFrameProps extends SidebarProps {
  children: ReactNode
  /** Modules de l'organisation active charges (vrai par defaut, comme l'apercu). */
  modulesReady?: boolean
  /** Navigation des pages (useAccess) ; par defaut celle de la barre laterale. */
  navigate?: (href: string) => void
}

export function AppFrame({ children, modulesReady = true, navigate, ...sidebar }: AppFrameProps) {
  return (
    <SidebarProvider mobileBreakpoint={SHELL_MOBILE_BREAKPOINT} persist={false}>
      <Sidebar {...sidebar} />
      <SidebarInset>
        <CloseDrawerOnNavigate path={sidebar.path} />
        <Topbar />
        <AccessProvider value={{ ...sidebar.rules, orgId: sidebar.activeOrgId, navigate: navigate ?? sidebar.onNavigate, modulesReady }}>
          {/* overflow-x-clip et non overflow-hidden : la barre d'actions d'un ecran colle au bas de la fenetre. */}
          <div className="flex min-w-0 flex-1 overflow-x-clip">{children}</div>
        </AccessProvider>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  )
}

function Topbar() {
  // Le logo de la barre laterale n'est plus visible : tiroir mobile ferme ou barre repliee.
  const { isMobile, open } = useSidebar()
  return (
    <SidebarInsetTopbar className="px-2">
      {(isMobile || !open) && <Logo />}
      <ConnectionMention />
    </SidebarInsetTopbar>
  )
}

/** Le tiroir mobile se ferme a chaque changement de page. */
function CloseDrawerOnNavigate({ path }: { path: string }) {
  const { setOpenMobile } = useSidebar()
  useEffect(() => setOpenMobile(false), [path, setOpenMobile])
  return null
}
