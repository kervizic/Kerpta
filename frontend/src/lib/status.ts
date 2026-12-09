// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

/**
 * Registre unique des statuts de document (spec 19, section 2).
 *
 * Regle des tons, la meme pour tous les documents :
 * - brouillon                          -> neutral
 * - envoye / en cours                  -> info
 * - valide / accepte / paye / actif    -> success
 * - partiel / expire / en attente      -> warning
 * - refuse / en retard / resilie       -> danger
 * - annule                             -> neutral attenue (muted)
 */

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand'

export interface StatusInfo {
  label: string
  tone: Tone
  /** Annule : ton neutre attenue. */
  muted?: boolean
}

export type DocumentKind = 'quote' | 'invoice' | 'execution' | 'contract' | 'import'

export const STATUS_REGISTRY = {
  quote: {
    draft: { label: 'Brouillon', tone: 'neutral' },
    sent: { label: 'Envoyé', tone: 'info' },
    accepted: { label: 'Accepté', tone: 'success' },
    refused: { label: 'Refusé', tone: 'danger' },
    expired: { label: 'Expiré', tone: 'warning' },
  },
  invoice: {
    draft: { label: 'Brouillon', tone: 'neutral' },
    validated: { label: 'Validée', tone: 'success' },
    sent: { label: 'Envoyée', tone: 'info' },
    partial: { label: 'Partiel', tone: 'warning' },
    paid: { label: 'Payée', tone: 'success' },
    overdue: { label: 'En retard', tone: 'danger' },
    cancelled: { label: 'Annulée', tone: 'neutral', muted: true },
  },
  execution: {
    draft: { label: 'Brouillon', tone: 'neutral' },
    validated: { label: 'Validé', tone: 'success' },
    invoiced: { label: 'Facturé', tone: 'success' },
  },
  contract: {
    draft: { label: 'Brouillon', tone: 'neutral' },
    active: { label: 'Actif', tone: 'success' },
    completed: { label: 'Terminé', tone: 'success' },
    terminated: { label: 'Résilié', tone: 'danger' },
    cancelled: { label: 'Annulé', tone: 'neutral', muted: true },
  },
  import: {
    pending: { label: 'En attente', tone: 'warning' },
    validated: { label: 'Validé', tone: 'success' },
    rejected: { label: 'Rejeté', tone: 'danger' },
  },
} as const satisfies Record<DocumentKind, Record<string, StatusInfo>>

export type StatusOf<K extends DocumentKind> = keyof (typeof STATUS_REGISTRY)[K] & string

/**
 * Libelle et ton d'un statut. Un statut inconnu (nouveau cote backend) reste
 * lisible : son code brut, en ton neutre.
 */
export function getStatus(kind: DocumentKind, status: string): StatusInfo {
  const table: Record<string, StatusInfo> = STATUS_REGISTRY[kind]
  return Object.prototype.hasOwnProperty.call(table, status)
    ? table[status]
    : { label: status, tone: 'neutral' }
}

/** Options { value, label } pour un filtre de statut. */
export function statusOptions(kind: DocumentKind): { value: string; label: string }[] {
  return Object.entries(STATUS_REGISTRY[kind] as Record<string, StatusInfo>).map(
    ([value, info]) => ({ value, label: info.label }),
  )
}
