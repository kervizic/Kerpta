// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etat du formulaire de devis et regles de saisie : chargement du devis,
// profil de facturation par defaut, profil du client, actualisation d'une
// ligne depuis le catalogue.

import { useEffect, useState } from 'react'
import { toISODate } from '@/components/blocks'
import type { BillingProfile } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import type { CatalogProduct } from '@/hooks/useProducts'
import { emptyQuoteForm, quoteToForm, type QuoteDetail, type QuoteForm } from '@/lib/quotes'

/** Applique un profil : profil choisi, et son pied de page s'il en a un. */
export function applyProfile(form: QuoteForm, profileId: string, profiles: readonly BillingProfile[]): QuoteForm {
  const profile = profiles.find((p) => p.id === profileId)
  if (!profile) return { ...form, billingProfileId: profileId }
  return { ...form, billingProfileId: profile.id, footer: profile.footer || form.footer }
}

export function useQuoteForm(quoteId: string | null, detail: QuoteDetail | undefined, profiles: readonly BillingProfile[] | undefined) {
  const [form, setForm] = useState<QuoteForm | null>(() => (quoteId ? null : emptyQuoteForm(toISODate(new Date()))))

  // Modification : le formulaire part du devis charge (une seule fois).
  if (quoteId && detail && !form) setForm(quoteToForm(detail))

  // Creation : profil par defaut preselectionne avec son pied de page.
  const [seeded, setSeeded] = useState(Boolean(quoteId))
  useEffect(() => {
    if (seeded || !profiles) return
    setSeeded(true)
    const def = profiles.find((p) => p.is_default)
    if (def) setForm((f) => (f ? applyProfile(f, def.id, profiles) : f))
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
    setForm((f) =>
      f
        ? {
            ...f,
            lines: f.lines.map((l) =>
              l.key === lineKey
                ? {
                    ...l,
                    reference: product.reference || '',
                    description: product.name + (product.description ? `\n${product.description}` : ''),
                    unit: product.unit || '',
                    unit_price: product.unit_price != null ? String(product.unit_price) : '0',
                    vat_rate: String(product.vat_rate),
                  }
                : l,
            ),
          }
        : f,
    )

  return { form, setForm, patch, selectClient, selectProfile, refreshLine }
}
