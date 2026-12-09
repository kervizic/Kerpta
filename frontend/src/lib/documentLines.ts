// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Lignes de document cote formulaire (devis, factures...) : type de ligne,
// colonnes de l'editeur et leur resolution. Logique pure, sans interface,
// partagee par le bloc LineEditor et les hooks de donnees.

import type { MoneyLine } from './money'

export interface EditorLine extends MoneyLine {
  key: string
  product_id: string | null
  reference: string
  /** Nom (1re ligne) + detail eventuel (lignes suivantes). */
  description: string
  unit: string
}

export type LineColumn =
  | 'reference'
  | 'quantity'
  | 'unit'
  | 'unit_price'
  | 'discount_percent'
  | 'vat_rate'
  | 'total_ht'
  | 'total_ttc'

/** Colonnes par defaut : toutes, sauf la saisie TTC (comme /billing/document-columns). */
export const DEFAULT_LINE_COLUMNS: Record<LineColumn, boolean> = {
  reference: true,
  quantity: true,
  unit: true,
  unit_price: true,
  discount_percent: true,
  vat_rate: true,
  total_ht: true,
  total_ttc: false,
}

export function emptyEditorLine(): EditorLine {
  return {
    key: crypto.randomUUID(),
    product_id: null,
    reference: '',
    description: '',
    quantity: '1',
    unit: '',
    unit_price: '0',
    vat_rate: '20',
    discount_percent: '0',
  }
}

/**
 * Colonnes visibles : reglage global (/billing/document-columns, fusionne aux
 * valeurs par defaut) ET reglage du type de document (`columns[key] !== false`).
 */
export function resolveLineColumns(
  globalColumns: Record<string, boolean> | undefined,
  typeColumns: Record<string, boolean> | undefined,
): Record<LineColumn, boolean> {
  const merged: Record<LineColumn, boolean> = { ...DEFAULT_LINE_COLUMNS }
  for (const key of Object.keys(merged) as LineColumn[]) {
    if (globalColumns && typeof globalColumns[key] === 'boolean') merged[key] = globalColumns[key]
    if (typeColumns) merged[key] = merged[key] && typeColumns[key] !== false
  }
  return merged
}

/** Lignes decrites sans article lie : un article hors catalogue sera cree a l'enregistrement. */
export function countNewArticles(lines: readonly EditorLine[]): number {
  return lines.filter((l) => !l.product_id && l.description.trim()).length
}
