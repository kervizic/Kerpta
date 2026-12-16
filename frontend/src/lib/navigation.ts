// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Navigation par adresse, lot 1 (docs/usine/navigation/spec.md, section « Adresses ») :
// lecture tolerante, ecriture propre, retour, filtres de colonne, garde, Echap.
// Logique pure ; l'historique reel est branche par lib/navigationContext.tsx.

import { STATUS_REGISTRY } from './status'

export type FullSection = 'clients' | 'devis' | 'factures'
/** suivi et contrats : filtre client seul au lot 1. */
export type Section = FullSection | 'suivi' | 'contrats'
export type Vue = 'tous' | 'moi'

/** Absent = valeur par defaut, jamais ecrit. */
export interface ListParams {
  client?: string
  nom?: string
  numero?: string
  type?: string
  du?: string
  au?: string
  statut?: string[]
  paye?: string
  vue?: Vue
  archives?: boolean
  page?: number
}
export type ListRoute = { section: Section; view: 'list'; params: ListParams }
export type AppRoute = ListRoute | { section: FullSection; view: 'object'; id: string } | { section: FullSection; view: 'new' }

/** Etat d'une entree d'historique pose par l'application (les cles __TSR_* de TanStack restent a cote). */
export interface EntryState {
  kpFrom?: string
  kpFocus?: string
  /** Jeton de la saisie mise de cote, pose sur l'entree du document (N9). */
  kpDraft?: string
}
export interface NavIntent {
  href: string
  mode: 'push' | 'replace'
}

export const SECTION_PATH: Record<Section, string> = {
  clients: '/app/clients',
  devis: '/app/devis',
  factures: '/app/factures',
  suivi: '/app/suivi',
  contrats: '/app/contrats',
}

const SECTIONS = Object.keys(SECTION_PATH) as Section[]
const NEW_SEGMENT = 'nouveau'

/** Parametres lus par section, dans l'ordre d'ecriture (tableau de la spec). */
const SECTION_KEYS: Record<Section, readonly (keyof ListParams)[]> = {
  clients: ['nom', 'page'],
  devis: ['client', 'nom', 'numero', 'type', 'du', 'au', 'statut', 'vue', 'archives', 'page'],
  factures: ['client', 'nom', 'numero', 'type', 'du', 'au', 'statut', 'paye', 'vue', 'archives', 'page'],
  suivi: ['client'],
  contrats: ['client'],
}

/** Valeur de l'adresse <-> valeur du filtre de colonne de DataList. */
const TYPES: Partial<Record<Section, Record<string, string>>> = {
  devis: { devis: 'devis', bpu: 'bpu' },
  factures: { facture: 'false', avoir: 'true' },
}
const PAYE: Record<string, string> = { non: 'no', partiel: 'partial', oui: 'yes' }
const STATUSES: Partial<Record<Section, readonly string[]>> = {
  devis: Object.keys(STATUS_REGISTRY.quote),
  factures: Object.keys(STATUS_REGISTRY.invoice),
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID.test(value)
}

function isIsoDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Statuts connus de la section, dans l'ordre du registre ; aucun -> absent. */
function pickStatuses(section: Section, codes: readonly string[]): string[] | undefined {
  const picked = (STATUSES[section] ?? []).filter((code) => codes.includes(code))
  return picked.length > 0 ? picked : undefined
}

const keyOf = (table: Record<string, string>, value: string) => Object.keys(table).find((k) => table[k] === value)

function readParams(section: Section, query: URLSearchParams): ListParams {
  const params: ListParams = {}
  for (const key of SECTION_KEYS[section]) {
    const raw = query.get(key)
    if (raw === null || raw === '') continue
    if (key === 'client') params.client = isUuid(raw) ? raw : undefined
    else if (key === 'nom' || key === 'numero') params[key] = raw
    else if (key === 'type') params.type = Object.hasOwn(TYPES[section] ?? {}, raw) ? raw : undefined
    else if (key === 'du' || key === 'au') params[key] = isIsoDate(raw) ? raw : undefined
    else if (key === 'statut') params.statut = pickStatuses(section, raw.split(','))
    else if (key === 'paye') params.paye = Object.hasOwn(PAYE, raw) ? raw : undefined
    else if (key === 'vue') params.vue = raw === 'tous' || raw === 'moi' ? raw : undefined
    else if (key === 'archives') params.archives = raw === '1' || undefined
    else if (key === 'page') params.page = /^[1-9]\d*$/.test(raw) && raw !== '1' ? Number(raw) : undefined
  }
  return params
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** null : chemin hors des cinq sections. */
export function parseRoute(pathname: string, search: string): AppRoute | null {
  const section = SECTIONS.find((s) => pathname === SECTION_PATH[s] || pathname.startsWith(SECTION_PATH[s] + '/'))
  if (!section) return null
  const rest = pathname.slice(SECTION_PATH[section].length).split('/').filter(Boolean)
  if (rest.length === 1 && section !== 'suivi' && section !== 'contrats') {
    return rest[0] === NEW_SEGMENT ? { section, view: 'new' } : { section, view: 'object', id: decodeSegment(rest[0]) }
  }
  return { section, view: 'list', params: readParams(section, new URLSearchParams(search)) }
}

function writeParam(key: keyof ListParams, params: ListParams): string | null {
  const value = params[key]
  if (value === undefined || value === false || value === '') return null
  if (key === 'statut') return (value as string[]).length > 0 ? (value as string[]).map(encodeURIComponent).join(',') : null
  if (key === 'archives') return '1'
  if (key === 'page') return (value as number) > 1 ? String(value) : null
  return encodeURIComponent(String(value))
}

/** Ordre du tableau de la spec, defauts omis, pas de '?' vide. */
export function formatRoute(route: AppRoute): string {
  const path = SECTION_PATH[route.section]
  if (route.view === 'new') return `${path}/${NEW_SEGMENT}`
  if (route.view === 'object') return `${path}/${encodeURIComponent(route.id)}`
  const parts = SECTION_KEYS[route.section].flatMap((key) => {
    const value = writeParam(key, route.params)
    return value === null ? [] : [`${key}=${value}`]
  })
  return parts.length > 0 ? `${path}?${parts.join('&')}` : path
}

/** Adresse propre si differente de l'actuelle, sinon null (aussi hors section). Comparees decodees :
 * `statut=draft%2Csent` (virgule encodee par le routeur) vaut `statut=draft,sent`, sans reecriture. */
export function cleanHref(pathname: string, search: string): string | null {
  const route = parseRoute(pathname, search)
  if (!route) return null
  const query = search.replace(/^\?/, '')
  const clean = formatRoute(route)
  return decodeSegment(clean) === decodeSegment(query ? `${pathname}?${query}` : pathname) ? null : clean
}

export function listHref(section: Section, params: ListParams = {}): string {
  return formatRoute({ section, view: 'list', params })
}

export function objectHref(section: FullSection, id: string): string {
  return formatRoute({ section, view: 'object', id })
}

export function newHref(section: FullSection): string {
  return formatRoute({ section, view: 'new' })
}

/** Remplacement ; page remise a 1 sauf si le changement est la page. */
export function changeList(route: ListRoute, patch: Partial<ListParams>): NavIntent {
  const params = { ...route.params, ...patch }
  if (!('page' in patch)) delete params.page
  return { href: listHref(route.section, params), mode: 'replace' }
}

export function openObject(section: FullSection, id: string): NavIntent {
  return { href: objectHref(section, id), mode: 'push' }
}

export function removeClientFilter(route: ListRoute): NavIntent {
  return changeList(route, { client: undefined })
}

export function clientLinks(clientId: string): Record<'devis' | 'factures' | 'contrats' | 'suivi', string> {
  const link = (section: Section) => listHref(section, { client: clientId })
  return { devis: link('devis'), factures: link('factures'), contrats: link('contrats'), suivi: link('suivi') }
}

/** Onglet par defaut, comme aujourd'hui : « Mes devis » pour un commercial. */
export function defaultVue(role: string | undefined): Vue {
  return role === 'commercial' ? 'moi' : 'tous'
}

/** undefined si la vue est celle du role (jamais ecrite). */
export function vueParam(value: Vue, role: string | undefined): Vue | undefined {
  return value === defaultVue(role) ? undefined : value
}

/** Parametres de l'adresse -> valeurs des filtres de colonne de DataList (presents seulement). */
export function toFilterValues(section: Section, params: ListParams): Record<string, string | string[]> {
  if (section === 'clients') return params.nom ? { name: params.nom } : {}
  if (section !== 'devis' && section !== 'factures') return {}
  const values: Record<string, string | string[]> = {}
  if (params.nom) values.client = params.nom
  if (params.numero) values.number = params.numero
  if (params.type) values.type = TYPES[section]?.[params.type] ?? params.type
  if (params.du || params.au) values.date = [params.du ?? '', params.au ?? '']
  if (params.statut?.length) values.status = params.statut
  if (params.paye && section === 'factures') values.payment = PAYE[params.paye]
  return values
}

/** Valeurs des filtres de colonne -> parametres, chaque filtre de la section present (vide = undefined). */
export function fromFilterValues(section: Section, values: Record<string, string | string[]>): Partial<ListParams> {
  const text = (key: string) => {
    const value = values[key]
    return typeof value === 'string' && value !== '' ? value : undefined
  }
  if (section === 'clients') return { nom: text('name') }
  if (section !== 'devis' && section !== 'factures') return {}
  const date = Array.isArray(values.date) ? values.date : []
  const type = text('type')
  const status = values.status
  const params: Partial<ListParams> = {
    nom: text('client'),
    numero: text('number'),
    type: type === undefined ? undefined : keyOf(TYPES[section] ?? {}, type),
    du: date[0] && isIsoDate(date[0]) ? date[0] : undefined,
    au: date[1] && isIsoDate(date[1]) ? date[1] : undefined,
    statut: Array.isArray(status) ? pickStatuses(section, status) : undefined,
  }
  if (section === 'factures') {
    const payment = text('payment')
    params.paye = payment === undefined ? undefined : keyOf(PAYE, payment)
  }
  return params
}

/** Retour : l'entree precedente si l'application y a mene, sinon la liste de la section (remplacement). */
export function backIntent(pathname: string, state: EntryState): { kind: 'pop' } | { kind: 'replace'; href: string } {
  if (state.kpFrom) return { kind: 'pop' }
  const route = parseRoute(pathname, '')
  return { kind: 'replace', href: route ? SECTION_PATH[route.section] : '/app' }
}

/** Objet ou creation : oui ; liste : seulement si l'on y est arrive par un lien. */
export function showBack(route: AppRoute | null, state: EntryState): boolean {
  if (!route) return false
  return route.view !== 'list' || Boolean(state.kpFrom)
}

/** Changement d'organisation : liste de la section, sans parametre ; autre page inchangee. */
export function orgSwitchHref(pathname: string): string {
  const route = parseRoute(pathname, '')
  return route ? SECTION_PATH[route.section] : pathname
}

/** Liens « A finaliser » du tableau de bord. */
export function todoHref(kind: 'draft-quotes' | 'draft-invoices' | 'validated-invoices'): string {
  if (kind === 'draft-quotes') return listHref('devis', { statut: ['draft'] })
  return listHref('factures', { statut: [kind === 'draft-invoices' ? 'draft' : 'validated'] })
}

/** Modifie : charges utiles differentes ; jamais en lecture seule ni avant chargement. */
export function isDirty<T>(baseline: T | null, current: T | null, readOnly: boolean, comparable: (form: T) => unknown): boolean {
  if (readOnly || baseline === null || current === null) return false
  return JSON.stringify(comparable(baseline)) !== JSON.stringify(comparable(current))
}

/** Echap fait Retour sur un ecran d'objet, hors champ de saisie et sans couche ouverte ; ni touche maintenue (repeat) ni Echap deja traite (handled). */
export function escapeAction(input: {
  objectScreen: boolean
  inField: boolean
  layerOpen: boolean
  repeat?: boolean
  handled?: boolean
}): 'back' | 'none' {
  return input.objectScreen && !input.inField && !input.layerOpen && !input.repeat && !input.handled ? 'back' : 'none'
}

/** Reponse a « Quitter sans enregistrer ? » : bouton « Rester » ou « Quitter sans enregistrer ». */
export type LeaveAnswer = 'rester' | 'quitter'

/** Garde de modification (N6) : ecran non modifie -> partir sans question ; sinon demander, puis suivre la reponse. */
export function leaveDecision(dirty: boolean, answer?: LeaveAnswer): 'ask' | 'stay' | 'leave' {
  if (!dirty || answer === 'quitter') return 'leave'
  return answer === 'rester' ? 'stay' : 'ask'
}

// Saisie mise de cote (N9, section D de la spec ; contrat 7 du plan) : une seule entree dans la memoire
// de session de l'onglet, rattachee a son etape d'historique par un jeton. Stockage en parametre.

/** Retour (ecran ou navigateur) ; tout autre depart ; rechargement. */
export type LeaveMove = 'back' | 'other' | 'reload'
export type DraftKind = 'quote' | 'invoice'
/** '' si absent (apercus /kit). */
export interface DraftOwner {
  userId: string
  orgId: string
}
export interface DocumentDraft<T> extends DraftOwner {
  v: 1
  token: string
  kind: DraftKind
  docId: string | null
  /** Adresse du document. */
  href: string
  form: T
  baseline: T
  dirty: boolean
  createdClientId?: string
}
export interface DraftStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}
export const DRAFT_KEY = 'kerpta.navigation.draft'

/** false si le stockage refuse (navigation privee stricte, quota). */
export function writeDraft(storage: DraftStorage, draft: DocumentDraft<unknown>): boolean {
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

/** Tolerant : JSON faux, autre version ou champ manquant -> null. */
export function parseDraft(text: string | null): DocumentDraft<unknown> | null {
  let raw: unknown
  try {
    raw = JSON.parse(text ?? 'null')
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const d = raw as Record<string, unknown>
  const texts = ['token', 'href', 'userId', 'orgId'].every((key) => typeof d[key] === 'string')
  const valid =
    d.v === 1 &&
    texts &&
    (d.kind === 'quote' || d.kind === 'invoice') &&
    (d.docId === null || typeof d.docId === 'string') &&
    typeof d.dirty === 'boolean' &&
    typeof d.form === 'object' &&
    d.form !== null &&
    typeof d.baseline === 'object' &&
    d.baseline !== null &&
    (d.createdClientId === undefined || typeof d.createdClientId === 'string')
  return valid ? (raw as DocumentDraft<unknown>) : null
}

/** Saisie du proprietaire ; celle d'un autre utilisateur ou d'une autre organisation est effacee (D.6). */
function ownedDraft(storage: DraftStorage, owner: DraftOwner): DocumentDraft<unknown> | null {
  const draft = parseDraft(storage.getItem(DRAFT_KEY))
  if (draft && draft.userId === owner.userId && draft.orgId === owner.orgId) return draft
  if (draft) dropDraft(storage)
  return null
}

/** Saisie de cette etape d'historique ; jeton, type ou document different : null (gardee). */
export function draftFor<T>(
  storage: DraftStorage,
  owner: DraftOwner,
  entry: { token?: string; kind: DraftKind; docId: string | null },
): DocumentDraft<T> | null {
  const draft = ownedDraft(storage, owner)
  const match = draft && entry.token && draft.token === entry.token && draft.kind === entry.kind && draft.docId === entry.docId
  return match ? (draft as DocumentDraft<T>) : null
}

/** Pour « Nouveau client » : la saisie du document d'ou l'on vient (href = kpFrom). */
export function pendingDraft(storage: DraftStorage, owner: DraftOwner, kpFrom?: string): DocumentDraft<unknown> | null {
  const draft = ownedDraft(storage, owner)
  return draft && kpFrom && draft.href === kpFrom ? draft : null
}

/** Client cree : note dans la saisie en attente, s'il y en a une. */
export function markClientCreated(storage: DraftStorage, clientId: string): void {
  const draft = parseDraft(storage.getItem(DRAFT_KEY))
  if (draft) writeDraft(storage, { ...draft, createdClientId: clientId })
}

export function dropDraft(storage: DraftStorage): void {
  storage.removeItem(DRAFT_KEY)
}

/** null si absente ou document non modifiable ; seul le client cree change (D.2). */
export function restoreDraft<T extends { clientId: string }>(draft: DocumentDraft<T> | null, editable: boolean): { form: T; baseline: T } | null {
  if (!draft || !editable) return null
  const form = draft.createdClientId ? { ...draft.form, clientId: draft.createdClientId } : draft.form
  return { form, baseline: draft.baseline }
}

/** Garde de « Nouveau client » : Retour revient au document, le rechargement garde la saisie (D.3 a D.5). */
export function draftGuardDirty(input: { formDirty: boolean; pendingDirty: boolean; move: LeaveMove }): boolean {
  return input.formDirty || (input.move === 'other' && input.pendingDirty)
}
