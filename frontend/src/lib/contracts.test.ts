// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  buildContractListParams,
  canCreateSituation,
  contractProgress,
  contractTypeLabel,
  filterContracts,
  renewalLabel,
  type Contract,
} from './contracts'

function ct(id: string, reference: string, client_name: string | null, status: string): Contract {
  return {
    id, reference, client_name, status, contract_type: 'fixed_price', title: null, total_budget: '1000.00',
    total_invoiced: '0.00', start_date: null, end_date: null, created_at: null,
  }
}

describe('contrats', () => {
  it('test_parametres_serveur_type_et_statut_seul', () => {
    expect(buildContractListParams(2, { type: 'recurring', status: ['active'], reference: 'CT' })).toEqual({
      page: 2, contract_type: 'recurring', status: 'active',
    })
    expect(buildContractListParams(1, { status: ['active', 'draft'] })).toEqual({ page: 1 })
  })

  it('test_filtres_locaux_reference_client_statuts', () => {
    const rows = [ct('1', 'CT-2026-0001', 'Mairie', 'active'), ct('2', 'CT-2026-0002', null, 'draft'), ct('3', 'CT-2025-0009', 'SCI', 'completed')]
    expect(filterContracts(rows, { reference: '2026' }).map((c) => c.id)).toEqual(['1', '2'])
    expect(filterContracts(rows, { client: 'mai' }).map((c) => c.id)).toEqual(['1'])
    expect(filterContracts(rows, { status: ['draft', 'completed'] }).map((c) => c.id)).toEqual(['2', '3'])
  })

  it('test_libelles_renouvellement_type_et_avancement', () => {
    expect(renewalLabel({ auto_renew: true, renewal_notice_days: 30 })).toBe('Auto (30 j de préavis)')
    expect(renewalLabel({ auto_renew: false, renewal_notice_days: 30 })).toBe('Non')
    expect(contractTypeLabel('progress_billing')).toBe('Avancement')
    expect(contractProgress({ progress_percent: '42.50' })).toBe(42.5)
  })

  it('test_nouvelle_situation_seulement_avancement_actif', () => {
    expect(canCreateSituation({ contract_type: 'progress_billing', status: 'active' })).toBe(true)
    expect(canCreateSituation({ contract_type: 'progress_billing', status: 'draft' })).toBe(false)
    expect(canCreateSituation({ contract_type: 'fixed_price', status: 'active' })).toBe(false)
  })
})
