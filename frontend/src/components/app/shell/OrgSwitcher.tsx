// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Selecteur d'organisation de la barre laterale (bloc @fluid workspace-header).

import { Building2, Users } from 'lucide-react'
import { DropdownLabel, DropdownSeparator } from '@/components/ui/dropdown'
import { MenuItem } from '@/components/ui/menu-item'
import { SidebarWorkspaceHeader, WorkspaceTile } from '@/components/sidebar-app/workspace-header'
import type { OrgMembership } from '@/stores/authStore'

const ROLE_LABELS: Record<string, string> = {
  owner: 'Propriétaire',
  admin: 'Administrateur',
  commercial: 'Commercial',
  accountant: 'Comptable',
  member: 'Membre',
}

export function roleLabel(role: string | undefined): string {
  if (!role) return ''
  return ROLE_LABELS[role] ?? role.charAt(0).toUpperCase() + role.slice(1)
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

function OrgTile({ org }: { org: OrgMembership | undefined }) {
  if (org?.org_logo_thumb) {
    return <img src={org.org_logo_thumb} alt="" className="size-5 rounded-md bg-background object-contain" />
  }
  return <WorkspaceTile>{org ? initials(org.org_name) : '?'}</WorkspaceTile>
}

export interface OrgSwitcherProps {
  orgs: OrgMembership[]
  activeOrgId: string | null
  onSelect: (orgId: string) => void
  onNavigate: (href: string) => void
}

export function OrgSwitcher({ orgs, activeOrgId, onSelect, onNavigate }: OrgSwitcherProps) {
  if (orgs.length === 0) {
    return <SidebarWorkspaceHeader name="Aucune organisation" tile={<OrgTile org={undefined} />} />
  }
  const active = orgs.find((o) => o.org_id === activeOrgId) ?? orgs[0]
  const checkedIndex = Math.max(0, orgs.findIndex((o) => o.org_id === active.org_id))
  return (
    <SidebarWorkspaceHeader
      name={active.org_name}
      tile={<OrgTile org={active} />}
      checkedIndex={checkedIndex}
      menu={
        <>
          <DropdownLabel>Votre rôle : {roleLabel(active.role)}</DropdownLabel>
          {orgs.map((o, i) => (
            <MenuItem
              key={o.org_id}
              index={i}
              label={o.org_name}
              checked={o.org_id === active.org_id}
              onSelect={() => onSelect(o.org_id)}
            />
          ))}
          <DropdownSeparator />
          <MenuItem index={orgs.length} icon={Building2} label="Créer une structure" onSelect={() => onNavigate('/app/onboarding?action=create')} />
          <MenuItem index={orgs.length + 1} icon={Users} label="Rejoindre une structure" onSelect={() => onNavigate('/app/onboarding?action=join')} />
        </>
      }
    />
  )
}
