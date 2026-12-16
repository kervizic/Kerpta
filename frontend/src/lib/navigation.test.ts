// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Navigation par adresse, lot 1 (docs/usine/navigation/spec.md, CA2.1 a CA2.12).

import { describe, expect, it } from 'vitest'
import {
  backIntent,
  changeList,
  cleanHref,
  clientLinks,
  defaultVue,
  escapeAction,
  formatRoute,
  fromFilterValues,
  isDirty,
  isUuid,
  listHref,
  newHref,
  objectHref,
  openObject,
  orgSwitchHref,
  parseRoute,
  removeClientFilter,
  showBack,
  toFilterValues,
  todoHref,
  vueParam,
  type AppRoute,
  type EntryState,
  type ListParams,
  type ListRoute,
} from './navigation'
import {
  buildQuoteListParams,
  buildQuotePayload,
  emptyQuoteForm,
  quoteToForm,
  type QuoteDetail,
  type QuoteFilters,
  type QuoteForm,
} from './quotes'
import { buildInvoiceListParams, buildInvoicePayload, emptyInvoiceForm, invoiceToForm, type InvoiceDetail, type InvoiceForm } from './invoices'
import { buildCreateClientPayload, emptyCreateClientForm, type CreateClientForm } from './clients'
import { buildContractListParams } from './contracts'
import { buildExecutionListParams } from './executions'

const C1 = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b'
const Q1 = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e'
const F1 = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'

/** Adresse lue ; le chemin est obligatoirement une section. */
function read(href: string): AppRoute {
  const [pathname, query] = href.split('?')
  const route = parseRoute(pathname, query ? `?${query}` : '')
  if (route === null) throw new Error(`adresse hors section : ${href}`)
  return route
}

function readList(href: string): ListRoute {
  const route = read(href)
  if (route.view !== 'list') throw new Error(`pas une liste : ${href}`)
  return route
}

const FULL_QUOTES = `/app/devis?client=${C1}&nom=dup&numero=DV-2026&type=bpu&du=2026-01-01&au=2026-03-31&statut=draft,sent&vue=moi&archives=1&page=3`

// ── CA2.1 Lecture d'une adresse ─────────────────────────────────────────────

describe('navigation - lecture du chemin (CA2.1)', () => {
  it('test_les_sept_adresses_du_lot_1', () => {
    expect(read('/app/devis')).toEqual({ section: 'devis', view: 'list', params: {} })
    expect(read(`/app/devis/${Q1}`)).toEqual({ section: 'devis', view: 'object', id: Q1 })
    expect(read('/app/devis/nouveau')).toEqual({ section: 'devis', view: 'new' })
    expect(read(`/app/factures/${F1}`)).toEqual({ section: 'factures', view: 'object', id: F1 })
    expect(read(`/app/clients/${C1}`)).toEqual({ section: 'clients', view: 'object', id: C1 })
    expect(read('/app/clients/nouveau')).toEqual({ section: 'clients', view: 'new' })
    expect(read('/app/devis/abc/def')).toEqual({ section: 'devis', view: 'list', params: {} })
  })

  it('test_identifiant_d_objet_accepte_tel_quel', () => {
    expect(read('/app/devis/abc')).toEqual({ section: 'devis', view: 'object', id: 'abc' })
  })

  it('test_suivi_et_contrats_sont_des_listes', () => {
    expect(read(`/app/suivi?client=${C1}`)).toEqual({ section: 'suivi', view: 'list', params: { client: C1 } })
    expect(read(`/app/contrats?client=${C1}`)).toEqual({ section: 'contrats', view: 'list', params: { client: C1 } })
  })

  it('test_chemin_hors_des_sections', () => {
    expect(parseRoute('/app', '')).toBeNull()
    expect(parseRoute('/app/devis-fournisseur', '')).toBeNull()
    expect(parseRoute('/app/catalogue', '')).toBeNull()
  })

  it('test_format_uuid', () => {
    expect(isUuid(C1)).toBe(true)
    expect(isUuid(C1.toUpperCase())).toBe(true)
    expect(isUuid('abc')).toBe(false)
    expect(isUuid(`${C1}0`)).toBe(false)
  })
})

// ── CA2.2 Filtres lus ───────────────────────────────────────────────────────

describe('navigation - filtres lus (CA2.2)', () => {
  it('test_toutes_les_valeurs_des_devis', () => {
    expect(readList(FULL_QUOTES).params).toEqual({
      client: C1,
      nom: 'dup',
      numero: 'DV-2026',
      type: 'bpu',
      du: '2026-01-01',
      au: '2026-03-31',
      statut: ['draft', 'sent'],
      vue: 'moi',
      archives: true,
      page: 3,
    })
  })

  it('test_filtres_de_colonne_des_devis', () => {
    expect(toFilterValues('devis', readList(FULL_QUOTES).params)).toEqual({
      client: 'dup',
      number: 'DV-2026',
      type: 'bpu',
      date: ['2026-01-01', '2026-03-31'],
      status: ['draft', 'sent'],
    })
  })

  it('test_avoirs_partiellement_payes', () => {
    const { params } = readList('/app/factures?type=avoir&paye=partiel')
    expect(params).toEqual({ type: 'avoir', paye: 'partiel' })
    expect(toFilterValues('factures', params)).toEqual({ type: 'true', payment: 'partial' })
  })

  it('test_factures_et_paiement', () => {
    expect(toFilterValues('factures', { type: 'facture', paye: 'non' })).toEqual({ type: 'false', payment: 'no' })
    expect(toFilterValues('factures', { paye: 'oui' })).toEqual({ payment: 'yes' })
  })

  it('test_recherche_et_page_des_clients', () => {
    const { params } = readList('/app/clients?nom=dup&page=2')
    expect(params).toEqual({ nom: 'dup', page: 2 })
    expect(toFilterValues('clients', params)).toEqual({ name: 'dup' })
  })

  it('test_periode_ouverte_d_un_cote', () => {
    expect(toFilterValues('devis', { du: '2026-01-01' })).toEqual({ date: ['2026-01-01', ''] })
    expect(toFilterValues('factures', { au: '2026-03-31' })).toEqual({ date: ['', '2026-03-31'] })
  })

  it('test_filtres_de_colonne_vers_parametres', () => {
    const quotes = toFilterValues('devis', readList(FULL_QUOTES).params)
    expect(fromFilterValues('devis', quotes)).toEqual({
      nom: 'dup',
      numero: 'DV-2026',
      type: 'bpu',
      du: '2026-01-01',
      au: '2026-03-31',
      statut: ['draft', 'sent'],
    })
    expect(fromFilterValues('factures', { type: 'true', payment: 'partial' })).toEqual({ type: 'avoir', paye: 'partiel' })
    expect(fromFilterValues('clients', { name: 'dup' })).toEqual({ nom: 'dup' })
  })

  it('test_filtres_vides_retires', () => {
    const cleared = fromFilterValues('factures', { number: '', client: '', type: '', date: ['', ''], status: [], payment: '' })
    expect(Object.values(cleared).every((value) => value === undefined)).toBe(true)
    const route = readList('/app/factures?nom=dup&numero=FA&type=avoir&du=2026-01-01&statut=draft&paye=non')
    expect(changeList(route, cleared).href).toBe('/app/factures')
  })
})

// ── CA2.3 Ecriture ──────────────────────────────────────────────────────────

const CLEAN_ADDRESSES = [
  '/app/devis',
  '/app/devis/nouveau',
  `/app/devis/${Q1}`,
  `/app/factures/${F1}`,
  '/app/factures/nouveau',
  '/app/clients',
  `/app/clients/${C1}`,
  '/app/clients/nouveau',
  FULL_QUOTES,
  '/app/clients?nom=dup&page=2',
  '/app/clients?nom=Dupont%20%26%20fils',
  `/app/factures?client=${C1}&nom=martin&numero=FA-2026&type=avoir&du=2026-01-01&au=2026-03-31&statut=validated,sent,paid&paye=partiel&vue=tous&archives=1&page=4`,
  '/app/factures?type=facture&paye=non',
  '/app/devis?statut=draft',
  '/app/devis?au=2026-03-31',
  `/app/suivi?client=${C1}`,
  `/app/contrats?client=${C1}`,
]

const STATES: AppRoute[] = [
  { section: 'devis', view: 'list', params: {} },
  { section: 'devis', view: 'list', params: { statut: ['draft'], page: 2 } },
  { section: 'devis', view: 'list', params: { nom: 'é à & ?', numero: 'DV 2026/1' } },
  { section: 'factures', view: 'list', params: { client: C1, type: 'facture', paye: 'oui', vue: 'moi', archives: true } },
  { section: 'clients', view: 'list', params: { nom: 'dup' } },
  { section: 'suivi', view: 'list', params: { client: C1 } },
  { section: 'factures', view: 'object', id: F1 },
  { section: 'clients', view: 'new' },
]

describe('navigation - ecriture (CA2.3)', () => {
  it('test_etat_complet_ecrit_exactement', () => {
    expect(formatRoute(readList(FULL_QUOTES))).toBe(FULL_QUOTES)
  })

  it('test_ordre_fixe_des_parametres', () => {
    const route: ListRoute = {
      section: 'devis',
      view: 'list',
      params: { page: 3, archives: true, vue: 'moi', statut: ['draft', 'sent'], au: '2026-03-31', du: '2026-01-01', type: 'bpu', numero: 'DV-2026', nom: 'dup', client: C1 },
    }
    expect(formatRoute(route)).toBe(FULL_QUOTES)
  })

  it('test_liste_sans_filtre_sans_point_d_interrogation', () => {
    expect(formatRoute({ section: 'devis', view: 'list', params: {} })).toBe('/app/devis')
    expect(formatRoute({ section: 'devis', view: 'list', params: { page: 1, archives: false, statut: [] } })).toBe('/app/devis')
  })

  it('test_ecrire_lire_adresse_propre', () => {
    for (const href of CLEAN_ADDRESSES) expect(formatRoute(read(href)), href).toBe(href)
  })

  it('test_lire_ecrire_etat', () => {
    for (const state of STATES) expect(read(formatRoute(state))).toEqual(state)
  })

  it('test_adresses_d_objet_et_de_creation', () => {
    expect(listHref('factures')).toBe('/app/factures')
    expect(listHref('devis', { statut: ['sent'] })).toBe('/app/devis?statut=sent')
    expect(objectHref('devis', Q1)).toBe(`/app/devis/${Q1}`)
    expect(newHref('clients')).toBe('/app/clients/nouveau')
  })
})

// ── CA2.4 Tolerance ─────────────────────────────────────────────────────────

describe('navigation - lecture tolerante (CA2.4)', () => {
  const clean = (href: string) => {
    const [pathname, query] = href.split('?')
    return cleanHref(pathname, query ? `?${query}` : '')
  }

  it('test_parametre_inconnu_ignore', () => {
    expect(readList('/app/devis?inconnu=1&statut=draft').params).toEqual({ statut: ['draft'] })
    expect(clean('/app/devis?inconnu=1&statut=draft')).toBe('/app/devis?statut=draft')
  })

  it('test_page_invalide_vaut_1', () => {
    for (const page of ['0', '-2', 'abc', '1', '2.5']) {
      expect(readList(`/app/devis?page=${page}`).params.page, page).toBeUndefined()
      expect(clean(`/app/devis?page=${page}`), page).toBe('/app/devis')
    }
  })

  it('test_client_qui_n_est_pas_un_uuid_ignore', () => {
    expect(readList('/app/devis?client=abc').params.client).toBeUndefined()
    expect(clean('/app/devis?client=abc&statut=draft')).toBe('/app/devis?statut=draft')
  })

  it('test_statut_inconnu_retire', () => {
    expect(readList('/app/devis?statut=draft,inconnu').params.statut).toEqual(['draft'])
    expect(clean('/app/devis?statut=draft,inconnu')).toBe('/app/devis?statut=draft')
    expect(clean('/app/devis?statut=inconnu')).toBe('/app/devis')
    expect(clean('/app/factures?statut=validated')).toBeNull()
    expect(clean('/app/devis?statut=validated')).toBe('/app/devis')
  })

  it('test_date_mal_formee_ignoree', () => {
    expect(readList('/app/devis?du=2026-13-45').params.du).toBeUndefined()
    expect(clean('/app/devis?du=2026-13-45&au=2026-03-31')).toBe('/app/devis?au=2026-03-31')
    expect(clean('/app/factures?du=hier')).toBe('/app/factures')
  })

  it('test_valeurs_inconnues_ignorees', () => {
    expect(clean('/app/devis?type=avoir')).toBe('/app/devis')
    expect(clean('/app/factures?type=bpu&paye=peut-etre&archives=oui')).toBe('/app/factures')
  })

  it('test_vue_inconnue_vaut_le_defaut_du_role', () => {
    expect(readList('/app/devis?vue=autre').params.vue).toBeUndefined()
    expect(clean('/app/devis?vue=autre')).toBe('/app/devis')
    expect(defaultVue('commercial')).toBe('moi')
    expect(defaultVue('owner')).toBe('tous')
    expect(defaultVue(undefined)).toBe('tous')
  })

  it('test_vue_ecrite_seulement_hors_defaut', () => {
    expect(vueParam('moi', 'commercial')).toBeUndefined()
    expect(vueParam('tous', 'commercial')).toBe('tous')
    expect(vueParam('tous', 'owner')).toBeUndefined()
    expect(vueParam('moi', 'owner')).toBe('moi')
  })

  it('test_parametres_d_une_autre_section_retires', () => {
    expect(clean('/app/clients?statut=draft&client=' + C1)).toBe('/app/clients')
    expect(clean(`/app/suivi?client=${C1}&statut=draft&page=2`)).toBe(`/app/suivi?client=${C1}`)
  })

  it('test_chemin_inconnu_sous_une_section', () => {
    expect(clean('/app/devis/abc/def')).toBe('/app/devis')
    expect(clean('/app/devis/')).toBe('/app/devis')
    expect(clean(`/app/devis/${Q1}?page=2`)).toBe(`/app/devis/${Q1}`)
  })

  it('test_virgule_encodee_par_le_routeur_acceptee_sans_reecriture', () => {
    expect(readList('/app/devis?statut=draft%2Csent').params.statut).toEqual(['draft', 'sent'])
    expect(clean('/app/devis?statut=draft%2Csent')).toBeNull()
    expect(clean('/app/devis?statut=draft,sent')).toBeNull()
    expect(clean('/app/devis?nom=a%26b&statut=draft%2Csent')).toBeNull()
    expect(clean('/app/devis?statut=draft%2Cinconnu')).toBe('/app/devis?statut=draft')
  })

  it('test_adresse_deja_propre_ou_hors_section', () => {
    for (const href of CLEAN_ADDRESSES) expect(clean(href), href).toBeNull()
    expect(cleanHref('/app/reglages', '?x=1')).toBeNull()
  })
})

// ── CA2.5 Filtre client ─────────────────────────────────────────────────────

describe('navigation - filtre client (CA2.5)', () => {
  it('test_liens_depuis_un_client', () => {
    expect(clientLinks(C1)).toEqual({
      devis: `/app/devis?client=${C1}`,
      factures: `/app/factures?client=${C1}`,
      contrats: `/app/contrats?client=${C1}`,
      suivi: `/app/suivi?client=${C1}`,
    })
  })

  it('test_retirer_l_etiquette', () => {
    const route = readList(`/app/devis?client=${C1}&statut=draft&page=2`)
    expect(removeClientFilter(route)).toEqual({ href: '/app/devis?statut=draft', mode: 'replace' })
  })

  it('test_changer_un_filtre_remplace_et_remet_la_page_a_1', () => {
    const route = readList(`/app/devis?client=${C1}&page=3`)
    expect(changeList(route, { statut: ['sent'] })).toEqual({ href: `/app/devis?client=${C1}&statut=sent`, mode: 'replace' })
    expect(changeList(route, { vue: 'moi' })).toEqual({ href: `/app/devis?client=${C1}&vue=moi`, mode: 'replace' })
    expect(changeList(route, { archives: true })).toEqual({ href: `/app/devis?client=${C1}&archives=1`, mode: 'replace' })
  })

  it('test_changer_de_page_garde_la_page', () => {
    const route = readList(`/app/devis?client=${C1}&page=3`)
    expect(changeList(route, { page: 4 })).toEqual({ href: `/app/devis?client=${C1}&page=4`, mode: 'replace' })
    expect(changeList(route, { page: 1 }).href).toBe(`/app/devis?client=${C1}`)
  })

  it('test_ouvrir_un_objet_ajoute_une_etape', () => {
    expect(openObject('devis', Q1)).toEqual({ href: `/app/devis/${Q1}`, mode: 'push' })
  })
})

// ── CA2.6 Retour ────────────────────────────────────────────────────────────

interface Entry {
  href: string
  state: EntryState
}

/** Historique simule : `go` comme la navigation de l'application (kpFrom = adresse courante). */
function history(start: string) {
  const entries: Entry[] = [{ href: start, state: {} }]
  let index = 0
  const current = () => entries[index]
  return {
    current: () => current().href,
    go(href: string) {
      entries.splice(index + 1)
      entries.push({ href, state: { kpFrom: current().href } })
      index += 1
    },
    back() {
      const intent = backIntent(current().href.split('?')[0], current().state)
      if (intent.kind === 'pop') index -= 1
      else entries[index] = { href: intent.href, state: {} }
    },
  }
}

describe('navigation - retour (CA2.6)', () => {
  it('test_chemin_client_devis_et_retours', () => {
    const h = history('/app/clients?nom=dup&page=2')
    h.go(`/app/clients/${C1}`)
    h.go(`/app/devis?client=${C1}`)
    h.go(`/app/devis/${Q1}`)
    h.back()
    expect(h.current()).toBe(`/app/devis?client=${C1}`)
    h.back()
    expect(h.current()).toBe(`/app/clients/${C1}`)
    h.back()
    expect(h.current()).toBe('/app/clients?nom=dup&page=2')
  })

  it('test_ouvert_directement_retour_vers_la_liste', () => {
    expect(backIntent(`/app/devis/${Q1}`, {})).toEqual({ kind: 'replace', href: '/app/devis' })
    expect(backIntent('/app/clients/nouveau', {})).toEqual({ kind: 'replace', href: '/app/clients' })
    const h = history(`/app/devis/${Q1}`)
    h.back()
    expect(h.current()).toBe('/app/devis')
  })

  it('test_facture_ouverte_par_facturer_retour_au_devis', () => {
    const h = history(`/app/devis/${Q1}`)
    h.go(objectHref('factures', F1))
    expect(backIntent(`/app/factures/${F1}`, { kpFrom: `/app/devis/${Q1}` })).toEqual({ kind: 'pop' })
    h.back()
    expect(h.current()).toBe(`/app/devis/${Q1}`)
  })
})

// ── CA2.7 Bouton Retour ─────────────────────────────────────────────────────

describe('navigation - bouton Retour affiche (CA2.7)', () => {
  it('test_toujours_sur_un_ecran_d_objet', () => {
    expect(showBack(read(`/app/devis/${Q1}`), {})).toBe(true)
    expect(showBack(read('/app/factures/nouveau'), {})).toBe(true)
  })

  it('test_liste_arrivee_par_un_lien', () => {
    expect(showBack(read(`/app/devis?client=${C1}`), { kpFrom: `/app/clients/${C1}` })).toBe(true)
  })

  it('test_liste_ouverte_par_la_barre_laterale', () => {
    expect(showBack(read('/app/factures'), {})).toBe(false)
    expect(showBack(null, { kpFrom: '/app' })).toBe(false)
  })
})

// ── CA2.8 Garde de modification ─────────────────────────────────────────────

const TODAY = '2026-12-16'

const QUOTE: QuoteDetail = {
  id: Q1,
  number: 'DV-2026-0012',
  client_name: 'Dupont SA',
  document_type: 'devis',
  is_avenant: false,
  avenant_number: null,
  status: 'draft',
  issue_date: '2026-12-01',
  subtotal_ht: 29.7,
  total_ttc: 31.33,
  created_at: '2026-12-01T10:00:00Z',
  client_id: C1,
  show_quantity: true,
  contract_id: null,
  bpu_source_id: null,
  billing_profile_id: null,
  expiry_date: null,
  total_vat: 1.63,
  discount_type: 'none',
  discount_value: 0,
  notes: null,
  footer: null,
  lines: [
    { id: 'l1', product_id: null, reference: null, description: 'Pose', quantity: 3, unit: null, unit_price: 9.9, vat_rate: 5.5, discount_percent: 0, total_ht: 29.7, total_vat: 1.63 },
  ],
}

const INVOICE: InvoiceDetail = {
  id: F1,
  number: null,
  proforma_number: 'PF-2026-0004',
  client_name: 'Dupont SA',
  is_credit_note: false,
  is_situation: false,
  situation_number: null,
  status: 'draft',
  issue_date: '2026-12-01',
  due_date: '2026-12-31',
  subtotal_ht: '100.00',
  total_ttc: '120.00',
  amount_paid: '0.00',
  created_at: null,
  execution_document_id: null,
  execution_document_type: null,
  execution_document_number: null,
  client_id: C1,
  quote_id: null,
  contract_id: null,
  billing_profile_id: null,
  total_vat: '20.00',
  discount_type: 'none',
  discount_value: '0',
  payment_terms: 30,
  payment_method: null,
  customer_reference: null,
  purchase_order_number: null,
  notes: null,
  footer: null,
  bank_details: null,
  lines: [{ id: 'l1', description: 'Pose', quantity: '1', unit_price: '100.00', vat_rate: '20', discount_percent: '0' }],
}

const quoteDirty = (base: QuoteForm | null, form: QuoteForm | null, readOnly = false) => isDirty(base, form, readOnly, buildQuotePayload)
const invoiceDirty = (base: InvoiceForm | null, form: InvoiceForm | null, readOnly = false) =>
  isDirty(base, form, readOnly, buildInvoicePayload)
const clientDirty = (base: CreateClientForm, form: CreateClientForm) => isDirty(base, form, false, buildCreateClientPayload)

function withQuantity<T extends { lines: QuoteForm['lines'] }>(form: T, quantity: string): T {
  return { ...form, lines: [{ ...form.lines[0], quantity }, ...form.lines.slice(1)] }
}

describe('navigation - garde de modification (CA2.8)', () => {
  it('test_devis_charge_non_touche', () => {
    expect(quoteDirty(quoteToForm(QUOTE), quoteToForm(QUOTE))).toBe(false)
  })

  it('test_devis_ligne_changee_puis_remise', () => {
    const base = quoteToForm(QUOTE)
    const changed = withQuantity(base, '4')
    expect(quoteDirty(base, changed)).toBe(true)
    expect(quoteDirty(base, withQuantity(changed, '3'))).toBe(false)
  })

  it('test_nouveau_devis_vide_puis_client_choisi', () => {
    const base = emptyQuoteForm(TODAY)
    expect(quoteDirty(base, emptyQuoteForm(TODAY))).toBe(false)
    expect(quoteDirty(base, { ...emptyQuoteForm(TODAY), clientId: C1 })).toBe(true)
  })

  it('test_facture_chargee_modifiee_et_nouvelle', () => {
    const base = invoiceToForm(INVOICE)
    expect(invoiceDirty(base, invoiceToForm(INVOICE))).toBe(false)
    expect(invoiceDirty(base, withQuantity(base, '2'))).toBe(true)
    expect(invoiceDirty(base, withQuantity(withQuantity(base, '2'), '1'))).toBe(false)
    expect(invoiceDirty(emptyInvoiceForm(TODAY), emptyInvoiceForm(TODAY))).toBe(false)
    expect(invoiceDirty(emptyInvoiceForm(TODAY), { ...emptyInvoiceForm(TODAY), clientId: C1 })).toBe(true)
  })

  it('test_creation_de_client', () => {
    const base = emptyCreateClientForm()
    expect(clientDirty(base, emptyCreateClientForm())).toBe(false)
    expect(clientDirty(base, { ...base, name: 'Dupont SA' })).toBe(true)
    expect(clientDirty(base, { ...base, name: '' })).toBe(false)
  })

  it('test_lecture_seule_jamais_modifie', () => {
    const base = quoteToForm(QUOTE)
    expect(quoteDirty(base, withQuantity(base, '4'), true)).toBe(false)
    expect(invoiceDirty(invoiceToForm(INVOICE), { ...invoiceToForm(INVOICE), notes: 'x' }, true)).toBe(false)
  })

  it('test_apres_enregistrement_base_remise', () => {
    const saved = withQuantity(quoteToForm(QUOTE), '4')
    expect(quoteDirty(saved, saved)).toBe(false)
  })

  it('test_formulaire_pas_encore_charge', () => {
    expect(quoteDirty(null, quoteToForm(QUOTE))).toBe(false)
    expect(quoteDirty(quoteToForm(QUOTE), null)).toBe(false)
  })
})

// ── CA2.9 Echap ─────────────────────────────────────────────────────────────

describe('navigation - Echap (CA2.9)', () => {
  it('test_echap_dans_un_champ', () => {
    expect(escapeAction({ objectScreen: true, inField: true, layerOpen: false })).toBe('none')
  })

  it('test_echap_avec_une_couche_ouverte', () => {
    expect(escapeAction({ objectScreen: true, inField: false, layerOpen: true })).toBe('none')
  })

  it('test_echap_sur_un_ecran_d_objet', () => {
    expect(escapeAction({ objectScreen: true, inField: false, layerOpen: false })).toBe('back')
  })

  it('test_echap_sur_une_liste', () => {
    expect(escapeAction({ objectScreen: false, inField: false, layerOpen: false })).toBe('none')
  })

  it('test_echap_maintenu_ne_refait_pas_retour', () => {
    expect(escapeAction({ objectScreen: true, inField: false, layerOpen: false, repeat: true })).toBe('none')
  })

  it('test_echap_deja_traite_ne_fait_pas_retour', () => {
    expect(escapeAction({ objectScreen: true, inField: false, layerOpen: false, handled: true })).toBe('none')
  })
})

// ── CA2.10 et CA2.11 ────────────────────────────────────────────────────────

describe('navigation - changement d organisation (CA2.10)', () => {
  it('test_retour_a_la_liste_de_la_section', () => {
    expect(orgSwitchHref(`/app/devis/${Q1}`)).toBe('/app/devis')
    expect(orgSwitchHref('/app/devis')).toBe('/app/devis')
    expect(orgSwitchHref('/app/clients')).toBe('/app/clients')
    expect(orgSwitchHref('/app/factures/nouveau')).toBe('/app/factures')
  })

  it('test_page_hors_section_inchangee', () => {
    expect(orgSwitchHref('/app/org/settings')).toBe('/app/org/settings')
  })
})

describe('navigation - tableau de bord (CA2.11)', () => {
  it('test_liens_a_finaliser', () => {
    expect(todoHref('draft-quotes')).toBe('/app/devis?statut=draft')
    expect(todoHref('draft-invoices')).toBe('/app/factures?statut=draft')
    expect(todoHref('validated-invoices')).toBe('/app/factures?statut=validated')
  })
})

// ── CA2.12 Parametres envoyes au serveur ────────────────────────────────────

describe('navigation - client_id envoye au serveur (CA2.12)', () => {
  const LIST = { page: 1, archived: false, assigned: 'all' as const }

  it('test_devis_filtres_par_client', () => {
    expect(buildQuoteListParams({ ...LIST, filters: { clientId: C1 } })).toEqual({ page: 1, client_id: C1 })
    expect(buildQuoteListParams({ ...LIST, filters: { clientId: C1, client: 'dup' } })).toEqual({ page: 1, client_id: C1, client_search: 'dup' })
    expect(buildQuoteListParams({ ...LIST, filters: { client: 'dup' } })).toEqual({ page: 1, client_search: 'dup' })
  })

  it('test_factures_filtrees_par_client', () => {
    expect(buildInvoiceListParams({ ...LIST, filters: { clientId: C1 } })).toEqual({ page: 1, client_id: C1 })
    expect(buildInvoiceListParams({ ...LIST, filters: { clientId: C1, client: 'dup' } })).toEqual({ page: 1, client_id: C1, client_search: 'dup' })
    expect(buildInvoiceListParams({ ...LIST, filters: {} })).toEqual({ page: 1 })
  })

  it('test_contrats_filtres_par_client', () => {
    expect(buildContractListParams(1, { clientId: C1 })).toEqual({ page: 1, client_id: C1 })
    expect(buildContractListParams(1, {})).toEqual({ page: 1 })
  })

  it('test_suivi_filtre_par_client', () => {
    const query = { page: 1, type: '', status: '', search: '' }
    expect(buildExecutionListParams({ ...query, clientId: C1 })).toEqual({ ...buildExecutionListParams(query), client_id: C1 })
    expect(buildExecutionListParams(query)).not.toHaveProperty('client_id')
  })

  it('test_parametres_de_liste_d_un_etat_d_adresse', () => {
    const params: ListParams = readList(`/app/devis?client=${C1}&nom=dup`).params
    const filters: QuoteFilters = { ...(toFilterValues('devis', params) as QuoteFilters), clientId: params.client }
    expect(buildQuoteListParams({ ...LIST, filters })).toEqual({ page: 1, client_id: C1, client_search: 'dup' })
  })
})
