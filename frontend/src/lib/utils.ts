// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Les roles typographiques @fluid (text-body, text-caption...) sont des tailles
// de police. Sans cette extension, tailwind-merge les prend pour des couleurs
// de texte et cn('text-body', 'text-muted-foreground') perdrait la taille.
// Liste reprise du registre @fluid (utils.json).
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        'text-display',
        'text-title',
        'text-subtitle',
        'text-body',
        'text-caption',
        'text-micro',
        'text-site-display',
        'text-site-title',
        'text-site-subtitle',
        'text-site-body',
        'text-site-caption',
        'text-site-micro',
      ],
    },
  },
})

/** Fusionne des classes Tailwind (conditionnelles) en resolvant les conflits. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
