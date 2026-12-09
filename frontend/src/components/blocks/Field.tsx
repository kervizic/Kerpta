// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Champ de formulaire unique : libelle, controle, aide, erreur.
// Le Field @fluid relie lui-meme aide et erreur au controle (aria-describedby) ;
// l'id du controle est fourni par contexte, les controles le lisent seuls.

import { createContext, useContext, useId, type ReactNode } from 'react'
import {
  Field as FluidField,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { cn } from '@/lib/utils'

const FieldIdContext = createContext<string | undefined>(undefined)

/** Id du controle courant (lu par les controles du kit). */
export function useFieldId(explicit?: string): string | undefined {
  const fromField = useContext(FieldIdContext)
  return explicit ?? fromField
}

export interface FieldProps {
  label: string
  /** Texte d'aide sous le controle. */
  description?: ReactNode
  /** Message d'erreur (remplace l'aide visuellement, reste annonce). */
  error?: string
  required?: boolean
  /** Masque le libelle a l'ecran (il reste lu par les lecteurs d'ecran). */
  hideLabel?: boolean
  className?: string
  children: ReactNode
}

export function Field({ label, description, error, required, hideLabel, className, children }: FieldProps) {
  const id = useId()
  return (
    <FieldIdContext.Provider value={id}>
      <FluidField className={className} data-invalid={error ? true : undefined}>
        <FieldLabel htmlFor={id} className={cn(hideLabel && 'sr-only')}>
          {label}
          {required && (
            <span className="text-muted-foreground" aria-hidden>
              {' *'}
            </span>
          )}
        </FieldLabel>
        {children}
        {description && !error && <FieldDescription>{description}</FieldDescription>}
        {error && <FieldError>{error}</FieldError>}
      </FluidField>
    </FieldIdContext.Provider>
  )
}

/** Grille de champs : une colonne en mobile, deux (ou trois) en desktop. */
export function FieldGrid({ columns = 2, children }: { columns?: 2 | 3; children: ReactNode }) {
  return (
    <div className={cn('grid grid-cols-1 gap-4', columns === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3')}>
      {children}
    </div>
  )
}
