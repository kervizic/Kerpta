// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Comptes bancaires : liste (banque, IBAN, BIC, compte par defaut, RIB joint),
// creation et modification en overlay, RIB a joindre, voir ou retirer.

import { useState } from 'react'
import { Upload, X } from 'lucide-react'
import { ConfirmDialog, Field, FieldGrid, FileButton, IconButton, SettingsList, SwitchInput, TextInput, TextLink, toast } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { useBankAccountMutations, useBankAccounts } from '@/hooks/useBilling'
import { bankAccountErrors, bankAccountForm, formatIban, type BankAccount, type BankAccountForm } from '@/lib/billing'

export function BankAccountsSection() {
  const query = useBankAccounts()
  const { save, remove, uploadRib, removeRib } = useBankAccountMutations()
  const [editing, setEditing] = useState<BankAccount | 'new' | null>(null)
  const [form, setForm] = useState<BankAccountForm>(bankAccountForm(null))
  const [submitted, setSubmitted] = useState(false)
  const [ribToRemove, setRibToRemove] = useState<BankAccount | null>(null)
  const errors = submitted ? bankAccountErrors(form) : {}
  const set = (key: keyof BankAccountForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })

  const open = (a: BankAccount | 'new') => {
    setEditing(a)
    setForm(bankAccountForm(a === 'new' ? null : a))
    setSubmitted(false)
  }
  const submit = () => {
    setSubmitted(true)
    if (Object.keys(bankAccountErrors(form)).length > 0) return
    save.mutate(
      { id: editing === 'new' || !editing ? null : editing.id, form },
      { onSuccess: () => setEditing(null), onError: () => toast.error("Le compte n'a pas pu être enregistré") },
    )
  }

  return (
    <>
      <SettingsList
        title="Comptes bancaires"
        items={query.data ?? []}
        loading={query.isLoading}
        error={query.isError ? 'Les comptes bancaires n’ont pas pu être chargés.' : null}
        onRetry={() => void query.refetch()}
        itemKey={(a) => a.id}
        itemLabel={(a) => a.label}
        itemMeta={(a) => [[a.bank_name, formatIban(a.iban)].filter(Boolean).join(' - '), a.bic && `BIC ${a.bic}`]}
        isDefault={(a) => a.is_default}
        itemBadges={(a) => (a.rib_url ? [{ label: 'RIB joint', tone: 'info' }] : [])}
        itemActions={(a) =>
          a.rib_url ? (
            <>
              <TextLink href={a.rib_url}>Voir le RIB</TextLink>
              <IconButton label={`Retirer le RIB : ${a.label}`} icon={X} onClick={() => setRibToRemove(a)} />
            </>
          ) : (
            <FileButton
              label="Joindre un RIB"
              icon={Upload}
              variant="tertiary"
              loading={uploadRib.isPending && uploadRib.variables?.id === a.id}
              onFile={(file) => uploadRib.mutate({ id: a.id, file }, { onError: () => toast.error("Le RIB n'a pas pu être joint") })}
            />
          )
        }
        emptyTitle="Aucun compte bancaire"
        onAdd={() => open('new')}
        onEdit={open}
        onDelete={(a) => remove.mutate(a.id, { onError: () => toast.error("Le compte n'a pas pu être supprimé") })}
      />
      <SettingsFormOverlay
        open={editing !== null}
        onOpenChange={(next) => !next && setEditing(null)}
        title={editing === 'new' ? 'Nouveau compte bancaire' : 'Modifier le compte'}
        creating={editing === 'new'}
        pending={save.isPending}
        onSubmit={submit}
      >
        <Field label="Libellé" required error={errors.label}>
          <TextInput value={form.label} onChange={set('label')} />
        </Field>
        <Field label="Nom de la banque">
          <TextInput value={form.bankName} onChange={set('bankName')} />
        </Field>
        <FieldGrid>
          <Field label="IBAN" required error={errors.iban}>
            <TextInput value={form.iban} onChange={set('iban')} autoComplete="off" />
          </Field>
          <Field label="BIC">
            <TextInput value={form.bic} onChange={set('bic')} autoComplete="off" />
          </Field>
        </FieldGrid>
        <SwitchInput label="Compte par défaut" checked={form.isDefault} onCheckedChange={(isDefault) => setForm({ ...form, isDefault })} />
      </SettingsFormOverlay>
      <ConfirmDialog
        open={ribToRemove !== null}
        onOpenChange={(next) => !next && setRibToRemove(null)}
        title="Retirer le RIB ?"
        description="Le fichier joint au compte sera supprimé."
        confirmLabel="Retirer"
        destructive
        pending={removeRib.isPending}
        onConfirm={() => ribToRemove && removeRib.mutate(ribToRemove.id, { onSettled: () => setRibToRemove(null) })}
      />
    </>
  )
}
