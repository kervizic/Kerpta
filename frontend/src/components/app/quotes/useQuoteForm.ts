// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etat du formulaire de devis et regles de saisie : chargement du devis,
// profil de facturation par defaut, profil du client, actualisation d'une
// ligne depuis le catalogue. `baseline` : formulaire de reference de la garde
// de modification (devis charge, ou formulaire vide avec le profil par defaut).
// `draft` : saisie mise de cote au depart vers « Nouveau client » (N9), reprise
// telle quelle si le devis est encore modifiable.

import { useEffect, useState } from 'react'
import { toISODate } from '@/components/blocks'
import type { BillingProfile } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import type { CatalogProduct } from '@/hooks/useProducts'
import { seedDefaultProfile } from '@/lib/billing'
import { applyCatalogProduct } from '@/lib/documentLines'
import { restoreDraft, type DocumentDraft } from '@/lib/navigation'
import { emptyQuoteForm, isQuoteEditable, quoteToForm, type QuoteDetail, type QuoteForm } from '@/lib/quotes'

/** Applique un profil : profil choisi, et son pied de page s'il en a un. */
export function applyProfile(form: QuoteForm, profileId: string, profiles: readonly BillingProfile[]): QuoteForm {
  const profile = profiles.find((p) => p.id === profileId)
  if (!profile) return { ...form, billingProfileId: profileId }
  return { ...form, billingProfileId: profile.id, footer: profile.footer || form.footer }
}

export function useQuoteForm(
  quoteId: string | null,
  detail: QuoteDetail | undefined,
  profiles: readonly BillingProfile[] | undefined,
  draft: DocumentDraft<QuoteForm> | null = null,
) {
  const [restored] = useState(() => (quoteId ? null : restoreDraft(draft, true)))
  const [form, setForm] = useState<QuoteForm | null>(() => restored?.form ?? (quoteId ? null : emptyQuoteForm(toISODate(new Date()))))
  const [baseline, setBaseline] = useState<QuoteForm | null>(() => restored?.baseline ?? form)

  // Modification : le formulaire part du devis charge (une seule fois), ou de la saisie mise de cote.
  if (quoteId && detail && !form) {
    const loaded = quoteToForm(detail)
    const start = restoreDraft(draft, isQuoteEditable(detail.status)) ?? { form: loaded, baseline: loaded }
    setForm(start.form)
    setBaseline(start.baseline)
  }

  // Creation : formulaire pret sans attendre ; a l'arrivee des profils, profil par defaut
  // et son pied de page si aucun n'est saisi, rien d'autre (deja dans une saisie reprise).
  const [seeded, setSeeded] = useState(Boolean(quoteId || restored))
  useEffect(() => {
    if (seeded || !profiles) return
    setSeeded(true)
    const withDefault = (f: QuoteForm | null) => (f ? seedDefaultProfile(f, profiles) : f)
    setForm(withDefault)
    setBaseline(withDefault)
  }, [seeded, profiles])

  const patch = (changes: Partial<QuoteForm>) => setForm((f) => (f ? { ...f, ...changes } : f))

  /** Choix d'un client : son profil de facturation s'applique s'il en a un. */
  const selectClient = (clientId: string, client: ClientOption | undefined) =>
    setForm((f) => {
      if (!f) return f
      const next = { ...f, clientId }
      return client?.billing_profile_id && profiles ? applyProfile(next, client.billing_profile_id, profiles) : next
    })

  const selectProfile = (profileId: string) => setForm((f) => (f ? applyProfile(f, profileId, profiles ?? []) : f))

  /** Recopie l'article source dans la ligne (quantite et remise inchangees). */
  const refreshLine = (lineKey: string, product: CatalogProduct) =>
    setForm((f) => (f ? { ...f, lines: f.lines.map((l) => (l.key === lineKey ? applyCatalogProduct(l, product) : l)) } : f))

  return { form, baseline, setForm, patch, selectClient, selectProfile, refreshLine }
}
