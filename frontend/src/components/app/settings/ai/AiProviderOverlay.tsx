// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Ajout ou modification d'un fournisseur IA : nom, type, adresse et cle API
// selon le type. La cle n'est jamais relue. Le serveur teste la connexion et
// synchronise les modeles a l'enregistrement.

import { useEffect, useState } from 'react'
import { Field, Notice, SelectInput, TextInput, toast } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { useAiMutations } from '@/hooks/useAiConfig'
import { AI_PROVIDER_TYPES, providerFields, providerForm, type AiProvider, type AiProviderForm } from '@/lib/ai'

export interface AiProviderOverlayProps {
  open: boolean
  provider: AiProvider | null
  onClose: () => void
}

export function AiProviderOverlay({ open, provider, onClose }: AiProviderOverlayProps) {
  const { saveProvider } = useAiMutations()
  const [form, setForm] = useState<AiProviderForm>(() => providerForm(provider))
  useEffect(() => {
    if (open) setForm(providerForm(provider))
  }, [open, provider])
  const fields = providerFields(form.type)
  const verb = provider ? 'modifié' : 'ajouté'

  const submit = () =>
    saveProvider.mutate(
      { id: provider?.id ?? null, form },
      {
        onSuccess: (res) => {
          onClose()
          if (res.test?.success) toast.success(`Fournisseur ${verb} - ${res.synced} modèles synchronisés`)
          else toast.error(`Fournisseur ${verb} mais connexion échouée : ${res.test?.message || 'erreur inconnue'}`)
        },
        onError: () => toast.error('Erreur lors de la sauvegarde du fournisseur'),
      },
    )

  return (
    <SettingsFormOverlay
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={provider ? 'Modifier le fournisseur' : 'Ajouter un fournisseur'}
      creating={!provider}
      pending={saveProvider.isPending}
      invalid={!form.name.trim()}
      onSubmit={submit}
    >
      <Field label="Nom" required>
        <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Mon Ollama" />
      </Field>
      <Field label="Type">
        <SelectInput options={AI_PROVIDER_TYPES} value={form.type} onValueChange={(type) => setForm({ ...form, type })} />
      </Field>
      {fields.url && (
        <Field label="Adresse">
          <TextInput value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} placeholder="http://ollama:11434" autoComplete="off" />
        </Field>
      )}
      {fields.apiKey && (
        <Field
          label="Clé API"
          description={[fields.apiKeyOptional && 'Optionnelle pour les serveurs locaux.', provider && 'Non affichée. Laisser vide pour la conserver.'].filter(Boolean).join(' ') || undefined}
        >
          <TextInput
            type="password"
            value={form.api_key}
            onChange={(e) => setForm({ ...form, api_key: e.target.value })}
            placeholder={fields.apiKeyOptional ? 'Laisser vide si non requise' : 'Clé API'}
            autoComplete="new-password"
          />
        </Field>
      )}
      <Notice tone="neutral">La connexion sera testée et les modèles synchronisés automatiquement.</Notice>
    </SettingsFormOverlay>
  )
}
