// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etablissements actifs d'un SIREN a la creation d'un client : le choix fixe
// le SIRET et l'adresse de facturation.

import { Building2 } from 'lucide-react'
import { ChoiceList } from '@/components/blocks'
import { formatAddress, formatSiret, type CompanyDetails, type Etablissement } from '@/lib/clients'

export interface EtablissementChoiceProps {
  details: CompanyDetails
  value: string
  onChoose: (etablissement: Etablissement) => void
}

export function EtablissementChoice({ details, value, onChoose }: EtablissementChoiceProps) {
  const etabs = details.etablissements_actifs ?? []
  if (etabs.length === 0) return null
  const total = details.nombre_etablissements_actifs ?? etabs.length
  const label = `Établissements actifs (${etabs.length}${total > etabs.length ? ` sur ${total}` : ''})`
  return (
    <ChoiceList
        label={label}
        showLabel
        value={value || null}
        onValueChange={(siret) => {
          const e = etabs.find((x) => x.siret === siret)
          if (e) onChoose(e)
        }}
        choices={etabs.map((e) => ({
          value: e.siret,
          title: formatSiret(e.siret),
          description: formatAddress(e.adresse) || '—',
          meta: e.activite_principale ? `APE : ${e.activite_principale}` : undefined,
          icon: Building2,
          badges: e.siege ? [{ label: 'Siège', tone: 'brand' as const }] : [],
        }))}
    />
  )
}
