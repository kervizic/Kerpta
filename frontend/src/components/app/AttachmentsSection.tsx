// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Pieces jointes d'un document : liste, ajout, telechargement, suppression.

import { useState } from 'react'
import { Download, FileText, Paperclip, Sparkles, Trash2 } from 'lucide-react'
import {
  ConfirmDialog,
  DateText,
  FileButton,
  IconButton,
  Section,
  Skeleton,
  ToneBadge,
  toast,
} from '@/components/blocks'
import { formatFileSize, useAttachments, type Attachment, type AttachmentParent } from '@/hooks/useAttachments'
import { useOffline } from '@/stores/connectionStore'

export interface AttachmentsSectionProps {
  parentType: AttachmentParent
  parentId: string
}

export function AttachmentsSection({ parentType, parentId }: AttachmentsSectionProps) {
  const { list, upload, remove, download } = useAttachments(parentType, parentId)
  const [toDelete, setToDelete] = useState<Attachment | null>(null)
  const items = list.data ?? []
  const offline = useOffline()

  const onFile = (file: File) =>
    upload.mutate(file, { onError: () => toast.error('La pièce jointe n’a pas pu être ajoutée.') })

  return (
    <Section
      title={items.length > 0 ? `Pièces jointes (${items.length})` : 'Pièces jointes'}
      actions={<FileButton label="Joindre" icon={Paperclip} onFile={onFile} loading={upload.isPending} disabled={offline} />}
    >
      {list.isLoading ? (
        <Skeleton rows={2} />
      ) : items.length === 0 ? (
        <p className="text-body text-muted-foreground">Aucune pièce jointe. Images et PDF acceptés.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2">
              <FileText className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2">
                  <span className="truncate text-body text-foreground">{a.filename}</span>
                  {a.import_id && (
                    <ToneBadge tone="brand">
                      <Sparkles className="mr-1 size-3" strokeWidth={1.5} aria-hidden />
                      Import IA
                    </ToneBadge>
                  )}
                </span>
                <span className="text-caption text-muted-foreground">
                  {formatFileSize(a.file_size)} · <DateText value={a.created_at} format="datetime" />
                </span>
              </div>
              <IconButton label={`Télécharger ${a.filename}`} icon={Download} onClick={() => void download(a)} />
              <IconButton label={`Supprimer ${a.filename}`} icon={Trash2} onClick={() => setToDelete(a)} disabled={offline} />
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Supprimer la pièce jointe ?"
        description={toDelete ? `« ${toDelete.filename} » sera supprimée définitivement.` : undefined}
        confirmLabel="Supprimer"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          toDelete &&
          remove.mutate(toDelete.id, {
            onSuccess: () => setToDelete(null),
            onError: () => toast.error('La suppression a échoué.'),
          })
        }
      />
    </Section>
  )
}
