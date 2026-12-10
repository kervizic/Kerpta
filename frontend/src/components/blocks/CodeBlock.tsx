// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Texte brut a lire tel quel (prompt envoye a l'IA, reponse JSON) : police a
// chasse fixe, retour a la ligne, hauteur limitee avec defilement.

import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'

export interface CodeBlockProps {
  label: string
  children: string
}

export function CodeBlock({ label, children }: CodeBlockProps) {
  const shape = useShape()
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-caption text-muted-foreground">{label}</figcaption>
      <pre tabIndex={0} className={cn('max-h-48 overflow-auto bg-muted p-3 font-mono text-caption text-foreground whitespace-pre-wrap break-words', 'outline-none focus-visible:ring-2 focus-visible:ring-ring', shape.item)}>
        {children}
      </pre>
    </figure>
  )
}
