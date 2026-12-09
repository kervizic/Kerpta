// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Organisation active, inscrite dans chaque cle de cache TanStack Query :
// deux organisations ne partagent jamais une donnee en cache.

import { useAuthStore } from '@/stores/authStore'

export function useOrgScope(): string | null {
  return useAuthStore((s) => s.activeOrgId)
}

/** Role de l'utilisateur dans l'organisation active (undefined si inconnu). */
export function useActiveOrgRole(): string | undefined {
  return useAuthStore((s) => s.orgs?.find((o) => o.org_id === s.activeOrgId)?.role)
}
