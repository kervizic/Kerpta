// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Listes de libelles : modes de reglement et unites. Ajout et renommage en
// ligne, suppression confirmee ; chaque changement est enregistre aussitot.

import { SettingsList, toast } from '@/components/blocks'
import { useLabelListMutations, usePaymentMethods, useUnitList } from '@/hooks/useBilling'

const failed = () => toast.error("La modification n'a pas pu être enregistrée")

function LabelList({ kind, title, description, emptyTitle }: { kind: 'units' | 'payment-methods'; title: string; description: string; emptyTitle: string }) {
  const units = useUnitList()
  const methods = usePaymentMethods()
  const query = kind === 'units' ? units : methods
  const { create, rename, remove } = useLabelListMutations(kind)
  const items = query.data ?? []
  return (
    <SettingsList
      title={title}
      description={description}
      items={items}
      loading={query.isLoading}
      error={query.isError ? 'La liste n’a pas pu être chargée.' : null}
      onRetry={() => void query.refetch()}
      itemKey={(i) => i.id}
      itemLabel={(i) => i.label}
      emptyTitle={emptyTitle}
      onInlineSave={(item, label) =>
        item ? rename.mutate({ id: item.id, label }, { onError: failed }) : create.mutate({ label, position: items.length }, { onError: failed })
      }
      onDelete={(item) => remove.mutate(item.id, { onError: failed })}
    />
  )
}

export function PaymentMethodsSection() {
  return (
    <LabelList
      kind="payment-methods"
      title="Modes de règlement"
      description="Méthodes de paiement proposées dans les profils de facturation."
      emptyTitle="Aucun mode de règlement"
    />
  )
}

export function UnitsSection() {
  return <LabelList kind="units" title="Unités" description="Unités de mesure proposées dans les formulaires." emptyTitle="Aucune unité" />
}
