// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Liste d'interrupteurs (modules, options d'en-tete, colonnes, fonctions IA) :
// une ligne par option, sur le Switch @fluid (meme interrupteur que SwitchInput),
// aide sous le libelle. Les options filles sont indentees et se desactivent
// quand leur parent est coupe (le parent passe `disabled`).

import { useId, type ReactNode } from 'react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

export interface SwitchOption {
  key: string
  label: string
  description?: ReactNode
  checked: boolean
  disabled?: boolean
  /** Option fille (indentee sous la precedente). */
  child?: boolean
}

export interface SwitchListProps {
  options: readonly SwitchOption[]
  onToggle: (key: string, checked: boolean) => void
  disabled?: boolean
}

export function SwitchList({ options, onToggle, disabled }: SwitchListProps) {
  return (
    <ul className="-mx-3 divide-y divide-border">
      {options.map((o) => (
        <SwitchRow key={o.key} option={o} disabled={disabled || o.disabled} onToggle={onToggle} />
      ))}
    </ul>
  )
}

function SwitchRow({ option, disabled, onToggle }: { option: SwitchOption; disabled?: boolean; onToggle: SwitchListProps['onToggle'] }) {
  const descriptionId = useId()
  return (
    <li className={cn('flex min-h-12 flex-col justify-center py-1', option.child && 'pl-6')}>
      <Switch
        label={option.label}
        checked={option.checked}
        disabled={disabled}
        onToggle={() => onToggle(option.key, !option.checked)}
        aria-describedby={option.description ? descriptionId : undefined}
      />
      {option.description && (
        <p id={descriptionId} className={cn('-mt-1 pb-1 pl-14 text-body text-muted-foreground', disabled && 'opacity-50')}>
          {option.description}
        </p>
      )}
    </li>
  )
}
