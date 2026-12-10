// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Anciens panneaux encore ouverts par-dessus les overlays de documents
// (fiche client, creation de client, fiche article, profil de facturation),
// le temps qu'ils soient reecrits avec Clients, Catalogue et Reglages.
// Jamais dans l'apercu /kit : ils appellent l'API directement.

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LegacyLayer, toast } from '@/components/blocks'
import BillingProfileModal, { type BillingProfileData } from '@/components/app/BillingProfileModal'
import ClientPanel from '@/components/app/ClientPanel'
import { CreateClientForm } from '@/pages/app/ClientsPage'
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
  const open = (next: Panel) =>
    next && api.preview ? toast.info('Indisponible dans l’aperçu', 'Ce panneau sera réécrit avec son écran.') : setPanel(next)
  const close = () => setPanel(null)

  const element =
    panel?.kind === 'client' ? (
      <LegacyLayer title="Fiche client" onClose={close}>
        <ClientPanel clientId={panel.id} compact onClose={close} />
      </LegacyLayer>
    ) : panel?.kind === 'new-client' ? (
      <LegacyLayer title="Nouveau client" onClose={close}>
        <CreateClientForm
          onClose={close}
          onCreated={(id) => {
            close()
            void qc.invalidateQueries({ queryKey: ['clients'] })
            panel.onCreated(id)
          }}
        />
      </LegacyLayer>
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
