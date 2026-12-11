// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Texte brut a lire tel quel (prompt envoye a l'IA, reponse JSON) : police a
// chasse fixe, retour a la ligne, hauteur limitee avec defilement.

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { IconButton } from './Button'
import { FOCUS_RING } from './tokens'

export interface CodeBlockProps {
  label: string
  children: string
  /** Bouton « Copier » (commande a recopier). */
  copyable?: boolean
}

export function CodeBlock({ label, children, copyable = false }: CodeBlockProps) {
  const shape = useShape()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-caption text-muted-foreground">{label}</figcaption>
      <div className="relative">
      <pre tabIndex={0} className={cn(copyable && 'pr-10', 'max-h-48 overflow-auto bg-muted p-3 font-mono text-caption text-foreground whitespace-pre-wrap break-words', 'outline-none', FOCUS_RING, shape.item)}>
        {children}
      </pre>
      {copyable && (
        <div className="absolute top-1 right-1">
          <IconButton
            label={copied ? 'Copié' : 'Copier'}
            icon={copied ? Check : Copy}
            onClick={() => void navigator.clipboard?.writeText(children).then(() => setCopied(true))}
          />
        </div>
      )}
      </div>
    </figure>
  )
}
