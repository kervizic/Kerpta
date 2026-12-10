// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages > Vente : comptes bancaires, profils de facturation, modes de
// reglement, taux de TVA, unites, arrondis.

import { SettingsPage } from '@/components/app/settings'
import { BankAccountsSection } from '@/components/app/settings/billing/BankAccountsSection'
import { BillingProfilesSection } from '@/components/app/settings/billing/BillingProfilesSection'
import { PaymentMethodsSection, UnitsSection } from '@/components/app/settings/billing/LabelListsSections'
import { RoundingSection, VatRatesSection } from '@/components/app/settings/billing/VatRoundingSections'

export default function InvoiceSettingsPage() {
  return (
    <SettingsPage title="Paramètres de vente" subtitle="Comptes, conditions de paiement et valeurs proposées dans les devis et factures.">
      <BankAccountsSection />
      <BillingProfilesSection />
      <PaymentMethodsSection />
      <VatRatesSection />
      <UnitsSection />
      <RoundingSection />
    </SettingsPage>
  )
}
