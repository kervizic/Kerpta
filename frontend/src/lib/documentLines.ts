// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Lignes de document cote formulaire (devis, factures...) : type de ligne,
// colonnes de l'editeur et leur resolution. Logique pure, sans interface,
// partagee par le bloc LineEditor et les hooks de donnees.

import type { GlobalDiscountType, MoneyLine } from './money'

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

// ── Lignes de l'API <-> formulaire (communes devis, factures, execution) ─────

/** Ligne de document telle que renvoyee par l'API (montants Decimal en chaine ou nombre). */
export interface ApiDocumentLine {
  id?: string
  product_id?: string | null
  reference?: string | null
  description?: string | null
  quantity?: number | string | null
  unit?: string | null
  unit_price?: number | string | null
  vat_rate?: number | string | null
  discount_percent?: number | string | null
}

/** Ligne de l'API -> ligne du formulaire. */
export function apiLineToEditorLine(l: ApiDocumentLine): EditorLine {
  return {
    key: l.id ?? crypto.randomUUID(),
    product_id: l.product_id ?? null,
    reference: l.reference || '',
    description: l.description || '',
    quantity: String(l.quantity ?? 1),
    unit: l.unit || '',
    unit_price: String(l.unit_price ?? 0),
    vat_rate: String(l.vat_rate ?? 0),
    discount_percent: String(l.discount_percent ?? 0),
  }
}

/** Lignes de l'API -> formulaire ; aucune ligne -> une ligne vide. */
export function apiLinesToEditorLines(lines: readonly ApiDocumentLine[] | undefined): EditorLine[] {
  return lines && lines.length > 0 ? lines.map(apiLineToEditorLine) : [emptyEditorLine()]
}

/** Ligne du formulaire -> ligne de la charge utile (regles d'origine : quantite vide -> 1). */
export function editorLineToPayload(l: EditorLine, position: number) {
  return {
    product_id: l.product_id,
    position,
    reference: l.reference || null,
    description: l.description || null,
    quantity: parseFloat(l.quantity) || 1,
    unit: l.unit || null,
    unit_price: parseFloat(l.unit_price) || 0,
    vat_rate: parseFloat(l.vat_rate) || 0,
    discount_percent: parseFloat(l.discount_percent) || 0,
  }
}

/** Article du catalogue (champs utiles a une ligne). */
export interface CatalogLineSource {
  reference: string | null
  name: string
  description: string | null
  unit: string | null
  unit_price: number | null
  vat_rate: number
}

/** « Actualiser depuis le catalogue » : recopie l'article (quantite et remise inchangees). */
export function applyCatalogProduct(line: EditorLine, product: CatalogLineSource): EditorLine {
  return {
    ...line,
    reference: product.reference || '',
    description: product.name + (product.description ? `\n${product.description}` : ''),
    unit: product.unit || '',
    unit_price: product.unit_price != null ? String(product.unit_price) : '0',
    vat_rate: String(product.vat_rate),
  }
}

/** Corps de POST /catalog/products pour une ligne saisie sans article (devis et factures). */
export function newProductPayload(line: EditorLine) {
  const [name, ...rest] = line.description.split('\n')
  return {
    name,
    description: rest.length > 0 ? rest.join('\n') : undefined,
    unit: line.unit || undefined,
    unit_price: parseFloat(line.unit_price) || undefined,
    vat_rate: parseFloat(line.vat_rate) || 20,
    reference: line.reference || undefined,
    is_in_catalog: false,
  }
}

/** Remise globale renvoyee par l'API -> type du formulaire (inconnue -> aucune). */
export function toDiscountType(value: string | null | undefined): GlobalDiscountType {
  return value === 'percent' || value === 'fixed' ? value : 'none'
}
