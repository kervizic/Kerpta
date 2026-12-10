// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import type { OrgDetail } from '@/lib/organization'

/** Sauvegarde d'un ou plusieurs champs de la fiche, suivie par l'indicateur de la page. */
export type SaveOrg = (payload: Record<string, unknown>) => void

export interface OrgSectionProps {
  org: OrgDetail
  save: SaveOrg
}
