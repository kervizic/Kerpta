// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Navigation de la coque (docs/usine/navigation/spec.md, N3, N6, N8, F) : Retour et liens sur un hote factice.

import { describe, expect, it, vi } from 'vitest'
import type { EntryState } from './navigation'
import { navigationOf, type NavigationHost } from './navigationContext'

const Q1 = '11111111-1111-4111-8111-111111111111'

function fakeHost(pathname: string, state: EntryState = {}) {
  return {
    pathname,
    search: '',
    state,
    push: vi.fn<NavigationHost['push']>(),
    replace: vi.fn<NavigationHost['replace']>(),
    back: vi.fn<NavigationHost['back']>(),
    hrefFor: (appHref: string) => appHref,
  }
}

describe('navigation - Retour de l ecran', () => {
  it('test_double_retour_ne_recule_qu_une_fois', async () => {
    const host = fakeHost(`/app/devis/${Q1}`, { kpFrom: '/app/devis' })
    const nav = navigationOf(host, async () => true)
    await Promise.all([nav.back(), nav.back()])
    expect(host.back).toHaveBeenCalledTimes(1)
  })

  it('test_rester_puis_retour_redemande', async () => {
    const host = fakeHost(`/app/devis/${Q1}`, { kpFrom: '/app/devis' })
    const confirmLeave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const nav = navigationOf(host, confirmLeave)
    await nav.back()
    expect(host.back).not.toHaveBeenCalled()
    await nav.back()
    expect(confirmLeave).toHaveBeenCalledTimes(2)
    expect(host.back).toHaveBeenCalledTimes(1)
  })

  it('test_retour_force_ne_demande_rien', async () => {
    const host = fakeHost(`/app/devis/${Q1}`, { kpFrom: '/app/devis' })
    const confirmLeave = vi.fn()
    await navigationOf(host, confirmLeave).back({ force: true })
    expect(confirmLeave).not.toHaveBeenCalled()
    expect(host.back).toHaveBeenCalledTimes(1)
  })

  it('test_retour_sans_etape_precedente_remplace_par_la_liste', async () => {
    const host = fakeHost(`/app/devis/${Q1}`)
    await navigationOf(host, async () => true).back()
    expect(host.replace).toHaveBeenCalledWith('/app/devis', {}, true)
    expect(host.back).not.toHaveBeenCalled()
  })
})

describe('navigation - liens et barre laterale', () => {
  it('test_barre_laterale_sur_l_adresse_ouverte_n_ajoute_pas_d_etape', () => {
    const host = fakeHost('/app/devis')
    navigationOf(host, async () => true).go('/app/devis', { fresh: true })
    expect(host.push).not.toHaveBeenCalled()
    expect(host.replace).toHaveBeenCalledWith('/app/devis', {}, undefined)
  })

  it('test_lien_vers_un_autre_ecran_ajoute_une_etape', () => {
    const host = fakeHost('/app/devis')
    navigationOf(host, async () => true).go(`/app/devis/${Q1}`)
    expect(host.push).toHaveBeenCalledWith(`/app/devis/${Q1}`, { kpFrom: '/app/devis' }, undefined)
  })
})
