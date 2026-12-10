// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Config Kerpta > Cles API (super-admin) : INPI, stockage S3 de la plateforme,
// fournisseurs OAuth de la connexion. Aucun secret n'est affiche ni relu.

import { SettingsPage } from '@/components/app/settings'
import { InpiSection } from '@/components/app/settings/apiKeys/InpiSection'
import { OAuthSection } from '@/components/app/settings/apiKeys/OAuthSection'
import { S3Section } from '@/components/app/settings/apiKeys/S3Section'
import { useAccess } from '@/components/app/shell/access'
import { useApiKeys } from '@/hooks/usePlatformConfig'

export default function ConfigApiKeysPage() {
  const { isPlatformAdmin } = useAccess()
  const query = useApiKeys(isPlatformAdmin === true)
  return (
    <SettingsPage
      title="Clés API"
      subtitle="Fournisseurs OAuth et connexions aux API externes."
      allowed={isPlatformAdmin !== false}
      deniedMessage="Cette page est réservée aux administrateurs de la plateforme."
      loading={isPlatformAdmin === null || query.isLoading}
      error={query.isError}
      onRetry={() => void query.refetch()}
    >
      <InpiSection data={query.data} />
      <S3Section data={query.data} />
      <OAuthSection data={query.data} />
    </SettingsPage>
  )
}
