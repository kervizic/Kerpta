// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Barre laterale de l'application, construite sur le bloc @fluid sidebar-app :
// logo, selecteur d'organisation, navigation par sections repliables,
// configuration, profil (donnees sur cet appareil, deconnexion) et bascule clair / sombre.
// Composant de presentation : les donnees arrivent en props (AppShell,
// ou l'apercu /kit avec des donnees fictives).

import { useState } from 'react'
import { HardDrive, LogOut, Moon, Sun, Trash2 } from 'lucide-react'
import {
  Sidebar as FluidSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { DropdownLabel, DropdownSeparator, DropdownSub, DropdownSubContent, DropdownSubTrigger } from '@/components/ui/dropdown'
import { Skeleton } from '@/components/ui/skeleton'
import { MenuItem } from '@/components/ui/menu-item'
import { SidebarUserFooter } from '@/components/sidebar-app/user-footer'
import { ConfirmDialog, IconButton } from '@/components/blocks'
import type { Retention } from '@/lib/deviceData'
import type { AuthUser, OrgMembership } from '@/stores/authStore'
import type { Theme } from '@/stores/themeStore'
import { Logo } from './Logo'
import { OrgSwitcher } from './OrgSwitcher'
import { DASHBOARD_ITEM, configSections, isActivePath, visibleSections, type NavItem, type NavRules, type NavSection } from './nav'

export interface SidebarProps {
  path: string
  onNavigate: (href: string) => void
  user: AuthUser | null
  orgs: OrgMembership[] | null
  activeOrgId: string | null
  onSelectOrg: (orgId: string) => void
  rules: NavRules
  theme: Theme
  onToggleTheme: () => void
  onLogout: () => void
  /** Donnees gardees sur l'appareil (fluidite, B2.2) ; absent (apercu /kit) : pas d'entree. */
  retention?: Retention
  onRetentionChange?: (r: Retention) => void
  onClearDeviceData?: () => void
}

const RETENTION_CHOICES: readonly { value: Retention; label: string }[] = [
  { value: 'off', label: 'Désactivé' },
  { value: '1', label: '1 jour' },
  { value: '7', label: '7 jours (conseillé)' },
  { value: '30', label: '30 jours' },
]

export function Sidebar({
  path, onNavigate, user, orgs, activeOrgId, onSelectOrg, rules, theme, onToggleTheme, onLogout,
  retention, onRetentionChange, onClearDeviceData,
}: SidebarProps) {
  const { setOpenMobile } = useSidebar()
  const [confirmClear, setConfirmClear] = useState(false)
  const go = (href: string) => {
    onNavigate(href)
    setOpenMobile(false)
  }
  const hasActiveOrg = Boolean(orgs && orgs.length > 0)

  return (
    <FluidSidebar variant="sidebar">
      <SidebarHeader>
        <div className="flex h-8 items-center px-2">
          <Logo />
        </div>
        {/* Societes pas encore recues : selecteur et entrees en squelette a leur taille (fluidite, B1.11). */}
        {orgs === null ? (
          <Skeleton className="h-10 w-full" />
        ) : (
          <OrgSwitcher orgs={orgs} activeOrgId={activeOrgId} onSelect={onSelectOrg} onNavigate={go} />
        )}
      </SidebarHeader>

      <SidebarContent>
        {orgs === null && (
          <div role="status" aria-label="Chargement" className="flex flex-col gap-2 p-2">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        )}
        {rules.isPlatformAdmin === null && <p className="px-4 py-2 text-caption text-muted-foreground">Chargement…</p>}
        {hasActiveOrg && (
          <>
            <SidebarGroup>
              <SidebarMenu>
                <NavRow item={DASHBOARD_ITEM} path={path} onNavigate={go} />
              </SidebarMenu>
            </SidebarGroup>
            {visibleSections(rules).map((section) => (
              <NavGroup key={section.key} section={section} path={path} onNavigate={go} />
            ))}
          </>
        )}
        {configSections(hasActiveOrg ? rules : { ...rules, role: undefined }).map((section) => (
          <NavGroup key={section.key} section={section} path={path} onNavigate={go} />
        ))}
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-1">
          {user && (
            <SidebarUserFooter
              className="min-w-0 flex-1"
              name={user.name}
              avatar={<UserAvatar user={user} />}
              menu={
                <>
                  <DropdownLabel>{user.email}</DropdownLabel>
                  {onRetentionChange && (
                    <DropdownSub>
                      <DropdownSubTrigger index={0} icon={HardDrive} label="Données sur cet appareil" />
                      <DropdownSubContent checkedIndex={RETENTION_CHOICES.findIndex((c) => c.value === retention)}>
                        {RETENTION_CHOICES.map((c, i) => (
                          <MenuItem
                            key={c.value}
                            index={i}
                            label={c.label}
                            checked={c.value === retention}
                            onSelect={() => onRetentionChange(c.value)}
                          />
                        ))}
                        <DropdownSeparator />
                        <MenuItem
                          index={RETENTION_CHOICES.length}
                          icon={Trash2}
                          label="Effacer les données de cet appareil"
                          destructive
                          onSelect={() => setConfirmClear(true)}
                        />
                      </DropdownSubContent>
                    </DropdownSub>
                  )}
                  <MenuItem index={onRetentionChange ? 1 : 0} icon={LogOut} label="Déconnexion" onSelect={onLogout} />
                </>
              }
            />
          )}
          <IconButton
            className="ml-auto"
            label={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            icon={theme === 'dark' ? Sun : Moon}
            onClick={onToggleTheme}
          />
        </div>
        <ConfirmDialog
          open={confirmClear}
          onOpenChange={setConfirmClear}
          title="Effacer les données de cet appareil ?"
          description="Elles seront rechargées depuis le serveur."
          confirmLabel="Effacer"
          destructive
          onConfirm={() => {
            onClearDeviceData?.()
            setConfirmClear(false)
          }}
        />
      </SidebarFooter>
    </FluidSidebar>
  )
}

function NavRow({ item, path, onNavigate }: { item: NavItem; path: string; onNavigate: (href: string) => void }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton icon={item.icon} isActive={isActivePath(item.href, path)} onClick={() => onNavigate(item.href)}>
        {item.label}
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

/**
 * Section repliable. Etat memorise dans localStorage (meme cle qu'avant) ;
 * sans choix memorise, la section s'ouvre si elle contient la page active.
 * Repliee avec la page active dedans : une pastille le signale.
 */
function NavGroup({ section, path, onNavigate }: { section: NavSection; path: string; onNavigate: (href: string) => void }) {
  const hasActive = section.items.some((i) => isActivePath(i.href, path))
  const [open, setOpen] = useState(() => {
    const saved = localStorage.getItem(section.storageKey)
    return saved !== null ? saved === 'true' : hasActive
  })
  return (
    <SidebarGroup
      collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        localStorage.setItem(section.storageKey, String(next))
      }}
    >
      <SidebarGroupLabel>
        {section.label}
        {hasActive && !open && (
          <span role="img" aria-label="contient la page active" className="ml-1 inline-block size-1.5 shrink-0 rounded-full bg-primary" />
        )}
      </SidebarGroupLabel>
      {/* Repliee, la liste est masquee (hauteur 0) mais ses lignes restaient
          atteignables par Tab, focalisees sans contour visible : inert les retire. */}
      <SidebarMenu inert={!open}>
        {section.items.map((item) => (
          <NavRow key={item.href} item={item} path={path} onNavigate={onNavigate} />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}

function UserAvatar({ user }: { user: AuthUser }) {
  if (user.avatar) {
    return <img src={user.avatar} alt="" className="size-5 rounded-full bg-muted object-cover" />
  }
  return (
    <span className="flex size-5 items-center justify-center rounded-full bg-brand-bg text-caption text-brand-fg">
      {user.name.charAt(0).toUpperCase()}
    </span>
  )
}
