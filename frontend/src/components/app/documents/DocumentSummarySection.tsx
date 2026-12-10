// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Section « Options et récapitulatif » commune aux documents : les options a
// gauche (remise, notes, pied de page...), les totaux a droite.

import type { ReactNode } from 'react'
import { Section, Totals } from '@/components/blocks'
import type { DocumentTotals, GlobalDiscountType } from '@/lib/money'

export interface DocumentSummarySectionProps {
  totals: DocumentTotals
  discount?: { type: GlobalDiscountType; value: string }
  showVatBreakdown?: boolean
  /** Titre si les options sont absentes ou differentes. */
  title?: string
  children?: ReactNode
}

export function DocumentSummarySection({
  totals,
  discount,
  showVatBreakdown = false,
  title = 'Options et récapitulatif',
  children,
}: DocumentSummarySectionProps) {
  return (
    <Section title={title}>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">{children}</div>
        <Totals totals={totals} discount={discount} showVatBreakdown={showVatBreakdown} />
      </div>
    </Section>
  )
}
