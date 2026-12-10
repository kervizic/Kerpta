// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu du pied de page PDF : logo a gauche, mentions centrees, pagination a droite.

import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'

export function FooterPreview({ lines, logo, pageNumber }: { lines: readonly string[]; logo: string | null; pageNumber: boolean }) {
  const shape = useShape()
  if (lines.length === 0 && !logo && !pageNumber) return null
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-caption text-muted-foreground">Aperçu</figcaption>
      <div className={cn('grid grid-cols-[4rem_1fr_4rem] items-center gap-3 border border-border bg-background px-3 py-2', shape.item)}>
        <div>{logo && <img src={logo} alt="Logo" className="max-h-8 max-w-16 object-contain" />}</div>
        <div className="text-center text-caption text-muted-foreground">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <div className="text-right text-caption text-muted-foreground">{pageNumber && 'Page 1 / 1'}</div>
      </div>
    </figure>
  )
}
