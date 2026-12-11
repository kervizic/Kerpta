// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Vue du retour de connexion : attente, ou erreur et retour a la connexion.

import { Loader2 } from 'lucide-react'
import { ErrorState } from '@/components/blocks'
import { EntryFrame } from './EntryFrame'

export function CallbackView({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <EntryFrame title="Connexion">
      {error !== null ? (
        <ErrorState title="Erreur de connexion" description={error} onRetry={onRetry} />
      ) : (
        <div role="status" className="flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 className="size-6 animate-spin text-primary motion-reduce:animate-none" strokeWidth={1.5} aria-hidden />
          <p className="text-body text-muted-foreground">Connexion en cours…</p>
        </div>
      )}
    </EntryFrame>
  )
}
