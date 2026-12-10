// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Vue de la connexion : un bouton par fournisseur OAuth actif.

import { ArrowLeft, LogIn } from 'lucide-react'
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/blocks'
import { providerLabel } from '@/lib/session'
import { EntryFrame } from './EntryFrame'

export type LoginState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; providers: string[] }

export interface LoginViewProps {
  state: LoginState
  onProvider: (provider: string) => void
  onRetry: () => void
  onBack: () => void
}

export function LoginView({ state, onProvider, onRetry, onBack }: LoginViewProps) {
  return (
    <EntryFrame
      title="Connectez-vous à votre espace"
      footer={
        <Button variant="ghost" leadingIcon={ArrowLeft} onClick={onBack}>
          Retour au site
        </Button>
      }
    >
      {state.kind === 'loading' && <Skeleton rows={2} />}
      {state.kind === 'error' && <ErrorState title="Impossible de charger la configuration" onRetry={onRetry} />}
      {state.kind === 'ready' && state.providers.length === 0 && (
        <EmptyState
          icon={LogIn}
          title="Aucun fournisseur de connexion configuré."
          description="Configurez les fournisseurs dans le panneau d'administration."
        />
      )}
      {state.kind === 'ready' && state.providers.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-center text-body text-muted-foreground">Choisissez votre méthode de connexion</p>
          {state.providers.map((provider) => (
            <Button key={provider} leadingIcon={LogIn} className="w-full" onClick={() => onProvider(provider)}>
              Continuer avec {providerLabel(provider)}
            </Button>
          ))}
        </div>
      )}
    </EntryFrame>
  )
}
