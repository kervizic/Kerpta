// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Stockage externe de l'organisation : services proposes, formulaire FTP /
// SFTP et charge utile de POST /storage/connect (identique a l'ancien ecran).

export type StorageProviderKey = 'google_drive' | 'onedrive' | 'dropbox' | 'ftp'

export interface StorageConnection {
  id: string
  provider: string
  label: string
  connected_at: string | null
  account_email?: string | null
}

export interface StorageProvider {
  key: StorageProviderKey
  label: string
  description: string
}

export const STORAGE_PROVIDERS: readonly StorageProvider[] = [
  { key: 'google_drive', label: 'Google Drive', description: 'Stockez vos documents sur votre Google Drive professionnel ou personnel.' },
  { key: 'onedrive', label: 'Microsoft OneDrive', description: 'Connectez votre OneDrive ou SharePoint pour stocker vos fichiers.' },
  { key: 'dropbox', label: 'Dropbox', description: 'Synchronisez automatiquement vos documents vers Dropbox.' },
  { key: 'ftp', label: 'FTP / SFTP', description: 'Envoyez vos fichiers vers un serveur FTP ou SFTP de votre choix.' },
]

export function connectionFor(connections: readonly StorageConnection[], provider: StorageProviderKey): StorageConnection | null {
  return connections.find((c) => c.provider === provider) ?? null
}

export interface FtpForm {
  host: string
  port: string
  username: string
  password: string
  path: string
  use_sftp: boolean
}

export const EMPTY_FTP_FORM: FtpForm = { host: '', port: '21', username: '', password: '', path: '/', use_sftp: false }

/** Bascule SFTP : le port passe a 22 (SFTP) ou 21 (FTP), comme avant. */
export function setSftp(form: FtpForm, useSftp: boolean): FtpForm {
  return { ...form, use_sftp: useSftp, port: useSftp ? '22' : '21' }
}

/** Erreurs de champ (memes regles que l'ancien schema zod). */
export function ftpErrors(form: FtpForm): Partial<Record<keyof FtpForm, string>> {
  const errors: Partial<Record<keyof FtpForm, string>> = {}
  if (!form.host.trim()) errors.host = "L'hôte est requis"
  if (!form.port.trim()) errors.port = 'Le port est requis'
  if (!form.username.trim()) errors.username = "L'identifiant est requis"
  if (!form.password) errors.password = 'Le mot de passe est requis'
  return errors
}

/** Charge utile de POST /storage/connect pour un serveur FTP / SFTP. */
export function ftpPayload(form: FtpForm) {
  return { provider: 'ftp' as const, ...form }
}
