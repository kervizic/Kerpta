// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu d'un fichier (PDF ou image) dans un cadre de hauteur fixe, avec
// etats chargement et erreur. L'URL est une URL locale (blob) fournie par le parent.

import { FileWarning } from 'lucide-react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { EmptyState, Skeleton } from './States'

export interface FilePreviewProps {
  url: string | null
  title: string
  loading?: boolean
  error?: boolean
}

export function FilePreview({ url, title, loading = false, error = false }: FilePreviewProps) {
  const shape = useShape()
  const frame = cn('h-[70vh] w-full overflow-hidden border border-border bg-muted', shape.container)
  if (loading) return <Skeleton rows={6} />
  if (error || !url) {
    return <EmptyState icon={FileWarning} title="Impossible de charger le fichier" description="Téléchargez-le pour l’ouvrir." />
  }
  return <iframe src={url} title={title} className={frame} />
}
