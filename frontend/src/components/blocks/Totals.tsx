// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Bloc des totaux d'un document : HT, remise, TVA par taux, TVA, TTC.

import type { ReactNode } from 'react'
import { formatAmount, formatRate, type DocumentTotals, type GlobalDiscountType } from '@/lib/money'
import { cn } from '@/lib/utils'
import { Money } from './Money'
import { WEIGHT } from './tokens'

export interface TotalsProps {
  totals: DocumentTotals
  /** Remise globale saisie, affichee pour memoire. */
  discount?: { type: GlobalDiscountType; value: string }
  /** Ventilation de la TVA par taux (factures). */
  showVatBreakdown?: boolean
  className?: string
}

function Row({ label, children, strong = false }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className={strong ? 'text-subtitle text-foreground' : 'text-body text-muted-foreground'} style={strong ? WEIGHT.semibold : undefined}>
        {label}
      </dt>
      <dd className={cn('tabular-nums', strong ? 'text-subtitle text-foreground' : 'text-body text-foreground')} style={strong ? WEIGHT.semibold : undefined}>
        {children}
      </dd>
    </div>
  )
}

export function Totals({ totals, discount, showVatBreakdown = false, className }: TotalsProps) {
  const rates = Object.keys(totals.vatByRate)
    .map(Number)
    .sort((a, b) => b - a)
  const discountValue = parseFloat(discount?.value ?? '') || 0
  const hasDiscount = discount !== undefined && discount.type !== 'none' && discountValue > 0
  return (
    <dl className={cn('ml-auto flex w-full max-w-xs flex-col gap-2', className)} aria-label="Totaux du document">
      {hasDiscount && (
        <>
          <Row label="Total HT avant remise">
            <Money value={totals.subtotalHT + totals.discountAmount} />
          </Row>
          <Row label={discount?.type === 'percent' ? `Remise globale (${formatRate(discountValue)})` : 'Remise globale'}>
            <Money value={-totals.discountAmount} />
          </Row>
        </>
      )}
      <Row label="Total HT">
        <Money value={totals.subtotalHT} />
      </Row>
      {showVatBreakdown &&
        rates.map((rate) => {
          const b = totals.vatByRate[String(rate)]
          return (
            <Row key={rate} label={`TVA ${formatRate(rate)} sur ${formatAmount(b.base)}`}>
              <Money value={b.vat} />
            </Row>
          )
        })}
      <Row label={showVatBreakdown ? 'Total TVA' : 'TVA'}>
        <Money value={totals.totalVAT} />
      </Row>
      <div className="border-t border-border pt-2">
        <Row label="Total TTC" strong>
          <Money value={totals.totalTTC} />
        </Row>
      </div>
    </dl>
  )
}
