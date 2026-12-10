// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Contacts d'un client : liste (SettingsList), ajout immediat d'un contact
// vide (principal s'il est le premier) puis saisie en overlay avec sauvegarde
// automatique de chaque champ, suppression confirmee.

import { useState } from 'react'
import {
  Button,
  CommitInput,
  Field,
  FieldGrid,
  Overlay,
  SaveIndicator,
  SettingsList,
  toast,
  useSaveStatus,
} from '@/components/blocks'
import { useClientContacts, useContactMutations } from '@/hooks/useClients'
import { contactMeta, contactName, type Contact } from '@/lib/clients'

/** Champs d'un contact : cle de l'API -> libelle et type de saisie. */
const CONTACT_FIELDS = [
  { key: 'last_name', label: 'Nom', type: 'text' },
  { key: 'first_name', label: 'Prénom', type: 'text' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'phone', label: 'Téléphone', type: 'tel' },
  { key: 'job_title', label: 'Poste', type: 'text' },
] as const

export function ClientContactsSection({ clientId }: { clientId: string }) {
  const contacts = useClientContacts(clientId)
  const mutations = useContactMutations(clientId)
  const save = useSaveStatus()
  const [editing, setEditing] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const list = contacts.data ?? []
  const current = list.find((c) => c.id === editing)

  const edit = (id: string) => {
    setEditing(id)
    setOpen(true)
  }

  async function add() {
    try {
      const created = await mutations.add.mutateAsync(list.length === 0)
      edit(created.id)
    } catch {
      toast.error('Le contact n’a pas pu être ajouté.')
    }
  }

  return (
    <>
      <SettingsList<Contact>
        title="Contacts"
        items={list}
        itemKey={(c) => c.id}
        itemLabel={contactName}
        itemMeta={contactMeta}
        isDefault={(c) => c.is_primary}
        defaultLabel="Contact principal"
        emptyTitle="Aucun contact enregistré"
        loading={contacts.isLoading}
        error={contacts.isError ? 'Les contacts n’ont pas pu être chargés.' : null}
        onRetry={() => void contacts.refetch()}
        onAdd={() => void add()}
        onEdit={(c) => edit(c.id)}
        onDelete={(c) =>
          void mutations.remove.mutateAsync(c.id).catch(() => toast.error('Le contact n’a pas pu être supprimé.'))
        }
      />

      <Overlay
        open={open && current !== undefined}
        onOpenChange={setOpen}
        size="md"
        title="Contact"
        description={current ? contactName(current) : undefined}
        actions={<SaveIndicator status={save.status} />}
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Fermer
          </Button>
        }
      >
        {current && (
          <FieldGrid>
            {CONTACT_FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <CommitInput
                  type={f.type}
                  value={current[f.key] ?? ''}
                  onCommit={(v) => void save.track(mutations.update.mutateAsync({ id: current.id, patch: { [f.key]: v || null } }))}
                />
              </Field>
            ))}
          </FieldGrid>
        )}
      </Overlay>
    </>
  )
}
