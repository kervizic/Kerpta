// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onboarding, rejoindre : recherche d'une structure par SIREN ou SIRET exact, choix,
// message facultatif (limite du serveur), envoi de la demande. Aucune
// notification n'est envoyee : les textes n'en promettent pas (P10).

import { useState } from 'react'
import { ArrowLeft, CircleAlert, Search } from 'lucide-react'
import { Button, Field, Notice, PickList, Section, TextareaInput, TextInput } from '@/components/blocks'
import { useJoinRequest, useOrganizationSearch } from '@/hooks/useOrganization'
import { httpError } from '@/lib/api'
import { JOIN_MESSAGE_MAX, orgSearchQuery, type OrgSearchResult } from '@/lib/onboarding'

export interface JoinStepProps {
  onBack: () => void
  onSent: (orgName: string) => void
}

export function JoinStep({ onBack, onSent }: JoinStepProps) {
  const search = useOrganizationSearch()
  const join = useJoinRequest()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<OrgSearchResult[]>([])
  const [searchError, setSearchError] = useState('')
  const [selected, setSelected] = useState<OrgSearchResult | null>(null)
  const [message, setMessage] = useState('')
  const [sendError, setSendError] = useState('')
  const searchQuery = orgSearchQuery(query)
  const canSearch = searchQuery !== null

  async function runSearch() {
    if (searchQuery === null) return
    setSearchError('')
    setResults([])
    try {
      const found = await search.mutateAsync(searchQuery)
      setResults(found)
      if (!found.length) setSearchError('Aucune structure trouvée pour cette recherche')
    } catch (err) {
      setSearchError(httpError(err, 'Erreur lors de la recherche'))
    }
  }

  async function send() {
    if (!selected) return
    setSendError('')
    try {
      await join.mutateAsync({ orgId: selected.org_id, message })
      onSent(selected.org_name)
    } catch (err) {
      setSendError(httpError(err, "Erreur lors de l'envoi de la demande"))
    }
  }

  return (
    <Section
      title="Rejoindre une structure"
      description="Saisissez le SIREN (9 chiffres) ou le SIRET (14 chiffres) de la structure, puis envoyez votre demande."
      actions={
        <Button variant="ghost" leadingIcon={ArrowLeft} onClick={onBack}>
          Retour
        </Button>
      }
    >
      {selected ? (
        <Section
          title={selected.org_name}
          description={`SIREN ${selected.org_siren}`}
          actions={
            <Button variant="tertiary" onClick={() => setSelected(null)}>
              Changer
            </Button>
          }
        >
          <div className="flex flex-col gap-4">
            <Field label="Message (facultatif)" description={`${JOIN_MESSAGE_MAX} caractères maximum`}>
              <TextareaInput
                value={message}
                rows={3}
                maxLength={JOIN_MESSAGE_MAX}
                placeholder="Présentez-vous en quelques mots…"
                onChange={(e) => setMessage(e.target.value)}
              />
            </Field>
            {sendError && (
              <Notice tone="danger" icon={CircleAlert}>
                {sendError}
              </Notice>
            )}
            <Button variant="primary" className="w-full" loading={join.isPending} onClick={() => void send()}>
              {join.isPending ? 'Envoi en cours…' : 'Envoyer ma demande'}
            </Button>
          </div>
        </Section>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="SIREN (9 chiffres) ou SIRET (14 chiffres) de la structure" hideLabel error={searchError || undefined}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <TextInput
                  value={query}
                  placeholder="SIREN (9 chiffres) ou SIRET (14 chiffres)"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void runSearch()
                    }
                  }}
                />
              </div>
              <Button leadingIcon={Search} loading={search.isPending} disabled={!canSearch} onClick={() => void runSearch()}>
                Rechercher
              </Button>
            </div>
          </Field>
          {results.length > 0 && (
            <PickList
              label="Structures trouvées"
              groups={[
                {
                  key: 'results',
                  title: 'Résultats',
                  options: results.map((r) => ({
                    key: r.org_id,
                    label: r.org_name,
                    detail: `SIREN ${r.org_siren}`,
                    aside: 'Sélectionner',
                    onSelect: () => setSelected(r),
                  })),
                },
              ]}
            />
          )}
        </div>
      )}
    </Section>
  )
}
