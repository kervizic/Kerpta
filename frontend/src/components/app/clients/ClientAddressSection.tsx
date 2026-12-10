// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Adresse de facturation de la fiche client. Entreprise : etablissement a
// facturer choisi parmi les etablissements INSEE du SIREN (SIRET + adresse),
// ou saisie libre (SIRET efface). Particulier : adresse saisie directement.
// Chaque modification est enregistree aussitot (PATCH /clients/{id}).

import { useState } from 'react'
import { Building2, Pencil } from 'lucide-react'
import { Button, ChoiceList, CommitInput, DescriptionList, Field, FieldGrid, Section, Skeleton, type Choice } from '@/components/blocks'
import { useCompany } from '@/hooks/useClients'
import {
  etablissementToBillingAddress,
  formatAddress,
  formatSiret,
  isEtablissementClosed,
  type ClientAddress,
  type ClientDetail,
} from '@/lib/clients'

const FREE = '__free__'

export interface ClientAddressSectionProps {
  client: ClientDetail
  onSave: (patch: Record<string, unknown>) => void
}

/** Champs d'adresse, enregistres un par un dans billing_address. */
function AddressFields({ client, onSave, withCountry }: ClientAddressSectionProps & { withCountry: boolean }) {
  const a: ClientAddress = client.billing_address ?? {}
  const field = (key: keyof ClientAddress, label: string, fallback = '') => (
    <Field label={label}>
      <CommitInput
        value={a[key] || fallback}
        onCommit={(v) => onSave({ billing_address: { ...client.billing_address, [key]: v || null } })}
      />
    </Field>
  )
  return (
    <div className="flex flex-col gap-4">
      {field('voie', 'Adresse')}
      {field('complement', 'Complément')}
      <FieldGrid>
        {field('code_postal', 'Code postal')}
        {field('commune', 'Ville')}
      </FieldGrid>
      {withCountry && field('pays', 'Pays', 'France')}
    </div>
  )
}

export function ClientAddressSection({ client, onSave }: ClientAddressSectionProps) {
  const [choosing, setChoosing] = useState(false)
  const [free, setFree] = useState(false)
  const company = useCompany(client.type === 'company' ? client.company_siren : null)

  if (client.type !== 'company') {
    return (
      <Section title="Adresse de facturation">
        <AddressFields client={client} onSave={onSave} withCountry={false} />
      </Section>
    )
  }

  const etabs = company.data?.etablissements_actifs ?? []
  const choices: Choice[] = [
    ...etabs.map((e) => ({
      value: e.siret,
      title: formatSiret(e.siret),
      description: formatAddress(e.adresse, false) || '—',
      meta: e.activite_principale ? `APE : ${e.activite_principale}` : undefined,
      icon: Building2,
      badges: [
        ...(e.siege ? [{ label: 'Siège', tone: 'brand' as const }] : []),
        ...(isEtablissementClosed(e) ? [{ label: 'Fermé', tone: 'danger' as const }] : []),
      ],
    })),
    { value: FREE, title: 'Saisie libre', description: 'Saisir manuellement l’adresse de facturation', icon: Pencil, secondary: true },
  ]

  const choose = (value: string) => {
    if (value === FREE) {
      setFree(true)
      onSave({ siret: null })
    } else {
      const e = etabs.find((x) => x.siret === value)
      if (!e) return
      setFree(false)
      onSave({ siret: e.siret, billing_address: etablissementToBillingAddress(e) })
    }
    setChoosing(false)
  }

  return (
    <Section
      title="Établissement à facturer"
      actions={
        <Button variant="tertiary" size="compact" leadingIcon={Pencil} aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}>
          {choosing ? 'Fermer le choix' : 'Changer d’établissement'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {free ? (
          <AddressFields client={client} onSave={onSave} withCountry />
        ) : (
          <DescriptionList
            columns={2}
            items={[
              { label: 'SIRET', value: client.siret ? formatSiret(client.siret) : 'Aucun établissement sélectionné' },
              { label: 'Adresse', value: formatAddress(client.billing_address) },
            ]}
          />
        )}
        {choosing &&
          (company.isLoading ? (
            <Skeleton rows={2} />
          ) : (
            <ChoiceList
              label="Établissement à facturer"
              choices={choices}
              value={free ? FREE : client.siret}
              onValueChange={choose}
            />
          ))}
      </div>
    </Section>
  )
}
