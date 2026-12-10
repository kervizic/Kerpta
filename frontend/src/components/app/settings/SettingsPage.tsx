// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Disposition commune des sept pages de reglages (spec 19, etape 5) :
// Page (titre, sous-titre, indicateur de sauvegarde) puis une suite de
// Section ; acces refuse, chargement et erreur rendus ici, jamais dans la page.

import type { ReactNode } from 'react'
import { ShieldOff } from 'lucide-react'
import { EmptyState, ErrorState, Page, SaveIndicator, Section, Skeleton, type SaveStatus } from '@/components/blocks'

export interface SettingsPageProps {
  title: string
  subtitle?: ReactNode
  /** Faux : la page affiche « Accès réservé » et rien d'autre. */
  allowed?: boolean
  /** Qui peut acceder (texte de l'etat « Accès réservé »). */
  deniedMessage?: string
  loading?: boolean
  /** Erreur de chargement de la page entiere. */
  error?: boolean
  onRetry?: () => void
  /** Etat de la sauvegarde automatique, affiche dans l'en-tete. */
  saveStatus?: SaveStatus
  actions?: ReactNode
  children?: ReactNode
}

export function SettingsPage({
  title,
  subtitle,
  allowed = true,
  deniedMessage = 'Cette page est réservée aux administrateurs de l’organisation.',
  loading,
  error,
  onRetry,
  saveStatus,
  actions,
  children,
}: SettingsPageProps) {
  let content: ReactNode = children
  if (!allowed) content = <Section><EmptyState icon={ShieldOff} title="Accès réservé" description={deniedMessage} /></Section>
  else if (loading) content = <Section><Skeleton rows={5} /></Section>
  else if (error) content = <Section><ErrorState onRetry={onRetry} /></Section>
  const headerActions =
    saveStatus || actions ? (
      <>
        {saveStatus && <SaveIndicator status={saveStatus} />}
        {actions}
      </>
    ) : undefined
  return (
    <Page title={title} subtitle={subtitle} actions={allowed ? headerActions : undefined}>
      {content}
    </Page>
  )
}
