// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Identifiants de l'API INPI (registre national des entreprises). Le mot de
// passe n'est jamais relu : il se ressaisit a chaque enregistrement.

import { useEffect, useState } from 'react'
import { Button, Disclosure, Field, FieldGrid, Notice, Section, TextInput, TextLink, ToneBadge, toast } from '@/components/blocks'
import { HelpCircle } from 'lucide-react'
import { useApiKeysMutations } from '@/hooks/usePlatformConfig'
import { inpiErrors, type ApiKeysData, type InpiForm } from '@/lib/apiKeys'

export function InpiSection({ data }: { data: ApiKeysData | undefined }) {
  const { saveInpi } = useApiKeysMutations()
  const username = data?.api_keys?.inpi?.username ?? ''
  const [form, setForm] = useState<InpiForm>({ username, password: '' })
  const [submitted, setSubmitted] = useState(false)
  useEffect(() => setForm({ username, password: '' }), [username])
  const errors = submitted ? inpiErrors(form) : {}

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (Object.keys(inpiErrors(form)).length > 0) return
    saveInpi.mutate(form, {
      onSuccess: () => {
        toast.success('Identifiants INPI enregistrés')
        setForm({ ...form, password: '' })
        setSubmitted(false)
      },
      onError: () => toast.error("Erreur lors de l'enregistrement"),
    })
  }

  return (
    <Section
      title="INPI - Registre national des entreprises"
      description="L'API INPI permet de récupérer automatiquement le capital social, l'objet social, la date de clôture d'exercice et la date d'immatriculation RCS, des données absentes de l'API publique data.gouv."
      actions={username ? <ToneBadge tone="success">Configuré</ToneBadge> : undefined}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Disclosure label="Comment obtenir un compte API INPI ?" icon={HelpCircle}>
          <Notice title="Créer un compte API INPI (gratuit)">
            <ol className="list-decimal pl-5">
              <li>
                Se rendre sur <TextLink href="https://data.inpi.fr/register">data.inpi.fr/register</TextLink> et créer un compte gratuit (email + mot de passe).
              </li>
              <li>Valider l'email de confirmation reçu dans votre boîte mail.</li>
              <li>
                Se connecter sur <TextLink href="https://data.inpi.fr">data.inpi.fr</TextLink> avec vos identifiants.
              </li>
              <li>
                L'accès API est automatiquement activé avec le compte. Il n'y a pas de clé API à générer : l'authentification se fait par email + mot de passe directement.
              </li>
              <li>Saisir ci-dessous l'email et le mot de passe du compte INPI.</li>
            </ol>
            <p>Quota : 10 000 requêtes par jour (largement suffisant).</p>
            <p>Données fournies : capital social, objet social, date de clôture d'exercice, date d'immatriculation RCS, durée de la société, dirigeants détaillés.</p>
          </Notice>
        </Disclosure>
        <FieldGrid>
          <Field label="Email du compte INPI" required error={errors.username}>
            <TextInput value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="contact@example.fr" autoComplete="off" />
          </Field>
          <Field label="Mot de passe INPI" required error={errors.password} description={username ? 'À ressaisir à chaque enregistrement.' : undefined}>
            <TextInput type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Mot de passe du compte" autoComplete="new-password" />
          </Field>
        </FieldGrid>
        <div>
          <Button variant="primary" type="submit" loading={saveInpi.isPending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Section>
  )
}
