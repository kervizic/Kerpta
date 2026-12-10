// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages > Ma structure : logo, informations legales (auto / manuel par
// champ), coordonnees, regimes fiscaux, etablissement de facturation,
// associes, donnees INSEE. Sauvegarde automatique, indicateur dans l'en-tete ;
// actualisation SIRENE / INPI automatique si les donnees ont plus de 24 h.

import { useEffect, useRef } from 'react'
import { useSaveStatus } from '@/components/blocks'
import { SettingsPage } from '@/components/app/settings'
import { CompanyInfoSections } from '@/components/app/clients/CompanyInfoSections'
import { ContactSection, TaxSection } from '@/components/app/settings/org/ContactTaxSections'
import { EtablissementsSection } from '@/components/app/settings/org/EtablissementsSection'
import { LegalSection } from '@/components/app/settings/org/LegalSection'
import { LogoSection } from '@/components/app/settings/org/LogoSection'
import { ShareholdersSection } from '@/components/app/settings/org/ShareholdersSection'
import { useOrganization, useOrganizationMutations } from '@/hooks/useOrganization'
import { isEnrichmentStale } from '@/lib/organization'

export default function OrgSettingsPage() {
  const query = useOrganization()
  const { update, enrich } = useOrganizationMutations()
  const { status, track } = useSaveStatus()
  const org = query.data
  const enriched = useRef<string | null>(null)

  // Actualisation automatique, une fois par organisation, si les donnees sont perimees.
  useEffect(() => {
    if (!org || enriched.current === org.org_id) return
    enriched.current = org.org_id
    if (isEnrichmentStale(org)) enrich.mutate()
  }, [org, enrich])

  const save = (payload: Record<string, unknown>) => void track(update.mutateAsync(payload))

  return (
    <SettingsPage
      title="Ma structure"
      subtitle="Informations légales et paramètres de facturation."
      loading={query.isLoading}
      error={query.isError}
      onRetry={() => void query.refetch()}
      saveStatus={status}
    >
      {org && (
        <>
          <LogoSection org={org} />
          <LegalSection org={org} save={save} />
          <ContactSection org={org} save={save} />
          <TaxSection org={org} save={save} />
          <EtablissementsSection org={org} save={save} />
          <ShareholdersSection />
          {org.org_siren && <CompanyInfoSections siren={org.org_siren} hideIdentity />}
        </>
      )}
    </SettingsPage>
  )
}
