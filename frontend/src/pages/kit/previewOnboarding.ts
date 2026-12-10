// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees FICTIVES de l'apercu /kit?ecran=onboarding : recherche de structure,
// creation et demande pour rejoindre, en memoire. Branche dans previewApi.ts ;
// aucun appel reseau, aucune organisation creee. La recherche d'entreprise
// (/companies/search) est servie par previewClients.ts.

import type { OrgSearchResult } from '@/lib/onboarding'

// SIREN invalides (cle de Luhn fausse) : ne peuvent designer aucune entreprise reelle.
const ORGS: OrgSearchResult[] = [
  { org_id: 'o-join-1', org_name: 'Menuiserie Lebrun', org_siret: null, org_siren: '123456789' },
  { org_id: 'o-join-2', org_name: 'Lebrun Paysages', org_siret: null, org_siren: '987654321' },
  { org_id: 'o-join-3', org_name: 'Cabinet Morel Conseil', org_siret: null, org_siren: null },
]

/** Gestionnaire des routes de l'onboarding ; `undefined` : route non geree ici. */
export function createOnboardingPreview() {
  function get(url: string, params: Record<string, unknown> | undefined): unknown {
    if (url !== '/organizations/search') return undefined
    const q = String(params?.q ?? '').toLowerCase()
    return ORGS.filter((o) => o.org_name.toLowerCase().includes(q) || (o.org_siren ?? '').includes(q))
  }

  function post(url: string): unknown {
    if (url === '/organizations') return { org_id: 'o-new', org_name: 'Nouvelle structure', role: 'owner' }
    if (/^\/organizations\/[^/]+\/join-requests$/.test(url)) return {}
    return undefined
  }

  return { get, post }
}
