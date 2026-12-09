// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Import IA d'un document : envoi du fichier, l'extraction tourne ensuite
// en tache de fond (Celery) et apparait dans la page Import IA.

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'

export function useExtractDocument() {
  const api = useApi()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.post('/ai/extract-document', form)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['imports'] }),
  })
}
