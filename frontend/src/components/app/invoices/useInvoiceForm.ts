// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etat du formulaire de facture : chargement, profil par defaut, profil du
// client, echeance recalculee, actualisation d'une ligne depuis le catalogue.
// `baseline` : formulaire de reference de la garde de modification (facture
// chargee, ou formulaire vide avec le profil par defaut). `draft` : saisie mise
// de cote au depart vers « Nouveau client » (N9), reprise telle quelle si la
// facture est encore modifiable.

import { useEffect, useState } from 'react'
import { toISODate } from '@/components/blocks'
import type { BillingProfile } from '@/hooks/useBilling'
import type { ClientOption } from '@/hooks/useClients'
import type { CatalogProduct } from '@/hooks/useProducts'
import { seedDefaultProfile } from '@/lib/billing'
import { applyCatalogProduct } from '@/lib/documentLines'
import {
  applyInvoiceProfile,
  changeIssueDate,
  emptyInvoiceForm,
  invoiceToForm,
  isInvoiceEditable,
  type InvoiceDetail,
  type InvoiceForm,
} from '@/lib/invoices'
import { restoreDraft, type DocumentDraft } from '@/lib/navigation'

export function useInvoiceForm(
  invoiceId: string | null,
  detail: InvoiceDetail | undefined,
  profiles: readonly BillingProfile[] | undefined,
  draft: DocumentDraft<InvoiceForm> | null = null,
) {
  const [restored] = useState(() => (invoiceId ? null : restoreDraft(draft, true)))
  const [form, setForm] = useState<InvoiceForm | null>(() => restored?.form ?? (invoiceId ? null : emptyInvoiceForm(toISODate(new Date()))))
  const [baseline, setBaseline] = useState<InvoiceForm | null>(() => restored?.baseline ?? form)

  // Modification : le formulaire part de la facture chargee (une seule fois), ou de la saisie mise de cote.
  if (invoiceId && detail && !form) {
    const loaded = invoiceToForm(detail)
    const start = restoreDraft(draft, isInvoiceEditable(detail.status)) ?? { form: loaded, baseline: loaded }
    setForm(start.form)
    setBaseline(start.baseline)
  }

  // Creation : formulaire pret sans attendre ; a l'arrivee des profils, profil par defaut
  // et son pied de page si aucun n'est saisi, rien d'autre (deja dans une saisie reprise).
  const [seeded, setSeeded] = useState(Boolean(invoiceId || restored))
  useEffect(() => {
    if (seeded || !profiles) return
    setSeeded(true)
    const withDefault = (f: InvoiceForm | null) => (f ? seedDefaultProfile(f, profiles) : f)
    setForm(withDefault)
    setBaseline(withDefault)
  }, [seeded, profiles])

  const update = (fn: (f: InvoiceForm) => InvoiceForm) => setForm((f) => (f ? fn(f) : f))

  return {
    form,
    baseline,
    patch: (changes: Partial<InvoiceForm>) => update((f) => ({ ...f, ...changes })),
    /** Choix d'un client : son profil de facturation s'applique s'il en a un. */
    selectClient: (clientId: string, client: ClientOption | undefined) =>
      update((f) => {
        const next = { ...f, clientId }
        return client?.billing_profile_id && profiles ? applyInvoiceProfile(next, client.billing_profile_id, profiles) : next
      }),
    selectProfile: (profileId: string) => update((f) => applyInvoiceProfile(f, profileId, profiles ?? [])),
    setIssueDate: (issueDate: string) => update((f) => changeIssueDate(f, issueDate)),
    refreshLine: (lineKey: string, product: CatalogProduct) =>
      update((f) => ({ ...f, lines: f.lines.map((l) => (l.key === lineKey ? applyCatalogProduct(l, product) : l)) })),
  }
}
