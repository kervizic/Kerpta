// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Connexion a un serveur FTP / SFTP. Le mot de passe reste masque et le
// formulaire est vide a chaque ouverture (rien n'est relu du serveur).

import { useState } from 'react'
import { Field, FieldGrid, SwitchInput, TextInput } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { EMPTY_FTP_FORM, ftpErrors, setSftp, type FtpForm } from '@/lib/storage'

export interface FtpOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pending: boolean
  error: string | null
  onSubmit: (form: FtpForm) => void
}

export function FtpOverlay({ open, onOpenChange, pending, error, onSubmit }: FtpOverlayProps) {
  const [form, setForm] = useState<FtpForm>(EMPTY_FTP_FORM)
  const [submitted, setSubmitted] = useState(false)
  const errors = submitted ? ftpErrors(form) : {}
  const set = (key: keyof FtpForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })
  const close = (next: boolean) => {
    if (!next) {
      setForm(EMPTY_FTP_FORM)
      setSubmitted(false)
    }
    onOpenChange(next)
  }
  return (
    <SettingsFormOverlay
      open={open}
      onOpenChange={close}
      title="Connexion FTP / SFTP"
      submitLabel="Connecter"
      pending={pending}
      error={error}
      onSubmit={() => {
        setSubmitted(true)
        if (Object.keys(ftpErrors(form)).length === 0) onSubmit(form)
      }}
    >
      <FieldGrid>
        <Field label="Hôte" required error={errors.host}>
          <TextInput value={form.host} onChange={set('host')} placeholder="ftp.exemple.com" autoComplete="off" />
        </Field>
        <Field label="Port" required error={errors.port}>
          <TextInput type="number" inputMode="numeric" value={form.port} onChange={set('port')} />
        </Field>
      </FieldGrid>
      <Field label="Identifiant" required error={errors.username}>
        <TextInput value={form.username} onChange={set('username')} autoComplete="off" />
      </Field>
      <Field label="Mot de passe" required error={errors.password}>
        <TextInput type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
      </Field>
      <Field label="Répertoire distant">
        <TextInput value={form.path} onChange={set('path')} placeholder="/kerpta/" />
      </Field>
      <SwitchInput label="Utiliser SFTP (recommandé)" checked={form.use_sftp} onCheckedChange={(on) => setForm(setSftp(form, on))} />
    </SettingsFormOverlay>
  )
}
