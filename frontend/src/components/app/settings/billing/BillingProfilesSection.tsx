// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Profils de facturation : liste (compte, delai, mode de reglement, profil
// par defaut), creation et modification dans BillingProfileOverlay.

import { useState } from 'react'
import { SettingsList, toast } from '@/components/blocks'
import { useBillingProfileList, useBillingProfileMutations } from '@/hooks/useBilling'
import { paymentTermsLabel, type BillingProfileData } from '@/lib/billing'
import { BillingProfileOverlay } from './BillingProfileOverlay'

export function BillingProfilesSection() {
  const query = useBillingProfileList()
  const { remove } = useBillingProfileMutations()
  const [open, setOpen] = useState(false)
  const [profile, setProfile] = useState<BillingProfileData | null>(null)
  const edit = (p: BillingProfileData | null) => {
    setProfile(p)
    setOpen(true)
  }
  return (
    <>
      <SettingsList
        title="Profils de facturation"
        description="Conditions de paiement et mentions légales appliquées aux devis et factures."
        items={query.data ?? []}
        loading={query.isLoading}
        error={query.isError ? 'Les profils n’ont pas pu être chargés.' : null}
        onRetry={() => void query.refetch()}
        itemKey={(p) => p.id}
        itemLabel={(p) => p.name}
        itemMeta={(p) => [paymentTermsLabel(p), p.payment_method, p.bank_account_label].filter(Boolean).join(' - ')}
        isDefault={(p) => p.is_default}
        emptyTitle="Aucun profil de facturation"
        onAdd={() => edit(null)}
        onEdit={edit}
        onDelete={(p) => remove.mutate(p.id, { onError: () => toast.error("Le profil n'a pas pu être supprimé") })}
      />
      <BillingProfileOverlay open={open} onOpenChange={setOpen} profile={profile} />
    </>
  )
}
