// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees FICTIVES de l'apercu /kit?ecran=onboarding : recherche de structure,
// creation et demande pour rejoindre, en memoire. Branche dans previewApi.ts ;
// aucun appel reseau, aucune organisation creee. La recherche d'entreprise
// (/companies/search) est servie par previewClients.ts.

import { orgSearchQuery, type OrgSearchResult } from '@/lib/onboarding'

// SIREN invalides (cle de Luhn fausse) : ne peuvent designer aucune entreprise reelle.
const ORGS: OrgSearchResult[] = [
  { org_id: 'o-join-1', org_name: 'Menuiserie Lebrun', org_siren: '123456789' },
  { org_id: 'o-join-2', org_name: 'Lebrun Paysages', org_siren: '987654321' },
]

/** Gestionnaire des routes de l'onboarding ; `undefined` : route non geree ici. */
export function createOnboardingPreview() {
  function get(url: string, params: Record<string, unknown> | undefined): unknown {
    if (url !== '/organizations/search') return undefined
    // Comme le serveur : SIREN exact, un SIRET ramene a ses 9 premiers chiffres.
    const siren = orgSearchQuery(String(params?.q ?? ''))?.slice(0, 9)
    return siren ? ORGS.filter((o) => o.org_siren === siren) : []
  }

  function post(url: string): unknown {
    if (url === '/organizations') return { org_id: 'o-new', org_name: 'Nouvelle structure', role: 'owner' }
    if (/^\/organizations\/[^/]+\/join-requests$/.test(url)) return {}
    return undefined
  }

  return { get, post }
}
