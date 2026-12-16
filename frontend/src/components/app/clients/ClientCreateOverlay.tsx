// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Creation d'un client : type, pays, identification (SIRENE pour la
// France, VIES pour l'UE), raison sociale, adresse (etablissement INSEE ou
// saisie avec suggestions de la Base adresse nationale), contact principal
// optionnel, profil de facturation, notes. POST /clients puis
// POST /clients/{id}/contacts. Ecran /app/clients/nouveau (garde de modification,
// y compris du devis ou de la facture mis de cote, N9), fenetre depuis un ecran
// du lot 2 (docs/usine/navigation/spec.md, D).

import { useMemo, useState } from 'react'
import { CheckCircle2, Info } from 'lucide-react'
import {
  Button,
  ComboboxInput,
  DescriptionList,
  Field,
  FieldGrid,
  NO_VALUE,
  Notice,
  Section,
  SelectInput,
  TextareaInput,
  TextInput,
  toast,
} from '@/components/blocks'
import { ObjectFrame, type ObjectFrameMode } from '@/components/app/documents/ObjectFrame'
import { COUNTRIES } from '@/data/countries'
import { useBillingProfiles } from '@/hooks/useBilling'
import { useCreateClient } from '@/hooks/useClients'
import { httpError } from '@/lib/api'
import {
  applyEtablissement,
  buildCreateClientPayload,
  changeCountry,
  emptyCreateClientForm,
  formatAddress,
  hasFrenchSiren,
  profileLabel,
  type ClientType,
  type CompanyDetails,
  type CompanySearchResult,
  type CreateClientForm,
} from '@/lib/clients'
import { isDirty } from '@/lib/navigation'
import { LeaveGuard, usePendingDraft } from '@/lib/navigationContext'
import { emailError } from '@/lib/validation'
import { ClientIdentificationFields } from './ClientIdentificationFields'
import { CreateAddressFields } from './CreateAddressFields'
import { EtablissementChoice } from './EtablissementChoice'

const TYPE_OPTIONS = [
  { value: 'company', label: 'Entreprise' },
  { value: 'individual', label: 'Particulier' },
]
const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.code, label: c.name }))

export interface ClientCreateOverlayProps {
  /** Ecran (Retour) ou fenetre depuis un ecran du lot 2 (Annuler). */
  mode: ObjectFrameMode
  /** Client cree : identifiant renvoye au parent (le parent quitte l'ecran ou ferme la couche). */
  onCreated: (clientId: string) => void
}

export interface LookupState {
  results: CompanySearchResult[]
  details: CompanyDetails | null
}

export function ClientCreateOverlay({ mode, onCreated }: ClientCreateOverlayProps) {
  const profiles = useBillingProfiles()
  const create = useCreateClient()
  const [baseline] = useState<CreateClientForm>(() => emptyCreateClientForm())
  const [form, setForm] = useState<CreateClientForm>(baseline)
  const [profileTouched, setProfileTouched] = useState(false)
  const [lookup, setLookup] = useState<LookupState>({ results: [], details: null })
  const [error, setError] = useState('')
  const { guard, onLeave, created: noteCreated } = usePendingDraft()
  const formDirty = isDirty(baseline, form, false, buildCreateClientPayload)
  const leaveGuard = useMemo(() => guard(formDirty), [guard, formDirty])

  const patch = (p: Partial<CreateClientForm>) => setForm((f) => ({ ...f, ...p }))
  const defaultProfile = profiles.data?.find((p) => p.is_default)?.id ?? ''
  const profileId = profileTouched ? form.billingProfileId : defaultProfile
  const company = form.type === 'company'
  const details = lookup.details
  const vies = !details && lookup.results[0]
  const contactEmailError = emailError(form.contactEmail) ?? undefined

  async function submit() {
    setError('')
    try {
      const created = await create.mutateAsync({ ...form, billingProfileId: profileId })
      toast.success(`Client « ${form.name} » créé`)
      if (mode.kind === 'screen') noteCreated(created.id)
      onCreated(created.id)
    } catch (err) {
      setError(httpError(err, 'Erreur lors de la création'))
    }
  }

  return (
    <ObjectFrame
      mode={mode}
      title="Nouveau client"
      footer={
        <>
          {mode.kind === 'window' && (
            <Button variant="secondary" onClick={() => mode.onOpenChange(false)}>
              Annuler
            </Button>
          )}
          <Button variant="primary" loading={create.isPending} disabled={!form.name.trim() || Boolean(contactEmailError)} onClick={() => void submit()}>
            Créer
          </Button>
        </>
      }
    >
      {mode.kind === 'screen' && <LeaveGuard dirty={leaveGuard} onLeave={onLeave} />}
      {error && <Notice tone="danger">{error}</Notice>}

      <Section title="Identification">
        <div className="flex flex-col gap-4">
          <FieldGrid>
            <Field label="Type">
              <SelectInput options={TYPE_OPTIONS} value={form.type} onValueChange={(v) => patch({ type: v as ClientType })} />
            </Field>
            {company && (
              <Field label="Pays">
                <ComboboxInput
                  options={COUNTRY_OPTIONS}
                  value={form.countryCode}
                  placeholder="Rechercher un pays..."
                  emptyText="Aucun pays trouvé"
                  onValueChange={(code) => {
                    if (!code) return
                    setForm((f) => changeCountry(f, code))
                    setLookup({ results: [], details: null })
                  }}
                />
              </Field>
            )}
          </FieldGrid>
          {company && <ClientIdentificationFields form={form} setForm={setForm} onFound={setLookup} onError={setError} />}
          <Field label={company ? 'Raison sociale' : 'Nom'} required>
            <TextInput
              value={form.name}
              placeholder={company ? 'Raison sociale' : 'Nom du client'}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
        </div>
      </Section>

      {details && (
        <Section title="Informations entreprise">
          <div className="flex flex-col gap-4">
            <Notice tone="success" icon={CheckCircle2} title="Entreprise trouvée">
              <DescriptionList
                columns={2}
                items={[
                  { label: 'Dénomination', value: details.denomination },
                  { label: 'Forme juridique', value: details.categorie_juridique_libelle },
                  { label: 'SIREN', value: details.siren },
                  { label: 'TVA intracommunautaire', value: details.tva_intracom },
                  { label: 'Code APE', value: details.activite_principale },
                  { label: 'Date de création', value: details.date_creation },
                  details.tranche_effectifs_libelle ? { label: 'Effectifs', value: details.tranche_effectifs_libelle } : null,
                  details.categorie_entreprise ? { label: 'Catégorie', value: details.categorie_entreprise } : null,
                ]}
              />
            </Notice>
            <EtablissementChoice
              details={details}
              value={form.siret}
              onChoose={(e) => setForm((f) => applyEtablissement(f, e))}
            />
          </div>
        </Section>
      )}

      {vies && (
        <Notice tone="success" icon={CheckCircle2} title="Entreprise trouvée (VIES)">
          <DescriptionList
            columns={2}
            items={[
              { label: 'Dénomination', value: vies.denomination },
              { label: 'TVA', value: vies.tva_intracom },
              vies.siege_adresse ? { label: 'Adresse', value: formatAddress(vies.siege_adresse), wide: true } : null,
            ]}
          />
        </Notice>
      )}

      <Section title="Adresse de facturation">
        {hasFrenchSiren(form) && details ? (
          <Notice icon={Info}>Sélectionnez un établissement ci-dessus pour définir l’adresse.</Notice>
        ) : (
          <CreateAddressFields
            address={form.address}
            suggest={form.countryCode === 'FR' && !hasFrenchSiren(form)}
            onChange={(address) => patch({ address })}
          />
        )}
      </Section>

      <Section title="Contact (optionnel)">
        <FieldGrid>
          <Field label="Nom">
            <TextInput value={form.contactLastName} onChange={(e) => patch({ contactLastName: e.target.value })} />
          </Field>
          <Field label="Prénom">
            <TextInput value={form.contactFirstName} onChange={(e) => patch({ contactFirstName: e.target.value })} />
          </Field>
          <Field label="Poste">
            <TextInput value={form.contactJobTitle} onChange={(e) => patch({ contactJobTitle: e.target.value })} />
          </Field>
          <Field label="Email" error={contactEmailError}>
            <TextInput type="email" value={form.contactEmail} onChange={(e) => patch({ contactEmail: e.target.value })} />
          </Field>
          <Field label="Téléphone">
            <TextInput type="tel" value={form.contactPhone} onChange={(e) => patch({ contactPhone: e.target.value })} />
          </Field>
        </FieldGrid>
      </Section>

      <Section title="Facturation">
        <div className="flex flex-col gap-4">
          {(profiles.data ?? []).length > 0 ? (
            <Field label="Profil de facturation">
              <SelectInput
                options={[
                  { value: NO_VALUE, label: 'Aucun profil' },
                  ...(profiles.data ?? []).map((p) => ({ value: p.id, label: profileLabel(p) })),
                ]}
                value={profileId || NO_VALUE}
                onValueChange={(id) => {
                  setProfileTouched(true)
                  patch({ billingProfileId: id === NO_VALUE ? '' : id })
                }}
              />
            </Field>
          ) : (
            <Notice icon={Info}>Aucun profil de facturation. Créez-en un dans Paramètres, Facturation.</Notice>
          )}
          <Field label="Notes">
            <TextareaInput rows={3} placeholder="Notes internes…" value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </Field>
        </div>
      </Section>
    </ObjectFrame>
  )
}
