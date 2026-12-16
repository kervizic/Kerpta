// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Panneaux ouverts par-dessus les documents : fiche client, creation de client,
// fiche article (etape 4b) et profil de facturation (etape 5), disponibles dans
// l'apercu. Ecran du lot 1 : une seule couche (fiche article, profil), « Voir le
// client » est un lien vers sa fiche (clientHref) et « Nouveau client » ouvre son
// ecran (N9, useDocumentDraft) ; fenetre du lot 2 : fiche client empilee
// (viewClient) et creation de client en couche (newClient).

import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BillingProfileOverlay } from '@/components/app/settings/billing/BillingProfileOverlay'
import type { BillingProfileInput } from '@/lib/billing'
import { ClientCreateOverlay } from '@/components/app/clients/ClientCreateOverlay'
import { ClientOverlay } from '@/components/app/clients/ClientOverlay'
import { ProductOverlay } from '@/components/app/catalog/ProductOverlay'
import { objectHref } from '@/lib/navigation'

type Panel =
  | { kind: 'client'; id: string }
  | { kind: 'new-client'; onCreated: (id: string) => void }
  | { kind: 'product'; id: string }
  | { kind: 'profile'; profile: BillingProfileInput | null }
  | null

export function useDocumentPanels(mode: 'screen' | 'window' = 'window') {
  const qc = useQueryClient()
  const [panel, setPanel] = useState<Panel>(null)
  // Overlays reecrits : l'etat d'ouverture est separe pour laisser jouer la fermeture.
  const [overlayOpen, setOverlayOpen] = useState(false)
  const [seq, setSeq] = useState(0)
  // Stable : passee a useLeaveGuard.
  const close = useCallback(() => setOverlayOpen(false), [])
  const open = (next: Panel) => {
    setPanel(next)
    setSeq((n) => n + 1)
    setOverlayOpen(true)
  }

  const element =
    panel?.kind === 'client' ? (
      <ClientOverlay key={seq} clientId={panel.id} mode={{ kind: 'window', open: overlayOpen, onOpenChange: setOverlayOpen, size: 'lg' }} />
    ) : panel?.kind === 'new-client' ? (
      <ClientCreateOverlay
        key={seq}
        mode={{ kind: 'window', open: overlayOpen, onOpenChange: setOverlayOpen, size: 'md' }}
        onCreated={(id) => {
          setOverlayOpen(false)
          void qc.invalidateQueries({ queryKey: ['clients'] })
          panel.onCreated(id)
        }}
      />
    ) : panel?.kind === 'product' ? (
      <ProductOverlay key={seq} productId={panel.id} open={overlayOpen} onOpenChange={setOverlayOpen} />
    ) : panel?.kind === 'profile' ? (
      <BillingProfileOverlay key={seq} open={overlayOpen} onOpenChange={setOverlayOpen} profile={panel.profile} />
    ) : null

  return {
    viewClient: (id: string) => open({ kind: 'client', id }),
    clientHref: mode === 'screen' ? (id: string) => objectHref('clients', id) : undefined,
    newClient: (onCreated: (id: string) => void) => open({ kind: 'new-client', onCreated }),
    editProduct: (id: string) => open({ kind: 'product', id }),
    editProfile: (profile: BillingProfileInput | null) => open({ kind: 'profile', profile }),
    /** Ferme la couche ouverte (avant la question de N6). */
    close,
    element,
  }
}
