// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Document en consultation : les champs restent desactives (non modifiables)
// mais gardent leur pleine opacite, pour que les valeurs restent lisibles
// (a 50 % d'opacite le texte tombait sous le contraste AA).
// `display: contents` : aucun effet sur la mise en page de l'overlay.

import type { ReactNode } from 'react'

export function ReadOnlyScope({ active, children }: { active: boolean; children: ReactNode }) {
  if (!active) return <>{children}</>
  return <div className="contents [&_:disabled]:opacity-100! [&_[data-disabled]]:opacity-100!">{children}</div>
}
