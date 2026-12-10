// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Clients : types de l'API et transformations pures (parametres de liste,
// formulaire de creation <-> charge utile, etablissements INSEE, adresses).
// Routes : backend/app/api/routes/clients.py, backend/app/companies/router.py.

import { getCountryMode } from '@/data/countries'

// ── Types de l'API ───────────────────────────────────────────────────────────

/** Adresse JSONB d'un client (billing_address, shipping_address). */
export interface ClientAddress {
  voie?: string | null
  complement?: string | null
  code_postal?: string | null
  commune?: string | null
  pays?: string | null
}

export interface Client {
  id: string
  type: string
  name: string
  siret: string | null
  email: string | null
  phone: string | null
  billing_profile_id: string | null
  billing_profile_name: string | null
  created_at: string | null
  archived_at: string | null
}

export interface ClientDetail extends Client {
  country_code: string
  company_siren: string | null
  vat_number: string | null
  billing_address: ClientAddress | null
  shipping_address: ClientAddress | null
  notes: string | null
  quote_count: number
  invoice_count: number
  contract_count: number
  total_invoiced: number | string
  total_paid: number | string
  balance: number | string
}

export interface ClientListResponse {
  items: Client[]
  total: number
  page: number
  page_size: number
}

export interface Contact {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  job_title: string | null
  is_primary: boolean
}

export interface Etablissement {
  siret: string
  nic?: string
  siege: boolean
  etat?: string
  activite_principale?: string | null
  date_creation?: string | null
  adresse?: ClientAddress | null
}

export interface CompanySearchResult {
  siren: string
  denomination: string | null
  sigle?: string | null
  activite_principale?: string | null
  categorie_juridique_libelle?: string | null
  etat?: string
  tva_intracom: string
  siege_adresse?: ClientAddress | null
  siret_siege: string | null
}

export interface Dirigeant {
  nom?: string | null
  prenoms?: string | null
  qualite?: string | null
  nationalite?: string | null
  annee_de_naissance?: string | null
}

export interface CompanyDetails {
  siren: string
  denomination?: string | null
  nom_complet?: string | null
  sigle?: string | null
  activite_principale?: string | null
  section_activite_principale?: string | null
  categorie_juridique?: string | null
  categorie_juridique_libelle?: string | null
  date_creation?: string | null
  etat: string
  tva_intracom: string
  tranche_effectifs_libelle?: string | null
  tranche_effectifs_annee?: string | null
  categorie_entreprise?: string | null
  caractere_employeur?: string | null
  nombre_etablissements?: number | null
  dirigeants?: Dirigeant[]
  finances?: { annee: string; ca?: number | null; resultat_net?: number | null }[]
  conventions_collectives?: string[]
  est_ess?: boolean | null
  est_association?: boolean | null
  est_qualiopi?: boolean | null
  date_mise_a_jour?: string | null
  siege?: Etablissement | null
  etablissements_actifs?: Etablissement[]
  nombre_etablissements_actifs?: number
}

// ── Liste ────────────────────────────────────────────────────────────────────

export const CLIENT_PAGE_SIZE = 25

export interface ClientListQuery {
  page: number
  search: string
}

/** Parametres de GET /clients : recherche (nom ou SIRET, cote serveur) et page. */
export function buildClientListParams({ page, search }: ClientListQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page }
  if (search.trim()) params.search = search.trim()
  return params
}

export function clientTypeLabel(type: string): string {
  return type === 'company' ? 'Entreprise' : 'Particulier'
}

// ── Formats ──────────────────────────────────────────────────────────────────

/** 12345678901234 -> "123 456 789 01234" ; autre longueur : inchange. */
export function formatSiret(siret: string | null | undefined): string {
  if (!siret) return ''
  return siret.length === 14 ? `${siret.slice(0, 3)} ${siret.slice(3, 6)} ${siret.slice(6, 9)} ${siret.slice(9)}` : siret
}

/** Adresse sur une ligne ; vide si rien a afficher. */
export function formatAddress(a: ClientAddress | null | undefined, withCountry = true): string {
  if (!a) return ''
  const city = [a.code_postal, a.commune].filter(Boolean).join(' ')
  return [a.voie, a.complement, city, withCountry ? a.pays : null].filter(Boolean).join(', ')
}

/** Libelle d'un profil de facturation : « Standard - 30 j net (par défaut) ». */
export function profileLabel(p: {
  name: string
  is_default?: boolean
  payment_terms?: number | null
  payment_term_type?: string | null
  payment_term_day?: number | null
}): string {
  let terms = ''
  if (p.payment_terms != null) {
    const kind =
      p.payment_term_type === 'end_of_month'
        ? 'fin de mois'
        : p.payment_term_type === 'end_of_month_the'
          ? `fin de mois${p.payment_term_day ? ` le ${p.payment_term_day}` : ''}`
          : 'net'
    terms = ` - ${p.payment_terms} j ${kind}`
  }
  return `${p.name}${terms}${p.is_default ? ' (par défaut)' : ''}`
}

/** Etablissement ferme : etat INSEE renseigne et different de « A » (actif). */
export function isEtablissementClosed(e: Etablissement): boolean {
  return Boolean(e.etat) && e.etat !== 'A'
}

/** Adresse de facturation enregistree quand on choisit un etablissement dans la fiche. */
export function etablissementToBillingAddress(e: Etablissement): ClientAddress | null {
  if (!e.adresse) return null
  return {
    voie: e.adresse.voie || null,
    code_postal: e.adresse.code_postal || null,
    commune: e.adresse.commune || null,
    complement: null,
    pays: 'France',
  }
}

const NAF_SECTIONS: Record<string, string> = {
  A: 'Agriculture, sylviculture et pêche',
  B: 'Industries extractives',
  C: 'Industrie manufacturière',
  D: 'Production et distribution d’électricité, gaz, vapeur et air conditionné',
  E: 'Production et distribution d’eau ; assainissement, gestion des déchets',
  F: 'Construction',
  G: 'Commerce ; réparation d’automobiles et de motocycles',
  H: 'Transports et entreposage',
  I: 'Hébergement et restauration',
  J: 'Information et communication',
  K: 'Activités financières et d’assurance',
  L: 'Activités immobilières',
  M: 'Activités spécialisées, scientifiques et techniques',
  N: 'Activités de services administratifs et de soutien',
  O: 'Administration publique',
  P: 'Enseignement',
  Q: 'Santé humaine et action sociale',
  R: 'Arts, spectacles et activités récréatives',
  S: 'Autres activités de services',
  T: 'Activités des ménages en tant qu’employeurs',
  U: 'Activités extra-territoriales',
}

/** « F - Construction » ; code seul si la section est inconnue. */
export function nafSectionLabel(code: string | null | undefined): string {
  if (!code) return ''
  return NAF_SECTIONS[code] ? `${code} - ${NAF_SECTIONS[code]}` : code
}

export function legifranceUrl(idcc: string): string {
  return `https://www.legifrance.gouv.fr/conv_coll/id/KALICONT${idcc.padStart(12, '0')}`
}

export function pappersUrl(siren: string): string {
  return `https://www.pappers.fr/entreprise/${siren}`
}

// ── Creation ─────────────────────────────────────────────────────────────────

export type ClientType = 'company' | 'individual'

export interface AddressForm {
  voie: string
  complement: string
  code_postal: string
  commune: string
  pays: string
}
export type SearchKind = 'siren' | 'siret' | 'vat'

export interface CreateClientForm {
  type: ClientType
  countryCode: string
  name: string
  siren: string
  siret: string
  vatNumber: string
  address: AddressForm
  contactLastName: string
  contactFirstName: string
  contactJobTitle: string
  contactEmail: string
  contactPhone: string
  billingProfileId: string
  notes: string
}

export function emptyAddress(): AddressForm {
  return { voie: '', complement: '', code_postal: '', commune: '', pays: 'France' }
}

export function emptyCreateClientForm(billingProfileId = ''): CreateClientForm {
  return {
    type: 'company',
    countryCode: 'FR',
    name: '',
    siren: '',
    siret: '',
    vatNumber: '',
    address: emptyAddress(),
    contactLastName: '',
    contactFirstName: '',
    contactJobTitle: '',
    contactEmail: '',
    contactPhone: '',
    billingProfileId,
    notes: '',
  }
}

const digits = (v: string) => v.replace(/\s/g, '')

/** Mode d'identification : France (SIRENE), UE (VIES) ou reste du monde ; un particulier est « world ». */
export function identificationMode(form: Pick<CreateClientForm, 'type' | 'countryCode'>): 'france' | 'eu' | 'world' {
  return form.type === 'company' ? getCountryMode(form.countryCode) : 'world'
}

/** Recherche possible : SIREN 9 chiffres, SIRET 14, TVA 4 caracteres au moins. */
export function canSearch(kind: SearchKind, value: string): boolean {
  if (kind === 'siren') return digits(value).length >= 9
  if (kind === 'siret') return digits(value).length >= 14
  return value.length >= 4
}

/** SIREN francais complet : l'adresse vient alors de l'etablissement choisi. */
export function hasFrenchSiren(form: Pick<CreateClientForm, 'type' | 'countryCode' | 'siren'>): boolean {
  return identificationMode(form) === 'france' && digits(form.siren).length === 9
}

/** Premier resultat de /companies/search reporte dans le formulaire (champs vides ignores). */
export function applySearchResult(form: CreateClientForm, r: CompanySearchResult): CreateClientForm {
  return {
    ...form,
    name: r.denomination || form.name,
    vatNumber: r.tva_intracom || form.vatNumber,
    siren: r.siren || form.siren,
    siret: r.siret_siege || form.siret,
  }
}

/** Etablissement choisi a la creation : son SIRET et son adresse. */
export function applyEtablissement(form: CreateClientForm, e: Etablissement): CreateClientForm {
  return {
    ...form,
    siret: e.siret,
    address: {
      voie: e.adresse?.voie ?? '',
      complement: e.adresse?.complement ?? '',
      code_postal: e.adresse?.code_postal ?? '',
      commune: e.adresse?.commune ?? '',
      pays: e.adresse?.pays ?? 'France',
    },
  }
}

/** Changement de pays : l'identification est remise a zero. */
export function changeCountry(form: CreateClientForm, countryCode: string): CreateClientForm {
  return { ...form, countryCode, siren: '', siret: '', vatNumber: '' }
}

/** Corps de POST /clients (champs vides omis, comme l'ancien formulaire). */
export function buildCreateClientPayload(form: CreateClientForm) {
  const siren = digits(form.siren)
  return {
    type: form.type,
    name: form.name,
    country_code: form.type === 'company' ? form.countryCode : 'FR',
    siret: digits(form.siret) || undefined,
    company_siren: siren.length === 9 ? siren : undefined,
    vat_number: form.vatNumber || undefined,
    email: form.contactEmail || undefined,
    phone: form.contactPhone || undefined,
    billing_address: form.address.voie ? form.address : undefined,
    billing_profile_id: form.billingProfileId || undefined,
    notes: form.notes || undefined,
  }
}

/** Corps de POST /clients/{id}/contacts (contact principal), null si rien n'est saisi. */
export function buildPrimaryContactPayload(form: CreateClientForm) {
  const has = form.contactLastName || form.contactFirstName || form.contactEmail || form.contactPhone || form.contactJobTitle
  if (!has) return null
  return {
    last_name: form.contactLastName || undefined,
    first_name: form.contactFirstName || undefined,
    email: form.contactEmail || undefined,
    phone: form.contactPhone || undefined,
    job_title: form.contactJobTitle || undefined,
    is_primary: true,
  }
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export function contactName(c: Contact): string {
  return [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Contact sans nom'
}

export function contactMeta(c: Contact): string {
  return [c.job_title, c.email, c.phone].filter(Boolean).join(' · ')
}

// ── Adresses (api-adresse.data.gouv.fr) ──────────────────────────────────────

export interface AddressSuggestion {
  label: string
  voie: string
  code_postal: string
  commune: string
}

export const ADDRESS_MIN_QUERY = 3

export function addressSearchUrl(query: string): string {
  return `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=5`
}

/** Reponse GeoJSON de la Base adresse nationale -> suggestions. */
export function parseAddressFeatures(json: unknown): AddressSuggestion[] {
  const features = (json as { features?: { properties?: Record<string, string> }[] } | null)?.features ?? []
  return features
    .map((f) => f.properties ?? {})
    .map((p) => ({ label: p.label ?? '', voie: p.name ?? '', code_postal: p.postcode ?? '', commune: p.city ?? '' }))
    .filter((s) => s.label)
}
