// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onboarding, premiere etape : creer son entreprise ou rejoindre une structure.
// Groupe radio du kit : fleches pour passer d'un choix a l'autre, Entree ou Espace choisit.

import { Building2, Users } from 'lucide-react'
import { ChoiceList, Section } from '@/components/blocks'

const CHOICES = [
  {
    value: 'create',
    title: 'Créer mon entreprise',
    description: "Je crée un nouvel espace et j'en deviens le propriétaire.",
    icon: Building2,
  },
  {
    value: 'join',
    title: 'Rejoindre une structure',
    description: 'Mon entreprise est déjà sur Kerpta - je demande à la rejoindre.',
    icon: Users,
  },
] as const

export function ChoiceStep({ onSelect }: { onSelect: (step: 'create' | 'join') => void }) {
  return (
    <Section>
      <p className="mb-4 text-body text-muted-foreground">Avant de commencer, configurez votre espace de travail.</p>
      <ChoiceList
        label="Que souhaitez-vous faire ?"
        choices={CHOICES}
        value={null}
        onValueChange={(v) => onSelect(v as 'create' | 'join')}
      />
    </Section>
  )
}
