// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees fictives de la page /kit (aucun appel API).

import type { EditorLine, ProductOption } from '@/components/blocks'

export interface KitQuote {
  id: string
  number: string
  client: string
  type: 'devis' | 'bpu'
  status: 'draft' | 'sent' | 'accepted' | 'refused' | 'expired'
  issue_date: string
  subtotal_ht: number
}

export interface KitInvoice {
  id: string
  number: string
  client: string
  status: 'draft' | 'validated' | 'sent' | 'partial' | 'paid' | 'overdue' | 'cancelled'
  issue_date: string
  due_date: string
  total_ttc: number
  amount_paid: number
}

const CLIENTS = [
  'Boulangerie Martin',
  'SARL Atelier Dupuis',
  'Cabinet Leroy & Associés',
  'Mairie de Saint-Malo',
  'Plomberie Bernard',
  'Les Jardins de Sophie',
  'Garage du Centre',
  'Studio Graphique Nantais',
]

const QUOTE_STATUSES: KitQuote['status'][] = ['draft', 'sent', 'accepted', 'refused', 'expired', 'sent', 'accepted', 'draft']

export const KIT_QUOTES: KitQuote[] = Array.from({ length: 23 }, (_, i) => ({
  id: `q${i + 1}`,
  number: `DV-2026-${String(i + 1).padStart(4, '0')}`,
  client: CLIENTS[i % CLIENTS.length],
  type: i % 7 === 3 ? 'bpu' : 'devis',
  status: QUOTE_STATUSES[i % QUOTE_STATUSES.length],
  issue_date: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(3 + ((i * 5) % 25)).padStart(2, '0')}`,
  subtotal_ht: Math.round((480 + ((i * 1379.37) % 14200)) * 100) / 100,
}))

const INVOICE_STATUSES: KitInvoice['status'][] = ['draft', 'validated', 'sent', 'partial', 'paid', 'overdue', 'cancelled']

export const KIT_INVOICES: KitInvoice[] = INVOICE_STATUSES.map((status, i) => {
  const total = Math.round((1250 + i * 873.4) * 100) / 100
  return {
    id: `f${i + 1}`,
    number: `FA-2026-${String(i + 1).padStart(4, '0')}`,
    client: CLIENTS[(i + 2) % CLIENTS.length],
    status,
    issue_date: `2026-11-${String(2 + i * 3).padStart(2, '0')}`,
    due_date: `2026-12-${String(2 + i * 3).padStart(2, '0')}`,
    total_ttc: total,
    amount_paid: status === 'paid' ? total : status === 'partial' ? Math.round(total * 40) / 100 : 0,
  }
})

/** Identifiant du client fictif n° i au format UUID (le filtre `client` des adresses n'accepte que des UUID). */
export const kitClientId = (i: number) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`

export const KIT_CLIENT_OPTIONS = CLIENTS.map((c, i) => ({ value: kitClientId(i), label: c }))

export const KIT_UNITS = ['u', 'h', 'jour', 'm²', 'ml', 'forfait', 'kg']

export const KIT_PRODUCTS: ProductOption[] = [
  { id: 'p1', reference: 'MO-01', name: "Main-d'œuvre qualifiée", description: null, unit: 'h', unit_price: 55, vat_rate: 20 },
  { id: 'p2', reference: 'DEP-01', name: 'Déplacement zone 1', description: 'Moins de 20 km', unit: 'forfait', unit_price: 35, vat_rate: 20 },
  { id: 'p3', reference: 'PEI-12', name: 'Peinture acrylique satinée', description: 'Deux couches, finition satinée', unit: 'm²', unit_price: 18.5, vat_rate: 10 },
  { id: 'p4', reference: 'ISO-03', name: 'Isolation laine de verre 200 mm', description: null, unit: 'm²', unit_price: 32.4, vat_rate: 5.5 },
  { id: 'p5', reference: 'LIV-01', name: 'Livre technique', description: null, unit: 'u', unit_price: 42, vat_rate: 5.5 },
  { id: 'p6', reference: 'FOR-02', name: 'Formation sur site (journée)', description: null, unit: 'jour', unit_price: 650, vat_rate: 20 },
]

let lineSeq = 0
function line(partial: Partial<EditorLine>): EditorLine {
  lineSeq += 1
  return {
    key: `kit-line-${lineSeq}`,
    product_id: null,
    reference: '',
    description: '',
    quantity: '1',
    unit: '',
    unit_price: '0',
    vat_rate: '20',
    discount_percent: '0',
    ...partial,
  }
}

export function kitQuoteLines(): EditorLine[] {
  return [
    line({ product_id: 'p1', reference: 'MO-01', description: "Main-d'œuvre qualifiée", quantity: '12', unit: 'h', unit_price: '55' }),
    line({ product_id: 'p3', reference: 'PEI-12', description: 'Peinture acrylique satinée\nDeux couches, finition satinée', quantity: '48.5', unit: 'm²', unit_price: '18.5', vat_rate: '10', discount_percent: '5' }),
    line({ product_id: 'p4', reference: 'ISO-03', description: 'Isolation laine de verre 200 mm', quantity: '30', unit: 'm²', unit_price: '32.4', vat_rate: '5.5' }),
    line({ description: 'Évacuation des gravats', quantity: '1', unit: 'forfait', unit_price: '180' }),
  ]
}

export interface KitBankAccount {
  id: string
  label: string
  bank: string
  iban: string
  is_default: boolean
}

export const KIT_BANK_ACCOUNTS: KitBankAccount[] = [
  { id: 'b1', label: 'Compte principal', bank: 'Crédit Agricole', iban: 'FR76 1680 6000 0112 3456 7890 123', is_default: true },
  { id: 'b2', label: 'Compte épargne', bank: 'Qonto', iban: 'FR76 1695 8000 0198 7654 3210 987', is_default: false },
]
