// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Liste CRUD de parametres (unites, taux de TVA, moyens de paiement, comptes
// bancaires, profils...). Deux modes d'edition :
// - en ligne (onInlineSave) pour les listes de libelles ;
// - par callback (onEdit) quand l'element demande un formulaire (Overlay).
// La suppression passe toujours par une confirmation.

import { useState, type ReactNode } from 'react'
import { Check, Pencil, Plus, Star, Trash2, X } from 'lucide-react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { Button, IconButton } from './Button'
import { ConfirmDialog } from './Overlay'
import { Section } from './Section'
import { EmptyState, ErrorState, Skeleton } from './States'
import { TextInput } from './controls'
import { ToneBadge } from './StatusBadge'
import { WEIGHT } from './tokens'

export interface SettingsListProps<T> {
  title: string
  description?: ReactNode
  items: readonly T[]
  itemKey: (item: T) => string
  /** Libelle principal (et valeur editee en ligne). */
  itemLabel: (item: T) => string
  /** Detail secondaire (IBAN, delai...). */
  itemMeta?: (item: T) => ReactNode
  isDefault?: (item: T) => boolean
  /** Message de liste vide ("Aucune unité pour l'instant"). */
  emptyTitle?: string
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  /** Ajout par formulaire (Overlay du parent). */
  onAdd?: () => void
  onEdit?: (item: T) => void
  /** Ajout / renommage en ligne : item null = creation. */
  onInlineSave?: (item: T | null, label: string) => void
  onDelete?: (item: T) => void
  /** Lecture seule : aucune action. */
  readOnly?: boolean
}

const NEW = '__new__'

export function SettingsList<T>({
  title,
  description,
  items,
  itemKey,
  itemLabel,
  itemMeta,
  isDefault,
  emptyTitle = "Aucun élément pour l'instant",
  loading,
  error,
  onRetry,
  onAdd,
  onEdit,
  onInlineSave,
  onDelete,
  readOnly = false,
}: SettingsListProps<T>) {
  const shape = useShape()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [toDelete, setToDelete] = useState<T | null>(null)

  const startInline = (key: string, value: string) => {
    setEditing(key)
    setDraft(value)
  }
  const commit = (item: T | null) => {
    const label = draft.trim()
    if (!label || !onInlineSave) return
    onInlineSave(item, label)
    setEditing(null)
  }
  const add = () => (onInlineSave ? startInline(NEW, '') : onAdd?.())
  const canAdd = !readOnly && (onInlineSave || onAdd)

  const inlineRow = (item: T | null, label: string) => (
    <form
      className="flex items-center gap-2 px-3 py-2"
      onSubmit={(e) => {
        e.preventDefault()
        commit(item)
      }}
    >
      <TextInput
        autoFocus
        aria-label={item ? `Renommer : ${label}` : `Nouvel élément : ${title}`}
        placeholder="Libellé"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            setEditing(null)
          }
        }}
      />
      <IconButton type="submit" label="Enregistrer" icon={Check} disabled={!draft.trim()} />
      <IconButton label="Annuler" icon={X} onClick={() => setEditing(null)} />
    </form>
  )

  let content: ReactNode
  if (loading) content = <Skeleton rows={3} className="p-3" />
  else if (error) content = <ErrorState description={error} onRetry={onRetry} />
  else if (items.length === 0 && editing !== NEW)
    content = (
      <EmptyState
        title={emptyTitle}
        action={canAdd ? <Button variant="tertiary" leadingIcon={Plus} onClick={add}>Ajouter</Button> : undefined}
      />
    )
  else
    content = (
      <ul className={cn('divide-y divide-border border border-border', shape.container)}>
        {items.map((item) => {
          const key = itemKey(item)
          const label = itemLabel(item)
          if (editing === key) return <li key={key}>{inlineRow(item, label)}</li>
          return (
            <li key={key} className="flex min-h-12 items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-body text-foreground" style={WEIGHT.semibold}>
                    {label}
                  </span>
                  {isDefault?.(item) && (
                    <ToneBadge tone="brand">
                      <Star className="mr-1 size-3" strokeWidth={2} aria-hidden />
                      Par défaut
                    </ToneBadge>
                  )}
                </div>
                {itemMeta && <div className="truncate text-body text-muted-foreground">{itemMeta(item)}</div>}
              </div>
              {!readOnly && (
                <div className="flex shrink-0 items-center gap-0.5">
                  {(onInlineSave || onEdit) && (
                    <IconButton
                      label={`Modifier : ${label}`}
                      icon={Pencil}
                      onClick={() => (onInlineSave ? startInline(key, label) : onEdit?.(item))}
                    />
                  )}
                  {onDelete && <IconButton label={`Supprimer : ${label}`} icon={Trash2} onClick={() => setToDelete(item)} />}
                </div>
              )}
            </li>
          )
        })}
        {editing === NEW && <li>{inlineRow(null, '')}</li>}
      </ul>
    )

  return (
    <Section
      title={title}
      description={description}
      actions={canAdd && items.length > 0 ? <Button variant="tertiary" size="compact" leadingIcon={Plus} onClick={add}>Ajouter</Button> : undefined}
    >
      {content}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={toDelete ? `Supprimer « ${itemLabel(toDelete)} » ?` : 'Supprimer ?'}
        description="Cette action est définitive."
        confirmLabel="Supprimer"
        destructive
        onConfirm={() => {
          if (toDelete) onDelete?.(toDelete)
          setToDelete(null)
        }}
      />
    </Section>
  )
}
