// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Modules de l'organisation. La configuration vit dans le moduleStore (la
// navigation la lit) ; la bascule est optimiste : PATCH de la configuration
// complete, retour a l'etat precedent si le serveur refuse.

import { useMutation } from '@tanstack/react-query'
import { toast } from '@/components/blocks'
import { useAccess } from '@/components/app/shell/access'
import { useApi } from '@/lib/apiContext'
import { toggleModule } from '@/lib/modules'
import { useModuleStore } from '@/stores/moduleStore'

export function useModuleToggle() {
  const api = useApi()
  const { orgId } = useAccess()
  return useMutation({
    mutationFn: async ({ key, enabled }: { key: string; enabled: boolean }) => {
      const previous = useModuleStore.getState().config
      const next = toggleModule(previous, key, enabled)
      useModuleStore.setState({ config: next })
      try {
        await api.patch(`/organizations/${orgId}/modules`, next)
      } catch (err) {
        useModuleStore.setState({ config: previous })
        throw err
      }
    },
    onError: () => toast.error('Module non modifié', 'Le changement a été annulé.'),
  })
}
