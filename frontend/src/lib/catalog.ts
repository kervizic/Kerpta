// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Catalogue : types de l'API, parametres de liste, prix affiches et charges
// utiles (article, variante client, lien d'achat, palier de remise).
// Routes : backend/app/api/routes/catalog.py. Memes charges que l'ancienne page.

import { calcLineTTC, formatRate, toAmount, unitPriceFromTTC } from './money'

type ApiAmount = number | string

export interface Product {
  id: string
  reference: string | null
  name: string
  description: string | null
  unit: string | null
  vat_rate: ApiAmount
  account_code: string | null
  client_id: string | null
  is_in_catalog: boolean
  purchase_price: ApiAmount | null
  sale_price_mode: string
  unit_price: ApiAmount | null
  sale_price_coefficient_id: string | null
  coefficient_name: string | null
  coefficient_value: ApiAmount | null
  is_composite: boolean
  created_at: string | null
  archived_at: string | null
}

export interface ProductListResponse {
  items: Product[]
  total: number
}

export interface Variant {
  id: string
  product_id: string
  client_id: string
  client_name: string | null
  variant_index: number
  override_reference: string | null
  override_name: string | null
  price_mode: string
  unit_price: ApiAmount | null
  price_coefficient_id: string | null
  coefficient_name: string | null
  coefficient_value: ApiAmount | null
  is_active: boolean
}

export interface Coefficient {
  id: string
  name: string
  value: ApiAmount
  client_id: string | null
  client_name: string | null
}

export interface PurchaseLink {
  id: string
  product_id: string
  supplier_id: string | null
  supplier_name: string | null
  supplier_reference: string | null
  purchase_price: ApiAmount | null
  sale_price_mode: string
  fixed_sale_price: ApiAmount | null
  price_coefficient_id: string | null
  coefficient_name: string | null
  coefficient_value: ApiAmount | null
  is_default: boolean
}

export interface QuantityDiscount {
  id: string
  product_id: string
  client_id: string | null
  client_name: string | null
  min_quantity: ApiAmount
  discount_percent: ApiAmount
}

// ── Liste ────────────────────────────────────────────────────────────────────

export const CATALOG_PAGE_SIZE = 25

export interface ProductListQuery {
  page: number
  search: string
  /** Bouton « Archives » : inclut les articles archives (actifs toujours listes). */
  archived: boolean
}

/** Parametres de GET /catalog/products. */
export function buildProductListParams({ page, search, archived }: ProductListQuery): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = { page }
  if (search.trim()) params.search = search.trim()
  if (archived) params.include_archived = true
  return params
}

/** /app/catalogue/{id} : article ouvert d'emblee (lien direct). */
export function productIdFromPath(pathname: string): string | null {
  return /^\/app\/catalogue\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null
}

// ── Prix ─────────────────────────────────────────────────────────────────────

/** Prix TTC d'un article (quantite 1, arrondi du backend) ; null sans prix. */
export function productTTC(p: Pick<Product, 'unit_price' | 'vat_rate'>): number | null {
  if (p.unit_price == null || p.unit_price === '') return null
  return calcLineTTC({ quantity: '1', unit_price: String(p.unit_price), vat_rate: String(p.vat_rate), discount_percent: '0' })
}

/** Prix HT deduit d'un TTC saisi (meme formule que la saisie TTC des documents). */
export function htFromTTC(ttc: number, vatRate: ApiAmount): number {
  return Number(unitPriceFromTTC(ttc, { quantity: '1', unit_price: '0', vat_rate: String(vatRate), discount_percent: '0' }))
}

/**
 * Saisie d'un montant ou d'un taux : virgule acceptee. '' -> null (champ vide),
 * saisie illisible -> undefined (rien n'est enregistre).
 */
export function parseAmountInput(value: string): number | null | undefined {
  const v = value.trim().replace(/\s/g, '').replace(',', '.')
  if (v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

/** « Coefficient ×1,35 » (nom du coefficient) ou « Fixe ». */
export function priceModeLabel(mode: string, coefficientName?: string | null, coefficientValue?: ApiAmount | null): string {
  if (mode === 'inherit') return 'Hérité'
  if (mode === 'coefficient') return `${coefficientName || 'Coef'} ×${String(toAmount(coefficientValue)).replace('.', ',')}`
  return 'Fixe'
}

/** Prix de vente HT d'un lien d'achat : fixe, ou achat x coefficient ; null si incalculable. */
export function purchaseSalePrice(l: PurchaseLink): number | null {
  if (l.sale_price_mode === 'fixed') return l.fixed_sale_price == null ? null : toAmount(l.fixed_sale_price)
  const buy = toAmount(l.purchase_price)
  const coef = toAmount(l.coefficient_value)
  if (!buy || !coef) return null
  return Math.round(buy * coef * 100) / 100
}

/** « Qté ≥ 10 : -5 % » */
export function discountLabel(d: QuantityDiscount): string {
  return `À partir de ${String(toAmount(d.min_quantity)).replace('.', ',')} : -${formatRate(toAmount(d.discount_percent))}`
}

/** Compte comptable visible et modifiable : proprietaire et comptable uniquement. */
export function canSeeAccountCode(role: string | undefined): boolean {
  return role === 'owner' || role === 'accountant'
}

// ── Charges utiles ───────────────────────────────────────────────────────────

export interface NewProductForm {
  name: string
  reference: string
  unit: string
  unitPrice: string
  vatRate: string
}

export function emptyNewProduct(): NewProductForm {
  return { name: '', reference: '', unit: '', unitPrice: '', vatRate: '20' }
}

/** POST /catalog/products (creation depuis le catalogue : prix fixe, au catalogue). */
export function buildNewProductPayload(f: NewProductForm) {
  const price = parseAmountInput(f.unitPrice)
  return {
    name: f.name.trim(),
    reference: f.reference.trim() || undefined,
    unit: f.unit.trim() || undefined,
    unit_price: price ?? undefined,
    vat_rate: Number(f.vatRate),
    sale_price_mode: 'fixed' as const,
    is_in_catalog: true,
  }
}

export type VariantPriceMode = 'inherit' | 'fixed' | 'coefficient'

export interface VariantForm {
  clientId: string
  overrideRef: string
  overrideName: string
  priceMode: VariantPriceMode
  unitPrice: string
}

export function emptyVariant(): VariantForm {
  return { clientId: '', overrideRef: '', overrideName: '', priceMode: 'inherit', unitPrice: '' }
}

/** POST /catalog/products/{id}/variants (le mode coefficient n'envoie pas de coefficient, comme avant). */
export function buildVariantPayload(f: VariantForm) {
  const price = f.priceMode === 'fixed' ? parseAmountInput(f.unitPrice) : null
  return {
    client_id: f.clientId,
    override_reference: f.overrideRef.trim() || undefined,
    override_name: f.overrideName.trim() || undefined,
    price_mode: f.priceMode,
    unit_price: price ?? undefined,
  }
}

export interface PurchaseLinkForm {
  supplierRef: string
  purchasePrice: string
  salePriceMode: 'coefficient' | 'fixed'
  fixedSalePrice: string
  coefficientId: string
  isDefault: boolean
}

export function emptyPurchaseLink(): PurchaseLinkForm {
  return { supplierRef: '', purchasePrice: '', salePriceMode: 'coefficient', fixedSalePrice: '', coefficientId: '', isDefault: false }
}

/** POST /catalog/products/{id}/purchase-links */
export function buildPurchaseLinkPayload(f: PurchaseLinkForm) {
  const fixed = f.salePriceMode === 'fixed'
  return {
    supplier_reference: f.supplierRef.trim() || undefined,
    purchase_price: parseAmountInput(f.purchasePrice) ?? undefined,
    sale_price_mode: f.salePriceMode,
    fixed_sale_price: fixed ? (parseAmountInput(f.fixedSalePrice) ?? undefined) : undefined,
    price_coefficient_id: !fixed && f.coefficientId ? f.coefficientId : undefined,
    is_default: f.isDefault,
  }
}

export interface DiscountForm {
  minQuantity: string
  discountPercent: string
  clientId: string
}

export function emptyDiscount(): DiscountForm {
  return { minQuantity: '', discountPercent: '', clientId: '' }
}

/** Quantite > 0 et remise dans ]0, 100] (contraintes du schema backend). */
export function isDiscountValid(f: DiscountForm): boolean {
  const q = parseAmountInput(f.minQuantity)
  const d = parseAmountInput(f.discountPercent)
  return typeof q === 'number' && q > 0 && typeof d === 'number' && d > 0 && d <= 100
}

/** POST /catalog/products/{id}/quantity-discounts ; client vide = tous les clients. */
export function buildDiscountPayload(f: DiscountForm) {
  return {
    min_quantity: parseAmountInput(f.minQuantity) ?? 0,
    discount_percent: parseAmountInput(f.discountPercent) ?? 0,
    client_id: f.clientId || undefined,
  }
}
