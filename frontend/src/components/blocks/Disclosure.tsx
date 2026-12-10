// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Aide depliable (procedure de configuration, explication longue) : un lien
// d'action qui ouvre ou ferme un contenu pose juste dessous.

import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, HelpCircle, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { WEIGHT } from './tokens'

export interface DisclosureProps {
  label: string
  icon?: LucideIcon
  defaultOpen?: boolean
  children: ReactNode
}

export function Disclosure({ label, icon: Icon = HelpCircle, defaultOpen = false, children }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex w-fit items-center gap-1.5 rounded-sm text-body text-brand-fg outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        style={WEIGHT.semibold}
      >
        <Icon className="size-4" strokeWidth={1.5} aria-hidden />
        {label}
        <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} strokeWidth={1.5} aria-hidden />
      </button>
      {open && <div id={id}>{children}</div>}
    </div>
  )
}
