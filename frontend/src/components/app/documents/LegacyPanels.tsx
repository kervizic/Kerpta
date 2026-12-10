// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Panneaux ouverts par-dessus les overlays de documents. Fiche client et
// creation de client : overlays reecrits (etape 4b), empiles, disponibles dans
// l'apercu. Fiche article et profil de facturation : anciens panneaux dans
// LegacyLayer le temps de leur reecriture (Catalogue, Reglages), jamais dans
// l'apercu /kit car ils appellent l'API directement.

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LegacyLayer, toast } from '@/components/blocks'
import BillingProfileModal, { type BillingProfileData } from '@/components/app/BillingProfileModal'
import { ClientCreateOverlay } from '@/components/app/clients/ClientCreateOverlay'
import { ClientOverlay } from '@/components/app/clients/ClientOverlay'
import { ProductDetailModal } from '@/pages/app/CatalogPage'
import { useApi } from '@/lib/apiContext'

type Panel =
  | { kind: 'client'; id: string }
  | { kind: 'new-client'; onCreated: (id: string) => void }
  | { kind: 'product'; id: string }
  | { kind: 'profile'; profile: BillingProfileData | null }
  | null

export function useLegacyPanels() {
  const api = useApi()
  const qc = useQueryClient()
  const [panel, setPanel] = useState<Panel>(null)
  // Overlays reecrits : l'etat d'ouverture est separe pour laisser jouer la fermeture.
  const [overlayOpen, setOverlayOpen] = useState(false)
  const [seq, setSeq] = useState(0)
  const legacy = (next: Panel) => next?.kind === 'product' || next?.kind === 'profile'
  const open = (next: Panel) => {
    if (legacy(next) && api.preview) {
      toast.info('Indisponible dans l’aperçu', 'Ce panneau sera réécrit avec son écran.')
      return
    }
    setPanel(next)
    setSeq((n) => n + 1)
    setOverlayOpen(true)
  }
  const close = () => setPanel(null)

  const element =
    panel?.kind === 'client' ? (
      <ClientOverlay key={seq} clientId={panel.id} open={overlayOpen} onOpenChange={setOverlayOpen} />
    ) : panel?.kind === 'new-client' ? (
      <ClientCreateOverlay
        key={seq}
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        onCreated={(id) => {
          setOverlayOpen(false)
          void qc.invalidateQueries({ queryKey: ['clients'] })
          panel.onCreated(id)
        }}
      />
    ) : panel?.kind === 'product' ? (
      <LegacyLayer title="Fiche article" onClose={close}>
        <ProductDetailModal productId={panel.id} onClose={close} />
      </LegacyLayer>
    ) : panel?.kind === 'profile' ? (
      <LegacyLayer title="Profil de facturation" onClose={close}>
        <BillingProfileModal
          profile={panel.profile}
          onClose={close}
          onSaved={() => void qc.invalidateQueries({ queryKey: ['billing-profiles'] })}
        />
      </LegacyLayer>
    ) : null

  return {
    viewClient: (id: string) => open({ kind: 'client', id }),
    newClient: (onCreated: (id: string) => void) => open({ kind: 'new-client', onCreated }),
    editProduct: (id: string) => open({ kind: 'product', id }),
    editProfile: (profile: BillingProfileData | null) => open({ kind: 'profile', profile }),
    element,
  }
}
