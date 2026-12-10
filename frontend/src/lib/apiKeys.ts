// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cles API de la plateforme (super-admin) : fournisseurs OAuth (GoTrue),
// identifiants INPI, stockage S3. Les secrets renvoyes par le serveur sont
// masques (« ••••1234 ») : ils ne sont JAMAIS recopies dans un champ ni
// renvoyes. Un secret vide a l'enregistrement OAuth = secret conserve.

export interface OAuthProviderConfig {
  enabled: boolean
  client_id: string
  /** Valeur masquee par le serveur (lecture seule, jamais renvoyee). */
  client_secret: string
}

export interface ApiKeysData {
  auth_url: string
  oauth_config: Record<string, OAuthProviderConfig>
  api_keys: Record<string, Record<string, string>>
}

export const OAUTH_PROVIDERS = [
  { key: 'google', label: 'Google' },
  { key: 'microsoft', label: 'Microsoft' },
  { key: 'github', label: 'GitHub' },
  { key: 'apple', label: 'Apple' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'twitter', label: 'X (Twitter)' },
  { key: 'discord', label: 'Discord' },
  { key: 'salesforce', label: 'Salesforce' },
] as const

export type OAuthProviderKey = (typeof OAUTH_PROVIDERS)[number]['key']

/** Console developpeur et procedure de chaque fournisseur ({auth_url} remplace a l'affichage). */
export const OAUTH_CONSOLES: Record<OAuthProviderKey, { url: string; label: string; hint: string }> = {
  google: {
    url: 'https://console.cloud.google.com/apis/credentials',
    label: 'Google Cloud Console',
    hint: 'Créer un projet → API & Services → Credentials → OAuth 2.0 Client ID (type : Web application). Ajouter {auth_url}/auth/v1/callback dans "Authorized redirect URIs".',
  },
  microsoft: {
    url: 'https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps',
    label: 'Azure Portal - App Registrations',
    hint: 'Nouveau enregistrement → Comptes : "Any AAD directory + personal" → URI de redirection : {auth_url}/auth/v1/callback. Copier Application (client) ID et créer un Client Secret.',
  },
  github: {
    url: 'https://github.com/settings/developers',
    label: 'GitHub Developer Settings',
    hint: 'OAuth Apps → New OAuth App. Authorization callback URL : {auth_url}/auth/v1/callback. Générer un Client Secret.',
  },
  apple: {
    url: 'https://developer.apple.com/account/resources/identifiers/list/serviceId',
    label: 'Apple Developer - Services IDs',
    hint: 'Créer un Services ID → activer "Sign In with Apple" → configurer le domaine et l\'URL de retour : {auth_url}/auth/v1/callback.',
  },
  linkedin: {
    url: 'https://www.linkedin.com/developers/apps',
    label: 'LinkedIn Developers',
    hint: 'Create app → Products → "Sign In with LinkedIn using OpenID Connect". Redirect URL : {auth_url}/auth/v1/callback.',
  },
  facebook: {
    url: 'https://developers.facebook.com/apps',
    label: 'Meta for Developers',
    hint: 'Create App → Facebook Login → Settings. OAuth Redirect URI : {auth_url}/auth/v1/callback.',
  },
  twitter: {
    url: 'https://developer.twitter.com/en/portal/dashboard',
    label: 'Twitter Developer Portal',
    hint: 'Créer un projet et une application → Keys and tokens. Activer OAuth 2.0 et ajouter {auth_url}/auth/v1/callback comme Callback URI.',
  },
  discord: {
    url: 'https://discord.com/developers/applications',
    label: 'Discord Developer Portal',
    hint: 'New Application → OAuth2 → Add Redirect : {auth_url}/auth/v1/callback. Copier Client ID et reset le Client Secret.',
  },
  salesforce: {
    url: 'https://login.salesforce.com',
    label: 'Salesforce Setup',
    hint: 'Setup → Apps → App Manager → New Connected App. Callback URL : {auth_url}/auth/v1/callback. Activer "Enable OAuth Settings".',
  },
}

export function oauthHint(key: OAuthProviderKey, authUrl: string): string {
  return OAUTH_CONSOLES[key].hint.replace(/{auth_url}/g, authUrl || '…')
}

const EMPTY_PROVIDER: OAuthProviderConfig = { enabled: false, client_id: '', client_secret: '' }

/** Configuration de chaque fournisseur connu (absent = desactive, vide). */
export function oauthProviders(data: ApiKeysData | undefined): Record<OAuthProviderKey, OAuthProviderConfig> {
  return Object.fromEntries(
    OAUTH_PROVIDERS.map(({ key }) => [key, data?.oauth_config?.[key] ?? EMPTY_PROVIDER]),
  ) as Record<OAuthProviderKey, OAuthProviderConfig>
}

export interface OAuthForm {
  enabled: boolean
  client_id: string
  /** Nouveau secret saisi ("" = conserver celui du serveur). */
  client_secret: string
}

export function oauthForm(cfg: OAuthProviderConfig): OAuthForm {
  return { enabled: cfg.enabled, client_id: cfg.client_id, client_secret: '' }
}

/**
 * Charge utile de PUT /config/oauth : tous les fournisseurs, celui edite avec
 * sa saisie ; les secrets non ressaisis partent vides (le serveur les garde).
 */
export function buildOAuthPayload(
  current: Record<OAuthProviderKey, OAuthProviderConfig>,
  edited: OAuthProviderKey,
  form: OAuthForm,
): { providers: Record<string, OAuthProviderConfig> } {
  const providers: Record<string, OAuthProviderConfig> = {}
  for (const { key } of OAUTH_PROVIDERS) {
    const cfg = current[key]
    providers[key] =
      key === edited
        ? { enabled: form.enabled, client_id: form.client_id.trim(), client_secret: form.client_secret.trim() }
        : { enabled: cfg.enabled, client_id: cfg.client_id, client_secret: '' }
  }
  return { providers }
}

export interface InpiForm {
  username: string
  password: string
}

export function inpiErrors(form: InpiForm): Partial<Record<keyof InpiForm, string>> {
  const errors: Partial<Record<keyof InpiForm, string>> = {}
  if (!form.username.trim()) errors.username = 'Identifiant requis'
  if (!form.password) errors.password = 'Mot de passe requis'
  return errors
}

export interface S3Form {
  endpoint: string
  access_key: string
  secret_key: string
  bucket: string
  region: string
  base_path: string
}

/** Formulaire S3 depuis le serveur : la cle secrete n'est jamais recopiee. */
export function s3Form(data: ApiKeysData | undefined): S3Form {
  const s3 = data?.api_keys?.s3 ?? {}
  return {
    endpoint: s3.endpoint ?? '',
    access_key: s3.access_key ?? '',
    secret_key: '',
    bucket: s3.bucket ?? '',
    region: s3.region ?? '',
    base_path: s3.base_path ?? '',
  }
}

export function s3Errors(form: S3Form): Partial<Record<keyof S3Form, string>> {
  const errors: Partial<Record<keyof S3Form, string>> = {}
  if (!form.endpoint.trim()) errors.endpoint = 'Endpoint requis'
  if (!form.access_key.trim()) errors.access_key = 'Access Key requis'
  if (!form.bucket.trim()) errors.bucket = 'Bucket requis'
  return errors
}
