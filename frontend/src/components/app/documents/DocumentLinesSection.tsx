// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Section « Lignes » commune aux documents : editeur de lignes (taux de TVA,
// unites et recherche d'articles de l'organisation) et badge des articles qui
// seront crees a l'enregistrement ; contenu propre au document sous les lignes.

import type { ReactNode } from 'react'
import { LineEditor, Section, ToneBadge, type EditorLine, type LineColumn } from '@/components/blocks'
import { useUnits, useVatRates } from '@/hooks/useBilling'
import { useProductSearch } from '@/hooks/useProducts'
import { countNewArticles } from '@/lib/documentLines'

export interface DocumentLinesSectionProps {
  lines: readonly EditorLine[]
  onChange: (lines: EditorLine[]) => void
  readOnly: boolean
  /** Client du document : la recherche d'articles propose ses variantes. */
  clientId: string
  columns?: Partial<Record<LineColumn, boolean>>
  onEditProduct?: (productId: string) => void
  onRefreshProduct?: (lineKey: string) => void
  /** Alerte TVA a 0 % de l'editeur de lignes (voir LineEditor). */
  zeroVatNotice?: boolean
  /** Sans creation d'articles (documents d'execution) : pas de badge. */
  createsArticles?: boolean
  /** Erreurs de remise par ligne (cle = EditorLine.key). */
  errors?: Readonly<Record<string, string>>
  /** Sous les lignes (motif de la TVA a 0 % de la facture). */
  children?: ReactNode
}

export function DocumentLinesSection({
  lines,
  onChange,
  readOnly,
  clientId,
  columns,
  onEditProduct,
  onRefreshProduct,
  zeroVatNotice,
  createsArticles = true,
  errors,
  children,
}: DocumentLinesSectionProps) {
  const vatRates = useVatRates()
  const units = useUnits()
  const products = useProductSearch(clientId || null)
  const newArticles = createsArticles && !readOnly ? countNewArticles(lines) : 0
  return (
    <Section
      title="Lignes"
      actions={
        newArticles > 0 && (
          <ToneBadge tone="brand">
            {newArticles > 1 ? `${newArticles} nouveaux articles seront créés` : '1 nouvel article sera créé'}
          </ToneBadge>
        )
      }
    >
      <LineEditor
        lines={lines}
        onChange={onChange}
        columns={columns}
        vatRates={vatRates}
        units={units}
        products={products.products}
        onProductQuery={products.onQuery}
        readOnly={readOnly}
        onEditProduct={onEditProduct}
        onRefreshProduct={onRefreshProduct}
        zeroVatNotice={zeroVatNotice}
        errors={errors}
      />
      {children}
    </Section>
  )
}
