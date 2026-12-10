// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Vitrine publique : assemblage des sections, texte ecrit dans le front
// (components/landing/content.ts), aucun appel a l'API.

import { Page } from '@/components/blocks'
import { HERO } from '@/components/landing/content'
import { SiteFeatures } from '@/components/landing/SiteFeatures'
import { SiteFooter } from '@/components/landing/SiteFooter'
import { SiteHeader } from '@/components/landing/SiteHeader'
import { SiteBetaNotice, SiteHeroActions } from '@/components/landing/SiteHero'
import { SiteInstall } from '@/components/landing/SiteInstall'

export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <Page title={HERO.title} subtitle={HERO.subtitle} actions={<SiteHeroActions />}>
        <SiteBetaNotice />
        <SiteFeatures />
        <SiteInstall />
        <SiteFooter />
      </Page>
    </>
  )
}
