// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Sections « Fournisseurs » et « Modèles » : liste des fournisseurs (etat du
// dernier test, synchronisation, ajout, modification, suppression avec ses
// modeles) puis modeles regroupes par fournisseur (activation, suppression).

import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, IconButton, SettingsList, toast } from '@/components/blocks'
import { useAiMutations } from '@/hooks/useAiConfig'
import { modelsByProvider, providerTypeLabel, type AiModel, type AiProvider } from '@/lib/ai'
import type { Tone } from '@/lib/status'
import { AiProviderOverlay } from './AiProviderOverlay'

const CHECK: Record<string, { label: string; tone: Tone }> = {
  true: { label: 'Connecté', tone: 'success' },
  false: { label: 'Connexion échouée', tone: 'danger' },
}

export function AiProvidersSection({ providers, models }: { providers: readonly AiProvider[]; models: readonly AiModel[] }) {
  const { syncProvider, deleteProvider, toggleModel, deleteModel } = useAiMutations()
  const [editing, setEditing] = useState<AiProvider | null>(null)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const open = (p: AiProvider | null) => {
    setEditing(p)
    setOverlayOpen(true)
  }

  return (
    <>
      <SettingsList
        title="Fournisseurs"
        items={providers}
        itemKey={(p) => p.id}
        itemLabel={(p) => p.name}
        itemMeta={(p) => `${providerTypeLabel(p.type)} - ${p.model_count} modèle${p.model_count > 1 ? "s" : ""} - ${p.base_url || 'API cloud'}`}
        itemBadges={(p) => {
          const check = p.last_check_ok === null ? null : CHECK[String(p.last_check_ok)]
          return check ? [check] : []
        }}
        itemActions={(p) => (
          <IconButton
            label={`Synchroniser les modèles : ${p.name}`}
            icon={RefreshCw}
            disabled={syncProvider.isPending}
            onClick={() =>
              syncProvider.mutate(p.id, {
                onSuccess: (res) => toast.success(res.message),
                onError: () => toast.error('Erreur lors de la synchronisation'),
              })
            }
          />
        )}
        emptyTitle="Aucun fournisseur"
        onAdd={() => open(null)}
        onEdit={open}
        onDelete={(p) =>
          deleteProvider.mutate(p.id, {
            onSuccess: () => toast.success('Fournisseur supprimé'),
            onError: () => toast.error('Erreur lors de la suppression'),
          })
        }
        deleteDescription={() => 'Le fournisseur et tous ses modèles seront supprimés.'}
      />
      {modelsByProvider(providers, models).map(({ provider, models: list }) => (
        <SettingsList
          key={provider.id}
          title={`Modèles - ${provider.name}`}
          items={list}
          itemKey={(m) => m.id}
          itemLabel={(m) => m.display_name}
          itemMeta={(m) => (m.capabilities?.length ? m.capabilities.join(', ') : undefined)}
          itemBadges={(m) => [m.is_active ? { label: 'Actif', tone: 'success' } : { label: 'Inactif', tone: 'neutral' }]}
          itemActions={(m) => (
            <Button variant="tertiary" size="compact" onClick={() => toggleModel.mutate(m)}>
              {m.is_active ? 'Désactiver' : 'Activer'}
            </Button>
          )}
          onDelete={(m) => deleteModel.mutate(m.id)}
        />
      ))}
      <AiProviderOverlay open={overlayOpen} provider={editing} onClose={() => setOverlayOpen(false)} />
    </>
  )
}
