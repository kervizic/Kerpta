// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees entreprise (registre INSEE enrichi, GET /companies/{siren}) dans la
// fiche client : identite, siege, activite, effectifs et etablissements,
// dirigeants, finances, conventions collectives, lien Pappers.
// Reecriture de CompanyInfoCard ; `hideIdentity` (Reglages > Ma structure) remplace
// identite, siege et liste des etablissements, deja affiches par la page, par les
// informations complementaires INSEE.

import { BadgeCheck } from 'lucide-react'
import {
  DataList,
  DateText,
  DescriptionList,
  ErrorState,
  Money,
  Section,
  Skeleton,
  TextLink,
  ToneBadge,
  type DataColumn,
} from '@/components/blocks'
import { useCompany } from '@/hooks/useClients'
import {
  formatAddress,
  formatSiret,
  isEtablissementClosed,
  legifranceUrl,
  nafSectionLabel,
  pappersUrl,
  type CompanyDetails,
  type Dirigeant,
  type Etablissement,
} from '@/lib/clients'

type Finance = NonNullable<CompanyDetails['finances']>[number]

const ETAB_COLUMNS: DataColumn<Etablissement>[] = [
  { key: 'siret', header: 'SIRET', cell: (e) => <span className="tabular-nums whitespace-nowrap">{formatSiret(e.siret)}</span>, mobile: 'title' },
  {
    key: 'state',
    header: 'État',
    cell: (e) => (
      <span className="flex flex-wrap gap-1">
        {e.siege && <ToneBadge tone="brand">Siège</ToneBadge>}
        {isEtablissementClosed(e) ? <ToneBadge tone="danger">Fermé</ToneBadge> : <ToneBadge tone="success">Actif</ToneBadge>}
      </span>
    ),
    mobile: 'badge',
  },
  { key: 'address', header: 'Adresse', cell: (e) => formatAddress(e.adresse, false) || '—', mobile: 'subtitle' },
  { key: 'ape', header: 'APE', cell: (e) => e.activite_principale || '—' },
]

const DIRIGEANT_COLUMNS: DataColumn<Dirigeant>[] = [
  { key: 'name', header: 'Nom', cell: (d) => [d.prenoms, d.nom].filter(Boolean).join(' ') || '—', mobile: 'title' },
  { key: 'role', header: 'Qualité', cell: (d) => d.qualite || '—', mobile: 'subtitle' },
  { key: 'birth', header: 'Né(e) en', cell: (d) => d.annee_de_naissance || '—' },
  { key: 'nationality', header: 'Nationalité', cell: (d) => d.nationalite || '—' },
]

const FINANCE_COLUMNS: DataColumn<Finance>[] = [
  { key: 'year', header: 'Année', cell: (f) => f.annee, mobile: 'title' },
  { key: 'ca', header: 'Chiffre d’affaires', align: 'right', cell: (f) => <Money value={f.ca} />, mobile: 'amount' },
  { key: 'result', header: 'Résultat net', align: 'right', cell: (f) => <Money value={f.resultat_net} /> },
]

function Badges({ c }: { c: CompanyDetails }) {
  const labels = [
    c.est_ess && 'ESS',
    c.est_association && 'Association',
    c.est_qualiopi && 'Qualiopi',
    c.caractere_employeur === 'O' && 'Employeur',
  ].filter((l): l is string => Boolean(l))
  if (labels.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {labels.map((l) => (
        <ToneBadge key={l} tone="success">
          <BadgeCheck className="mr-1 size-3" strokeWidth={2} aria-hidden />
          {l === 'ESS' ? 'ESS (économie sociale et solidaire)' : l}
        </ToneBadge>
      ))}
    </div>
  )
}

export function CompanyInfoSections({ siren, hideIdentity = false }: { siren: string; hideIdentity?: boolean }) {
  const company = useCompany(siren)
  const c = company.data

  if (company.isLoading) {
    return (
      <Section title="Données entreprise">
        <Skeleton rows={4} />
      </Section>
    )
  }
  if (!c) {
    return (
      <Section title="Données entreprise">
        <ErrorState description="Impossible de charger les données entreprise." onRetry={() => void company.refetch()} />
      </Section>
    )
  }

  const etabs = c.etablissements_actifs ?? []
  const dirigeants = c.dirigeants ?? []
  const finances = c.finances ?? []
  const conventions = c.conventions_collectives ?? []

  return (
    <>
      {hideIdentity ? (
        <Section title="Informations complémentaires INSEE" actions={<TextLink href={pappersUrl(c.siren)}>Plus de détails sur Pappers</TextLink>}>
          <div className="flex flex-col gap-4">
            <DescriptionList
              items={[
                c.nom_complet && c.nom_complet !== c.denomination ? { label: 'Nom complet', value: c.nom_complet } : null,
                c.categorie_entreprise ? { label: 'Catégorie entreprise', value: c.categorie_entreprise } : null,
                c.caractere_employeur ? { label: 'Employeur', value: c.caractere_employeur === 'O' ? 'Oui' : 'Non' } : null,
                c.date_mise_a_jour ? { label: 'Dernière mise à jour INSEE', value: <DateText value={c.date_mise_a_jour} format="long" /> } : null,
              ]}
            />
            <Badges c={c} />
          </div>
        </Section>
      ) : (
        <>
          <Section
          title="Identité de l’entreprise"
          actions={<TextLink href={pappersUrl(c.siren)}>Plus de détails sur Pappers</TextLink>}
          description={
            <>
              Source : registre INSEE
              {c.date_mise_a_jour && (
                <>
                  {', mise à jour le '}
                  <DateText value={c.date_mise_a_jour} format="long" />
                </>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <DescriptionList
              items={[
                { label: 'Dénomination', value: c.denomination },
                c.nom_complet && c.nom_complet !== c.denomination ? { label: 'Nom complet', value: c.nom_complet } : null,
                c.sigle ? { label: 'Sigle', value: c.sigle } : null,
                { label: 'SIREN', value: c.siren },
                { label: 'Forme juridique', value: c.categorie_juridique_libelle },
                c.categorie_juridique ? { label: 'Code juridique', value: c.categorie_juridique } : null,
                { label: 'TVA intracommunautaire', value: c.tva_intracom },
                { label: 'Date de création', value: c.date_creation ? <DateText value={c.date_creation} format="long" /> : null },
                c.categorie_entreprise ? { label: 'Catégorie', value: c.categorie_entreprise } : null,
                { label: 'État', value: c.etat === 'A' ? 'Active' : c.etat === 'C' ? 'Cessée' : c.etat },
              ]}
            />
            <Badges c={c} />
          </div>
        </Section>
  
        {c.siege && (
          <Section title="Siège social">
            <DescriptionList
              items={[
                { label: 'Adresse', value: formatAddress(c.siege.adresse, false), wide: true },
                { label: 'SIRET', value: formatSiret(c.siege.siret) },
                c.siege.activite_principale ? { label: 'Code APE', value: c.siege.activite_principale } : null,
                c.siege.date_creation ? { label: 'Début d’activité', value: <DateText value={c.siege.date_creation} format="long" /> } : null,
              ]}
            />
          </Section>
        )}
        </>
      )}

      {(c.activite_principale || c.section_activite_principale) && (
        <Section title="Activité">
          <DescriptionList
            columns={2}
            items={[
              c.activite_principale ? { label: 'Code NAF / APE', value: c.activite_principale } : null,
              c.section_activite_principale ? { label: 'Section', value: nafSectionLabel(c.section_activite_principale) } : null,
            ]}
          />
        </Section>
      )}

      <Section title="Effectifs et établissements">
        <div className="flex flex-col gap-4">
          <DescriptionList
            columns={2}
            items={[
              c.tranche_effectifs_libelle
                ? {
                    label: 'Effectif salarié',
                    value: `${c.tranche_effectifs_libelle}${c.tranche_effectifs_annee ? ` (${c.tranche_effectifs_annee})` : ''}`,
                  }
                : null,
              c.nombre_etablissements != null ? { label: 'Établissements ouverts', value: c.nombre_etablissements } : null,
            ]}
          />
          {!hideIdentity && etabs.length > 0 && (
            <DataList label="Établissements actifs" columns={ETAB_COLUMNS} rows={etabs} rowKey={(e) => e.siret} />
          )}
        </div>
      </Section>

      {dirigeants.length > 0 && (
        <Section title="Dirigeants">
          <DataList label="Dirigeants" columns={DIRIGEANT_COLUMNS} rows={dirigeants} rowKey={(d) => `${d.nom}-${d.prenoms}-${d.qualite}`} />
        </Section>
      )}

      {finances.length > 0 && (
        <Section title="Finances">
          <DataList label="Finances" columns={FINANCE_COLUMNS} rows={finances} rowKey={(f) => f.annee} />
        </Section>
      )}

      {conventions.length > 0 && (
        <Section title="Conventions collectives">
          <ul className="flex flex-col gap-2">
            {conventions.map((idcc) => (
              <li key={idcc} className="flex items-center justify-between gap-3">
                <span className="tabular-nums">IDCC {idcc}</span>
                <TextLink href={legifranceUrl(idcc)}>Légifrance</TextLink>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}
