// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onboarding (dans la coque) : choix, creation ou demande pour rejoindre.
// La coque decide de la suite d'une creation (organisation active, navigation).

import { useState } from 'react'
import { Page } from '@/components/blocks'
import { ChoiceStep } from '@/components/app/onboarding/ChoiceStep'
import { CreateStep } from '@/components/app/onboarding/CreateStep'
import { JoinStep } from '@/components/app/onboarding/JoinStep'
import { JoinSentStep } from '@/components/app/onboarding/JoinSentStep'
import type { OnboardingStep } from '@/lib/onboarding'

export interface OnboardingPageProps {
  initialStep: OnboardingStep
  onCreated: (orgId: string) => void
}

export default function OnboardingPage({ initialStep, onCreated }: OnboardingPageProps) {
  const [step, setStep] = useState<OnboardingStep>(initialStep)
  const [sentOrgName, setSentOrgName] = useState('')
  const toChoice = () => setStep('choice')

  return (
    <Page title="Bienvenue sur Kerpta">
      <div className="w-full max-w-xl">
        {step === 'choice' && <ChoiceStep onSelect={setStep} />}
        {step === 'create' && <CreateStep onBack={toChoice} onCreated={onCreated} />}
        {step === 'join' && (
          <JoinStep
            onBack={toChoice}
            onSent={(orgName) => {
              setSentOrgName(orgName)
              setStep('join-sent')
            }}
          />
        )}
        {step === 'join-sent' && <JoinSentStep orgName={sentOrgName} onCreateInstead={toChoice} />}
      </div>
    </Page>
  )
}
