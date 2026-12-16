// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Le bouton unique de Kerpta : le Button @fluid, avec l'action principale
// en orange Kerpta (le primaire @fluid est peint avec --foreground ; on
// redirige ces deux variables vers primary / primary-foreground sur le bouton).

import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Button as FluidButton } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { useSizeVariant } from '@/lib/size-context'
import { cn } from '@/lib/utils'

type FluidButtonProps = ComponentPropsWithoutRef<typeof FluidButton>

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger'

export interface ButtonProps extends Omit<FluidButtonProps, 'variant'> {
  variant?: ButtonVariant
}

const BRAND_FILL = '[--foreground:var(--primary)] [--background:var(--primary-foreground)]'

export const Button = forwardRef<ElementRef<typeof FluidButton>, ButtonProps>(
  ({ variant = 'secondary', className, ...props }, ref) => (
    <FluidButton
      ref={ref}
      variant={variant === 'danger' ? 'destructive' : variant}
      className={cn(variant === 'primary' && BRAND_FILL, className)}
      {...props}
    />
  ),
)
Button.displayName = 'Button'

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'size'> {
  /** Nom de l'action : aria-label ET info-bulle (memes mots). */
  label: string
  icon: LucideIcon
  shortcut?: string
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left'
  /** Rendu en lien <a> (AppLink) au lieu d'un bouton. */
  href?: string
}

/** Bouton icone : toujours nomme (aria-label) et explique (info-bulle). */
export const IconButton = forwardRef<ElementRef<typeof FluidButton>, IconButtonProps>(
  ({ label, icon: Icon, shortcut, tooltipSide = 'top', variant = 'ghost', href, ...props }, ref) => {
    const compact = useSizeVariant() === 'compact'
    const icon = <Icon strokeWidth={1.5} aria-hidden />
    return (
      <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
        <Button
          ref={ref}
          variant={variant}
          size={compact ? 'icon-compact' : 'icon'}
          aria-label={label}
          asChild={href !== undefined}
          {...props}
        >
          {href === undefined ? icon : <a href={href}>{icon}</a>}
        </Button>
      </Tooltip>
    )
  },
)
IconButton.displayName = 'IconButton'
