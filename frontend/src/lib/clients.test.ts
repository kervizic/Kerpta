// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  applyEtablissement,
  applySearchResult,
  buildClientListParams,
  buildCreateClientPayload,
  buildPrimaryContactPayload,
  canSearch,
  changeCountry,
  contactMeta,
  contactName,
  emptyCreateClientForm,
  etablissementToBillingAddress,
  formatAddress,
  formatSiret,
  hasFrenchSiren,
  identificationMode,
  isEtablissementClosed,
  legifranceUrl,
  nafSectionLabel,
  parseAddressFeatures,
  profileLabel,
  type CreateClientForm,
} from './clients'

function form(p: Partial<CreateClientForm> = {}): CreateClientForm {
  return { ...emptyCreateClientForm(), ...p }
}

describe('clients - liste', () => {
  it('test_parametres_recherche_et_page', () => {
    expect(buildClientListParams({ page: 2, search: '  dupuis ' })).toEqual({ page: 2, search: 'dupuis' })
    expect(buildClientListParams({ page: 1, search: '' })).toEqual({ page: 1 })
  })
})

describe('clients - formats', () => {
  it('test_siret_groupe_par_blocs', () => {
    expect(formatSiret('81234567800015')).toBe('812 345 678 00015')
    expect(formatSiret('1234')).toBe('1234')
    expect(formatSiret(null)).toBe('')
  })

  it('test_adresse_sur_une_ligne', () => {
    const a = { voie: '12 rue des Menuisiers', complement: null, code_postal: '35000', commune: 'Rennes', pays: 'France' }
    expect(formatAddress(a)).toBe('12 rue des Menuisiers, 35000 Rennes, France')
    expect(formatAddress(a, false)).toBe('12 rue des Menuisiers, 35000 Rennes')
    expect(formatAddress(null)).toBe('')
  })

  it('test_libelle_profil_selon_le_type_d_echeance', () => {
    expect(profileLabel({ name: 'Standard', is_default: true, payment_terms: 30, payment_term_type: 'net' })).toBe(
      'Standard - 30 j net (par défaut)',
    )
    expect(profileLabel({ name: 'Pro', payment_terms: 45, payment_term_type: 'end_of_month' })).toBe('Pro - 45 j fin de mois')
    expect(profileLabel({ name: 'Le 10', payment_terms: 30, payment_term_type: 'end_of_month_the', payment_term_day: 10 })).toBe(
      'Le 10 - 30 j fin de mois le 10',
    )
    expect(profileLabel({ name: 'Simple' })).toBe('Simple')
  })

  it('test_etablissement_ferme_et_section_naf', () => {
    expect(isEtablissementClosed({ siret: 'x', siege: false, etat: 'F' })).toBe(true)
    expect(isEtablissementClosed({ siret: 'x', siege: false, etat: 'A' })).toBe(false)
    expect(isEtablissementClosed({ siret: 'x', siege: false })).toBe(false)
    expect(nafSectionLabel('F')).toBe('F - Construction')
    expect(nafSectionLabel('Z')).toBe('Z')
    expect(legifranceUrl('1597')).toBe('https://www.legifrance.gouv.fr/conv_coll/id/KALICONT000000001597')
  })

  it('test_adresse_d_etablissement_pour_la_fiche', () => {
    expect(etablissementToBillingAddress({ siret: 's', siege: true, adresse: { voie: '1 rue A', code_postal: '35000', commune: '' } })).toEqual({
      voie: '1 rue A',
      code_postal: '35000',
      commune: null,
      complement: null,
      pays: 'France',
    })
    expect(etablissementToBillingAddress({ siret: 's', siege: true })).toBeNull()
  })
})

describe('clients - creation', () => {
  it('test_mode_d_identification_selon_type_et_pays', () => {
    expect(identificationMode(form())).toBe('france')
    expect(identificationMode(form({ countryCode: 'DE' }))).toBe('eu')
    expect(identificationMode(form({ countryCode: 'US' }))).toBe('world')
    expect(identificationMode(form({ type: 'individual', countryCode: 'DE' }))).toBe('world')
  })

  it('test_recherche_possible_selon_longueur', () => {
    expect(canSearch('siren', '812 345 67')).toBe(false)
    expect(canSearch('siren', '812 345 678')).toBe(true)
    expect(canSearch('siret', '8123456780001')).toBe(false)
    expect(canSearch('siret', '812 345 678 00015')).toBe(true)
    expect(canSearch('vat', 'FR1')).toBe(false)
    expect(canSearch('vat', 'FR12')).toBe(true)
  })

  it('test_siren_francais_complet', () => {
    expect(hasFrenchSiren(form({ siren: '812 345 678' }))).toBe(true)
    expect(hasFrenchSiren(form({ siren: '812345678', countryCode: 'BE' }))).toBe(false)
  })

  it('test_resultat_de_recherche_et_etablissement_reportes', () => {
    const filled = applySearchResult(form({ name: 'Ancien' }), {
      siren: '812345678',
      denomination: 'SARL ATELIER DUPUIS',
      tva_intracom: 'FR52812345678',
      siret_siege: '81234567800015',
    })
    expect(filled).toMatchObject({ name: 'SARL ATELIER DUPUIS', siren: '812345678', vatNumber: 'FR52812345678', siret: '81234567800015' })
    const etab = applyEtablissement(filled, {
      siret: '81234567800023',
      siege: false,
      adresse: { voie: '4 zone artisanale', code_postal: '35400', commune: 'Saint-Malo' },
    })
    expect(etab.siret).toBe('81234567800023')
    expect(etab.address).toEqual({ voie: '4 zone artisanale', complement: '', code_postal: '35400', commune: 'Saint-Malo', pays: 'France' })
  })

  it('test_changement_de_pays_efface_l_identification', () => {
    const f = changeCountry(form({ siren: '812345678', siret: '81234567800015', vatNumber: 'FR52812345678' }), 'DE')
    expect(f).toMatchObject({ countryCode: 'DE', siren: '', siret: '', vatNumber: '' })
  })

  it('test_charge_utile_de_creation_entreprise', () => {
    const p = buildCreateClientPayload(
      form({
        name: 'SARL Atelier Dupuis',
        siren: '812 345 678',
        siret: '812 345 678 00015',
        vatNumber: 'FR52812345678',
        contactEmail: 'julien@dupuis.fr',
        billingProfileId: 'bp1',
        address: { voie: '12 rue des Menuisiers', complement: '', code_postal: '35000', commune: 'Rennes', pays: 'France' },
      }),
    )
    expect(p).toEqual({
      type: 'company',
      name: 'SARL Atelier Dupuis',
      country_code: 'FR',
      siret: '81234567800015',
      company_siren: '812345678',
      vat_number: 'FR52812345678',
      email: 'julien@dupuis.fr',
      phone: undefined,
      billing_address: { voie: '12 rue des Menuisiers', complement: '', code_postal: '35000', commune: 'Rennes', pays: 'France' },
      billing_profile_id: 'bp1',
      notes: undefined,
    })
  })

  it('test_charge_utile_particulier_sans_adresse', () => {
    const p = buildCreateClientPayload(form({ type: 'individual', countryCode: 'DE', name: 'Élodie Garnier', siren: '1234' }))
    expect(p.country_code).toBe('FR')
    expect(p.company_siren).toBeUndefined()
    expect(p.siret).toBeUndefined()
    expect(p.billing_address).toBeUndefined()
  })

  it('test_contact_principal_seulement_si_saisi', () => {
    expect(buildPrimaryContactPayload(form())).toBeNull()
    expect(buildPrimaryContactPayload(form({ contactLastName: 'Dupuis', contactPhone: '0612' }))).toEqual({
      last_name: 'Dupuis',
      first_name: undefined,
      email: undefined,
      phone: '0612',
      job_title: undefined,
      is_primary: true,
    })
  })
})

describe('clients - contacts et adresses', () => {
  it('test_nom_et_details_d_un_contact', () => {
    const c = { id: '1', first_name: 'Sarah', last_name: 'Morel', email: 'compta@x.fr', phone: null, job_title: 'Comptable', is_primary: false }
    expect(contactName(c)).toBe('Sarah Morel')
    expect(contactMeta(c)).toBe('Comptable · compta@x.fr')
    expect(contactName({ ...c, first_name: '', last_name: null })).toBe('Contact sans nom')
  })

  it('test_suggestions_base_adresse_nationale', () => {
    const json = {
      features: [
        { properties: { label: '8 Rue de Dinan 35000 Rennes', name: '8 Rue de Dinan', postcode: '35000', city: 'Rennes' } },
        { properties: {} },
      ],
    }
    expect(parseAddressFeatures(json)).toEqual([{ label: '8 Rue de Dinan 35000 Rennes', voie: '8 Rue de Dinan', code_postal: '35000', commune: 'Rennes' }])
    expect(parseAddressFeatures(null)).toEqual([])
  })
})
