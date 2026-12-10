// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etablissements du registre INSEE et choix de celui qui figure sur les
// devis, factures et bons de commande (enregistre au clic). Un etablissement
// ferme ne peut pas etre choisi.

import { ChoiceList, EmptyState, Section, Skeleton, TextLink, ToneBadge } from '@/components/blocks'
import { useCompany } from '@/hooks/useClients'
import { formatAddress, formatSiret, pappersUrl } from '@/lib/clients'
import { companyEtablissements, isBillingEtablissement, isClosed } from '@/lib/organization'
import type { OrgSectionProps } from './types'

export function EtablissementsSection({ org, save }: OrgSectionProps) {
  const company = useCompany(org.org_siren)
  const { list, total } = companyEtablissements(company.data as unknown as Parameters<typeof companyEtablissements>[0])
  const closed = list.filter(isClosed).length
  const active = list.length - closed
  const selected = list.find((e) => isBillingEtablissement(e, org.billing_siret))?.siret ?? null

  let content
  if (!org.org_siren) content = <EmptyState title="Aucun SIREN renseigné" description="Les établissements ne peuvent pas être récupérés." />
  else if (company.isLoading) content = <Skeleton rows={3} />
  else if (list.length === 0) content = <EmptyState title="Aucun établissement actif trouvé dans le registre INSEE" />
  else
    content = (
      <div className="flex flex-col gap-3">
        <ChoiceList
          label="Établissement de facturation"
          showLabel
          choices={list.map((e) => ({
            value: e.siret,
            title: formatSiret(e.siret),
            description: formatAddress(e.adresse, false) || undefined,
            meta: e.activite_principale ? `Code APE : ${e.activite_principale}` : undefined,
            badges: [
              ...(e.siege ? [{ label: 'Siège social', tone: 'brand' as const }] : []),
              ...(isClosed(e) ? [{ label: 'Fermé', tone: 'danger' as const }] : []),
              ...(isBillingEtablissement(e, org.billing_siret) ? [{ label: 'Facturation', tone: 'success' as const }] : []),
            ],
            disabled: isClosed(e),
            disabledReason: 'Établissement cessé : il ne peut pas être choisi pour la facturation',
          }))}
          value={selected}
          onValueChange={(siret) => siret !== org.billing_siret && save({ billing_siret: siret })}
        />
        {total > list.length && org.org_siren && (
          <p className="text-body text-muted-foreground">
            {total - list.length} établissement(s) supplémentaire(s) non affiché(s) : consultez{' '}
            <TextLink href={pappersUrl(org.org_siren)}>Pappers</TextLink> pour la liste complète.
          </p>
        )}
      </div>
    )

  return (
    <Section
      title="Établissements"
      description={list.length > 0 ? "Choisissez l'établissement qui figure sur vos devis, factures et bons de commande." : undefined}
      actions={
        list.length > 0 ? (
          <>
            {active > 0 && <ToneBadge tone="success">{`${active} actif${active > 1 ? 's' : ''}`}</ToneBadge>}
            {closed > 0 && <ToneBadge tone="neutral">{`${closed} fermé${closed > 1 ? 's' : ''}`}</ToneBadge>}
          </>
        ) : undefined
      }
    >
      {content}
    </Section>
  )
}
