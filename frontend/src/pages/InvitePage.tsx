// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Conteneur de l'invitation : sans session, le jeton (s'il est conforme) est
// mis de cote pour la reprise apres connexion ; avec session, apercu puis
// acceptation, l'organisation rejointe devient active. Rendu : InviteView.

import { useEffect } from 'react'
import { InviteView, type InviteState } from '@/components/app/entry/InviteView'
import { useAcceptInvitation, useInvitation } from '@/hooks/useAuth'
import { navigate } from '@/hooks/useRoute'
import { PENDING_INVITE_KEY, inviteErrorMessage, isInviteToken } from '@/lib/session'
import { useAuthStore } from '@/stores/authStore'

export default function InvitePage({ token }: { token: string }) {
  const hasSession = useAuthStore((s) => s.token) !== null
  const fetchOrgs = useAuthStore((s) => s.fetchOrgs)
  // Un jeton non conforme n'est ni mis de cote ni envoye au serveur.
  const validToken = isInviteToken(token)
  const invitation = useInvitation(token, hasSession && validToken)
  const accept = useAcceptInvitation()

  useEffect(() => {
    if (hasSession) return
    if (validToken) sessionStorage.setItem(PENDING_INVITE_KEY, token)
    navigate('/login')
  }, [hasSession, validToken, token])

  if (!hasSession) return null

  async function handleAccept() {
    const joined = await accept.mutateAsync(token).catch(() => null)
    if (!joined) return
    await fetchOrgs(joined.org_id)
    setTimeout(() => navigate('/app'), 2000)
  }

  const state: InviteState = !validToken
    ? { kind: 'invalid', message: 'Invitation introuvable ou lien invalide' }
    : accept.isSuccess
      ? { kind: 'accepted', orgName: accept.data.org_name }
      : accept.isError
        ? { kind: 'invalid', message: inviteErrorMessage(accept.error, "Erreur lors de l'acceptation") }
        : invitation.isError
          ? { kind: 'invalid', message: inviteErrorMessage(invitation.error, 'Invitation introuvable ou expirée') }
          : invitation.data
            ? { kind: 'preview', invite: invitation.data, accepting: accept.isPending }
            : { kind: 'loading' }

  const toApp = () => navigate('/app')
  return <InviteView state={state} onAccept={() => void handleAccept()} onLater={toApp} onBackToApp={toApp} />
}
