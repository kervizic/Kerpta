// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  addressPayload,
  applyOrgPatch,
  clotureLabel,
  companyEtablissements,
  digitsOnly,
  formatShareholderAddress,
  hasCapital,
  isBillingEtablissement,
  isEnrichmentStale,
  lastSyncLabel,
  logoDetails,
  logoFileError,
  parseShareholderAddress,
  shareholderMeta,
  shareholderName,
  toggleManual,
  type EtablissementOut,
  type OrgDetail,
  type Shareholder,
  VAT_REGIMES,
} from './organization'

const ORG: OrgDetail = { org_id: 'o1', org_name: 'Exemple', org_siren: '000000000', capital: '1000' }
const etab = (siret: string, siege = false, etat = 'A'): EtablissementOut => ({ siret, nic: siret.slice(9), siege, etat })

describe('ma structure', () => {
  it('test_enrichissement_perime_apres_24_heures', () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    expect(isEnrichmentStale({ org_siren: null, last_enriched_at: null }, now)).toBe(false)
    expect(isEnrichmentStale({ org_siren: '1', last_enriched_at: null }, now)).toBe(true)
    expect(isEnrichmentStale({ org_siren: '1', last_enriched_at: '2026-12-09T13:00:00Z' }, now)).toBe(false)
    expect(isEnrichmentStale({ org_siren: '1', last_enriched_at: '2026-12-09T11:00:00Z' }, now)).toBe(true)
  })

  it('test_libelle_derniere_synchronisation', () => {
    expect(lastSyncLabel('2026-12-16T13:30:00Z', 'Europe/Paris')).toBe('Dernière synchronisation : le 16/12/2026 à 14:30')
    expect(lastSyncLabel('2026-12-16T23:05:00Z', 'Europe/Paris')).toBe('Dernière synchronisation : le 17/12/2026 à 00:05')
    for (const empty of [null, undefined, '']) expect(lastSyncLabel(empty, 'Europe/Paris')).toBe('Jamais synchronisé')
  })

  it('test_mode_manuel_par_champ', () => {
    expect(toggleManual([], 'name')).toEqual(['name'])
    expect(toggleManual(['name', 'siren'], 'name')).toEqual(['siren'])
  })

  it('test_fiche_mise_a_jour_apres_patch', () => {
    const next = applyOrgPatch(ORG, { name: 'Nouveau', siret: '00000000000011', capital: 2500.5, email: null })
    expect(next).toMatchObject({ org_name: 'Nouveau', org_siret: '00000000000011', capital: '2500.5', email: null })
    expect(applyOrgPatch(ORG, { capital: null }).capital).toBeNull()
    expect(addressPayload({ voie: '1 rue', complement: '', code_postal: '75001', commune: 'Paris' })).toEqual({
      address: { voie: '1 rue', complement: null, code_postal: '75001', commune: 'Paris' },
    })
  })

  it('test_capital_et_cloture', () => {
    expect(hasCapital('EI')).toBe(false)
    expect(hasCapital('SAS')).toBe(true)
    expect(hasCapital(null)).toBe(true)
    expect(clotureLabel('1231')).toBe('12/31')
    expect(digitsOnly('12 34a5', 4)).toBe('1234')
  })

  it('test_logo_controle_et_details', () => {
    expect(logoFileError({ size: 6 * 1024 * 1024, type: 'image/png' })).toContain('trop volumineux')
    expect(logoFileError({ size: 10, type: 'image/gif' })).toContain('Format non supporté')
    expect(logoFileError({ size: 10, type: 'image/webp' })).toBeNull()
    expect(logoDetails({ organization_id: 'o', logo_b64: '', original_name: 'logo.png', size_bytes: 20480, width_px: 400, height_px: 200 })).toEqual(['logo.png', '20 Ko · 400 × 200 px'])
  })

  it('test_etablissement_de_facturation', () => {
    const siege = etab('00000000000011', true)
    const autre = etab('00000000000029')
    const ferme = etab('00000000000037', false, 'F')
    expect(isBillingEtablissement(siege, null)).toBe(true)
    expect(isBillingEtablissement(autre, autre.siret)).toBe(true)
    expect(isBillingEtablissement(siege, autre.siret)).toBe(false)
    expect(isBillingEtablissement(ferme, ferme.siret)).toBe(false)
    expect(companyEtablissements({ etablissements_actifs: [], siege, nombre_etablissements_actifs: 3 })).toEqual({ list: [siege], total: 3 })
  })

  it('test_associes', () => {
    const sh: Shareholder = { id: 's', type: 'physical', first_name: 'Claire', last_name: 'Martin', quality: 'Gérante', shares_count: 50, ownership_pct: 50.5, representatives: [], created_at: '' }
    expect(shareholderName(sh)).toBe('Claire Martin')
    expect(shareholderName({ ...sh, type: 'legal', company_name: null })).toBe('Associé sans nom')
    expect(shareholderMeta(sh)).toBe('Personne physique - Gérante - 50 parts - 50,5 %')
    expect(parseShareholderAddress('12 rue de la Paix, 75002 Paris')).toEqual({ voie: '12 rue de la Paix', code_postal: '75002', commune: 'Paris' })
    expect(parseShareholderAddress('1 place, Lyon')).toEqual({ voie: '1 place', commune: 'Lyon' })
    expect(parseShareholderAddress('  ')).toBeNull()
    expect(formatShareholderAddress({ voie: '1 place', commune: 'Lyon' })).toBe('1 place, Lyon')
  })

  it('test_regimes_de_tva_seule_liste', () => {
    expect(VAT_REGIMES).toEqual([
      { value: 'none', label: 'Franchise en base de TVA' },
      { value: 'quarterly', label: 'Trimestriel' },
      { value: 'monthly', label: 'Mensuel' },
      { value: 'annual', label: 'Annuel' },
    ])
  })
})
