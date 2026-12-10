// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Fournisseurs OAuth de la connexion (GoTrue). Chaque fournisseur se modifie
// dans un Overlay ; « Enregistrer » envoie la configuration complete et
// redemarre GoTrue (connexion indisponible quelques secondes).

import { useEffect, useState } from 'react'
import { AlertTriangle, HelpCircle, RefreshCw } from 'lucide-react'
import { Disclosure, Field, FieldGrid, Notice, SettingsList, SwitchInput, TextInput, TextLink, toast } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { useApiKeysMutations } from '@/hooks/usePlatformConfig'
import {
  OAUTH_CONSOLES,
  OAUTH_PROVIDERS,
  buildOAuthPayload,
  oauthForm,
  oauthHint,
  oauthProviders,
  type ApiKeysData,
  type OAuthForm,
  type OAuthProviderKey,
} from '@/lib/apiKeys'

const RESTART_MS = 10_000

export function OAuthSection({ data }: { data: ApiKeysData | undefined }) {
  const { saveOAuth } = useApiKeysMutations()
  const providers = oauthProviders(data)
  const authUrl = data?.auth_url ?? ''
  const [editing, setEditing] = useState<OAuthProviderKey | null>(null)
  const [form, setForm] = useState<OAuthForm>({ enabled: false, client_id: '', client_secret: '' })
  const [error, setError] = useState<string | null>(null)
  const [restarting, setRestarting] = useState(false)

  useEffect(() => {
    if (!restarting) return
    const timer = setTimeout(() => setRestarting(false), RESTART_MS)
    return () => clearTimeout(timer)
  }, [restarting])

  const open = (key: OAuthProviderKey) => {
    setEditing(key)
    setForm(oauthForm(providers[key]))
    setError(null)
  }
  const label = editing ? OAUTH_PROVIDERS.find((p) => p.key === editing)?.label ?? editing : ''
  // Seule la presence d'un secret est utilisee : sa valeur masquee n'est jamais affichee.
  const masked = editing ? Boolean(providers[editing].client_secret) : false

  const save = () => {
    if (!editing) return
    saveOAuth.mutate(buildOAuthPayload(providers, editing, form), {
      onSuccess: () => {
        setEditing(null)
        setRestarting(true)
        toast.success('Fournisseurs enregistrés')
      },
      onError: () => setError("Erreur lors de l'enregistrement"),
    })
  }

  return (
    <>
      <Notice tone="warning" icon={AlertTriangle} title="Indisponibilité courte">
        Toute modification redémarre GoTrue (serveur d'authentification) : la connexion est inaccessible environ 5 à 10
        secondes après l'enregistrement.
      </Notice>
      {restarting && (
        <Notice tone="brand" icon={RefreshCw} title="GoTrue redémarre">
          La connexion est temporairement indisponible (environ 10 s).
        </Notice>
      )}
      <SettingsList
        title="Fournisseurs OAuth"
        description={authUrl ? `Instance GoTrue : ${authUrl}` : undefined}
        items={OAUTH_PROVIDERS}
        itemKey={(p) => p.key}
        itemLabel={(p) => p.label}
        itemMeta={(p) => (providers[p.key].client_id ? 'Identifiant client renseigné' : 'Non configuré')}
        itemBadges={(p) => (providers[p.key].enabled ? [{ label: 'Actif', tone: 'success' }] : [])}
        onEdit={(p) => open(p.key)}
      />
      <SettingsFormOverlay
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        title={`Fournisseur ${label}`}
        pending={saveOAuth.isPending}
        error={error}
        onSubmit={save}
      >
        {editing && (
          <Disclosure label="Procédure de configuration" icon={HelpCircle}>
            <Notice title={`Procédure ${label}`}>
              <p>{oauthHint(editing, authUrl)}</p>
              <TextLink href={OAUTH_CONSOLES[editing].url}>{OAUTH_CONSOLES[editing].label}</TextLink>
            </Notice>
          </Disclosure>
        )}
        <SwitchInput label="Activé" checked={form.enabled} onCheckedChange={(enabled) => setForm({ ...form, enabled })} />
        <FieldGrid>
          <Field label="Client ID">
            <TextInput value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })} placeholder="Identifiant OAuth" autoComplete="off" />
          </Field>
          <Field
            label="Client Secret"
            description={masked ? 'Un secret est enregistré (non affiché). Laisser vide pour le conserver.' : undefined}
          >
            <TextInput
              type="password"
              value={form.client_secret}
              onChange={(e) => setForm({ ...form, client_secret: e.target.value })}
              placeholder={masked ? 'Inchangé' : 'Secret OAuth'}
              autoComplete="new-password"
            />
          </Field>
        </FieldGrid>
      </SettingsFormOverlay>
    </>
  )
}
