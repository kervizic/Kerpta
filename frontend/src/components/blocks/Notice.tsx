// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Message d'information pose dans une page ou un overlay (document non
// modifiable, avertissement) : un ton semantique, une icone, un titre, un texte.

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useShape } from '@/lib/shape-context'
import type { Tone } from '@/lib/status'
import { cn } from '@/lib/utils'
import { TONE_CLASSES, WEIGHT } from './tokens'

export interface NoticeProps {
  tone?: Tone
  icon?: LucideIcon
  title?: ReactNode
  children?: ReactNode
  className?: string
}

export function Notice({ tone = 'info', icon: Icon, title, children, className }: NoticeProps) {
  const shape = useShape()
  return (
    <div role="note" className={cn('flex items-start gap-3 border px-3 py-2.5 text-body', shape.container, TONE_CLASSES[tone], className)}>
      {Icon && <Icon className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />}
      <div className="flex min-w-0 flex-col gap-0.5">
        {title && <p style={WEIGHT.semibold}>{title}</p>}
        {children && <div>{children}</div>}
      </div>
    </div>
  )
}
