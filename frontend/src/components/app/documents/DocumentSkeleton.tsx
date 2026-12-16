// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Document a lignes en attente de son detail (docs/usine/fluidite/spec.md, B1.2,
// B1.4, B1.5) : sections titrees en squelette a leur forme, avec seulement ce que
// la liste savait du meme objet (client, montant TTC).

import { DescriptionList, Money, SectionSkeleton } from '@/components/blocks'
import type { ObjectStart } from '@/lib/objectStart'

export function DocumentSkeleton({ start }: { start: ObjectStart }) {
  const known = start.clientName !== null || start.totalTtc !== null
  return (
    <>
      <SectionSkeleton title="En-tête" shape="fields">
        {known && (
          <DescriptionList
            columns={2}
            items={[
              start.clientName !== null && { label: 'Client', value: start.clientName },
              start.totalTtc !== null && { label: 'Montant TTC', value: <Money value={Number(start.totalTtc)} /> },
            ]}
          />
        )}
      </SectionSkeleton>
      <SectionSkeleton title="Lignes" shape="table" />
      <SectionSkeleton title="Options et récapitulatif" shape="totals" />
    </>
  )
}
