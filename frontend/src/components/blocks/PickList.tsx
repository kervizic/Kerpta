// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Liste de choix groupee, posee dans la page (pas de menu flottant) : groupes
// titres avec icone, options cliquables (libelle, detail, montant), options
// depliables (un devis et ses lignes). Chaque option est un bouton : Tab et
// Entree suffisent au clavier, les fleches haut / bas passent d'une option a
// l'autre. Etats chargement et vide integres.

import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronRight, Loader2, type LucideIcon } from 'lucide-react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { WEIGHT } from './tokens'

export interface PickOption {
  key: string
  label: ReactNode
  detail?: ReactNode
  /** Montant ou valeur alignee a droite. */
  aside?: ReactNode
  onSelect: () => void
  /** Sous-options affichees en depliant l'option (bouton chevron). */
  children?: readonly PickOption[]
  /** Nom du bouton de depliage (lecteurs d'ecran). */
  expandLabel?: string
}

export interface PickGroup {
  key: string
  title: string
  icon?: LucideIcon
  options: readonly PickOption[]
}

export interface PickListProps {
  /** Nom de la liste (lecteurs d'ecran). */
  label: string
  groups: readonly PickGroup[]
  loading?: boolean
  emptyText?: string
}

/** Fleches haut / bas : option precedente ou suivante de la liste. */
function moveFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const root = e.currentTarget.closest('[data-picklist]')
  if (!root) return
  const items = [...root.querySelectorAll<HTMLButtonElement>('button[data-pick]')]
  const i = items.indexOf(e.target as HTMLButtonElement)
  if (i < 0) return
  e.preventDefault()
  items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
}

function OptionRow({ option, nested = false }: { option: PickOption; nested?: boolean }) {
  const [open, setOpen] = useState(false)
  const shape = useShape()
  const expandable = (option.children?.length ?? 0) > 0
  return (
    <li>
      <div className={cn('flex items-stretch gap-1', nested && 'pl-6')}>
        {expandable && (
          <button
            type="button"
            data-pick
            aria-expanded={open}
            aria-label={option.expandLabel ?? 'Afficher le détail'}
            onClick={() => setOpen((v) => !v)}
            className={cn(
              'flex w-7 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-muted',
              'outline-none focus-visible:ring-2 focus-visible:ring-ring',
              shape.item,
            )}
          >
            <ChevronRight className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-90')} strokeWidth={1.5} aria-hidden />
          </button>
        )}
        <button
          type="button"
          data-pick
          onClick={option.onSelect}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left transition-colors hover:bg-muted',
            'outline-none focus-visible:ring-2 focus-visible:ring-ring',
            shape.item,
          )}
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-body text-foreground" style={WEIGHT.semibold}>
              {option.label}
            </span>
            {option.detail && <span className="truncate text-caption text-muted-foreground">{option.detail}</span>}
          </span>
          {option.aside && <span className="shrink-0 text-caption text-muted-foreground tabular-nums">{option.aside}</span>}
        </button>
      </div>
      {expandable && open && (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {option.children?.map((c) => <OptionRow key={c.key} option={c} nested />)}
        </ul>
      )}
    </li>
  )
}

export function PickList({ label, groups, loading = false, emptyText = 'Aucun résultat' }: PickListProps) {
  const visible = groups.filter((g) => g.options.length > 0)
  return (
    <div data-picklist role="group" aria-label={label} aria-busy={loading} onKeyDown={moveFocus} className="flex flex-col gap-3">
      {visible.map((g) => {
        const Icon = g.icon
        return (
          <section key={g.key} aria-label={g.title} className="flex flex-col gap-1">
            <h4 className="flex items-center gap-1.5 px-2 text-caption text-muted-foreground">
              {Icon && <Icon className="size-3.5" strokeWidth={1.5} aria-hidden />}
              {g.title}
            </h4>
            <ul className="flex flex-col gap-0.5">
              {g.options.map((o) => (
                <OptionRow key={o.key} option={o} />
              ))}
            </ul>
          </section>
        )
      })}
      {loading && (
        <p className="flex items-center gap-2 px-2 text-caption text-muted-foreground" role="status">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden />
          Recherche…
        </p>
      )}
      {!loading && visible.length === 0 && <p className="px-2 text-caption text-muted-foreground">{emptyText}</p>}
    </div>
  )
}
