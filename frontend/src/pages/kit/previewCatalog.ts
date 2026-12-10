// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu /kit : routes du catalogue simulees en memoire (articles, variantes,
// liens d'achat, paliers, coefficients). Aucune donnee reelle, aucun appel reseau.

import type { Coefficient, Product, PurchaseLink, QuantityDiscount, Variant } from '@/lib/catalog'
import { KIT_CLIENT_OPTIONS, KIT_PRODUCTS } from '../KitPageData'

type Params = Record<string, unknown> | undefined

const COEFFICIENTS: Coefficient[] = [
  { id: 'cf1', name: 'Marge standard', value: '1.35', client_id: null, client_name: null },
  { id: 'cf2', name: 'Marge chantier', value: '1.6', client_id: null, client_name: null },
]

const EXTRA: { reference: string; name: string; unit: string; price: number | null; vat: number; archived?: boolean }[] = [
  { reference: 'PLA-10', name: 'Plaque de plâtre BA13', unit: 'm²', price: 24.9, vat: 10 },
  { reference: 'CAR-04', name: 'Carrelage grès cérame 60 x 60', unit: 'm²', price: 48, vat: 10 },
  { reference: 'ELE-20', name: 'Tableau électrique 2 rangées', unit: 'u', price: 389, vat: 20 },
  { reference: 'PLB-07', name: 'Mitigeur thermostatique', unit: 'u', price: 159.9, vat: 20 },
  { reference: 'MEN-15', name: 'Fenêtre PVC double vitrage', unit: 'u', price: 612, vat: 5.5 },
  { reference: 'NET-01', name: 'Nettoyage fin de chantier', unit: 'forfait', price: 180, vat: 20 },
  { reference: 'ETU-02', name: 'Étude thermique', unit: 'forfait', price: null, vat: 20 },
  { reference: 'OLD-99', name: 'Lambris pin (ancienne gamme)', unit: 'm²', price: 19, vat: 10, archived: true },
]

function makeProduct(id: string, p: { reference: string | null; name: string; description?: string | null; unit: string | null; price: number | null; vat: number; archived?: boolean }, i: number): Product {
  const coef = i % 4 === 2
  return {
    id,
    reference: p.reference,
    name: p.name,
    description: p.description ?? null,
    unit: p.unit,
    vat_rate: String(p.vat),
    account_code: i % 3 === 0 ? '706000' : null,
    client_id: null,
    is_in_catalog: true,
    purchase_price: p.price == null ? null : String(Math.round(p.price * 60) / 100),
    sale_price_mode: coef ? 'coefficient' : 'fixed',
    unit_price: p.price == null ? null : String(p.price),
    sale_price_coefficient_id: coef ? 'cf1' : null,
    coefficient_name: coef ? 'Marge standard' : null,
    coefficient_value: coef ? '1.35' : null,
    is_composite: false,
    created_at: '2026-03-02T10:00:00Z',
    archived_at: p.archived ? '2026-10-01T08:00:00Z' : null,
  }
}

export function createCatalogPreview(notice: (title: string) => void) {
  const seeds = [
    ...KIT_PRODUCTS.map((p) => ({ reference: p.reference, name: p.name, description: p.description, unit: p.unit, price: p.unit_price, vat: p.vat_rate })),
    ...EXTRA,
  ]
  const products = new Map<string, Product>(seeds.map((p, i) => {
    const id = i < KIT_PRODUCTS.length ? KIT_PRODUCTS[i].id : `p${i + 1}`
    return [id, makeProduct(id, p, i)]
  }))
  const client = (n: number) => ({ id: KIT_CLIENT_OPTIONS[n].value, name: KIT_CLIENT_OPTIONS[n].label })
  const variants = new Map<string, Variant[]>([
    ['p1', [
      { id: 'v1', product_id: 'p1', client_id: client(1).id, client_name: client(1).name, variant_index: 1, override_reference: 'MO-DUP', override_name: 'Heure compagnon', price_mode: 'fixed', unit_price: '52', price_coefficient_id: null, coefficient_name: null, coefficient_value: null, is_active: true },
      { id: 'v2', product_id: 'p1', client_id: client(3).id, client_name: client(3).name, variant_index: 1, override_reference: null, override_name: null, price_mode: 'inherit', unit_price: null, price_coefficient_id: null, coefficient_name: null, coefficient_value: null, is_active: true },
    ]],
  ])
  const links = new Map<string, PurchaseLink[]>([
    ['p1', [
      { id: 'l1', product_id: 'p1', supplier_id: 's1', supplier_name: 'Point P Rennes', supplier_reference: 'PP-4410', purchase_price: '31', sale_price_mode: 'coefficient', fixed_sale_price: null, price_coefficient_id: 'cf1', coefficient_name: 'Marge standard', coefficient_value: '1.35', is_default: true },
      { id: 'l2', product_id: 'p1', supplier_id: null, supplier_name: null, supplier_reference: 'CED-118', purchase_price: '29.5', sale_price_mode: 'fixed', fixed_sale_price: '55', price_coefficient_id: null, coefficient_name: null, coefficient_value: null, is_default: false },
    ]],
  ])
  const discounts = new Map<string, QuantityDiscount[]>([
    ['p1', [
      { id: 'd1', product_id: 'p1', client_id: null, client_name: null, min_quantity: '10', discount_percent: '5' },
      { id: 'd2', product_id: 'p1', client_id: client(3).id, client_name: client(3).name, min_quantity: '50', discount_percent: '12.5' },
    ]],
  ])
  const subLists = { variants, 'purchase-links': links, 'quantity-discounts': discounts } as Record<string, Map<string, { id: string }[]>>
  let seq = 100

  function list(params: Params) {
    const q = String(params?.search ?? '').toLowerCase()
    const archived = params?.include_archived === true || params?.include_archived === 'true'
    const rows = [...products.values()]
      .filter((p) => archived || !p.archived_at)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.reference ?? '').toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    const size = Number(params?.page_size ?? 25)
    const page = Number(params?.page ?? 1)
    return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, page_size: size }
  }

  /** undefined : route non geree ici. */
  function get(url: string, params: Params): unknown {
    if (url === '/catalog/products') return list(params)
    if (url === '/catalog/coefficients') return COEFFICIENTS
    const sub = /^\/catalog\/products\/([^/]+)\/(variants|purchase-links|quantity-discounts)$/.exec(url)
    if (sub) return subLists[sub[2]].get(sub[1]) ?? []
    const one = /^\/catalog\/products\/([^/]+)$/.exec(url)
    if (one) return products.get(one[1]) ?? Promise.reject(new Error('introuvable'))
    return undefined
  }

  function post(url: string, body: unknown): unknown {
    const b = (body ?? {}) as Record<string, unknown>
    if (url === '/catalog/products') {
      seq += 1
      const id = `p${seq}`
      const price = b.unit_price == null ? null : Number(b.unit_price)
      products.set(id, makeProduct(id, { reference: (b.reference as string) ?? null, name: String(b.name), description: (b.description as string) ?? null, unit: (b.unit as string) ?? null, price, vat: Number(b.vat_rate ?? 20) }, 1))
      return { id }
    }
    const sub = /^\/catalog\/products\/([^/]+)\/(variants|purchase-links|quantity-discounts)$/.exec(url)
    if (sub) {
      seq += 1
      const id = `x${seq}`
      const client = KIT_CLIENT_OPTIONS.find((c) => c.value === b.client_id)
      const coef = COEFFICIENTS.find((c) => c.id === b.price_coefficient_id)
      const item = {
        id,
        product_id: sub[1],
        client_name: client?.label ?? null,
        supplier_id: null,
        supplier_name: null,
        coefficient_name: coef?.name ?? null,
        coefficient_value: coef?.value ?? null,
        variant_index: 1,
        is_active: true,
        ...b,
        client_id: (b.client_id as string) ?? null,
      }
      const map = subLists[sub[2]]
      map.set(sub[1], [...(map.get(sub[1]) ?? []), item])
      return item
    }
    return undefined
  }

  function patch(url: string, body: unknown): boolean {
    const unarchive = /^\/catalog\/products\/([^/]+)\/unarchive$/.exec(url)
    if (unarchive) {
      const p = products.get(unarchive[1])
      if (p) products.set(p.id, { ...p, archived_at: null })
      return true
    }
    const one = /^\/catalog\/products\/([^/]+)$/.exec(url)
    const p = one && products.get(one[1])
    if (!p) return false
    const b = body as Record<string, unknown>
    const next = { ...p } as Record<string, unknown>
    for (const [k, v] of Object.entries(b)) next[k] = typeof v === 'number' ? String(v) : v
    products.set(p.id, next as unknown as Product)
    return true
  }

  function remove(url: string): boolean {
    const sub = /^\/catalog\/products\/([^/]+)\/(variants|purchase-links|quantity-discounts)\/([^/]+)$/.exec(url)
    if (sub) {
      const map = subLists[sub[2]]
      map.set(sub[1], (map.get(sub[1]) ?? []).filter((x) => x.id !== sub[3]))
      return true
    }
    const one = /^\/catalog\/products\/([^/]+)$/.exec(url)
    const p = one && products.get(one[1])
    if (!p) return false
    products.set(p.id, { ...p, archived_at: new Date().toISOString() })
    notice('Article archivé (simulation)')
    return true
  }

  return { get, post, patch, remove }
}
