// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages > Stockage : connexion de l'organisation a un service de stockage
// (Google Drive, OneDrive, Dropbox par OAuth ; FTP / SFTP par formulaire).

import { useState } from 'react'
import { CircleAlert, ExternalLink, Info, ShieldCheck, Unplug } from 'lucide-react'
import { Button, ConfirmDialog, DateText, Notice, SettingsList } from '@/components/blocks'
import { SettingsPage } from '@/components/app/settings'
import { FtpOverlay } from '@/components/app/settings/storage/FtpOverlay'
import { useStorageConnections, useStorageMutations } from '@/hooks/useStorage'
import { STORAGE_PROVIDERS, connectionFor, type StorageConnection, type StorageProvider } from '@/lib/storage'

export default function StorageSettingsPage() {
  const { data: connections = [], isLoading } = useStorageConnections()
  const { connectOAuth, connectFtp, disconnect } = useStorageMutations()
  const [error, setError] = useState<string | null>(null)
  const [ftpOpen, setFtpOpen] = useState(false)
  const [ftpError, setFtpError] = useState<string | null>(null)
  const [toDisconnect, setToDisconnect] = useState<{ provider: StorageProvider; connection: StorageConnection } | null>(null)

  const connect = (provider: StorageProvider) => {
    setError(null)
    if (provider.key === 'ftp') return setFtpOpen(true)
    connectOAuth.mutate(provider.key, {
      onError: () => setError(`Impossible de se connecter à ${provider.label}. L'intégration sera disponible prochainement.`),
    })
  }

  const actions = (provider: StorageProvider) => {
    const connection = connectionFor(connections, provider.key)
    if (connection)
      return (
        <Button variant="tertiary" size="compact" leadingIcon={Unplug} onClick={() => setToDisconnect({ provider, connection })}>
          Déconnecter
        </Button>
      )
    return (
      <Button
        size="compact"
        leadingIcon={ExternalLink}
        loading={connectOAuth.isPending && connectOAuth.variables === provider.key}
        onClick={() => connect(provider)}
      >
        Connecter
      </Button>
    )
  }

  const meta = (provider: StorageProvider) => {
    const connection = connectionFor(connections, provider.key)
    if (!connection) return provider.description
    return [
      provider.description,
      connection.account_email && `Compte : ${connection.account_email}`,
      connection.connected_at && (
        <>
          Connecté le <DateText value={connection.connected_at} />
        </>
      ),
    ]
  }

  return (
    <SettingsPage
      title="Stockage externe"
      subtitle="Connectez un service de stockage pour sauvegarder automatiquement vos documents."
    >
      <Notice icon={Info} title="Comment ça marche ?">
        Connectez un service de stockage ci-dessous. Vos devis, factures et autres documents seront automatiquement
        sauvegardés sur votre espace de stockage, dans un dossier dédié « Kerpta/ ».
      </Notice>
      {error && (
        <Notice tone="danger" icon={CircleAlert}>
          {error}
        </Notice>
      )}
      <SettingsList
        title="Services de stockage"
        items={STORAGE_PROVIDERS}
        itemKey={(p) => p.key}
        itemLabel={(p) => p.label}
        itemMeta={meta}
        itemBadges={(p) => (connectionFor(connections, p.key) ? [{ label: 'Connecté', tone: 'success' }] : [])}
        itemActions={actions}
        loading={isLoading}
        readOnly
      />
      <Notice tone="neutral" icon={ShieldCheck} title="Sécurité">
        Vos documents sont envoyés directement vers votre espace de stockage. Les identifiants de connexion sont chiffrés
        et ne sont jamais exposés. Les PDF de factures et devis sont automatiquement sauvegardés à chaque impression.
      </Notice>
      <FtpOverlay
        open={ftpOpen}
        onOpenChange={(open) => {
          setFtpOpen(open)
          setFtpError(null)
        }}
        pending={connectFtp.isPending}
        error={ftpError}
        onSubmit={(form) =>
          connectFtp.mutate(form, {
            onSuccess: () => setFtpOpen(false),
            onError: () => setFtpError('Impossible de se connecter au serveur FTP. Vérifiez les paramètres.'),
          })
        }
      />
      <ConfirmDialog
        open={toDisconnect !== null}
        onOpenChange={(open) => !open && setToDisconnect(null)}
        title={toDisconnect ? `Déconnecter ${toDisconnect.provider.label} ?` : 'Déconnecter ?'}
        description="Les documents ne seront plus sauvegardés sur ce service. Les fichiers déjà envoyés restent en place."
        confirmLabel="Déconnecter"
        destructive
        pending={disconnect.isPending}
        onConfirm={() =>
          toDisconnect &&
          disconnect.mutate(toDisconnect.connection.id, {
            onSettled: () => setToDisconnect(null),
            onError: () => setError('Erreur lors de la déconnexion.'),
          })
        }
      />
    </SettingsPage>
  )
}
