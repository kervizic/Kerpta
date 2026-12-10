// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Config Kerpta > Intelligence artificielle (super-admin, spec 17) : page
// unique a sections empilees (général, fournisseurs, modèles, rôles,
// fonctionnalités, OCR, extraction, usage).

import { SettingsPage } from '@/components/app/settings'
import { AiGeneralSection } from '@/components/app/settings/ai/AiGeneralSection'
import { AiExtractionSection, AiOcrGuideSection } from '@/components/app/settings/ai/AiGuideSections'
import { AiProvidersSection } from '@/components/app/settings/ai/AiProvidersSection'
import { AiRolesSection } from '@/components/app/settings/ai/AiRolesSection'
import { AiUsageSection } from '@/components/app/settings/ai/AiUsageSection'
import { useAccess } from '@/components/app/shell/access'
import { useAiConfig } from '@/hooks/useAiConfig'

export default function ConfigAiPage() {
  const { isPlatformAdmin } = useAccess()
  const query = useAiConfig(isPlatformAdmin === true)
  const config = query.data?.config ?? null
  const providers = query.data?.providers ?? []
  const models = query.data?.models ?? []
  return (
    <SettingsPage
      title="Intelligence artificielle"
      subtitle="Configuration du proxy LiteLLM, des fournisseurs et des modèles."
      allowed={isPlatformAdmin !== false}
      deniedMessage="Accès réservé aux administrateurs de la plateforme."
      loading={isPlatformAdmin === null || query.isLoading}
      error={query.isError}
      onRetry={() => void query.refetch()}
    >
      <AiGeneralSection config={config} />
      <AiProvidersSection providers={providers} models={models} />
      <AiRolesSection config={config} models={models} />
      <AiOcrGuideSection />
      <AiExtractionSection config={config} />
      <AiUsageSection usage={query.data?.usage ?? null} />
    </SettingsPage>
  )
}
