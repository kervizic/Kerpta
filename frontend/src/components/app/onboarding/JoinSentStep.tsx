// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onboarding : demande pour rejoindre enregistree. Aucune notification ni
// email n'est envoye (P10) ; l'etat est perdu au rechargement (aucune route
// ne relit les demandes de l'utilisateur).

import { Button, Section } from '@/components/blocks'

export interface JoinSentStepProps {
  orgName: string
  onCreateInstead: () => void
}

export function JoinSentStep({ orgName, onCreateInstead }: JoinSentStepProps) {
  return (
    <Section title="Demande envoyée">
      <div className="flex flex-col items-start gap-4">
        <p className="text-body text-muted-foreground">
          Votre demande pour rejoindre <strong className="text-foreground">{orgName}</strong> est enregistrée. Vous aurez
          accès à la structure dès qu'elle aura été acceptée.
        </p>
        <Button variant="tertiary" onClick={onCreateInstead}>
          Créer ma propre structure à la place
        </Button>
      </div>
    </Section>
  )
}
