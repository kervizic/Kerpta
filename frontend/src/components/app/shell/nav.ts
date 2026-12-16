// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Navigation de l'application : entrees, sections et regles de visibilite
// (modules actifs, permissions, role dans l'organisation, super-admin).
// Reprise a l'identique de l'ancienne AppSidebar.

import {
  Banknote,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Briefcase,
  Building,
  ClipboardList,
  CreditCard,
  FileDown,
  FileText,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Package,
  Percent,
  Receipt,
  Scale,
  Settings,
  Settings2,
  ShoppingCart,
  Sparkles,
  Truck,
  UserCheck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  moduleKey?: string
  permissionKey?: string
}

export interface NavSection {
  key: string
  label: string
  icon: LucideIcon
  /** Cle localStorage de l'etat ouvert / replie. */
  storageKey: string
  /** Module de section (masque toute la section si desactive). */
  moduleKey?: string
  items: NavItem[]
}

export const DASHBOARD_ITEM: NavItem = { label: 'Tableau de bord', href: '/app', icon: LayoutDashboard }

export const BUSINESS_SECTIONS: NavSection[] = [
  {
    key: 'ventes',
    label: 'Ventes',
    icon: Briefcase,
    storageKey: 'sidebar-ventes',
    moduleKey: 'ventes',
    items: [
      { label: 'Clients', href: '/app/clients', icon: UserRound, moduleKey: 'ventes.clients', permissionKey: 'quotes:read' },
      { label: 'Catalogue', href: '/app/catalogue', icon: Package, moduleKey: 'ventes.catalogue', permissionKey: 'quotes:read' },
      { label: 'Devis', href: '/app/devis', icon: FileText, moduleKey: 'ventes.devis', permissionKey: 'quotes:read' },
      { label: 'Suivi', href: '/app/suivi', icon: ClipboardList, moduleKey: 'ventes.commandes', permissionKey: 'orders:read' },
      { label: 'Contrats', href: '/app/contrats', icon: Briefcase, moduleKey: 'ventes.contrats', permissionKey: 'contracts:read' },
      { label: 'Factures', href: '/app/factures', icon: Receipt, moduleKey: 'ventes.factures', permissionKey: 'invoices:read' },
      { label: 'Import IA', href: '/app/imports', icon: Sparkles, permissionKey: 'imports:read' },
    ],
  },
  {
    key: 'achats',
    label: 'Achats',
    icon: ShoppingCart,
    storageKey: 'sidebar-achats',
    moduleKey: 'achats',
    items: [
      { label: 'Fournisseurs', href: '/app/fournisseurs', icon: Truck, moduleKey: 'achats.fournisseurs', permissionKey: 'purchases:read' },
      { label: 'Devis fournisseur', href: '/app/devis-fournisseur', icon: FileText, moduleKey: 'achats.devis', permissionKey: 'purchases:read' },
      { label: 'Bons de commande', href: '/app/bons-commande', icon: ClipboardList, moduleKey: 'achats.bons_commande', permissionKey: 'purchases:read' },
      { label: 'Factures fournisseur', href: '/app/achats', icon: FileDown, moduleKey: 'achats.factures', permissionKey: 'purchases:read' },
    ],
  },
  {
    key: 'rh',
    label: 'RH',
    icon: Users,
    storageKey: 'sidebar-rh',
    moduleKey: 'rh',
    items: [
      { label: 'Salariés', href: '/app/salaries', icon: UserCheck, moduleKey: 'rh.salaries' },
      { label: 'Bulletins de paie', href: '/app/paie', icon: Banknote, moduleKey: 'rh.paie' },
      { label: 'Notes de frais', href: '/app/frais', icon: Wallet, moduleKey: 'rh.frais' },
    ],
  },
  {
    key: 'compta',
    label: 'Comptabilité',
    icon: BarChart3,
    storageKey: 'sidebar-compta',
    moduleKey: 'compta',
    items: [
      { label: 'Journal', href: '/app/journal', icon: BookOpen, moduleKey: 'compta.journal', permissionKey: 'accounting:read' },
      { label: 'Grand livre', href: '/app/grand-livre', icon: Library, moduleKey: 'compta.grand_livre', permissionKey: 'accounting:read' },
      { label: 'Balance', href: '/app/balance', icon: Scale, moduleKey: 'compta.balance', permissionKey: 'accounting:read' },
      { label: 'TVA', href: '/app/tva', icon: Percent, moduleKey: 'compta.tva', permissionKey: 'accounting:read' },
    ],
  },
]

const ORG_CONFIG_ITEMS: NavItem[] = [
  { label: 'Ma structure', href: '/app/org/settings', icon: Building },
  { label: 'Documents', href: '/app/config/documents', icon: FileText },
  { label: 'Vente', href: '/app/config/facturation', icon: CreditCard },
  { label: 'Stockage', href: '/app/config/stockage', icon: HardDrive },
  { label: 'Modules', href: '/app/org/modules', icon: LayoutGrid },
]

const KERPTA_CONFIG_ITEMS: NavItem[] = [
  { label: 'Clés API', href: '/app/config/api-keys', icon: KeyRound },
  { label: 'Intelligence Artificielle', href: '/app/config/ai', icon: BrainCircuit },
]

/** Entree active : chemin exact, ou sous-chemin (sauf le tableau de bord, exact seulement). */
export function isActivePath(href: string, path: string): boolean {
  if (href === '/app') return path === '/app'
  return path === href || path.startsWith(href + '/')
}

export interface NavRules {
  isEnabled: (moduleKey: string) => boolean
  hasPermission: (permission: string) => boolean
  /** Role dans l'organisation active (owner, admin, commercial...). */
  role: string | undefined
  /** Super-admin de la plateforme (null = pas encore connu). */
  isPlatformAdmin: boolean | null
}

/** Sections metier visibles : module de section actif, entrees filtrees, sections vides retirees. */
export function visibleSections({ isEnabled, hasPermission }: NavRules): NavSection[] {
  return BUSINESS_SECTIONS.flatMap((section) => {
    if (section.moduleKey && !isEnabled(section.moduleKey)) return []
    const items = section.items.filter(
      (i) => (!i.moduleKey || isEnabled(i.moduleKey)) && (!i.permissionKey || hasPermission(i.permissionKey)),
    )
    return items.length > 0 ? [{ ...section, items }] : []
  })
}

/** Entree metier visible avec ces regles (module, permission). */
export function isNavItemVisible(rules: NavRules, href: string): boolean {
  return visibleSections(rules).some((s) => s.items.some((i) => i.href === href))
}

/** Sans organisation, seul l'onboarding s'affiche ; le super-admin garde les pages Config Kerpta, qui n'en dependent pas. */
export function needsOnboarding(path: string, hasOrgs: boolean, isPlatformAdmin: boolean | null): boolean {
  if (hasOrgs) return false
  return !(isPlatformAdmin && KERPTA_CONFIG_ITEMS.some((i) => i.href === path))
}

/** Sections de configuration : organisation (proprietaire ou admin ; Modules au proprietaire seul) et Kerpta (super-admin). */
export function configSections({ role, isPlatformAdmin }: NavRules): NavSection[] {
  const sections: NavSection[] = []
  if (role === 'owner' || role === 'admin') {
    sections.push({
      key: 'config-org',
      label: 'Configuration',
      icon: Settings,
      storageKey: 'sidebar-config-org',
      items: role === 'owner' ? ORG_CONFIG_ITEMS : ORG_CONFIG_ITEMS.filter((i) => i.href !== '/app/org/modules'),
    })
  }
  if (isPlatformAdmin) {
    sections.push({
      key: 'config-kerpta',
      label: 'Config Kerpta',
      icon: Settings2,
      storageKey: 'sidebar-config-kerpta',
      items: KERPTA_CONFIG_ITEMS,
    })
  }
  return sections
}

const ALL_ITEMS: NavItem[] = [...BUSINESS_SECTIONS.flatMap((s) => s.items), ...ORG_CONFIG_ITEMS, ...KERPTA_CONFIG_ITEMS]

/** Titre de la section d'un chemin pour le gabarit d'attente : libelle de la barre laterale ou du module annonce ; « Tableau de bord » par defaut. */
export function pageTitleFor(path: string): string {
  return ALL_ITEMS.find((i) => isActivePath(i.href, path))?.label ?? DASHBOARD_ITEM.label
}

/** Chemins des pages visibles dans la barre laterale (tableau de bord, sections, configuration), pour le prechargement du code. */
export function sidebarHrefs(rules: NavRules): string[] {
  return [DASHBOARD_ITEM, ...[...visibleSections(rules), ...configSections(rules)].flatMap((s) => s.items)].map((i) => i.href)
}

/** 'routes' : la page peut se monter (societes connues, ou societe active connue de l'appareil) ; 'waiting' : gabarit d'attente. */
export function shellContent(orgs: readonly unknown[] | null, activeOrgId: string | null): 'routes' | 'waiting' {
  return orgs !== null || activeOrgId ? 'routes' : 'waiting'
}
