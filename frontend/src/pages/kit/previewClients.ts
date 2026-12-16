// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Donnees FICTIVES de l'apercu /kit?ecran=clients (et des fiches client
// ouvertes depuis les documents) : clients, contacts, registre INSEE et Base
// adresse nationale simules en memoire. Aucun appel reseau, aucune donnee reelle.

import type { ClientDetail, CompanyDetails, CompanySearchResult, Contact, buildCreateClientPayload } from '@/lib/clients'
import { KIT_CLIENT_OPTIONS, kitClientId } from '../KitPageData'

type Params = Record<string, unknown> | undefined
type Payload = ReturnType<typeof buildCreateClientPayload>

const PAGE = 25

const SIREN = '812345678'

const COMPANY: CompanyDetails = {
  siren: SIREN,
  denomination: 'SARL ATELIER DUPUIS',
  nom_complet: 'SARL Atelier Dupuis (ATELIER DUPUIS)',
  sigle: null,
  activite_principale: '43.32A',
  section_activite_principale: 'F',
  categorie_juridique: '5499',
  categorie_juridique_libelle: 'Société à responsabilité limitée (SARL)',
  date_creation: '2015-06-01',
  etat: 'A',
  tva_intracom: 'FR52812345678',
  tranche_effectifs_libelle: '10 à 19 salariés',
  tranche_effectifs_annee: '2024',
  categorie_entreprise: 'PME',
  caractere_employeur: 'O',
  nombre_etablissements: 3,
  dirigeants: [
    { prenoms: 'Julien', nom: 'DUPUIS', qualite: 'Gérant', annee_de_naissance: '1979', nationalite: 'Française' },
    { prenoms: 'Camille', nom: 'DUPUIS', qualite: 'Associée', annee_de_naissance: '1982', nationalite: 'Française' },
  ],
  finances: [
    { annee: '2025', ca: 1_482_300, resultat_net: 96_400 },
    { annee: '2024', ca: 1_315_800, resultat_net: -12_700 },
  ],
  conventions_collectives: ['1597'],
  est_ess: false,
  est_association: false,
  est_qualiopi: true,
  date_mise_a_jour: '2026-11-28',
  siege: {
    siret: '81234567800015',
    siege: true,
    etat: 'A',
    activite_principale: '43.32A',
    date_creation: '2015-06-01',
    adresse: { voie: '12 rue des Menuisiers', code_postal: '35000', commune: 'Rennes', pays: 'France' },
  },
  etablissements_actifs: [
    { siret: '81234567800015', siege: true, etat: 'A', activite_principale: '43.32A', adresse: { voie: '12 rue des Menuisiers', code_postal: '35000', commune: 'Rennes' } },
    { siret: '81234567800023', siege: false, etat: 'A', activite_principale: '43.32A', adresse: { voie: '4 zone artisanale de la Rance', code_postal: '35400', commune: 'Saint-Malo' } },
    { siret: '81234567800031', siege: false, etat: 'F', activite_principale: '47.52A', adresse: { voie: '7 quai Duguay-Trouin', code_postal: '35400', commune: 'Saint-Malo' } },
  ],
  nombre_etablissements_actifs: 2,
}

const VIES: CompanySearchResult = {
  siren: '',
  denomination: 'Holzbau Becker GmbH',
  tva_intracom: 'DE811907980',
  siege_adresse: { voie: 'Hafenstraße 18', code_postal: '20457', commune: 'Hamburg', pays: 'Allemagne' },
  siret_siege: null,
}

const EXTRA = [
  { name: 'Hôtel des Remparts', type: 'company' },
  { name: 'Mme Élodie Garnier', type: 'individual' },
  { name: 'M. Thomas Lebrun', type: 'individual' },
  { name: 'Association Les Amis du Port', type: 'company' },
]

function makeClient(i: number, name: string, type: string): ClientDetail {
  const company = type === 'company'
  const dupuis = name === 'SARL Atelier Dupuis'
  const amount = 1200 + ((i * 3517) % 24000)
  return {
    id: kitClientId(i),
    type,
    name,
    siret: dupuis ? '81234567800015' : company ? `4${String(10000000000000 + i * 7919131).slice(1)}` : null,
    email: `contact@${name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}.fr`,
    phone: `02 99 ${String(10 + i).padStart(2, '0')} ${String(20 + i * 3).padStart(2, '0')} ${String(40 + i).padStart(2, '0')}`,
    billing_profile_id: name.startsWith('Mairie') ? 'bp2' : i % 3 === 0 ? 'bp1' : null,
    billing_profile_name: name.startsWith('Mairie') ? 'Collectivités' : i % 3 === 0 ? 'Standard' : null,
    created_at: `2026-0${1 + (i % 9)}-1${i % 9}T09:00:00Z`,
    archived_at: null,
    country_code: 'FR',
    company_siren: dupuis ? SIREN : null,
    vat_number: dupuis ? COMPANY.tva_intracom : null,
    billing_address: dupuis
      ? { voie: '12 rue des Menuisiers', complement: null, code_postal: '35000', commune: 'Rennes', pays: 'France' }
      : { voie: `${3 + i} rue de la Paix`, complement: null, code_postal: '35400', commune: 'Saint-Malo', pays: 'France' },
    shipping_address: null,
    notes: i === 1 ? 'Préfère être contacté le matin. Accès chantier par la cour arrière.' : null,
    quote_count: i % 5,
    invoice_count: i % 4,
    contract_count: i % 2,
    total_invoiced: String(amount),
    total_paid: String(amount - (i % 3) * 450),
    balance: String((i % 3) * 450),
  }
}

export function createClientsPreview(notice: (title: string) => void) {
  const all = [...KIT_CLIENT_OPTIONS.map((c) => ({ name: c.label, type: 'company' })), ...EXTRA]
  const clients = new Map<string, ClientDetail>(all.map((c, i) => [kitClientId(i), makeClient(i, c.name, c.type)]))
  const contacts = new Map<string, Contact[]>([
    [kitClientId(1), [
      { id: 'ct1', first_name: 'Julien', last_name: 'Dupuis', email: 'julien@atelier-dupuis.fr', phone: '06 12 34 56 78', job_title: 'Gérant', is_primary: true },
      { id: 'ct2', first_name: 'Sarah', last_name: 'Morel', email: 'compta@atelier-dupuis.fr', phone: null, job_title: 'Comptable', is_primary: false },
    ]],
    [kitClientId(3), [{ id: 'ct3', first_name: 'Anne', last_name: 'Kerouac', email: 'services.techniques@saint-malo.fr', phone: '02 99 40 71 71', job_title: 'Services techniques', is_primary: true }]],
  ])
  let seq = clients.size
  let contactSeq = 10

  function list(params: Params) {
    const search = String(params?.search ?? '').toLowerCase()
    const rows = [...clients.values()]
      .filter((c) => !search || c.name.toLowerCase().includes(search) || (c.siret ?? '').includes(search))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    const size = Number(params?.page_size ?? PAGE)
    const page = Number(params?.page ?? 1)
    return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, page_size: size }
  }

  /** undefined : route non geree ici. */
  function get(url: string, params: Params): unknown {
    if (url === '/clients') return list(params)
    const contactList = /^\/clients\/([^/]+)\/contacts$/.exec(url)
    if (contactList) return contacts.get(contactList[1]) ?? []
    const client = /^\/clients\/([^/]+)$/.exec(url)
    if (client) return clients.get(client[1]) ?? Promise.reject(new Error('introuvable'))
    if (url === '/companies/search') {
      const q = String(params?.q ?? '').toUpperCase()
      if (q.startsWith('FR') || /^\d{9,14}$/.test(q)) {
        const { siege } = COMPANY
        return [{ siren: SIREN, denomination: COMPANY.denomination, tva_intracom: COMPANY.tva_intracom, siret_siege: siege?.siret ?? null, siege_adresse: siege?.adresse ?? null }]
      }
      return /^[A-Z]{2}/.test(q) ? [VIES] : []
    }
    if (url === `/companies/${SIREN}`) return COMPANY
    if (url.startsWith('/companies/')) return Promise.reject(new Error('introuvable'))
    return undefined
  }

  function post(url: string, body: unknown): unknown {
    if (url === '/clients') {
      seq += 1
      const p = body as Payload
      const id = kitClientId(seq - 1)
      clients.set(id, {
        ...makeClient(seq - 1, p.name, p.type),
        id,
        siret: p.siret ?? null,
        email: p.email ?? null,
        phone: p.phone ?? null,
        company_siren: p.company_siren ?? null,
        vat_number: p.vat_number ?? null,
        billing_address: p.billing_address ?? null,
        billing_profile_id: p.billing_profile_id ?? null,
        notes: p.notes ?? null,
        quote_count: 0,
        invoice_count: 0,
        contract_count: 0,
        total_invoiced: '0',
        total_paid: '0',
        balance: '0',
      })
      return { id }
    }
    const contact = /^\/clients\/([^/]+)\/contacts$/.exec(url)
    if (contact) {
      contactSeq += 1
      const created = { id: `ct${contactSeq}`, first_name: null, last_name: null, email: null, phone: null, job_title: null, is_primary: false, ...(body as Partial<Contact>) }
      contacts.set(contact[1], [...(contacts.get(contact[1]) ?? []), created])
      return created
    }
    return undefined
  }

  function patch(url: string, body: unknown): boolean {
    const contact = /^\/clients\/([^/]+)\/contacts\/([^/]+)$/.exec(url)
    if (contact) {
      contacts.set(contact[1], (contacts.get(contact[1]) ?? []).map((c) => (c.id === contact[2] ? { ...c, ...(body as Partial<Contact>) } : c)))
      return true
    }
    const client = /^\/clients\/([^/]+)$/.exec(url)
    const c = client && clients.get(client[1])
    if (!c) return false
    clients.set(c.id, { ...c, ...(body as Partial<ClientDetail>) })
    return true
  }

  function remove(url: string): boolean {
    const contact = /^\/clients\/([^/]+)\/contacts\/([^/]+)$/.exec(url)
    if (!contact) return false
    contacts.set(contact[1], (contacts.get(contact[1]) ?? []).filter((c) => c.id !== contact[2]))
    return true
  }

  /** Base adresse nationale simulee : trois rues fictives autour de la saisie. */
  function external(url: string): unknown {
    const q = decodeURIComponent(/[?&]q=([^&]*)/.exec(url)?.[1] ?? '')
    if (!url.startsWith('https://api-adresse.data.gouv.fr/')) {
      notice(`Service externe simulé : ${url}`)
      return { features: [] }
    }
    const streets = [
      { name: `${q} rue de Dinan`, postcode: '35000', city: 'Rennes' },
      { name: `${q} avenue Aristide Briand`, postcode: '35400', city: 'Saint-Malo' },
      { name: `${q} boulevard de la Liberté`, postcode: '22100', city: 'Dinan' },
    ]
    return { features: streets.map((s) => ({ properties: { ...s, label: `${s.name} ${s.postcode} ${s.city}` } })) }
  }

  return { get, post, patch, remove, external }
}
