// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useModuleStore } from './moduleStore'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/lib/api', () => ({ apiClient: { get } }))

type Modules = Record<string, boolean>

function deferred() {
  let resolve!: (value: Modules) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<Modules>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('loadModules', () => {
  let a: ReturnType<typeof deferred>
  let b: ReturnType<typeof deferred>

  beforeEach(() => {
    useModuleStore.setState({ config: {}, loading: false, orgId: null })
    a = deferred()
    b = deferred()
    get.mockReset()
    get.mockImplementation((url: string) => (url === '/organizations/org-a/modules' ? a.promise : b.promise))
  })

  it('test_reponse_tardive_de_a_ignoree_apres_b', async () => {
    const loadA = useModuleStore.getState().loadModules('org-a')
    const loadB = useModuleStore.getState().loadModules('org-b')
    b.resolve({ 'ventes.devis': false })
    await loadB
    a.resolve({ 'ventes.devis': true })
    await loadA
    expect(useModuleStore.getState()).toMatchObject({ orgId: 'org-b', config: { 'ventes.devis': false }, loading: false })
  })

  it('test_erreur_tardive_de_a_laisse_b_intact', async () => {
    const loadA = useModuleStore.getState().loadModules('org-a')
    const loadB = useModuleStore.getState().loadModules('org-b')
    b.resolve({ 'ventes.devis': false })
    await loadB
    a.reject(new Error('reseau'))
    await loadA
    expect(useModuleStore.getState()).toMatchObject({ orgId: 'org-b', config: { 'ventes.devis': false }, loading: false })
  })

  it('test_reponse_de_b_attendue_reste_en_chargement', async () => {
    const loadA = useModuleStore.getState().loadModules('org-a')
    void useModuleStore.getState().loadModules('org-b')
    a.resolve({ 'ventes.devis': true })
    await loadA
    expect(useModuleStore.getState()).toMatchObject({ orgId: 'org-b', config: {}, loading: true })
  })
})
