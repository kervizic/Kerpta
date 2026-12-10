// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Associes (PV d'assemblee) : liste, ajout (associe vide cree aussitot puis
// ouvert), fiche en overlay avec sauvegarde champ par champ, representants
// des personnes morales, suppression confirmee.

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import {
  Button,
  CommitInput,
  DateInput,
  Field,
  FieldGrid,
  IconButton,
  Overlay,
  SaveIndicator,
  Section,
  SelectInput,
  SettingsList,
  toast,
  useSaveStatus,
} from '@/components/blocks'
import { useShareholderMutations, useShareholders } from '@/hooks/useOrganization'
import { formatShareholderAddress, parseShareholderAddress, shareholderMeta, shareholderName, type Shareholder } from '@/lib/organization'

const TYPES = [
  { value: 'physical', label: 'Personne physique' },
  { value: 'legal', label: 'Personne morale' },
]

export function ShareholdersSection() {
  const query = useShareholders()
  const { add, remove } = useShareholderMutations()
  const [openId, setOpenId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const shareholders = query.data ?? []
  const current = shareholders.find((s) => s.id === openId) ?? null
  const edit = (s: Shareholder) => {
    setOpenId(s.id)
    setOpen(true)
  }
  return (
    <>
      <SettingsList
        title="Associés"
        description="Associés de la structure, utilisés pour générer les PV d'assemblée générale."
        items={shareholders}
        loading={query.isLoading}
        itemKey={(s) => s.id}
        itemLabel={shareholderName}
        itemMeta={shareholderMeta}
        emptyTitle="Aucun associé enregistré"
        onAdd={() => add.mutate(undefined, { onSuccess: edit, onError: () => toast.error("L'associé n'a pas pu être ajouté") })}
        onEdit={edit}
        onDelete={(s) => remove.mutate(s.id, { onError: () => toast.error("L'associé n'a pas pu être supprimé") })}
      />
      {current && <ShareholderOverlay shareholder={current} open={open} onOpenChange={setOpen} />}
    </>
  )
}

function ShareholderOverlay({ shareholder: sh, open, onOpenChange }: { shareholder: Shareholder; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { update, addRep, updateRep, removeRep } = useShareholderMutations()
  const { status, track } = useSaveStatus()
  const set = (field: string, value: unknown) => void track(update.mutateAsync({ id: sh.id, field, value }))
  const text = (field: keyof Shareholder, label: string, placeholder?: string, maxLength?: number) => (
    <Field label={label}>
      <CommitInput value={String(sh[field] ?? '')} placeholder={placeholder} maxLength={maxLength} onCommit={(v) => set(field, v)} />
    </Field>
  )
  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      title={shareholderName(sh)}
      description="Chaque champ est enregistré à la sortie."
      actions={<SaveIndicator status={status} />}
      size="md"
      footer={<Button onClick={() => onOpenChange(false)}>Fermer</Button>}
    >
      <Section title="Identité">
        <Field label="Type">
          <SelectInput options={TYPES} value={sh.type} onValueChange={(v) => set('type', v)} />
        </Field>
        {sh.type === 'physical' ? (
          <FieldGrid>
            {text('first_name', 'Prénom')}
            {text('last_name', 'Nom')}
          </FieldGrid>
        ) : (
          <FieldGrid>
            {text('company_name', 'Dénomination sociale')}
            {text('company_siren', 'SIREN', undefined, 9)}
          </FieldGrid>
        )}
      </Section>
      <Section title="Participation">
        <FieldGrid>
          {text('quality', 'Qualité', 'Gérant, président...')}
          <Field label="Nombre de parts">
            <CommitInput type="number" inputMode="numeric" value={sh.shares_count != null ? String(sh.shares_count) : ''} onCommit={(v) => set('shares_count', v ? parseInt(v) : null)} />
          </Field>
          <Field label="Détention (%)">
            <CommitInput type="number" inputMode="decimal" min={0} max={100} step="0.01" value={sh.ownership_pct != null ? String(sh.ownership_pct) : ''} onCommit={(v) => set('ownership_pct', v ? parseFloat(v) : null)} />
          </Field>
          <Field label="Date d'entrée">
            <DateInput clearable value={sh.entry_date ?? ''} onValueChange={(v) => v !== (sh.entry_date ?? '') && set('entry_date', v || null)} />
          </Field>
          <Field label="Date de sortie">
            <DateInput clearable value={sh.exit_date ?? ''} onValueChange={(v) => v !== (sh.exit_date ?? '') && set('exit_date', v || null)} />
          </Field>
        </FieldGrid>
        <Field label="Adresse" description="Voie, code postal et commune séparés par des virgules.">
          <CommitInput
            value={formatShareholderAddress(sh.address)}
            placeholder="12 rue de la Paix, 75002 Paris"
            onCommit={(v) => set('address', parseShareholderAddress(v))}
          />
        </Field>
      </Section>
      {sh.type === 'legal' && (
        <Section
          title="Représentants"
          actions={
            <Button variant="tertiary" size="compact" leadingIcon={Plus} loading={addRep.isPending} onClick={() => addRep.mutate(sh.id)}>
              Ajouter
            </Button>
          }
        >
          {sh.representatives.length === 0 && <p className="text-body text-muted-foreground">Aucun représentant</p>}
          {sh.representatives.map((rep) => (
            <div key={rep.id} className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-3">
                {(['first_name', 'last_name', 'quality'] as const).map((field) => (
                  <CommitInput
                    key={field}
                    aria-label={{ first_name: 'Prénom', last_name: 'Nom', quality: 'Qualité' }[field]}
                    placeholder={{ first_name: 'Prénom', last_name: 'Nom', quality: 'Qualité' }[field]}
                    value={rep[field] ?? ''}
                    onCommit={(v) => void track(updateRep.mutateAsync({ shId: sh.id, repId: rep.id, field, value: v }))}
                  />
                ))}
              </div>
              <IconButton label="Supprimer ce représentant" icon={X} onClick={() => removeRep.mutate({ shId: sh.id, repId: rep.id })} />
            </div>
          ))}
        </Section>
      )}
    </Overlay>
  )
}
