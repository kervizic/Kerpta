// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Edition d'un element de reglage (compte bancaire, profil, connexion,
// fournisseur IA...) : un seul Overlay, memes libelles partout
// (« Annuler » puis « Enregistrer » ; « Ajouter » a la creation).

import type { FormEvent, ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button, Notice, Overlay, type OverlaySize } from '@/components/blocks'

export interface SettingsFormOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  /** Creation : le bouton principal dit « Ajouter ». */
  creating?: boolean
  submitLabel?: string
  pending?: boolean
  /** Bouton principal desactive (formulaire incomplet). */
  invalid?: boolean
  error?: string | null
  onSubmit: () => void
  size?: OverlaySize
  children: ReactNode
}

export function SettingsFormOverlay({
  open,
  onOpenChange,
  title,
  description,
  creating = false,
  submitLabel,
  pending = false,
  invalid = false,
  error,
  onSubmit,
  size = 'md',
  children,
}: SettingsFormOverlayProps) {
  const formId = `settings-form-${title.replace(/\W+/g, '-')}`
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!pending && !invalid) onSubmit()
  }
  return (
    <Overlay
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="tertiary" disabled={pending} onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={pending} disabled={invalid}>
            {submitLabel ?? (creating ? 'Ajouter' : 'Enregistrer')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && (
          <Notice tone="danger" icon={CircleAlert}>
            {error}
          </Notice>
        )}
        {children}
      </form>
    </Overlay>
  )
}
