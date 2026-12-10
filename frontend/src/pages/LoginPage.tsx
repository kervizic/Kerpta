// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Conteneur de la connexion OAuth : session existante, assistant
// d'installation, redirection vers le fournisseur. Rendu : LoginView.

import { useEffect } from 'react'
import { LoginView, type LoginState } from '@/components/app/entry/LoginView'
import { useAuthProviders } from '@/hooks/useAuth'
import { navigate } from '@/hooks/useRoute'
import { authorizeUrl } from '@/lib/session'

export default function LoginPage() {
  const hasSession = localStorage.getItem('supabase_access_token') !== null
  const query = useAuthProviders(!hasSession)
  const data = query.data
  const setupPending = data !== undefined && !data.setup_completed

  useEffect(() => {
    if (hasSession) navigate('/app')
  }, [hasSession])

  useEffect(() => {
    if (setupPending) window.location.href = '/setup/'
  }, [setupPending])

  if (hasSession) return null

  const state: LoginState =
    data && !setupPending
      ? { kind: 'ready', providers: data.providers }
      : query.isError && !query.isFetching
        ? { kind: 'error' }
        : { kind: 'loading' }

  function handleProvider(provider: string) {
    const url = authorizeUrl(data?.auth_url ?? '', provider, window.location.origin)
    if (url) window.location.href = url
  }

  return <LoginView state={state} onProvider={handleProvider} onRetry={() => void query.refetch()} onBack={() => navigate('/')} />
}
