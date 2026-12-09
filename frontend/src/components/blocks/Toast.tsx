// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Notifications ephemeres (sonner) habillees aux tokens Kerpta.
// Monter <Toaster /> une fois a la racine, puis appeler toast.success(...).

import { Toaster as Sonner, toast as sonnerToast } from 'sonner'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/stores/themeStore'

export function Toaster() {
  const theme = useThemeStore((s) => s.theme)
  const shape = useShape()
  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      closeButton
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: cn(
            'flex w-full items-start gap-3 p-4 bg-popover text-popover-foreground shadow-surface-6 text-body',
            shape.container,
          ),
          title: 'text-body text-foreground',
          description: 'text-body text-muted-foreground',
          icon: 'mt-0.5',
          success: '[&_[data-icon]]:text-success-fg',
          error: '[&_[data-icon]]:text-danger-fg',
          info: '[&_[data-icon]]:text-info-fg',
          warning: '[&_[data-icon]]:text-warning-fg',
          closeButton: 'text-muted-foreground hover:text-foreground',
          actionButton: 'text-body text-foreground',
        },
      }}
    />
  )
}

/** API unique des toasts. */
export const toast = {
  success: (title: string, description?: string) => sonnerToast.success(title, { description }),
  error: (title: string, description?: string) => sonnerToast.error(title, { description }),
  info: (title: string, description?: string) => sonnerToast.info(title, { description }),
  warning: (title: string, description?: string) => sonnerToast.warning(title, { description }),
}
