// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Contexte de la coque (AppFrame) fourni aux pages : droits dans l'organisation
// active (role, super-admin, organisation), navigation et chargement des modules.
// L'apercu /kit passe ses propres regles fictives, les pages n'ont pas a lire le authStore.

import { createContext, useContext, type ReactNode } from 'react'
import type { NavRules } from './nav'

export interface Access extends NavRules {
  orgId: string | null
  navigate: (href: string) => void
  /** Modules de l'organisation active charges (sinon isEnabled repond tout actif). */
  modulesReady: boolean
}

const AccessContext = createContext<Access>({
  isEnabled: () => true,
  hasPermission: () => true,
  role: undefined,
  isPlatformAdmin: false,
  orgId: null,
  navigate: () => {},
  modulesReady: true,
})

export function AccessProvider({ value, children }: { value: Access; children: ReactNode }) {
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
}

export function useAccess(): Access {
  return useContext(AccessContext)
}

/** Proprietaire ou administrateur de l'organisation (reglages de l'organisation). */
export function isOrgManager(access: Access): boolean {
  return access.role === 'owner' || access.role === 'admin'
}
