// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes de la liste des imports IA : fichier (recherche serveur sur le
// fichier, le client, l'emetteur, le destinataire, le numero), type, client,
// TTC, confiance, statut (filtre multiple ; extraction en cours ou en erreur
// prioritaire, message d'erreur), date et heure d'import.

import type { ReactNode } from 'react'
import { DateText, Money, StatusBadge, ToneBadge, type DataColumn, type FilterValues } from '@/components/blocks'
import { confidenceInfo, docTypeLabel, importState, isExtracting, num, type ImportItem } from '@/lib/imports'
import { statusOptions } from '@/lib/status'

/** Pendant l'extraction, les donnees ne sont pas encore connues. */
const whenDone = (i: ImportItem, value: () => ReactNode) => (isExtracting(i) ? '—' : value())

export const IMPORT_COLUMNS: DataColumn<ImportItem>[] = [
  {
    key: 'search',
    header: 'Fichier',
    cell: (i) => i.source_filename || '—',
    filter: { type: 'text', placeholder: 'Fichier, client...' },
    mobile: 'title',
  },
  { key: 'type', header: 'Type', cell: (i) => whenDone(i, () => docTypeLabel(i.extracted_doc_type) || '—'), mobile: 'subtitle' },
  { key: 'client', header: 'Client', cell: (i) => whenDone(i, () => i.extracted_destinataire_name || '—') },
  {
    key: 'ttc',
    header: 'TTC',
    cell: (i) => whenDone(i, () => (num(i.extracted_total_ttc) == null ? '—' : <Money value={num(i.extracted_total_ttc) as number} />)),
    align: 'right',
    mobile: 'amount',
  },
  {
    key: 'confidence',
    header: 'Confiance',
    cell: (i) =>
      whenDone(i, () => {
        const c = confidenceInfo(i.confidence)
        return i.confidence == null ? '—' : <ToneBadge tone={c.tone}>{c.label}</ToneBadge>
      }),
  },
  {
    key: 'status',
    header: 'Statut',
    cell: (i) => {
      const state = importState(i)
      return (
        <span className="flex flex-col items-start gap-0.5">
          {state ? <ToneBadge tone={state.tone}>{state.label}</ToneBadge> : <StatusBadge kind="import" status={i.status} />}
          {i.extraction_status === 'error' && i.error_message && (
            <span className="max-w-48 truncate text-caption text-danger-fg" title={i.error_message}>
              {i.error_message}
            </span>
          )}
        </span>
      )
    },
    filter: { type: 'multi-select', options: statusOptions('import') },
    mobile: 'badge',
  },
  { key: 'date', header: 'Date', cell: (i) => (i.created_at ? <DateText value={i.created_at} format="datetime" /> : '—'), className: 'whitespace-nowrap' },
]

export function importSearch(values: FilterValues): string {
  return typeof values.search === 'string' ? values.search : ''
}

export function importStatuses(values: FilterValues): string[] {
  return Array.isArray(values.status) ? values.status.filter(Boolean) : []
}
