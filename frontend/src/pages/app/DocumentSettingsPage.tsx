// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages > Documents : style d'impression, en-tete, pied de page, colonnes
// des devis et des factures, style detaille du theme actif. Tout est
// enregistre aussitot ; l'indicateur de l'en-tete suit chaque sauvegarde.

import { useSaveStatus } from '@/components/blocks'
import { SettingsPage } from '@/components/app/settings'
import { InvoiceColumnsSection, QuoteTypesSection } from '@/components/app/settings/documents/ColumnsSections'
import { DocumentHeaderSection, PageFooterSection, PrintStyleSection } from '@/components/app/settings/documents/PrintHeaderFooterSections'
import { StylingSection } from '@/components/app/settings/documents/StylingSection'
import { usePrintStyle } from '@/hooks/useDocumentSettings'

export default function DocumentSettingsPage() {
  const print = usePrintStyle()
  const { status, track } = useSaveStatus()
  const theme = print.data?.style || 'classique'
  return (
    <SettingsPage
      title="Documents"
      subtitle="Apparence et contenu des PDF : devis, factures, avoirs."
      loading={print.isLoading}
      saveStatus={status}
    >
      <PrintStyleSection style={theme} track={track} />
      <DocumentHeaderSection track={track} />
      <PageFooterSection track={track} />
      <QuoteTypesSection track={track} />
      <InvoiceColumnsSection track={track} />
      <StylingSection theme={theme} track={track} />
    </SettingsPage>
  )
}
