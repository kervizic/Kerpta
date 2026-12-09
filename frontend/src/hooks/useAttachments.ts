// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Pieces jointes d'un document : liste, ajout (fichier), suppression, telechargement.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '@/lib/apiContext'
import { useOrgScope } from './useOrgScope'

export type AttachmentParent = 'quote' | 'invoice' | 'order'

export interface Attachment {
  id: string
  filename: string
  file_size: number
  file_url: string
  content_type: string
  import_id: string | null
  created_at: string
}

/** 2048 -> "2 Ko" (format d'origine). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

export function useAttachments(parentType: AttachmentParent, parentId: string) {
  const api = useApi()
  const org = useOrgScope()
  const qc = useQueryClient()
  const key = ['attachments', org, parentType, parentId]
  const list = useQuery({
    queryKey: key,
    queryFn: () => api.get<Attachment[]>('/attachments', { parent_type: parentType, parent_id: parentId }),
  })
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      form.append('parent_type', parentType)
      form.append('parent_id', parentId)
      return api.post('/attachments', form)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/attachments/${id}`),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  const download = (a: Attachment) => api.download(`/attachments/${a.id}/file`, a.filename || 'piece-jointe')
  return { list, upload, remove, download }
}
