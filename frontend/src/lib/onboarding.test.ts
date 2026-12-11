// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import type { CompanySearchResult } from './clients'
import {
  buildCreateOrgPayload,
  createOrgErrors,
  initialOnboardingStep,
  orgSearchQuery,
  prefillFromCompany,
  sirenInputError,
  type CreateOrgForm,
} from './onboarding'

const COMPANY: CompanySearchResult = {
  siren: '362521879',
  denomination: 'Exemple Bâtiment',
  sigle: 'EXB',
  activite_principale: '43.21A',
  categorie_juridique_libelle: 'SASU',
  tva_intracom: 'FR00362521879',
  siege_adresse: { voie: '1 rue de la Paix', code_postal: '75002', commune: 'Paris' },
  siret_siege: '36252187900034',
  ca: null,
}

const FORM: CreateOrgForm = { name: 'Exemple Bâtiment', legalForm: 'SAS', vatRegime: 'monthly', email: '', phone: '' }

describe('initialOnboardingStep', () => {
  it('test_action_create_ou_join_ouvre_l_etape', () => {
    expect(initialOnboardingStep('create')).toBe('create')
    expect(initialOnboardingStep('join')).toBe('join')
  })

  it('test_action_absente_ou_inconnue_ouvre_le_choix', () => {
    expect(initialOnboardingStep(null)).toBe('choice')
    expect(initialOnboardingStep('')).toBe('choice')
    expect(initialOnboardingStep('join-sent')).toBe('choice')
  })
})

describe('sirenInputError', () => {
  it('test_huit_chiffres_refuses', () => {
    expect(sirenInputError('12345678')).toBe('Saisissez au moins 9 chiffres (SIREN ou SIRET)')
  })

  it('test_siren_avec_espaces_accepte', () => {
    expect(sirenInputError('362 521 879')).toBeNull()
  })
})

describe('orgSearchQuery', () => {
  it('test_siren_ou_siret_accepte_et_normalise', () => {
    expect(orgSearchQuery('362521879')).toBe('362521879')
    expect(orgSearchQuery('362 521 879')).toBe('362521879')
    expect(orgSearchQuery('36252187900034')).toBe('36252187900034')
  })

  it('test_autre_saisie_refusee', () => {
    for (const input of ['', '36252187', '3625218790', '3625218790003', '362521879000345', 'Lebrun', '%%', '36252187A']) {
      expect(orgSearchQuery(input)).toBeNull()
    }
  })
})

describe('prefillFromCompany', () => {
  it('test_denomination_et_forme_reconnue', () => {
    expect(prefillFromCompany(COMPANY)).toEqual({ name: 'Exemple Bâtiment', legalForm: 'SAS', vatRegime: '' })
  })

  it('test_sigle_de_repli_puis_vide', () => {
    expect(prefillFromCompany({ ...COMPANY, denomination: null }).name).toBe('EXB')
    expect(prefillFromCompany({ ...COMPANY, denomination: null, sigle: null }).name).toBe('')
  })

  it('test_forme_inconnue_ou_absente_donne_vide', () => {
    expect(prefillFromCompany({ ...COMPANY, categorie_juridique_libelle: 'Société en commandite' }).legalForm).toBe('')
    expect(prefillFromCompany({ ...COMPANY, categorie_juridique_libelle: null }).legalForm).toBe('')
  })

  it('test_franchise_si_ca_positif_jusqu_au_seuil', () => {
    expect(prefillFromCompany({ ...COMPANY, ca: 0 }).vatRegime).toBe('')
    expect(prefillFromCompany({ ...COMPANY, ca: 36800 }).vatRegime).toBe('none')
    expect(prefillFromCompany({ ...COMPANY, ca: 36801 }).vatRegime).toBe('')
    expect(prefillFromCompany({ ...COMPANY, ca: null }).vatRegime).toBe('')
    expect(prefillFromCompany({ ...COMPANY, ca: undefined }).vatRegime).toBe('')
  })
})

describe('createOrgErrors', () => {
  it('test_nom_vide_apres_trim', () => {
    expect(createOrgErrors({ ...FORM, name: '   ' })).toEqual({ name: 'Le nom est obligatoire' })
  })

  it('test_email_invalide', () => {
    expect(createOrgErrors({ ...FORM, email: 'abc' })).toEqual({ email: 'Email invalide' })
  })

  it('test_email_vide_ou_valide_accepte', () => {
    expect(createOrgErrors(FORM)).toEqual({})
    expect(createOrgErrors({ ...FORM, email: 'contact@exemple.fr' })).toEqual({})
  })
})

describe('buildCreateOrgPayload', () => {
  it('test_siret_14_chiffres_avec_espaces', () => {
    expect(buildCreateOrgPayload('362 521 879 00034', { ...FORM, name: ' Exemple Bâtiment ' }, COMPANY)).toEqual({
      name: 'Exemple Bâtiment',
      siret: '36252187900034',
      siren: '362521879',
      legal_form: 'SAS',
      vat_regime: 'monthly',
      accounting_regime: null,
      email: null,
      phone: null,
      ape_code: '43.21A',
      address: { voie: '1 rue de la Paix', code_postal: '75002', commune: 'Paris', pays: 'France' },
    })
  })

  it('test_siren_9_chiffres_sans_siret', () => {
    const payload = buildCreateOrgPayload('362521879', FORM, COMPANY)
    expect(payload.siret).toBeNull()
    expect(payload.siren).toBe('362521879')
  })

  it('test_adresse_absente_et_champs_vides_a_null', () => {
    const payload = buildCreateOrgPayload(
      '362521879',
      { name: 'X', legalForm: '', vatRegime: '', email: '', phone: '' },
      { ...COMPANY, siege_adresse: null, activite_principale: null },
    )
    expect(payload).toMatchObject({ legal_form: null, vat_regime: null, email: null, phone: null, ape_code: null, address: null })
  })

  it('test_adresse_partielle_completee_par_null', () => {
    expect(buildCreateOrgPayload('362521879', FORM, { ...COMPANY, siege_adresse: { commune: 'Paris' } }).address).toEqual({
      voie: null,
      code_postal: null,
      commune: 'Paris',
      pays: 'France',
    })
  })

  it('test_email_et_telephone_transmis', () => {
    const payload = buildCreateOrgPayload('362521879', { ...FORM, email: 'contact@exemple.fr', phone: '01 23 45 67 89' }, COMPANY)
    expect(payload.email).toBe('contact@exemple.fr')
    expect(payload.phone).toBe('01 23 45 67 89')
  })
})
