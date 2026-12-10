// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes de la liste des clients : nom (recherche serveur sur le nom ou le
// SIRET), type, SIRET, email, telephone.

import type { DataColumn, FilterValues } from '@/components/blocks'
import { clientTypeLabel, formatSiret, type Client } from '@/lib/clients'

export const CLIENT_COLUMNS: DataColumn<Client>[] = [
  {
    key: 'name',
    header: 'Nom',
    cell: (c) => c.name,
    filter: { type: 'text', placeholder: 'Nom ou SIRET...' },
    mobile: 'title',
  },
  { key: 'type', header: 'Type', cell: (c) => clientTypeLabel(c.type), mobile: 'subtitle' },
  {
    key: 'siret',
    header: 'SIRET',
    cell: (c) => <span className="tabular-nums whitespace-nowrap">{formatSiret(c.siret) || '—'}</span>,
  },
  { key: 'email', header: 'Email', cell: (c) => c.email || '—' },
  { key: 'phone', header: 'Téléphone', cell: (c) => c.phone || '—', className: 'whitespace-nowrap' },
]

/** Valeur du filtre de la colonne Nom -> parametre `search`. */
export function clientSearch(values: FilterValues): string {
  return typeof values.name === 'string' ? values.name : ''
}
