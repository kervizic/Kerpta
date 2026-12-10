// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Onboarding : etape de depart, preremplissage depuis la recherche
// d'entreprise, validation et charge utile de POST /organizations.
// Memes regles que l'ancienne OnboardingPage.

import type { CompanySearchResult } from './clients'

export type OnboardingStep = 'choice' | 'create' | 'join' | 'join-sent'

/** Etape ouverte par `?action=` (selecteur d'organisation). */
export function initialOnboardingStep(action: string | null): OnboardingStep {
  return action === 'create' || action === 'join' ? action : 'choice'
}

/** Limite du serveur sur le message d'une demande pour rejoindre. */
export const JOIN_MESSAGE_MAX = 500
export const ORG_SEARCH_MIN = 2
/** Chiffre d'affaires maximal pour preremplir la franchise de base (N7 : seuil conserve tel quel). */
export const FRANCHISE_CA_MAX = 36800

/** Forme juridique INSEE -> valeur du formulaire ; inconnue : vide. */
export const LEGAL_FORM_FROM_LABEL: Readonly<Record<string, string>> = {
  'Entrepreneur individuel': 'EI',
  'Artisan-commerçant': 'EI',
  'Agent commercial': 'EI',
  EURL: 'EURL',
  SARL: 'SARL',
  SAS: 'SAS',
  SASU: 'SAS',
  SA: 'SA',
  'SA cotée': 'SA',
  SNC: 'SNC',
  SCI: 'SCI',
  'Société civile': 'SCI',
  Association: 'Association',
  'Association loi 1901': 'Association',
}

export const ONBOARDING_VAT_REGIMES: readonly { value: string; label: string }[] = [
  { value: 'none', label: 'Franchise de base (sans TVA)' },
  { value: 'quarterly', label: 'Trimestrielle' },
  { value: 'monthly', label: 'Mensuelle' },
  { value: 'annual', label: 'Annuelle' },
]

export interface CreateOrgForm {
  name: string
  legalForm: string
  vatRegime: string
  email: string
  phone: string
}

const compact = (v: string) => v.replace(/\s/g, '')

/** Message si la saisie n'a pas 9 chiffres une fois les espaces retires, sinon null. */
export function sirenInputError(input: string): string | null {
  return compact(input).length < 9 ? 'Saisissez au moins 9 chiffres (SIREN ou SIRET)' : null
}

/** Champs preremplis par le premier resultat de /companies/search. */
export function prefillFromCompany(c: CompanySearchResult): Pick<CreateOrgForm, 'name' | 'legalForm' | 'vatRegime'> {
  const ca = c.ca ?? null
  return {
    name: c.denomination ?? c.sigle ?? '',
    legalForm: LEGAL_FORM_FROM_LABEL[c.categorie_juridique_libelle ?? ''] ?? '',
    vatRegime: ca !== null && ca > 0 && ca <= FRANCHISE_CA_MAX ? 'none' : '',
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function createOrgErrors(form: CreateOrgForm): Partial<Record<keyof CreateOrgForm, string>> {
  const errors: Partial<Record<keyof CreateOrgForm, string>> = {}
  if (!form.name.trim()) errors.name = 'Le nom est obligatoire'
  if (form.email && !EMAIL_PATTERN.test(form.email)) errors.email = 'Email invalide'
  return errors
}

export interface CreateOrgPayload {
  name: string
  siret: string | null
  siren: string | null
  legal_form: string | null
  vat_regime: string | null
  accounting_regime: null
  email: string | null
  phone: string | null
  ape_code: string | null
  address: { voie: string | null; code_postal: string | null; commune: string | null; pays: 'France' } | null
}

/** Corps de POST /organizations : SIRET si 14 chiffres, SIREN = 9 premiers, champs vides a null. */
export function buildCreateOrgPayload(sirenInput: string, form: CreateOrgForm, company: CompanySearchResult): CreateOrgPayload {
  const id = compact(sirenInput)
  const seat = company.siege_adresse
  return {
    name: form.name.trim(),
    siret: id.length === 14 ? id : null,
    siren: id.slice(0, 9) || null,
    legal_form: form.legalForm || null,
    vat_regime: form.vatRegime || null,
    accounting_regime: null,
    email: form.email || null,
    phone: form.phone || null,
    ape_code: company.activite_principale ?? null,
    address: seat
      ? { voie: seat.voie ?? null, code_postal: seat.code_postal ?? null, commune: seat.commune ?? null, pays: 'France' }
      : null,
  }
}

/** Resultat de GET /organizations/search. */
export interface OrgSearchResult {
  org_id: string
  org_name: string
  org_siret: string | null
  org_siren: string | null
}
