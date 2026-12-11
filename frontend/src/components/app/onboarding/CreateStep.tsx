// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onboarding, creation : recherche par SIREN ou SIRET (premier resultat retenu),
// puis Nom prerempli et modifiable, regime de TVA, email, telephone.
// Regles et charge utile dans lib/onboarding.ts.

import { useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, CheckCircle2, CircleAlert, Search } from 'lucide-react'
import { Button, Field, FieldGrid, NO_VALUE, Notice, Section, SelectInput, TextInput, TextLink } from '@/components/blocks'
import { useCompanySearch, useCreateOrganization } from '@/hooks/useOrganization'
import { httpError } from '@/lib/api'
import type { CompanySearchResult } from '@/lib/clients'
import {
  buildCreateOrgPayload,
  createOrgErrors,
  prefillFromCompany,
  sirenInputError,
  type CreateOrgForm,
} from '@/lib/onboarding'
import { VAT_REGIMES } from '@/lib/organization'

const EMPTY_FORM: CreateOrgForm = { name: '', legalForm: '', vatRegime: '', email: '', phone: '' }

export interface CreateStepProps {
  onBack: () => void
  /** Promesse retournee attendue : le bouton reste inactif jusqu'a sa fin. */
  onCreated: (orgId: string) => unknown
}

export function CreateStep({ onBack, onCreated }: CreateStepProps) {
  const search = useCompanySearch()
  const create = useCreateOrganization()
  const [query, setQuery] = useState('')
  const [searchError, setSearchError] = useState('')
  // Saisie au moment de la recherche : la charge utile reste celle de l'entreprise affichee.
  const [found, setFound] = useState<{ query: string; company: CompanySearchResult } | null>(null)
  const [form, setForm] = useState<CreateOrgForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof CreateOrgForm, string>>>({})
  const [saveError, setSaveError] = useState('')
  // Une seule creation : le drapeau tombe seulement sur erreur (la ref bloque le double clic avant le rendu).
  const creating = useRef(false)
  const [busy, setBusy] = useState(false)

  const set = (key: keyof CreateOrgForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  async function runSearch() {
    const invalid = sirenInputError(query)
    setSearchError(invalid ?? '')
    if (invalid) return
    setFound(null)
    try {
      const [company] = await search.mutateAsync(query)
      if (!company) {
        setSearchError('Aucune entreprise trouvée pour ce SIREN/SIRET')
        return
      }
      const prefill = prefillFromCompany(company)
      // Hors seuil de franchise, le regime prerempli est vide : on garde celui deja choisi.
      setForm((f) => ({ ...f, ...prefill, vatRegime: prefill.vatRegime || f.vatRegime }))
      setFound({ query, company })
    } catch (err) {
      setSearchError(httpError(err, 'Erreur lors de la recherche'))
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!found || creating.current) return
    const invalid = createOrgErrors(form)
    setErrors(invalid)
    if (Object.keys(invalid).length) return
    creating.current = true
    setBusy(true)
    setSaveError('')
    try {
      const created = await create.mutateAsync(buildCreateOrgPayload(found.query, form, found.company))
      await onCreated(created.org_id)
    } catch (err) {
      creating.current = false
      setBusy(false)
      setSaveError(httpError(err, 'Erreur lors de la création'))
    }
  }

  const seat = found?.company.siege_adresse
  const place = [seat?.code_postal, seat?.commune].filter(Boolean).join(' ')

  return (
    <Section
      title="Créer mon entreprise"
      description="Saisissez votre SIREN ou SIRET pour récupérer automatiquement les informations."
      actions={
        <Button variant="ghost" leadingIcon={ArrowLeft} onClick={onBack}>
          Retour
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Field label="SIREN ou SIRET" error={searchError || undefined}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <TextInput
                  value={query}
                  inputMode="numeric"
                  placeholder="362 521 879 00034"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void runSearch()
                    }
                  }}
                />
              </div>
              <Button leadingIcon={Search} loading={search.isPending} onClick={() => void runSearch()}>
                Rechercher
              </Button>
            </div>
          </Field>
          <p className="flex flex-wrap items-center gap-x-1 text-caption text-muted-foreground">
            Vous ne connaissez pas votre SIREN ?
            <TextLink href="https://www.pappers.fr" className="text-caption">
              Pappers
            </TextLink>
            ou
            <TextLink href="https://www.societe.com" className="text-caption">
              Societe.com
            </TextLink>
          </p>
        </div>

        {found ? (
          <>
            <Notice
              tone="success"
              icon={CheckCircle2}
              title={found.company.denomination ?? found.company.sigle ?? found.query.replace(/\s/g, '').slice(0, 9)}
            >
              {form.legalForm && <p>{form.legalForm}</p>}
              {place && <p>{place}</p>}
            </Notice>
            <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
              <Field label="Nom" required error={errors.name}>
                <TextInput value={form.name} onChange={(e) => set('name')(e.target.value)} />
              </Field>
              <Field label="Régime TVA">
                <SelectInput
                  options={[{ value: NO_VALUE, label: 'Sélectionner' }, ...VAT_REGIMES]}
                  value={form.vatRegime || NO_VALUE}
                  onValueChange={(v) => set('vatRegime')(v === NO_VALUE ? '' : v)}
                />
              </Field>
              <FieldGrid>
                <Field label="Email professionnel" error={errors.email}>
                  <TextInput type="email" value={form.email} onChange={(e) => set('email')(e.target.value)} />
                </Field>
                <Field label="Téléphone">
                  <TextInput type="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} />
                </Field>
              </FieldGrid>
              {saveError && (
                <Notice tone="danger" icon={CircleAlert}>
                  {saveError}
                </Notice>
              )}
              <Button type="submit" variant="primary" className="w-full" loading={busy}>
                {busy ? 'Création en cours…' : 'Créer ma structure'}
              </Button>
            </form>
          </>
        ) : (
          !search.isPending &&
          !searchError && <p className="text-center text-body text-muted-foreground">Recherchez votre SIREN pour continuer.</p>
        )}
      </div>
    </Section>
  )
}
