// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Colonnes de la liste des articles : reference, designation (recherche
// serveur, badge « Archivé »), unite, prix HT et TTC, TVA, mode de prix.

import { Money, ToneBadge, type DataColumn, type FilterValues } from '@/components/blocks'
import { priceModeLabel, productTTC, type Product } from '@/lib/catalog'
import { formatRate, toAmount } from '@/lib/money'

const COLUMNS: DataColumn<Product>[] = [
  { key: 'reference', header: 'Réf.', cell: (p) => p.reference || '—', className: 'w-28', mobile: 'subtitle' },
  {
    key: 'name',
    header: 'Désignation',
    cell: (p) => p.name,
    filter: { type: 'text', placeholder: 'Rechercher un article...' },
    mobile: 'title',
  },
  {
    key: 'archived',
    header: 'État',
    cell: (p) => (p.archived_at ? <ToneBadge tone="neutral">Archivé</ToneBadge> : null),
    className: 'w-24',
    mobile: 'badge',
  },
  { key: 'unit', header: 'Unité', cell: (p) => p.unit || '—', className: 'w-24' },
  {
    key: 'price',
    header: 'Prix HT',
    cell: (p) => (p.unit_price == null ? '—' : <Money value={toAmount(p.unit_price)} />),
    align: 'right',
    mobile: 'amount',
  },
  {
    key: 'ttc',
    header: 'Prix TTC',
    cell: (p) => {
      const ttc = productTTC(p)
      return ttc == null ? '—' : <Money value={ttc} />
    },
    align: 'right',
    // Sans en-tete, un second montant serait ambigu sur la carte mobile (TTC dans la fiche).
    mobile: 'hidden',
  },
  { key: 'vat', header: 'TVA', cell: (p) => formatRate(toAmount(p.vat_rate)), align: 'right', className: 'w-20' },
  {
    key: 'mode',
    header: 'Mode',
    cell: (p) => (
      <ToneBadge tone={p.sale_price_mode === 'coefficient' ? 'info' : 'neutral'}>
        {priceModeLabel(p.sale_price_mode, p.coefficient_name, p.coefficient_value)}
      </ToneBadge>
    ),
    mobile: 'hidden',
  },
]

/** Colonne « État » (badge Archivé) seulement quand les archives sont listees. */
export function productColumns(withArchived: boolean): DataColumn<Product>[] {
  return withArchived ? COLUMNS : COLUMNS.filter((c) => c.key !== 'archived')
}

/** Valeur du filtre de la colonne Designation -> parametre `search`. */
export function productSearch(values: FilterValues): string {
  return typeof values.name === 'string' ? values.name : ''
}
