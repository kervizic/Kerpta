// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Etiquette du filtre par client d'une liste (docs/usine/navigation/spec.md, A.4 a A.7) :
// « Client : nom », ou « Client introuvable » (supprime, autre societe), retirable.

import { X } from 'lucide-react'
import { IconButton, ToneBadge } from '@/components/blocks'
import { useClient } from '@/hooks/useClients'

export function ClientFilterTag({ clientId, onRemove }: { clientId: string; onRemove: () => void }) {
  const client = useClient(clientId)
  const label = client.data ? `Client : ${client.data.name}` : client.isError ? 'Client introuvable' : 'Client'

  return (
    <div className="flex items-center gap-1">
      <ToneBadge tone="neutral">{label}</ToneBadge>
      <IconButton icon={X} label={`Retirer le filtre ${label}`} onClick={onRemove} />
    </div>
  )
}
