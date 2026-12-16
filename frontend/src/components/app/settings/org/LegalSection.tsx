// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Informations legales : champs synchronises (SIRENE, INPI) en mode auto ou
// manuel par champ, ville RCS toujours modifiable, donnees INPI en lecture,
// bouton « Actualiser » (data.gouv + INPI). Sauvegarde a la sortie du champ.

import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, CommitInput, DateText, Disclosure, Field, NO_VALUE, NOT_PROVIDED, Section, SelectInput, SettingRow, TextInput, toast, useCheckedCommit } from '@/components/blocks'
import { useOrganizationMutations } from '@/hooks/useOrganization'
import { httpError } from '@/lib/api'
import { formatAddress } from '@/lib/clients'
import { LEGAL_FORMS, addressPayload, clotureLabel, digitsOnly, hasCapital, lastSyncLabel, orNull, toggleManual, type SyncableField } from '@/lib/organization'
import { capitalError } from '@/lib/validation'
import { SyncRow } from './SyncRow'
import type { OrgSectionProps } from './types'

export function LegalSection({ org, save }: OrgSectionProps) {
  const { enrich } = useOrganizationMutations()
  const manual = org.manual_fields ?? []
  const isManual = (f: SyncableField) => manual.includes(f)
  const toggle = (f: SyncableField) => save({ manual_fields: toggleManual(manual, f) })
  const text = (field: string, value: string | null | undefined, opts: { digits?: number; placeholder?: string } = {}) => (
    <CommitInput
      aria-label={field}
      value={value ?? ''}
      placeholder={opts.placeholder}
      inputMode={opts.digits ? 'numeric' : undefined}
      maxLength={opts.digits}
      onCommit={(v) => save({ [field]: orNull(opts.digits ? digitsOnly(v, opts.digits) : v) })}
    />
  )
  const capitalShown = hasCapital(org.legal_form)
  const capital = useCheckedCommit(capitalError, (v) => save({ capital: v ? parseFloat(v) : null }))

  return (
    <Section
      title="Informations légales"
      description={lastSyncLabel(org.last_enriched_at)}
      actions={
        <Button
          size="compact"
          leadingIcon={RefreshCw}
          loading={enrich.isPending}
          onClick={() =>
            enrich.mutate(undefined, {
              onSuccess: () => toast.success('Données à jour'),
              onError: (err) => toast.error(httpError(err, "Erreur lors de l'actualisation")),
            })
          }
        >
          Actualiser
        </Button>
      }
    >
      <Disclosure label="Mode auto / manuel par champ">
        <p className="text-body text-muted-foreground">
          Les champs synchronisés depuis le registre SIRENE sont en lecture seule par défaut. Pour chaque champ, passez en
          mode manuel pour saisir une valeur personnalisée, ou revenez en mode auto pour restaurer la valeur du registre. La
          ville RCS est toujours modifiable. Le capital et l'objet social sont synchronisés depuis l'INPI.
        </p>
      </Disclosure>
      <div className="divide-y divide-border">
        <SyncRow label="Dénomination" manual={isManual('name')} onToggle={() => toggle('name')} value={org.org_name} editor={text('name', org.org_name)} />
        <SyncRow
          label="Forme juridique"
          manual={isManual('legal_form')}
          onToggle={() => toggle('legal_form')}
          value={org.legal_form}
          editor={
            <SelectInput
              aria-label="Forme juridique"
              options={[{ value: NO_VALUE, label: NOT_PROVIDED }, ...LEGAL_FORMS]}
              value={org.legal_form || NO_VALUE}
              onValueChange={(v) => save({ legal_form: v === NO_VALUE ? null : v })}
            />
          }
        />
        <SyncRow label="SIREN" manual={isManual('siren')} onToggle={() => toggle('siren')} value={org.org_siren} editor={text('siren', org.org_siren, { digits: 9, placeholder: '123456789' })} />
        <SyncRow label="SIRET du siège" manual={isManual('siret')} onToggle={() => toggle('siret')} value={org.org_siret} editor={text('siret', org.org_siret, { digits: 14, placeholder: '12345678901234' })} />
        <SyncRow label="N° TVA intracommunautaire" manual={isManual('vat_number')} onToggle={() => toggle('vat_number')} value={org.vat_number} editor={text('vat_number', org.vat_number, { placeholder: 'FR12345678901' })} />
        <SyncRow label="Code APE" manual={isManual('ape_code')} onToggle={() => toggle('ape_code')} value={org.ape_code} editor={text('ape_code', org.ape_code, { placeholder: '6201Z' })} />
        <SettingRow label="Ville du RCS" description="Toujours modifiable (absente du registre SIRENE)">
          {text('rcs_city', org.rcs_city, { placeholder: 'Paris' })}
        </SettingRow>
        {capitalShown && (
          <SyncRow
            label="Capital social"
            source="INPI"
            manual={isManual('capital')}
            onToggle={() => toggle('capital')}
            value={org.capital ? `${parseFloat(org.capital).toLocaleString('fr-FR')} €${org.capital_variable ? ' (variable)' : ''}` : null}
            editor={
              <Field label="Capital social (€)" hideLabel error={capital.error}>
                <CommitInput
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={org.capital ?? ''}
                  placeholder="10000"
                  onCommit={capital.onCommit}
                />
              </Field>
            }
          />
        )}
        {org.date_immatriculation_rcs && (
          <SettingRow label="Immatriculation RCS" description="Synchronisé depuis INPI">
            <p className="text-body text-foreground">
              <DateText value={org.date_immatriculation_rcs} format="long" />
            </p>
          </SettingRow>
        )}
        {org.date_cloture_exercice && (
          <SettingRow label="Clôture de l'exercice" description="Synchronisé depuis INPI">
            <p className="text-body text-foreground">{clotureLabel(org.date_cloture_exercice)}</p>
          </SettingRow>
        )}
        <SyncRow
          label="Adresse"
          manual={isManual('address')}
          onToggle={() => toggle('address')}
          value={formatAddress(org.address, false)}
          editor={<AddressEditor org={org} save={save} />}
        />
        {org.objet_social && (
          <SettingRow label="Objet social" description="Synchronisé depuis INPI">
            <p className="text-body text-foreground">{org.objet_social}</p>
          </SettingRow>
        )}
      </div>
    </Section>
  )
}

function AddressEditor({ org, save }: OrgSectionProps) {
  const saved = { voie: org.address?.voie ?? '', complement: org.address?.complement ?? '', code_postal: org.address?.code_postal ?? '', commune: org.address?.commune ?? '' }
  const [draft, setDraft] = useState(saved)
  const key = JSON.stringify(saved)
  useEffect(() => setDraft(JSON.parse(key)), [key])
  const commit = () => JSON.stringify(draft) !== key && save(addressPayload(draft))
  const input = (field: keyof typeof draft, placeholder: string, digits?: number) => (
    <TextInput
      aria-label={placeholder}
      value={draft[field]}
      placeholder={placeholder}
      maxLength={digits}
      inputMode={digits ? 'numeric' : undefined}
      onChange={(e) => setDraft({ ...draft, [field]: digits ? digitsOnly(e.target.value, digits) : e.target.value })}
      onBlur={commit}
    />
  )
  return (
    <div className="flex flex-col gap-2">
      {input('voie', 'Numéro et voie')}
      {input('complement', "Complément d'adresse (optionnel)")}
      <div className="grid grid-cols-[8rem_1fr] gap-2">
        {input('code_postal', 'Code postal', 5)}
        {input('commune', 'Commune')}
      </div>
    </div>
  )
}
