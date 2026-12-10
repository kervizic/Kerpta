// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Style d'impression (theme des PDF), en-tete et pied de page des documents,
// avec apercu du pied de page. Chaque choix est enregistre aussitot.

import { FileText, Minus, Sparkles } from 'lucide-react'
import { ChoiceList, Section, Skeleton, SwitchList } from '@/components/blocks'
import {
  useDocumentHeader,
  useOrgFooterInfo,
  usePageFooterOptions,
  useSaveDocumentHeader,
  useSavePageFooterOptions,
  useSavePrintStyle,
} from '@/hooks/useDocumentSettings'
import { FOOTER_OPTIONS, HEADER_OPTIONS, PRINT_STYLES, footerCenterLines, footerOptions, headerOptions } from '@/lib/documentSettings'
import { FooterPreview } from './FooterPreview'
import type { Track } from './types'

const ICONS = { classique: FileText, moderne: Sparkles, minimaliste: Minus } as const

export function PrintStyleSection({ style, track }: { style: string; track: Track }) {
  const save = useSavePrintStyle()
  return (
    <Section title="Style d'impression" description="Apparence des PDF générés (devis, factures, avoirs).">
      <ChoiceList
        label="Style d'impression"
        choices={PRINT_STYLES.map((s) => ({ value: s.key, title: s.label, description: s.description, icon: ICONS[s.key] }))}
        value={style}
        onValueChange={(key) => key !== style && void track(save.mutateAsync({ style: key }))}
      />
    </Section>
  )
}

export function DocumentHeaderSection({ track }: { track: Track }) {
  const query = useDocumentHeader()
  const save = useSaveDocumentHeader()
  const values = headerOptions(query.data)
  return (
    <Section title="En-tête du document" description="Options affichées en haut de tous les documents PDF.">
      {query.isLoading ? (
        <Skeleton rows={2} />
      ) : (
        <SwitchList
          options={HEADER_OPTIONS.map((o) => ({ key: o.key, label: o.label, checked: values[o.key] }))}
          onToggle={(key, checked) => void track(save.mutateAsync({ [key]: checked }))}
        />
      )}
    </Section>
  )
}

export function PageFooterSection({ track }: { track: Track }) {
  const query = usePageFooterOptions()
  const save = useSavePageFooterOptions()
  const { info, logo } = useOrgFooterInfo()
  const values = footerOptions(query.data)
  const lines = footerCenterLines(info, values)
  return (
    <Section
      title="Pied de page"
      description="Informations affichées en bas de chaque page PDF. Forme juridique, SIREN, RCS et TVA sont toujours affichés."
    >
      {query.isLoading ? (
        <Skeleton rows={4} />
      ) : (
        <div className="flex flex-col gap-4">
          <SwitchList
            options={FOOTER_OPTIONS.map((o) => ({ key: o.key, label: o.label, checked: values[o.key] }))}
            onToggle={(key, checked) => void track(save.mutateAsync({ [key]: checked }))}
          />
          <FooterPreview
            lines={lines}
            logo={values.footer_logo_first_page || values.footer_logo_other_pages ? logo : null}
            pageNumber={values.show_page_number}
          />
        </div>
      )}
    </Section>
  )
}
