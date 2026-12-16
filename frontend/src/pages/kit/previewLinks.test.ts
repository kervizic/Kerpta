// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Adaptateur factice des apercus relies (docs/usine/navigation/spec.md, CA3.1) : clients
// fictifs en UUID, filtre client_id des quatre listes, identifiants rendus par les actions.

import { describe, expect, it } from 'vitest'
import { isUuid } from '@/lib/navigation'
import { KIT_CLIENT_OPTIONS } from '../KitPageData'
import { createPreviewApi } from './previewApi'

type Row = { id: string; client_id: string | null }
type List = { items: Row[]; total: number }

const DUPUIS = KIT_CLIENT_OPTIONS[1].value

describe('apercus relies - adaptateur factice', () => {
  it('test_clients_fictifs_en_uuid', async () => {
    const api = createPreviewApi()
    const clients = await api.get<List>('/clients', { page_size: 100 })
    expect(clients.items.length).toBeGreaterThan(0)
    expect(clients.items.every((c) => isUuid(c.id))).toBe(true)
    expect(await api.get(`/clients/${DUPUIS}`)).toMatchObject({ id: DUPUIS })
  })

  it('test_un_client_relie_aux_quatre_listes_filtrees', async () => {
    const api = createPreviewApi()
    for (const url of ['/quotes', '/invoices', '/contracts', '/executions']) {
      const all = await api.get<List>(url, { page: 1 })
      const mine = await api.get<List>(url, { page: 1, client_id: DUPUIS })
      expect(mine.items.length, url).toBeGreaterThan(0)
      expect(mine.items.every((x) => x.client_id === DUPUIS), url).toBe(true)
      expect(mine.total, url).toBeLessThan(all.total)
    }
  })

  it('test_avoir_cree_rend_son_id', async () => {
    const api = createPreviewApi()
    const created = await api.post<{ id: string }>('/invoices/i3/credit-note')
    expect(created.id).not.toBe('i3')
    expect(await api.get(`/invoices/${created.id}`)).toMatchObject({ is_credit_note: true, credit_note_for: 'i3', status: 'draft' })
  })

  it('test_facturation_d_un_devis_rend_la_facture', async () => {
    const api = createPreviewApi()
    const quote = await api.get<{ client_id: string }>('/quotes/q3')
    const created = await api.post<{ invoice_id: string }>('/quotes/q3/invoice')
    expect(await api.get(`/invoices/${created.invoice_id}`)).toMatchObject({ quote_id: 'q3', client_id: quote.client_id })
  })
})
