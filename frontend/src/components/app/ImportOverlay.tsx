// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Import IA d'un document (image ou PDF) : l'extraction cree un brouillon,
// en tache de fond ; le resultat apparait dans la page Import IA.

import { useState } from 'react'
import { Upload } from 'lucide-react'
import { Button, FileDrop, Overlay, toast } from '@/components/blocks'
import { httpError } from '@/lib/api'
import { useExtractDocument } from '@/hooks/useImports'

const DOC_LABELS = { quote: 'devis', invoice: 'facture', order: 'commande' } as const

export interface ImportOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentType: keyof typeof DOC_LABELS
  onImported: () => void
}

export function ImportOverlay({ open, onOpenChange, documentType, onImported }: ImportOverlayProps) {
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const extract = useExtractDocument()
  const label = DOC_LABELS[documentType]

  const close = (next: boolean) => {
    if (extract.isPending) return
    onOpenChange(next)
    if (!next) {
      setFile(null)
      setError(null)
    }
  }

  const run = () => {
    if (!file) return
    setError(null)
    extract.mutate(file, {
      onSuccess: () => {
        toast.success('Document envoyé', 'L’extraction IA est en cours. Retrouvez le résultat dans Import IA.')
        onImported()
        close(false)
      },
      onError: (err) => setError(httpError(err, 'Erreur lors de l’envoi du fichier.')),
    })
  }

  return (
    <Overlay
      open={open}
      onOpenChange={close}
      size="md"
      title={`Import IA - ${label}`}
      description={`L’IA extrait les données et crée un ${label} brouillon, modifiable ensuite.`}
      footer={
        <>
          <Button variant="ghost" disabled={extract.isPending} onClick={() => close(false)}>
            Annuler
          </Button>
          <Button variant="primary" leadingIcon={Upload} loading={extract.isPending} disabled={!file} onClick={run}>
            Importer en {label} brouillon
          </Button>
        </>
      }
    >
      <FileDrop
        file={file}
        onFile={(f) => {
          setFile(f)
          setError(null)
        }}
        hint="Cliquez ou glissez un PDF ou une image"
        detail="JPG, PNG, PDF, 10 Mo au plus"
        disabled={extract.isPending}
      />
      {error && (
        <p role="alert" className="text-body text-danger-fg">
          {error}
        </p>
      )}
    </Overlay>
  )
}
