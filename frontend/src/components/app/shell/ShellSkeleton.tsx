// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cadre de l'application en squelette, pendant le telechargement du code de la
// coque a l'actualisation de /app (docs/usine/fluidite/spec.md, B1.11) : barre
// laterale (des 1024 px), barre du haut et page, jamais de rond plein ecran.
// Volontairement leger : ni bloc du kit ni donnee, pour s'afficher aussitot.

import { Skeleton } from '@/components/ui/skeleton'

const bars = (n: number, className: string) => Array.from({ length: n }, (_, i) => <Skeleton key={i} className={className} />)

export function ShellSkeleton() {
  return (
    <div role="status" aria-label="Chargement" className="flex min-h-svh bg-background">
      <aside className="hidden w-64 shrink-0 flex-col gap-3 border-r border-sidebar-border bg-sidebar p-3 lg:flex">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-10 w-full" />
        <div className="mt-2 flex flex-col gap-2">{bars(8, 'h-8 w-full')}</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center px-3">
          <Skeleton className="h-6 w-24 lg:hidden" />
        </div>
        <main className="flex w-full flex-col gap-6 p-6">
          <Skeleton className="h-8 w-48" />
          <div className="flex flex-col gap-3 rounded-lg bg-card p-5">{bars(4, 'h-4 w-full')}</div>
        </main>
      </div>
    </div>
  )
}
