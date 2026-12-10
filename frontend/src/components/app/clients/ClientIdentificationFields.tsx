// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Identification d'une entreprise a la creation : SIREN, SIRET et TVA pour la
// France (recherche SIRENE), TVA pour l'UE (recherche VIES), TVA libre ailleurs.
// Le premier resultat remplit le formulaire ; pour un SIREN, le siege est choisi.

import { useState, type Dispatch, type SetStateAction } from 'react'
import { Search } from 'lucide-react'
import { Field, IconButton, TextInput } from '@/components/blocks'
import { useCompanyLookup } from '@/hooks/useClients'
import { httpError } from '@/lib/api'
import {
  applyEtablissement,
  applySearchResult,
  canSearch,
  identificationMode,
  type CreateClientForm,
  type SearchKind,
} from '@/lib/clients'
import type { LookupState } from './ClientCreateOverlay'

const FIELDS: Record<SearchKind, { key: 'siren' | 'siret' | 'vatNumber'; label: string; placeholder: string; maxLength?: number }> = {
  siren: { key: 'siren', label: 'SIREN', placeholder: '9 chiffres', maxLength: 11 },
  siret: { key: 'siret', label: 'SIRET', placeholder: '14 chiffres', maxLength: 17 },
  vat: { key: 'vatNumber', label: 'TVA intracommunautaire', placeholder: 'FR12345678901' },
}

export interface ClientIdentificationFieldsProps {
  form: CreateClientForm
  setForm: Dispatch<SetStateAction<CreateClientForm>>
  onFound: (lookup: LookupState) => void
  onError: (message: string) => void
}

export function ClientIdentificationFields({ form, setForm, onFound, onError }: ClientIdentificationFieldsProps) {
  const lookup = useCompanyLookup()
  const [searching, setSearching] = useState<SearchKind | null>(null)
  const mode = identificationMode(form)

  async function search(kind: SearchKind) {
    const query = form[FIELDS[kind].key].replace(/\s/g, '')
    if (!query) return
    setSearching(kind)
    onError('')
    onFound({ results: [], details: null })
    try {
      const found = await lookup(query)
      onFound(found)
      const first = found.results[0]
      if (first) {
        const siege = found.details?.etablissements_actifs?.find((e) => e.siege)
        setForm((f) => {
          const filled = applySearchResult(f, first)
          return siege ? applyEtablissement(filled, siege) : filled
        })
      }
    } catch (err) {
      onError(httpError(err, 'Erreur lors de la recherche'))
    } finally {
      setSearching(null)
    }
  }

  const field = (kind: SearchKind, searchable: boolean) => {
    const f = FIELDS[kind]
    const value = form[f.key]
    return (
      <Field label={f.label}>
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <TextInput
              value={value}
              placeholder={f.placeholder}
              maxLength={f.maxLength}
              onChange={(e) => {
                const next = e.target.value
                setForm((prev) => {
                  const updated = { ...prev }
                  updated[f.key] = next
                  return updated
                })
              }}
              onKeyDown={(e) => {
                if (searchable && e.key === 'Enter' && canSearch(kind, value)) {
                  e.preventDefault()
                  void search(kind)
                }
              }}
            />
          </div>
          {searchable && (
            <IconButton
              label={`Rechercher par ${f.label}`}
              icon={Search}
              loading={searching === kind}
              disabled={searching !== null || !canSearch(kind, value)}
              onClick={() => void search(kind)}
            />
          )}
        </div>
      </Field>
    )
  }

  if (mode === 'france') {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {field('siren', true)}
        {field('siret', true)}
        {field('vat', true)}
      </div>
    )
  }
  return field('vat', mode === 'eu')
}
