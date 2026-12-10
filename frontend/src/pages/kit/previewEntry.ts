// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees fictives des apercus d'entree (/kit?ecran=connexion|retour-connexion|invitation).
// Une entree par valeur de &etat= ; la premiere est l'etat par defaut.

import type { InviteState } from '@/components/app/entry/InviteView'
import type { LoginState } from '@/components/app/entry/LoginView'
import type { InvitePreview } from '@/lib/session'

const INVITE: InvitePreview = {
  org_id: 'o-demo',
  org_name: 'Atelier Martin Rénovation',
  role: 'accountant',
  custom_permissions: null,
  expires_at: '2026-12-24T18:00:00Z',
  is_email_targeted: false,
  target_email: null,
}

export const LOGIN_STATES: Record<string, LoginState> = {
  fournisseurs: { kind: 'ready', providers: ['google', 'microsoft', 'apple'] },
  chargement: { kind: 'loading' },
  aucun: { kind: 'ready', providers: [] },
  erreur: { kind: 'error' },
}

/** null : connexion en cours ; sinon message d'erreur du fournisseur. */
export const CALLBACK_STATES: Record<string, string | null> = {
  'en-cours': null,
  erreur: "L'utilisateur a refusé l'accès",
}

export const INVITE_STATES: Record<string, InviteState> = {
  apercu: { kind: 'preview', invite: INVITE, accepting: false },
  chargement: { kind: 'loading' },
  nominative: {
    kind: 'preview',
    invite: { ...INVITE, is_email_targeted: true, target_email: 'compta@exemple.fr' },
    accepting: false,
  },
  invalide: { kind: 'invalid', message: 'Invitation expirée' },
  acceptee: { kind: 'accepted', orgName: INVITE.org_name },
}

/** Etat demande par &etat=, ou le premier de la table si absent ou inconnu. */
export function pickState<T>(states: Record<string, T>, etat: string | null): T {
  return etat !== null && Object.hasOwn(states, etat) ? states[etat] : Object.values(states)[0]
}
