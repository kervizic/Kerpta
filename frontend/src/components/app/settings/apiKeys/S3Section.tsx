// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Stockage S3 de sauvegarde de la plateforme. La cle secrete n'est jamais
// relue (le serveur la masque) ; vide a l'enregistrement, elle est effacee
// cote serveur (comportement d'origine, signale dans 19d).

import { useEffect, useState } from 'react'
import { Button, Field, FieldGrid, Section, TextInput, ToneBadge, toast } from '@/components/blocks'
import { useApiKeysMutations } from '@/hooks/usePlatformConfig'
import { s3Errors, s3Form, type ApiKeysData, type S3Form } from '@/lib/apiKeys'

export function S3Section({ data }: { data: ApiKeysData | undefined }) {
  const { saveS3 } = useApiKeysMutations()
  const [form, setForm] = useState<S3Form>(() => s3Form(data))
  const [submitted, setSubmitted] = useState(false)
  useEffect(() => setForm(s3Form(data)), [data])
  const errors = submitted ? s3Errors(form) : {}
  const set = (key: keyof S3Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (Object.keys(s3Errors(form)).length > 0) return
    saveS3.mutate(form, {
      onSuccess: () => {
        toast.success('Configuration S3 enregistrée')
        setSubmitted(false)
      },
      onError: () => toast.error("Erreur lors de l'enregistrement"),
    })
  }

  return (
    <Section
      title="Stockage S3 - Sauvegarde de la plateforme"
      description="Le stockage S3 sert à sauvegarder tous les documents de la plateforme (factures, devis, pièces jointes, RIB...). Compatible OVH Object Storage, AWS S3, Scaleway, Backblaze B2."
      actions={data?.api_keys?.s3?.endpoint ? <ToneBadge tone="success">Configuré</ToneBadge> : undefined}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Endpoint URL" required error={errors.endpoint} description="URL du service S3 (OVH, AWS, Scaleway...)">
          <TextInput value={form.endpoint} onChange={set('endpoint')} placeholder="https://s3.gra.io.cloud.ovh.net" autoComplete="off" />
        </Field>
        <FieldGrid>
          <Field label="Access Key" required error={errors.access_key}>
            <TextInput value={form.access_key} onChange={set('access_key')} placeholder="Identifiant de la clé" autoComplete="off" />
          </Field>
          <Field label="Secret Key" description="Non affichée. À ressaisir à chaque enregistrement.">
            <TextInput type="password" value={form.secret_key} onChange={set('secret_key')} placeholder="Clé secrète" autoComplete="new-password" />
          </Field>
          <Field label="Bucket" required error={errors.bucket}>
            <TextInput value={form.bucket} onChange={set('bucket')} placeholder="kerpta-documents" />
          </Field>
          <Field label="Région">
            <TextInput value={form.region} onChange={set('region')} placeholder="gra (optionnel)" />
          </Field>
        </FieldGrid>
        <Field label="Chemin de base" description="Préfixe des fichiers dans le bucket">
          <TextInput value={form.base_path} onChange={set('base_path')} placeholder="kerpta/ (optionnel)" />
        </Field>
        <div>
          <Button variant="primary" type="submit" loading={saveS3.isPending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Section>
  )
}
