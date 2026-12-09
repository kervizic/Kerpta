// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Pied de l'overlay devis : actions selon le statut.
// Modifiable (brouillon, envoye) : enregistrer, PDF, envoyer, accepter, facturer.
// Consultation (accepte, refuse, expire) : PDF et dupliquer.

import { Check, Copy, FileDown, Receipt, Send } from 'lucide-react'
import { Button } from '@/components/blocks'

/** Action en cours (bouton en chargement). */
export type QuoteAction = 'save' | 'pdf' | 'send' | 'accept' | 'invoice' | 'duplicate' | null

export interface QuoteFooterProps {
  readOnly: boolean
  /** Action en cours ; tous les boutons sont bloques pendant ce temps. */
  pending: QuoteAction
  /** Sans client, rien ne peut etre enregistre. */
  canSave: boolean
  onCancel: () => void
  onSave: (action: 'save' | 'pdf' | 'send') => void
  onDecision: (decision: 'accept' | 'invoice') => void
  onDownload: () => void
  onDuplicate: () => void
}

export function QuoteFooter({ readOnly, pending, canSave, onCancel, onSave, onDecision, onDownload, onDuplicate }: QuoteFooterProps) {
  const busy = pending !== null
  if (readOnly) {
    return (
      <>
        <Button variant="ghost" onClick={onCancel}>
          Fermer
        </Button>
        <Button variant="secondary" leadingIcon={FileDown} onClick={onDownload}>
          Télécharger le PDF
        </Button>
        <Button variant="primary" leadingIcon={Copy} loading={pending === 'duplicate'} disabled={busy} onClick={onDuplicate}>
          Dupliquer
        </Button>
      </>
    )
  }
  const locked = busy || !canSave
  return (
    <>
      <Button variant="ghost" className="mr-auto" onClick={onCancel}>
        Annuler
      </Button>
      <Button variant="secondary" leadingIcon={FileDown} loading={pending === 'pdf'} disabled={locked} onClick={() => onSave('pdf')}>
        Télécharger le PDF
      </Button>
      <Button variant="secondary" leadingIcon={Check} disabled={locked} onClick={() => onDecision('accept')}>
        Accepter
      </Button>
      <Button variant="secondary" leadingIcon={Receipt} disabled={locked} onClick={() => onDecision('invoice')}>
        Facturer
      </Button>
      <Button variant="secondary" leadingIcon={Send} loading={pending === 'send'} disabled={locked} onClick={() => onSave('send')}>
        Envoyer
      </Button>
      <Button variant="primary" loading={pending === 'save'} disabled={locked} onClick={() => onSave('save')}>
        Enregistrer
      </Button>
    </>
  )
}
