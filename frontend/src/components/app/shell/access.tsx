// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Droits de l'utilisateur dans l'organisation active, fournis par la coque
// (AppFrame) aux pages : role, super-admin, organisation. L'apercu /kit passe
// ses propres regles fictives, les pages n'ont pas a lire le authStore.

import { createContext, useContext, type ReactNode } from 'react'
import type { NavRules } from './nav'

export interface Access extends NavRules {
  orgId: string | null
}

const AccessContext = createContext<Access>({
  isEnabled: () => true,
  hasPermission: () => true,
  role: undefined,
  isPlatformAdmin: false,
  orgId: null,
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
