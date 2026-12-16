// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Fiche client, sauvegarde automatique champ par champ (PATCH /clients/{id} puis
// relecture) : documents (liens vers les listes filtrees sur le client), contacts,
// profil de facturation, informations, etablissement ou adresse, notes, donnees INSEE.
// Ecran /app/clients/<id> ; fenetre depuis les ecrans du lot 2 (meme contenu).

import {
  AppLink,
  CommitInput,
  CommitTextarea,
  DescriptionList,
  ErrorState,
  Field,
  FieldGrid,
  Money,
  NO_VALUE,
  SaveIndicator,
  Section,
  SectionSkeleton,
  SelectInput,
  useCheckedCommit,
  useSaveStatus,
} from '@/components/blocks'
import { ObjectFrame, type ObjectFrameMode } from '@/components/app/documents/ObjectFrame'
import { useAccess } from '@/components/app/shell/access'
import { isNavItemVisible } from '@/components/app/shell/nav'
import { useBillingProfiles } from '@/hooks/useBilling'
import { useClient, useClientStart, useUpdateClient } from '@/hooks/useClients'
import { useScreenLoad } from '@/hooks/useScreenData'
import { clientTypeLabel, formatSiret, profileLabel, type ClientDetail } from '@/lib/clients'
import { countLabel } from '@/lib/dashboard'
import { toAmount } from '@/lib/money'
import { clientLinks, SECTION_PATH } from '@/lib/navigation'
import { emailError } from '@/lib/validation'
import { ClientAddressSection } from './ClientAddressSection'
import { ClientContactsSection } from './ClientContactsSection'
import { CompanyInfoSections } from './CompanyInfoSections'

export interface ClientOverlayProps {
  clientId: string
  mode: ObjectFrameMode
}

/** Section « Documents » (A.3) : lien vers la liste filtree si la page est visible dans la barre laterale, sinon le nombre seul. */
function DocumentsSection({ client }: { client: ClientDetail }) {
  const access = useAccess()
  const links = clientLinks(client.id)
  const item = (section: 'devis' | 'factures' | 'contrats' | 'suivi', label: string, text: string) => ({
    label,
    value: isNavItemVisible(access, SECTION_PATH[section]) ? <AppLink to={links[section]}>{text}</AppLink> : text,
  })
  return (
    <Section title="Documents">
      <DescriptionList
        items={[
          item('devis', 'Devis', countLabel(client.quote_count, 'devis', 'devis')),
          item('factures', 'Factures', countLabel(client.invoice_count ?? 0, 'facture', 'factures')),
          item('contrats', 'Contrats', countLabel(client.contract_count ?? 0, 'contrat', 'contrats')),
          isNavItemVisible(access, SECTION_PATH.suivi) && item('suivi', 'Suivi', 'Voir les documents'),
          { label: 'Facturé', value: <Money value={toAmount(client.total_invoiced)} /> },
          { label: 'Payé', value: <Money value={toAmount(client.total_paid)} /> },
          { label: 'Solde', value: <Money value={toAmount(client.balance)} /> },
        ]}
      />
    </Section>
  )
}

export function ClientOverlay({ clientId, mode }: ClientOverlayProps) {
  const client = useClient(clientId)
  const load = useScreenLoad(client, 'Client introuvable')
  const start = useClientStart(clientId)
  const profiles = useBillingProfiles()
  const update = useUpdateClient(clientId)
  const save = useSaveStatus()
  const c = client.data

  const saveField = (patch: Record<string, unknown>) => void save.track(update.mutateAsync(patch))
  const email = useCheckedCommit(emailError, (v) => saveField({ email: v || null }))
  const profileOptions = [
    { value: NO_VALUE, label: 'Aucun profil' },
    ...(profiles.data ?? []).map((p) => ({ value: p.id, label: profileLabel(p) })),
  ]

  return (
    <ObjectFrame
      mode={mode}
      title={c?.name ?? start.title}
      description={c ? [clientTypeLabel(c.type), formatSiret(c.siret)].filter(Boolean).join(' · ') : undefined}
      actions={<SaveIndicator status={save.status} />}
    >
      {!c ? (
        load.error ? (
          <ErrorState title={load.error} description={load.state === 'offline-empty' ? null : undefined} onRetry={() => void client.refetch()} />
        ) : (
          <>
            <SectionSkeleton title="Documents" shape="fields" />
            <SectionSkeleton title="Contacts" shape="table" />
            <SectionSkeleton title="Informations" shape="fields" />
          </>
        )
      ) : (
        <>
          <DocumentsSection client={c} />

          {/* Hors connexion : fiche et contacts en lecture (B2.7). */}
          <fieldset disabled={load.offline} className="contents">
          <ClientContactsSection clientId={c.id} />

          <Section title="Informations">
              <FieldGrid>
                <Field label={c.type === 'company' ? 'Raison sociale' : 'Nom'} required>
                  {/* Un nom vide n'est pas enregistre (le backend le refuse). */}
                  <CommitInput value={c.name} onCommit={(v) => v.trim() && saveField({ name: v.trim() })} />
                </Field>
                <Field label="Profil de facturation">
                  <SelectInput
                    options={profileOptions}
                    value={c.billing_profile_id || NO_VALUE}
                    onValueChange={(id) => saveField({ billing_profile_id: id === NO_VALUE ? null : id })}
                  />
                </Field>
                <Field label="Email" error={email.error}>
                  <CommitInput type="email" value={c.email || ''} onCommit={email.onCommit} />
                </Field>
                <Field label="Téléphone">
                  <CommitInput type="tel" value={c.phone || ''} onCommit={(v) => saveField({ phone: v || null })} />
                </Field>
                {c.type === 'company' && (
                  <Field
                    label="TVA intracommunautaire"
                    description={c.company_siren && c.vat_number ? 'Issue du registre INSEE.' : undefined}
                  >
                    <CommitInput
                      value={c.vat_number || ''}
                      readOnly={Boolean(c.company_siren && c.vat_number)}
                      onCommit={(v) => saveField({ vat_number: v || null })}
                    />
                  </Field>
                )}
              </FieldGrid>
          </Section>

          <ClientAddressSection client={c} onSave={saveField} />

          <Section title="Notes internes">
            <Field label="Notes" hideLabel>
              <CommitTextarea rows={3} placeholder="Notes…" value={c.notes || ''} onCommit={(v) => saveField({ notes: v || null })} />
            </Field>
          </Section>

          {c.company_siren && <CompanyInfoSections siren={c.company_siren} />}
          </fieldset>
        </>
      )}
    </ObjectFrame>
  )
}
