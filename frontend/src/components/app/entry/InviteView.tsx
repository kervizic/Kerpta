// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Vue de l'invitation : apercu, acceptation, invitation invalide.

import { CheckCircle2, CircleAlert, Loader2, TriangleAlert } from 'lucide-react'
import { Button, DateText, DescriptionList, Notice } from '@/components/blocks'
import { roleLabel } from '@/lib/roles'
import type { InvitePreview } from '@/lib/session'
import { EntryFrame } from './EntryFrame'

export type InviteState =
  | { kind: 'loading' }
  | { kind: 'invalid'; message: string }
  | { kind: 'preview'; invite: InvitePreview; accepting: boolean }
  | { kind: 'accepted'; orgName: string }

export interface InviteViewProps {
  state: InviteState
  onAccept: () => void
  onLater: () => void
  onBackToApp: () => void
}

const TITLES = {
  loading: 'Invitation',
  invalid: 'Invitation invalide',
  preview: 'Invitation à rejoindre',
} as const

export function InviteView({ state, onAccept, onLater, onBackToApp }: InviteViewProps) {
  const title = state.kind === 'accepted' ? `Vous avez rejoint ${state.orgName}` : TITLES[state.kind]

  return (
    <EntryFrame title={title}>
      {state.kind === 'loading' && (
        <div role="status" className="flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 className="size-6 animate-spin text-primary motion-reduce:animate-none" strokeWidth={1.5} aria-hidden />
          <p className="text-body text-muted-foreground">Chargement de l'invitation…</p>
        </div>
      )}

      {state.kind === 'invalid' && (
        <div className="flex flex-col gap-4">
          <Notice tone="danger" icon={CircleAlert}>
            {state.message}
          </Notice>
          <Button className="w-full" onClick={onBackToApp}>
            Retour à l'application
          </Button>
        </div>
      )}

      {state.kind === 'accepted' && (
        <div role="status" className="flex flex-col items-center gap-3 py-10 text-center">
          <CheckCircle2 className="size-6 text-success-fg" strokeWidth={1.5} aria-hidden />
          <p className="text-body text-muted-foreground">Redirection en cours…</p>
        </div>
      )}

      {state.kind === 'preview' && (
        <div className="flex flex-col gap-5">
          <DescriptionList
            columns={2}
            className="md:grid-cols-1"
            items={[
              { label: 'Organisation', value: state.invite.org_name },
              { label: 'Rôle attribué', value: roleLabel(state.invite.role) },
              { label: 'Expire le', value: <DateText value={state.invite.expires_at} format="long" /> },
            ]}
          />
          {state.invite.is_email_targeted && state.invite.target_email && (
            <Notice tone="warning" icon={TriangleAlert}>
              Cette invitation est réservée à <strong>{state.invite.target_email}</strong>. Assurez-vous d'être
              connecté avec la bonne adresse email.
            </Notice>
          )}
          <div className="flex flex-col gap-2">
            <Button variant="primary" className="w-full" disabled={state.accepting} onClick={onAccept}>
              {state.accepting ? 'Acceptation…' : "Accepter l'invitation"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={onLater}>
              Plus tard
            </Button>
          </div>
        </div>
      )}
    </EntryFrame>
  )
}
