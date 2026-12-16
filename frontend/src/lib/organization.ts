// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages > Ma structure : fiche de l'organisation (mode auto / manuel par
// champ synchronise depuis SIRENE et INPI), logo, regimes fiscaux,
// etablissement de facturation, associes. Logique pure, memes charges utiles.

import type { ClientAddress } from './clients'

export interface EtablissementOut {
  siret: string
  nic: string
  siege: boolean
  /** « A » actif, « F » ferme (INSEE) : un etablissement ferme ne peut pas facturer. */
  etat?: string
  activite_principale?: string | null
  adresse?: ClientAddress | null
}

export interface OrgDetail {
  org_id: string
  org_name: string
  org_siret?: string | null
  org_siren?: string | null
  org_logo_url?: string | null
  vat_number?: string | null
  legal_form?: string | null
  address?: ClientAddress | null
  email?: string | null
  phone?: string | null
  vat_regime?: string | null
  vat_exigibility?: string | null
  accounting_regime?: string | null
  rcs_city?: string | null
  capital?: string | null
  capital_variable?: boolean | null
  ape_code?: string | null
  billing_siret?: string | null
  website?: string | null
  objet_social?: string | null
  date_cloture_exercice?: string | null
  date_immatriculation_rcs?: string | null
  last_enriched_at?: string | null
  manual_fields?: string[]
  has_logo?: boolean
}

export interface OrgLogo {
  organization_id: string
  logo_b64: string
  original_name?: string | null
  mime_type?: string | null
  size_bytes?: number | null
  width_px?: number | null
  height_px?: number | null
}

export interface ShareholderRepresentative {
  id: string
  first_name: string
  last_name: string
  quality?: string | null
  created_at: string
}

export interface Shareholder {
  id: string
  type: 'physical' | 'legal'
  first_name?: string | null
  last_name?: string | null
  company_name?: string | null
  company_siren?: string | null
  address?: Record<string, string> | null
  quality?: string | null
  shares_count?: number | null
  ownership_pct?: number | null
  entry_date?: string | null
  exit_date?: string | null
  representatives: ShareholderRepresentative[]
  created_at: string
}

export const LEGAL_FORMS = [
  { value: 'SAS', label: 'SAS' },
  { value: 'SASU', label: 'SASU' },
  { value: 'SARL', label: 'SARL' },
  { value: 'EURL', label: 'EURL' },
  { value: 'SA', label: 'SA' },
  { value: 'SNC', label: 'SNC' },
  { value: 'SCI', label: 'SCI' },
  { value: 'EI', label: 'EI (Entreprise individuelle)' },
  { value: 'AE', label: 'AE (Auto-entrepreneur)' },
] as const

export const VAT_REGIMES = [
  { value: 'none', label: 'Franchise en base de TVA' },
  { value: 'quarterly', label: 'Trimestriel' },
  { value: 'monthly', label: 'Mensuel' },
  { value: 'annual', label: 'Annuel' },
] as const

export const ACCOUNTING_REGIMES = [
  { value: 'micro', label: 'Micro-entreprise' },
  { value: 'simplified', label: 'Simplifié' },
  { value: 'real', label: 'Réel normal' },
] as const

export const VAT_EXIGIBILITIES = [
  { value: 'encaissements', label: 'Sur les encaissements' },
  { value: 'debits', label: 'Sur les débits' },
] as const

/** Champs synchronises (SIRENE, data.gouv, INPI) qu'on peut passer en manuel. */
export type SyncableField = 'name' | 'legal_form' | 'siren' | 'siret' | 'vat_number' | 'ape_code' | 'address' | 'capital'

export function toggleManual(manual: readonly string[], field: SyncableField): string[] {
  return manual.includes(field) ? manual.filter((f) => f !== field) : [...manual, field]
}

/** Enrichissement a refaire : SIREN connu et jamais enrichi ou il y a plus de 24 h. */
export function isEnrichmentStale(org: Pick<OrgDetail, 'org_siren' | 'last_enriched_at'>, now = Date.now()): boolean {
  if (!org.org_siren) return false
  if (!org.last_enriched_at) return true
  return (now - new Date(org.last_enriched_at).getTime()) / 3_600_000 > 24
}

/** Description des informations legales : « le JJ/MM/AAAA a HH:MM » en heure locale (ou dans `timeZone`). */
export function lastSyncLabel(value: string | null | undefined, timeZone?: string): string {
  if (!value) return 'Jamais synchronisé'
  const parts = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value
  return `Dernière synchronisation : le ${part('day')}/${part('month')}/${part('year')} à ${part('hour')}:${part('minute')}`
}

/** EI et AE n'ont pas de capital social. */
export function hasCapital(legalForm: string | null | undefined): boolean {
  return !['EI', 'AE'].includes(legalForm ?? '')
}

/** Date de cloture « MMJJ » -> « MM/JJ ». */
export function clotureLabel(value: string): string {
  return value.length === 4 ? `${value.slice(0, 2)}/${value.slice(2)}` : value
}

const PATCH_TO_ORG: Record<string, keyof OrgDetail> = { name: 'org_name', siret: 'org_siret', siren: 'org_siren' }

/** Fiche locale apres un PATCH /organizations/{id} reussi (comme l'ancien ecran). */
export function applyOrgPatch(org: OrgDetail, payload: Record<string, unknown>): OrgDetail {
  const next = { ...org } as Record<string, unknown>
  for (const [key, value] of Object.entries(payload)) {
    const field = PATCH_TO_ORG[key] ?? key
    next[field] = key === 'capital' ? (value != null ? String(value) : null) : value
  }
  return next as unknown as OrgDetail
}

/** Valeur saisie -> valeur envoyee (vide = null). */
export const orNull = (value: string): string | null => value || null

export function addressPayload(a: { voie: string; complement: string; code_postal: string; commune: string }) {
  return { address: { voie: orNull(a.voie), complement: orNull(a.complement), code_postal: orNull(a.code_postal), commune: orNull(a.commune) } }
}

export const digitsOnly = (value: string, max: number) => value.replace(/\D/g, '').slice(0, max)

// ── Logo ─────────────────────────────────────────────────────────────────────

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp'
const LOGO_MAX_BYTES = 5 * 1024 * 1024

export function logoFileError(file: { size: number; type: string }): string | null {
  if (file.size > LOGO_MAX_BYTES) return 'Le fichier est trop volumineux (max 5 MB)'
  if (!LOGO_TYPES.includes(file.type)) return 'Format non supporté. Formats acceptés : PNG, JPG, WebP'
  return null
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} o` : `${Math.round(bytes / 1024)} Ko`
}

export function logoDetails(logo: OrgLogo | null | undefined): string[] {
  if (!logo) return []
  const size = logo.size_bytes
    ? `${formatBytes(logo.size_bytes)}${logo.width_px && logo.height_px ? ` · ${logo.width_px} × ${logo.height_px} px` : ''}`
    : null
  return [logo.original_name, size].filter((l): l is string => Boolean(l))
}

// ── Etablissements ───────────────────────────────────────────────────────────

/** Etablissements actifs du registre, ou le siege seul. */
export function companyEtablissements(company: { etablissements_actifs?: EtablissementOut[] | null; siege?: EtablissementOut | null; nombre_etablissements_actifs?: number | null } | null | undefined) {
  const list = company?.etablissements_actifs?.length ? company.etablissements_actifs : company?.siege ? [company.siege] : []
  return { list, total: company?.nombre_etablissements_actifs ?? list.length }
}

export const isClosed = (e: EtablissementOut) => e.etat === 'F'

/** Etablissement de facturation : celui choisi, a defaut le siege (jamais un ferme). */
export function isBillingEtablissement(e: EtablissementOut, billingSiret: string | null | undefined): boolean {
  if (isClosed(e)) return false
  return billingSiret ? billingSiret === e.siret : e.siege
}

// ── Associes ─────────────────────────────────────────────────────────────────

export function shareholderName(s: Shareholder): string {
  const name = s.type === 'legal' ? s.company_name : [s.first_name, s.last_name].filter(Boolean).join(' ')
  return name || 'Associé sans nom'
}

export function shareholderMeta(s: Shareholder): string {
  return [
    s.type === 'legal' ? 'Personne morale' : 'Personne physique',
    s.quality,
    s.shares_count != null ? `${s.shares_count} parts` : null,
    s.ownership_pct != null ? `${String(s.ownership_pct).replace('.', ',')} %` : null,
  ]
    .filter(Boolean)
    .join(' - ')
}

export function formatShareholderAddress(a: Record<string, string> | null | undefined): string {
  return a ? [a.voie, a.code_postal, a.commune].filter(Boolean).join(', ') : ''
}

/** « 12 rue de la Paix, 75002 Paris » -> {voie, code_postal, commune} (analyse simple d'origine). */
export function parseShareholderAddress(value: string): Record<string, string> | null {
  const val = value.trim()
  if (!val) return null
  const parts = val.split(',').map((p) => p.trim())
  const addr: Record<string, string> = { voie: parts[0] }
  if (parts.length >= 2) {
    const match = /^(\d{5})\s+(.+)$/.exec(parts[1])
    if (match) {
      addr.code_postal = match[1]
      addr.commune = match[2]
    } else addr.commune = parts[1]
  }
  if (parts.length >= 3) addr.commune = parts[2]
  return addr
}

/** Valeur d'un champ d'associe envoyee au PATCH (vide = null, comme avant). */
export function shareholderValue(value: unknown): unknown {
  return value || null
}
