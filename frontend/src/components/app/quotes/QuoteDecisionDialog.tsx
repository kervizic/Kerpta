// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Confirmation d'acceptation ou de facturation d'un devis, avec le numero de
// commande du client (facultatif).

import { useState } from 'react'
import { ConfirmDialog, Field, TextInput } from '@/components/blocks'

export type QuoteDecision = 'accept' | 'invoice'

const TEXTS: Record<QuoteDecision, { title: string; description: string; confirm: string }> = {
  accept: {
    title: 'Accepter le devis',
    description: 'Le devis sera enregistré puis accepté, et une commande sera créée automatiquement.',
    confirm: 'Accepter',
  },
  invoice: {
    title: 'Facturer le devis',
    description: 'Le devis sera enregistré puis accepté ; une commande et une facture seront créées automatiquement.',
    confirm: 'Facturer',
  },
}

export interface QuoteDecisionDialogProps {
  decision: QuoteDecision | null
  pending: boolean
  onCancel: () => void
  onConfirm: (decision: QuoteDecision, clientReference: string) => void
}

export function QuoteDecisionDialog({ decision, pending, onCancel, onConfirm }: QuoteDecisionDialogProps) {
  const [reference, setReference] = useState('')
  const [shown, setShown] = useState<QuoteDecision>('accept')
  // Garde le dernier texte affiche pendant l'animation de fermeture.
  if (decision && decision !== shown) setShown(decision)
  const text = TEXTS[decision ?? shown]
  return (
    <ConfirmDialog
      open={decision !== null}
      onOpenChange={(open) => {
        if (!open) {
          onCancel()
          setReference('')
        }
      }}
      title={text.title}
      description={text.description}
      confirmLabel={text.confirm}
      pending={pending}
      onConfirm={() => decision && onConfirm(decision, reference)}
    >
      <Field label="Numéro de commande client" description="Laisser vide si non disponible.">
        <TextInput autoFocus value={reference} onChange={(e) => setReference(e.target.value)} />
      </Field>
    </ConfirmDialog>
  )
}
