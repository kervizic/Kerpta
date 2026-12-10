// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Reglages des documents PDF : style d'impression, en-tete, pied de page,
// colonnes, style detaille par theme (tailles, graisses, couleurs, bordures,
// libelles, sections, espacements). Les couleurs hex de ce fichier sont des
// DONNEES de personnalisation des PDF (valeurs par defaut des themes), pas
// du style d'interface. Constantes reprises telles quelles de l'ancien ecran.

export interface DocType {
  key: string
  title: string
  columns: Record<string, boolean>
}

export interface ThemeVisuals {
  font_sizes: Record<string, number>
  font_weights: Record<string, number>
  colors: Record<string, string>
  borders: Record<string, string | number>
}

export interface DocumentStyling {
  themes: Record<string, ThemeVisuals>
  column_labels: Record<string, string>
  show_sections_quotes: Record<string, boolean>
  spacing: Record<string, number>
}

export interface OrgFooterInfo {
  legal_form: string | null
  capital: string | null
  org_siren: string | null
  rcs_city: string | null
  vat_number: string | null
  phone: string | null
  email: string | null
  website: string | null
}

export const PRINT_STYLES = [
  { key: 'classique', label: 'Classique', description: 'Professionnel et formel : bordures, en-têtes gris, mise en page traditionnelle' },
  { key: 'moderne', label: 'Moderne', description: 'Design actuel : lignes épurées, typographie soignée' },
  { key: 'minimaliste', label: 'Minimaliste', description: 'Ultra-épuré : maximum de blanc, typographie fine, séparateurs subtils' },
] as const

export function themeLabel(theme: string): string {
  return PRINT_STYLES.find((s) => s.key === theme)?.label ?? theme
}

export const ALL_COLUMNS: { key: string; label: string }[] = [
  { key: 'reference', label: 'Réf.' },
  { key: 'description', label: 'Désignation' },
  { key: 'quantity', label: 'Qté' },
  { key: 'unit', label: 'Unité' },
  { key: 'unit_price', label: 'PU HT' },
  { key: 'vat_rate', label: 'TVA %' },
  { key: 'discount_percent', label: 'Rem. %' },
  { key: 'total_ht', label: 'Total HT' },
  { key: 'total_ttc', label: 'Total TTC' },
]

export const FONT_SIZE_OPTIONS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20]
export const FONT_WEIGHT_OPTIONS: { value: number; label: string }[] = [
  { value: 300, label: 'Fin' },
  { value: 400, label: 'Normal' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semi-gras' },
  { value: 700, label: 'Gras' },
]

export const FONT_SIZE_FIELDS: { key: string; label: string; weightKey?: string }[] = [
  { key: 'seller_name', label: 'Nom emetteur', weightKey: 'seller_name' },
  { key: 'seller_address', label: 'Adresse emetteur', weightKey: 'seller_address' },
  { key: 'client_name', label: 'Nom client', weightKey: 'client_name' },
  { key: 'client_address', label: 'Adresse client', weightKey: 'client_address' },
  { key: 'doc_title', label: 'Titre du document', weightKey: 'doc_title' },
  { key: 'dates_refs', label: 'Labels dates/refs', weightKey: 'dates_label' },
  { key: 'dates_refs', label: 'Valeurs dates/refs', weightKey: 'dates_value' },
  { key: 'table_header', label: 'En-tetes tableau', weightKey: 'table_header' },
  { key: 'table_cell', label: 'Cellules tableau', weightKey: 'table_cell' },
  { key: 'line_detail', label: 'Detail des lignes', weightKey: 'line_detail' },
  { key: 'totals', label: 'Labels totaux', weightKey: 'totals_label' },
  { key: 'totals', label: 'Valeurs totaux', weightKey: 'totals_value' },
  { key: 'bottom_info', label: 'Texte conditions/mentions', weightKey: 'bottom_info' },
  { key: 'bottom_info', label: 'Labels conditions/mentions', weightKey: 'bottom_info_label' },
  { key: 'footer', label: 'Pied de page emetteur', weightKey: 'footer' },
]

export const COLOR_FIELDS: { key: string; label: string }[] = [
  { key: 'title', label: 'Titre du document' },
  { key: 'labels', label: 'Labels (dates, totaux, en-tetes)' },
  { key: 'values', label: 'Valeurs (texte, montants)' },
  { key: 'footer_text', label: 'Pied de page' },
]

export const BORDER_FIELDS: { key: string; label: string; type: 'color' | 'width' | 'toggle'; def_classique: string | number; def_moderne: string | number; def_minimaliste: string | number }[] = [
  { key: 'client_block_color', label: 'Bordure bloc client - couleur', type: 'color', def_classique: '#d0d0d0', def_moderne: '', def_minimaliste: '' },
  { key: 'client_block_width', label: 'Bordure bloc client - epaisseur', type: 'width', def_classique: 1, def_moderne: 0, def_minimaliste: 0 },
  { key: 'th_bg', label: 'Fond en-tetes tableau', type: 'color', def_classique: '#f5f5f5', def_moderne: '', def_minimaliste: '' },
  { key: 'th_border_color', label: 'Trait sous en-tetes - couleur', type: 'color', def_classique: '#cccccc', def_moderne: '#e0e0e0', def_minimaliste: '' },
  { key: 'th_border_width', label: 'Trait sous en-tetes - epaisseur', type: 'width', def_classique: 1, def_moderne: 1, def_minimaliste: 0 },
  { key: 'td_border_color', label: 'Trait entre lignes - couleur', type: 'color', def_classique: '#e8e8e8', def_moderne: '#e0e0e0', def_minimaliste: '' },
  { key: 'td_border_width', label: 'Trait entre lignes - epaisseur', type: 'width', def_classique: 0.5, def_moderne: 0.5, def_minimaliste: 0 },
  { key: 'td_last_border', label: 'Trait sous derniere ligne', type: 'toggle', def_classique: 1, def_moderne: 0, def_minimaliste: 0 },
  { key: 'zebra_enabled', label: 'Lignes zebrees (alternance fond)', type: 'toggle', def_classique: 1, def_moderne: 0, def_minimaliste: 0 },
  { key: 'zebra_color', label: 'Couleur fond zebree', type: 'color', def_classique: '#fafafa', def_moderne: '', def_minimaliste: '' },
  { key: 'totals_ht_border_color', label: 'Trait au-dessus Total HT - couleur', type: 'color', def_classique: '', def_moderne: '#e0e0e0', def_minimaliste: '' },
  { key: 'totals_ht_border_width', label: 'Trait au-dessus Total HT - epaisseur', type: 'width', def_classique: 0, def_moderne: 1, def_minimaliste: 0 },
  { key: 'totals_mid_border_color', label: 'Trait entre HT et TTC - couleur', type: 'color', def_classique: '', def_moderne: '#e0e0e0', def_minimaliste: '' },
  { key: 'totals_mid_border_width', label: 'Trait entre HT et TTC - epaisseur', type: 'width', def_classique: 0, def_moderne: 0.5, def_minimaliste: 0 },
  { key: 'totals_ttc_border_color', label: 'Trait au-dessus Total TTC - couleur', type: 'color', def_classique: '', def_moderne: '#e0e0e0', def_minimaliste: '' },
  { key: 'totals_ttc_border_width', label: 'Trait au-dessus Total TTC - epaisseur', type: 'width', def_classique: 0, def_moderne: 1, def_minimaliste: 0 },
  { key: 'footer_border_color', label: 'Trait pied de page - couleur', type: 'color', def_classique: '#cccccc', def_moderne: '#e0e0e0', def_minimaliste: '' },
  { key: 'footer_border_width', label: 'Trait pied de page - epaisseur', type: 'width', def_classique: 1, def_moderne: 0.5, def_minimaliste: 0 },
]

export const COLUMN_LABEL_FIELDS: { key: string; defaultLabel: string; group: string }[] = [
  { key: 'date_invoice', defaultLabel: 'Date de facture', group: 'Dates et references' },
  { key: 'date_quote', defaultLabel: 'Date du devis', group: 'Dates et references' },
  { key: 'date_credit_note', defaultLabel: "Date de l'avoir", group: 'Dates et references' },
  { key: 'due_date', defaultLabel: "Date d'echeance", group: 'Dates et references' },
  { key: 'customer_reference', defaultLabel: 'Reference', group: 'Dates et references' },
  { key: 'purchase_order_number', defaultLabel: 'N. commande', group: 'Dates et references' },
  { key: 'reference', defaultLabel: 'Ref.', group: 'Colonnes du tableau' },
  { key: 'description', defaultLabel: 'Designation', group: 'Colonnes du tableau' },
  { key: 'quantity', defaultLabel: 'Qte.', group: 'Colonnes du tableau' },
  { key: 'unit_price', defaultLabel: 'P.U.', group: 'Colonnes du tableau' },
  { key: 'vat_rate', defaultLabel: 'TVA', group: 'Colonnes du tableau' },
  { key: 'discount_percent', defaultLabel: 'Rem.', group: 'Colonnes du tableau' },
  { key: 'total_ht', defaultLabel: 'Montant HT', group: 'Colonnes du tableau' },
  { key: 'total_ttc', defaultLabel: 'Montant TTC', group: 'Colonnes du tableau' },
  { key: 'payment_terms', defaultLabel: 'Conditions de reglement', group: 'Sections du bas' },
  { key: 'payment_method', defaultLabel: 'Mode de reglement', group: 'Sections du bas' },
  { key: 'iban', defaultLabel: 'IBAN', group: 'Sections du bas' },
  { key: 'bic', defaultLabel: 'BIC', group: 'Sections du bas' },
  { key: 'legal_footer', defaultLabel: 'Mentions legales', group: 'Sections du bas' },
  { key: 'notes', defaultLabel: 'Notes', group: 'Sections du bas' },
]

export const SECTION_FIELDS: { key: string; label: string }[] = [
  { key: 'payment_terms', label: 'Conditions de reglement' },
  { key: 'payment_method', label: 'Mode de reglement' },
  { key: 'bank_details', label: 'Coordonnees bancaires (IBAN/BIC)' },
  { key: 'legal_footer', label: 'Mentions legales' },
  { key: 'notes', label: 'Notes' },
]

export const SPACING_GROUPS: { group: string; hint?: string; fields: { key: string; label: string; unit: string; def: number; hint: string }[] }[] = [
  {
    group: 'Marges de la page',
    hint: 'Marges entre le bord de la feuille A4 et la zone de contenu. Le bloc client reste a 40mm du haut (norme AFNOR) quelle que soit la marge haute.',
    fields: [
      { key: 'page_margin_top', label: 'Haut', unit: 'mm', def: 12, hint: 'Espace entre le haut de la feuille et le debut du contenu. Le bloc client reste a 40mm du haut (AFNOR)' },
      { key: 'page_margin_right', label: 'Droite', unit: 'mm', def: 15, hint: 'Espace entre le bord droit de la feuille et le contenu' },
      { key: 'page_margin_bottom', label: 'Bas', unit: 'mm', def: 18, hint: 'Espace entre le bas de la feuille et le pied de page' },
      { key: 'page_margin_left', label: 'Gauche', unit: 'mm', def: 15, hint: 'Espace entre le bord gauche de la feuille et le contenu. Le bloc client reste a 105mm du bord gauche (AFNOR)' },
    ],
  },
  {
    group: 'En-tete',
    hint: 'Zone contenant le logo, l\'emetteur (gauche) et le client (droite). AFNOR NF Z 10-011 : client a 40mm du haut et 105mm min. du bord gauche (fenetre d\'enveloppe).',
    fields: [
      { key: 'header_margin_bottom', label: 'Marge basse en-tete', unit: 'px', def: 28, hint: 'Espace entre le bas du bloc en-tete (emetteur/client) et le titre du document' },
      { key: 'header_min_height', label: 'Hauteur min. en-tete', unit: 'mm', def: 52, hint: 'Hauteur minimale du bloc en-tete. Augmenter si le titre chevauche le bloc client' },
      { key: 'header_left_width', label: 'Largeur bloc emetteur', unit: 'mm', def: 80, hint: 'Largeur du bloc emetteur (logo + nom + adresse) a gauche' },
      { key: 'client_block_left', label: 'Position bloc client', unit: 'mm', def: 110, hint: 'Distance entre le bord gauche de la feuille et le bloc client. Norme AFNOR NF Z 10-011 : minimum 105mm (zone fenetre d\'enveloppe). S\'ajuste auto avec les marges.' },
      { key: 'header_right_width', label: 'Largeur bloc client', unit: 'mm', def: 67, hint: 'Largeur du bloc client (nom + adresse + TVA) a droite' },
    ],
  },
  {
    group: 'Logo en-tete',
    hint: 'Dimensions du logo de l\'emetteur en haut a gauche du document.',
    fields: [
      { key: 'logo_max_height', label: 'Hauteur max', unit: 'px', def: 45, hint: 'Hauteur maximale du logo en-tete (redimensionne proportionnellement)' },
      { key: 'logo_max_width', label: 'Largeur max', unit: 'px', def: 160, hint: 'Largeur maximale du logo en-tete (redimensionne proportionnellement)' },
      { key: 'logo_margin_bottom', label: 'Marge basse', unit: 'px', def: 4, hint: 'Espace entre le logo et le nom de l\'emetteur en dessous' },
    ],
  },
  {
    group: 'Titre et dates',
    hint: 'Zone du titre (ex: "FACTURE FA-2026-0001") et de la ligne de dates/references juste en dessous.',
    fields: [
      { key: 'doc_title_margin_top', label: 'Marge haute titre', unit: 'px', def: 24, hint: 'Espace au-dessus du titre (entre le bas de l\'en-tete et "FACTURE FA-...")' },
      { key: 'doc_title_margin_bottom', label: 'Marge basse titre', unit: 'px', def: 24, hint: 'Espace entre le titre et la ligne de dates/echeance/reference' },
      { key: 'doc_dates_margin_bottom', label: 'Marge basse dates', unit: 'px', def: 28, hint: 'Espace entre la ligne de dates et le tableau des lignes' },
      { key: 'date_item_margin_right', label: 'Espacement entre dates', unit: 'px', def: 40, hint: 'Espace horizontal entre chaque bloc de date (emission, echeance, ref, n. commande)' },
    ],
  },
  {
    group: 'Tableau et totaux',
    hint: 'Tableau des lignes de produits/services et bloc des totaux (HT, TVA, TTC) a droite.',
    fields: [
      { key: 'table_margin_bottom', label: 'Marge basse tableau', unit: 'px', def: 12, hint: 'Espace entre le bas du tableau de lignes et le bloc des totaux' },
      { key: 'table_cell_padding_v', label: 'Padding vertical cellules', unit: 'px', def: 4, hint: 'Espace interieur haut/bas dans chaque cellule du tableau' },
      { key: 'table_cell_padding_h', label: 'Padding horizontal cellules', unit: 'px', def: 10, hint: 'Espace interieur gauche/droite dans chaque cellule du tableau' },
      { key: 'totals_margin_bottom', label: 'Marge basse totaux', unit: 'px', def: 24, hint: 'Espace entre le bloc des totaux et les informations de paiement' },
      { key: 'totals_spacer_width', label: 'Espace label/valeur totaux', unit: 'px', def: 30, hint: 'Espace entre les labels (TOTAL HT, TVA...) et les montants dans le bloc totaux' },
    ],
  },
  {
    group: 'Bas de page et pied',
    hint: 'Zone des conditions de reglement, mentions legales, notes (bas de page) et pied de page repete (contact, pagination).',
    fields: [
      { key: 'bottom_info_margin_top', label: 'Marge haute infos', unit: 'px', def: 28, hint: 'Espace entre le bloc totaux et les conditions de reglement' },
      { key: 'info_line_margin_bottom', label: 'Espacement lignes infos', unit: 'px', def: 6, hint: 'Espace entre chaque bloc d\'info (conditions, mode, IBAN, mentions, notes)' },
      { key: 'footer_padding_top', label: 'Padding haut pied de page', unit: 'px', def: 3, hint: 'Espace au-dessus du pied de page (ligne contact/SIREN/pagination)' },
      { key: 'footer_logo_max_height', label: 'Logo pied - hauteur max', unit: 'px', def: 60, hint: 'Hauteur max du logo dans le pied de page (si active)' },
      { key: 'footer_logo_max_width', label: 'Logo pied - largeur max', unit: 'px', def: 100, hint: 'Largeur max du logo dans le pied de page (si active)' },
      { key: 'footer_col_left_width', label: 'Colonne logo pied', unit: 'px', def: 100, hint: 'Largeur de la colonne gauche du pied (logo)' },
      { key: 'footer_col_right_width', label: 'Colonne pagination pied', unit: 'px', def: 70, hint: 'Largeur de la colonne droite du pied (Page 1/1)' },
    ],
  },
]

// ── En-tete, pied de page, colonnes ──────────────────────────────────────────

export const HEADER_OPTIONS = [
  { key: 'show_logo', label: 'Afficher le logo' },
  { key: 'show_company_name', label: 'Afficher le nom de la société' },
] as const

/** En-tete : absent = affiche. */
export function headerOptions(data: Record<string, boolean> | undefined): Record<string, boolean> {
  return { show_logo: data?.show_logo !== false, show_company_name: data?.show_company_name !== false }
}

export const FOOTER_OPTIONS = [
  { key: 'show_phone', label: 'Téléphone', def: false },
  { key: 'show_email', label: 'Email', def: false },
  { key: 'show_website', label: 'Site web', def: false },
  { key: 'footer_logo_first_page', label: 'Logo en première page', def: true },
  { key: 'footer_logo_other_pages', label: 'Logo sur les pages suivantes', def: true },
  { key: 'show_page_number', label: 'Numéro de page (Page X / X)', def: true },
] as const

export function footerOptions(data: Record<string, boolean> | undefined): Record<string, boolean> {
  return Object.fromEntries(FOOTER_OPTIONS.map((o) => [o.key, data?.[o.key] ?? o.def]))
}

/** Coupe une suite de mentions en une ligne (60 caracteres max) ou deux lignes equilibrees. */
export function balanceLines(parts: readonly string[], sep = ' - '): string[] {
  if (parts.length === 0) return []
  const full = parts.join(sep)
  if (full.length <= 60 || parts.length <= 1) return [full]
  let bestSplit = 1
  let bestDiff = Infinity
  for (let i = 1; i < parts.length; i++) {
    const diff = Math.abs(parts.slice(0, i).join(sep).length - parts.slice(i).join(sep).length)
    if (diff < bestDiff) {
      bestDiff = diff
      bestSplit = i
    }
  }
  return [parts.slice(0, bestSplit).join(sep), parts.slice(bestSplit).join(sep)]
}

/** Lignes centrales du pied de page PDF (apercu), dans l'ordre de l'ancien ecran. */
export function footerCenterLines(org: OrgFooterInfo | null | undefined, opts: Record<string, boolean>): string[] {
  if (!org) return []
  const parts: string[] = []
  if (opts.show_phone && org.phone) parts.push(`Tel : ${org.phone}`)
  if (opts.show_email && org.email) parts.push(org.email)
  if (opts.show_website && org.website) parts.push(org.website)
  if (org.vat_number) parts.push(`TVA : ${org.vat_number}`)
  const formCapital = [org.legal_form, org.capital && `au capital de ${org.capital} \u20ac`].filter(Boolean)
  if (formCapital.length > 0) parts.push(formCapital.join(' '))
  if (org.org_siren) parts.push(`SIREN : ${org.org_siren}`)
  if (org.rcs_city) parts.push(`R.C.S ${org.rcs_city}`)
  return balanceLines(parts)
}

/** Colonnes des factures : absent = visible. */
export function invoiceColumns(data: Record<string, boolean> | undefined): Record<string, boolean> {
  return Object.fromEntries(ALL_COLUMNS.map((c) => [c.key, data?.[c.key] !== false]))
}

/** Designation, prix unitaire et total HT sont obligatoires sur une facture (art. 242 nonies A du CGI). */
export function missingMandatoryInvoiceColumns(columns: Record<string, boolean>): boolean {
  return columns.description === false || columns.unit_price === false || columns.total_ht === false
}

export const NEW_DOC_TYPE_COLUMNS: Record<string, boolean> = {
  reference: true, description: true, quantity: true, unit: true, unit_price: true, vat_rate: true, discount_percent: true, total_ht: true,
}

/** Type de devis enregistre : cle en minuscules, espaces -> « _ ». */
export function docTypeEntry(key: string, title: string, columns: Record<string, boolean>): DocType {
  return { key: key.trim().toLowerCase().replace(/\s+/g, '_'), title: title.trim(), columns }
}

export function visibleColumnLabels(columns: Record<string, boolean>): string {
  return ALL_COLUMNS.filter((c) => columns[c.key] !== false).map((c) => c.label).join(', ')
}

// ── Style detaille (theme actif) ─────────────────────────────────────────────

type ThemeGroup = keyof ThemeVisuals

/** Charge utile partielle de PATCH /billing/document-styling pour une valeur du theme. */
export function themePatch(theme: string, group: ThemeGroup, key: string, value: string | number) {
  return { themes: { [theme]: { [group]: { [key]: value } } } }
}

/** Application locale (optimiste) d'une charge utile partielle. */
export function applyStylingPatch(styling: DocumentStyling, patch: Partial<Record<keyof DocumentStyling, unknown>>): DocumentStyling {
  const next: DocumentStyling = { ...styling }
  const themes = patch.themes as Record<string, Partial<ThemeVisuals>> | undefined
  if (themes) {
    next.themes = { ...styling.themes }
    for (const [theme, groups] of Object.entries(themes)) {
      const current = styling.themes[theme] ?? ({} as ThemeVisuals)
      const merged = { ...current } as ThemeVisuals
      for (const [group, values] of Object.entries(groups)) {
        const g = group as ThemeGroup
        merged[g] = { ...(current[g] ?? {}), ...(values as object) } as never
      }
      next.themes[theme] = merged
    }
  }
  for (const k of ['column_labels', 'show_sections_quotes', 'spacing'] as const) {
    if (patch[k]) next[k] = { ...styling[k], ...(patch[k] as object) } as never
  }
  return next
}

/** Valeur, valeur par defaut et etat « modifie » d'une bordure pour le theme actif. */
export function borderState(field: (typeof BORDER_FIELDS)[number], theme: string, borders: Record<string, string | number> | undefined) {
  const def = (field as unknown as Record<string, string | number>)[`def_${theme}`] ?? ''
  const raw = borders?.[field.key]
  return { def, value: raw ?? def, modified: raw !== undefined && raw !== def }
}

export const BORDER_WIDTH_OPTIONS = [0, 0.5, 1, 1.5, 2, 3, 4, 5].map((w) => ({ value: String(w), label: w === 0 ? 'Aucun' : `${String(w).replace('.', ',')} px` }))

/** Couleurs montrees par le selecteur quand la valeur est vide (donnees PDF d'origine). */
export const COLOR_PICKER_FALLBACK = { text: '#555555', border: '#ffffff' } as const
