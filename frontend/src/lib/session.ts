// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Regles pures de l'entree dans l'application : connexion OAuth, retour de
// connexion, invitation mise de cote, organisation active.

import { ApiError, httpError } from '@/lib/api'
import type { AuthUser } from '@/stores/authStore'

export const PENDING_INVITE_KEY = 'pending_invite_token'

export interface ProvidersResponse {
  providers: string[]
  auth_url: string
  setup_completed: boolean
}

export interface InvitePreview {
  org_id: string
  org_name: string
  role: string
  custom_permissions: string[] | null
  expires_at: string
  is_email_targeted: boolean
  target_email: string | null
}

export interface InviteAccepted {
  org_id: string
  org_name: string
  role: string
}

export const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  google: 'Google',
  microsoft: 'Microsoft',
  apple: 'Apple',
  github: 'GitHub',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  twitter: 'X (Twitter)',
  discord: 'Discord',
  salesforce: 'Salesforce',
}

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider
}

/** null si authUrl vide (aucune redirection). */
export function authorizeUrl(authUrl: string, provider: string, origin: string): string | null {
  if (!authUrl) return null
  return `${authUrl}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(`${origin}/callback`)}`
}

export type CallbackResult =
  | { kind: 'error'; message: string }
  | { kind: 'session'; token: string; user: AuthUser }

/** Charge utile d'un JWT, sans verification de signature (affichage seulement). */
export function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return {}
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '='))
    return JSON.parse(json) as Record<string, unknown>
  } catch {
    return {}
  }
}

function decodeDescription(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** hash sans '#', tel que GoTrue le renvoie sur /callback. */
export function parseCallbackHash(hash: string): CallbackResult {
  const params = new URLSearchParams(hash)
  const oauthError = params.get('error')
  if (oauthError) {
    return { kind: 'error', message: decodeDescription(params.get('error_description') ?? oauthError) }
  }
  const token = params.get('access_token')
  if (!token) return { kind: 'error', message: 'Jeton de connexion absent.' }

  const payload = decodeJwtPayload(token)
  const meta = (payload.user_metadata as Record<string, string> | undefined) ?? {}
  const user: AuthUser = {
    id: (payload.sub as string) ?? '',
    email: (payload.email as string) ?? meta.email ?? '',
    name: meta.full_name ?? meta.name ?? (payload.email as string) ?? '',
    avatar: meta.avatar_url ?? meta.picture ?? undefined,
  }
  return { kind: 'session', token, user }
}

/** Jeton d'invitation acceptable (format de secrets.token_urlsafe). */
export function isInviteToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{16,128}$/.test(value)
}

/** Erreur d'invitation : message du serveur, sinon le repli ; sans reponse du serveur, « Erreur de connexion ». */
export function inviteErrorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? httpError(err, fallback) : 'Erreur de connexion'
}

/** Seule destination possible apres connexion : l'invitation mise de cote si son jeton est conforme, sinon /app. */
export function postLoginDestination(pending: string | null): string {
  return pending !== null && isInviteToken(pending) ? `/invite/${pending}` : '/app'
}

/** Valeur de `promise`, livree au plus tot `ms` millisecondes apres l'appel. */
export async function atLeast<T>(promise: Promise<T>, ms: number): Promise<T> {
  const [value] = await Promise.all([promise, new Promise((resolve) => setTimeout(resolve, ms))])
  return value
}

/** Organisation active apres rechargement : preferee si presente, sinon courante si presente, sinon premiere. */
export function pickActiveOrg(
  orgIds: readonly string[],
  current: string | null,
  preferred?: string | null,
): string | null {
  if (preferred && orgIds.includes(preferred)) return preferred
  if (current && orgIds.includes(current)) return current
  return orgIds[0] ?? null
}
