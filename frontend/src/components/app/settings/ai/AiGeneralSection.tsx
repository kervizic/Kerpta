// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Section « Général » : etat du module, proxy LiteLLM (adresse, cle maitresse
// jamais relue), serveur PaddleX, tests de connexion, enregistrement.

import { useEffect, useState } from 'react'
import { Monitor, Zap } from 'lucide-react'
import { Button, Field, FieldGrid, Section, TextInput, ToneBadge, toast } from '@/components/blocks'
import { useAiMutations } from '@/hooks/useAiConfig'
import { generalForm, generalPayload, type AiConfig, type AiGeneralForm } from '@/lib/ai'

export function AiGeneralSection({ config }: { config: AiConfig | null }) {
  const { updateConfig, test } = useAiMutations()
  const [form, setForm] = useState<AiGeneralForm>(() => generalForm(config))
  useEffect(() => setForm(generalForm(config)), [config])
  const set = (key: keyof AiGeneralForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })

  const runTest = (target: 'litellm' | 'paddlex') =>
    test.mutate(target, {
      onSuccess: (res) => (res.ok ? toast.success(res.message) : toast.error(res.message)),
      onError: () => toast.error('Erreur de communication avec le serveur'),
    })

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    updateConfig.mutate(generalPayload(config, form), {
      onSuccess: () => {
        toast.success('Configuration enregistrée')
        setForm((f) => ({ ...f, litellmKey: '' }))
      },
      onError: () => toast.error('Erreur lors de la sauvegarde'),
    })
  }

  return (
    <Section
      title="Général"
      description={config?.ai_enabled ? 'Module IA actif (activé automatiquement).' : 'Module IA inactif : ajoutez un fournisseur avec des modèles.'}
      actions={<ToneBadge tone={config?.ai_enabled ? 'success' : 'neutral'}>{config?.ai_enabled ? 'Actif' : 'Inactif'}</ToneBadge>}
    >
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <FieldGrid>
          <Field label="Adresse LiteLLM">
            <TextInput value={form.litellmUrl} onChange={set('litellmUrl')} placeholder="http://litellm:4000" autoComplete="off" />
          </Field>
          <Field label="Clé maîtresse" description={config?.has_master_key ? 'Une clé est enregistrée (non affichée). Laisser vide pour la conserver.' : 'Non configurée.'}>
            <TextInput type="password" value={form.litellmKey} onChange={set('litellmKey')} placeholder={config?.has_master_key ? 'Inchangée' : 'Clé maîtresse'} autoComplete="new-password" />
          </Field>
          <Field label="Adresse PaddleX" description="OCR distant">
            <TextInput value={form.paddlexUrl} onChange={set('paddlexUrl')} placeholder="http://192.168.1.100:12321" autoComplete="off" />
          </Field>
        </FieldGrid>
        <div className="flex flex-wrap items-center gap-2">
          <Button leadingIcon={Zap} disabled={!form.litellmUrl} loading={test.isPending && test.variables === 'litellm'} onClick={() => runTest('litellm')}>
            Tester LiteLLM
          </Button>
          <Button leadingIcon={Monitor} disabled={!form.paddlexUrl} loading={test.isPending && test.variables === 'paddlex'} onClick={() => runTest('paddlex')}>
            Tester PaddleX
          </Button>
          <Button variant="primary" type="submit" loading={updateConfig.isPending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Section>
  )
}
