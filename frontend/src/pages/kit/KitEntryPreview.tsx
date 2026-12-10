// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercus publics /kit?ecran=connexion|retour-connexion|invitation&etat=... :
// les vues pures des ecrans d'entree sur donnees fictives (previewEntry.ts).
// Aucune session, aucun appel reseau, aucune ecriture de stockage : chaque
// action donne un message. Refuse de s'afficher ailleurs que sur /kit.

import { CallbackView } from '@/components/app/entry/CallbackView'
import { InviteView } from '@/components/app/entry/InviteView'
import { LoginView } from '@/components/app/entry/LoginView'
import { Toaster, toast } from '@/components/blocks'
import { providerLabel } from '@/lib/session'
import { PreviewLinkGuard } from './PreviewLinkGuard'
import { PREVIEW_PATH, pickState } from './preview'
import { CALLBACK_STATES, INVITE_STATES, LOGIN_STATES } from './previewEntry'

export type EntryScreen = 'connexion' | 'retour-connexion' | 'invitation'

const unavailable = (what: string) => toast.info(`${what} : indisponible dans l’aperçu`)

export default function KitEntryPreview({ screen }: { screen: EntryScreen }) {
  if (window.location.pathname !== PREVIEW_PATH) return null
  const etat = new URLSearchParams(window.location.search).get('etat')

  return (
    <PreviewLinkGuard>
      {screen === 'connexion' && (
        <LoginView
          state={pickState(LOGIN_STATES, etat)}
          onProvider={(provider) => unavailable(`Connexion avec ${providerLabel(provider)}`)}
          onRetry={() => unavailable('Nouvel essai')}
          onBack={() => unavailable('Retour au site')}
        />
      )}
      {screen === 'retour-connexion' && (
        <CallbackView error={pickState(CALLBACK_STATES, etat)} onRetry={() => unavailable('Retour à la connexion')} />
      )}
      {screen === 'invitation' && (
        <InviteView
          state={pickState(INVITE_STATES, etat)}
          onAccept={() => unavailable('Acceptation de l’invitation')}
          onLater={() => unavailable('Plus tard')}
          onBackToApp={() => unavailable('Retour à l’application')}
        />
      )}
      <Toaster />
    </PreviewLinkGuard>
  )
}
