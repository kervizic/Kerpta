// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Conteneur du retour OAuth : GoTrue revient sur /callback#access_token=...
// On ouvre la session, on efface le fragment et l'invitation mise de cote,
// puis on part sur l'invitation (jeton conforme) ou sur /app. Rendu : CallbackView.

import { useEffect, useState } from 'react'
import { CallbackView } from '@/components/app/entry/CallbackView'
import { navigate } from '@/hooks/useRoute'
import { PENDING_INVITE_KEY, parseCallbackHash, postLoginDestination } from '@/lib/session'
import { useAuthStore } from '@/stores/authStore'

export default function CallbackPage() {
  const login = useAuthStore((s) => s.login)
  // Lus une seule fois : le fragment et la cle sont effaces ensuite.
  const [result] = useState(() => parseCallbackHash(window.location.hash.slice(1)))
  const [destination] = useState(() => postLoginDestination(sessionStorage.getItem(PENDING_INVITE_KEY)))

  useEffect(() => {
    if (result.kind !== 'session') return
    login(result.token, result.user)
    window.history.replaceState(null, '', '/callback')
    sessionStorage.removeItem(PENDING_INVITE_KEY)
    navigate(destination)
  }, [login, result, destination])

  return <CallbackView error={result.kind === 'error' ? result.message : null} onRetry={() => navigate('/login')} />
}
