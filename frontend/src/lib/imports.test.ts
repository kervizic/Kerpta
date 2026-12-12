// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import {
  addSub,
  autoMatchQuoteLines,
  bestSuggestions,
  buildCatalogImportPayload,
  buildImportListParams,
  buildImportPatch,
  buildValidatePayload,
  canImportToCatalog,
  confidenceInfo,
  docTypeToTarget,
  filterImportsByStatus,
  formatQuantity,
  flattenMappings,
  freeMappings,
  groupQuoteLines,
  IMPORT_QUOTE_STATUSES,
  importState,
  importToForm,
  initLineActions,
  makeCatalogSub,
  makeFreeSub,
  mappedCount,
  matchScore,
  quoteIdsFromMapped,
  quoteResultToSub,
  removeSub,
  resetLine,
  setAllActions,
  showOrderNumber,
  targetForQuoteLine,
  updateSub,
  type ImportForm,
  type ImportItem,
  type ImportLine,
  type QuoteDetailLine,
  type QuoteLineResult,
} from './imports'

function iaLine(position: number, partial: Partial<ImportLine> = {}): ImportLine {
  return {
    id: `il${position}`,
    position,
    extracted_designation: null,
    extracted_description: null,
    extracted_reference: null,
    extracted_quantity: null,
    extracted_unit: null,
    extracted_unit_price: null,
    extracted_vat_rate: null,
    extracted_total_ht: null,
    match_confidence: null,
    ...partial,
  }
}

function quoteLine(position: number, partial: Partial<QuoteDetailLine> = {}): QuoteDetailLine {
  return {
    id: `ql${position}`,
    position,
    reference: null,
    description: null,
    quantity: 1,
    unit: 'u',
    unit_price: 0,
    vat_rate: 20,
    discount_percent: 0,
    product_id: null,
    ...partial,
  }
}

function quoteResult(quoteId: string, quoteNumber: string, position: number): QuoteLineResult {
  return {
    line_id: `${quoteId}-l${position}`,
    position,
    reference: null,
    description: `Ligne ${position}`,
    quantity: '2',
    unit: 'h',
    unit_price: '50.00',
    vat_rate: '20',
    discount_percent: '0',
    total_ht: '100.00',
    product_id: null,
    quote_id: quoteId,
    quote_number: quoteNumber,
    quote_status: 'accepted',
  }
}

const FORM: ImportForm = {
  docType: 'bon_commande',
  clientId: 'c1',
  docNumber: 'CMD-42',
  docDate: '2026-11-03',
  docDueDate: '',
  docRef: '',
  docOrderNumber: '',
}

describe('import IA - liste et etats', () => {
  it('test_un_seul_statut_filtre_cote_serveur', () => {
    expect(buildImportListParams({ page: 2, search: ' acme ', statuses: ['pending'] })).toEqual({
      page: 2,
      page_size: 25,
      search: 'acme',
      status: 'pending',
    })
    expect(buildImportListParams({ page: 1, search: '', statuses: ['pending', 'rejected'] })).toEqual({ page: 1, page_size: 25 })
  })

  it('test_plusieurs_statuts_filtres_sur_la_page', () => {
    const items = [{ status: 'pending' }, { status: 'validated' }, { status: 'rejected' }] as ImportItem[]
    expect(filterImportsByStatus(items, ['pending', 'rejected']).map((i) => i.status)).toEqual(['pending', 'rejected'])
    expect(filterImportsByStatus(items, ['pending'])).toHaveLength(3)
  })

  it('test_etat_d_extraction_prime_sur_le_statut', () => {
    expect(importState({ extraction_status: 'extracting', status: 'pending' })).toEqual({ label: 'Extraction en cours…', tone: 'info' })
    expect(importState({ extraction_status: 'error', status: 'pending' })?.tone).toBe('danger')
    expect(importState({ extraction_status: 'done', status: 'pending' })).toBeNull()
  })

  it('test_confiance_par_seuils', () => {
    expect(confidenceInfo('0.85')).toEqual({ label: '85 %', tone: 'success' })
    expect(confidenceInfo(0.5)).toEqual({ label: '50 %', tone: 'warning' })
    expect(confidenceInfo(0.49)).toEqual({ label: '49 %', tone: 'danger' })
    expect(confidenceInfo(null)).toEqual({ label: '', tone: 'neutral' })
  })

  it('test_quantite_absente_chaine_vide', () => {
    expect(formatQuantity('48.5')).toBe('48,5')
    expect(formatQuantity(null)).toBe('')
    expect(formatQuantity('')).toBe('')
  })

  it('test_type_de_document_vers_document_cree', () => {
    expect(docTypeToTarget('facture')).toBe('invoice')
    expect(docTypeToTarget('acompte')).toBe('invoice')
    expect(docTypeToTarget('pro_forma')).toBe('quote')
    expect(docTypeToTarget('bon_livraison')).toBe('order')
    expect(showOrderNumber('bon_commande')).toBe(false)
    expect(showOrderNumber('facture')).toBe(true)
  })
})

describe('import IA - correspondances avec un devis', () => {
  it('devis proposes : brouillons, envoyes, expires et acceptes', () => {
    expect(IMPORT_QUOTE_STATUSES).toBe('draft,sent,expired,accepted')
  })

  const lines = [
    iaLine(0, { extracted_reference: 'REF-1', extracted_designation: 'Peinture murale', extracted_unit_price: 18 }),
    iaLine(1, { extracted_designation: 'Pose de plinthes bois', extracted_unit_price: '12.40', extracted_quantity: '10' }),
    iaLine(2, { extracted_designation: 'Ligne inconnue', extracted_unit_price: 999 }),
  ]
  const quote = {
    id: 'q1',
    number: 'DV-2026-0007',
    lines: [
      quoteLine(0, { description: 'Plinthes bois posées', unit_price: '12', quantity: '10' }),
      quoteLine(1, { reference: 'ref-1 ', description: 'Peinture', unit_price: '18.50' }),
    ],
  }

  it('test_score_reference_mots_prix_quantite', () => {
    // reference identique (casse et espaces ignores) + prix a moins de 5 %
    expect(matchScore(lines[0], quote.lines[1])).toBeGreaterThanOrEqual(130)
    // aucun mot commun, prix eloigne
    expect(matchScore(lines[2], quote.lines[0])).toBe(0)
  })

  it('test_chaque_ligne_prend_la_meilleure_ligne_libre_sinon_saisie_libre', () => {
    const m = autoMatchQuoteLines(lines, quote)
    expect(m[0].subs[0]).toMatchObject({ source: 'quote_line', source_id: 'ql1', source_label: 'DV-2026-0007 L2', quote_id: 'q1', unit_price: 18.5 })
    expect(m[1].subs[0]).toMatchObject({ source: 'quote_line', source_id: 'ql0', quantity: 10, unit_price: 12 })
    expect(m[2].subs[0]).toMatchObject({ source: 'free', description: 'Ligne inconnue', unit_price: 999, quantity: 1, unit: 'u', vat_rate: 20 })
    expect(mappedCount(lines, m)).toBe(3)
  })

  it('test_une_ligne_de_devis_ne_sert_qu_une_fois', () => {
    const twins = [iaLine(0, { extracted_reference: 'A' }), iaLine(1, { extracted_reference: 'A' })]
    const m = autoMatchQuoteLines(twins, { id: 'q', number: 'DV', lines: [quoteLine(0, { reference: 'A' })] })
    expect(m[0].subs[0].source).toBe('quote_line')
    expect(m[1].subs[0].source).toBe('free')
  })
})

describe('import IA - lignes multiples par ligne IA', () => {
  const lines = [iaLine(0, { extracted_designation: 'Lot menuiserie', extracted_quantity: 3 }), iaLine(1, { extracted_designation: 'Transport' })]
  const product = { id: 'p1', reference: 'MEN-15', name: 'Fenêtre PVC', description: null, unit: null, unit_price: '612', vat_rate: '5.5' }

  it('test_plusieurs_sous_lignes_aplaties_dans_l_ordre', () => {
    let m = addSub({}, 0, makeCatalogSub(product, lines[0], false))
    m = addSub(m, 0, quoteResultToSub(quoteResult('q2', 'DV-2026-0002', 4)))
    m = addSub(m, 1, makeFreeSub(lines[1]))
    const flat = flattenMappings(lines, m)
    expect(flat.map((l) => l.source)).toEqual(['catalog', 'quote_line', 'free'])
    expect(flat[0]).toMatchObject({ product_id: 'p1', source_label: 'MEN-15', quantity: 3, unit: 'u', unit_price: 612, vat_rate: 5.5 })
    expect(flat[1]).toMatchObject({ source_label: 'DV-2026-0002 L5', quantity: 2, unit_price: 50, quote_id: 'q2' })
    expect(flat[0]).not.toHaveProperty('id')
  })

  it('test_retirer_la_derniere_sous_ligne_demappe_la_ligne', () => {
    const sub = makeFreeSub(lines[0])
    let m = addSub({}, 0, sub)
    m = updateSub(m, 0, sub.id, { quantity: 7 })
    expect(flattenMappings(lines, m)[0].quantity).toBe(7)
    m = removeSub(m, 0, sub.id)
    expect(m[0]).toEqual({ mapped: false, subs: [] })
    expect(flattenMappings(lines, m)).toEqual([])
    expect(resetLine(freeMappings(lines), 1)[1]).toEqual({ mapped: false, subs: [] })
  })

  it('test_ligne_de_devis_isolee_va_a_la_premiere_ligne_non_mappee', () => {
    const m = addSub({}, 0, makeFreeSub(lines[0]))
    expect(targetForQuoteLine(lines, m)).toBe(1)
    expect(targetForQuoteLine(lines, freeMappings(lines))).toBe(0)
    expect(targetForQuoteLine([], {})).toBeNull()
  })

  it('test_lignes_de_devis_groupees_par_devis', () => {
    const groups = groupQuoteLines([quoteResult('q1', 'DV-1', 0), quoteResult('q2', 'DV-2', 0), quoteResult('q1', 'DV-1', 1)])
    expect(groups.map((g) => [g.quoteNumber, g.lines.length])).toEqual([['DV-1', 2], ['DV-2', 1]])
  })
})

describe('import IA - charges utiles', () => {
  const mapped = flattenMappings([iaLine(0), iaLine(1), iaLine(2)], {
    0: { mapped: true, subs: [{ ...quoteResultToSub(quoteResult('q1', 'DV-1', 0)) }] },
    1: { mapped: true, subs: [quoteResultToSub(quoteResult('q2', 'DV-2', 3)), quoteResultToSub(quoteResult('q1', 'DV-1', 1))] },
    2: { mapped: true, subs: [makeFreeSub(iaLine(2, { extracted_designation: 'Libre' }))] },
  })

  it('test_quote_ids_uniques_transmis_a_la_validation', () => {
    expect(quoteIdsFromMapped(mapped)).toEqual(['q1', 'q2'])
    const payload = buildValidatePayload(FORM, { extracted_doc_type: 'facture' }, mapped)
    expect(payload.quote_ids).toEqual(['q1', 'q2'])
    expect(payload.target_type).toBe('order')
    expect(payload.client_id).toBe('c1')
    expect(payload.corrected_json.lignes).toHaveLength(4)
    expect(payload.corrected_json.lignes?.[0]).toEqual({
      position: 0,
      source: 'quote_line',
      source_id: 'q1-l0',
      description: 'Ligne 0',
      quantite: 2,
      unite: 'h',
      prix_unitaire_ht: 50,
      taux_tva: 20,
      remise_pourcent: 0,
      product_id: null,
    })
    expect(payload.corrected_json.document).toEqual({
      numero: 'CMD-42',
      date_emission: '2026-11-03',
      date_echeance: null,
      reference: null,
      numero_commande: null,
    })
  })

  it('test_validation_sans_devis_ni_type_choisi', () => {
    const free = flattenMappings([iaLine(0)], freeMappings([iaLine(0)]))
    const payload = buildValidatePayload({ ...FORM, docType: '', clientId: '' }, { extracted_doc_type: 'devis' }, free)
    expect(payload.quote_ids).toBeNull()
    expect(payload.target_type).toBe('quote')
    expect(payload.client_id).toBeNull()
    expect(buildValidatePayload(FORM, { extracted_doc_type: null }, null).corrected_json).not.toHaveProperty('lignes')
  })

  it('test_sauvegarde_automatique_avec_quote_id_si_lignes_mappees', () => {
    const patch = buildImportPatch({ ...FORM, docRef: 'REF' }, mapped)
    expect(patch).toMatchObject({ doc_type: 'bon_commande', client_id: 'c1', doc_number: 'CMD-42', reference: 'REF', doc_due_date: undefined })
    expect(patch.corrected_json?.lignes[1]).toMatchObject({ position: 1, quote_id: 'q2', source_id: 'q2-l3' })
    expect(buildImportPatch(FORM, [])).not.toHaveProperty('corrected_json')
  })

  it('test_formulaire_initialise_depuis_l_extraction', () => {
    const d = { extracted_doc_type: 'facture', client_id: null, extracted_doc_number: 'F-1', extracted_doc_date: '2026-10-01', extracted_doc_due_date: null, extracted_reference: 'R', extracted_order_number: 'BC-9' } as ImportItem
    expect(importToForm(d)).toEqual({ docType: 'facture', clientId: '', docNumber: 'F-1', docDate: '2026-10-01', docDueDate: '', docRef: 'R', docOrderNumber: 'BC-9' })
  })
})

describe('import IA - import dans le catalogue', () => {
  const lines = [iaLine(0), iaLine(1), { ...iaLine(2), id: undefined }]

  it('test_actions_par_identifiant_de_ligne', () => {
    const actions = initLineActions(lines)
    expect(actions).toEqual([{ lineId: 'il0', action: 'create_client' }, { lineId: 'il1', action: 'create_client' }])
    const all = setAllActions([{ ...actions[0], action: 'link_existing', existingProductId: 'p1', productLabel: 'X' }, actions[1]], 'create_catalog')
    expect(all).toEqual([{ lineId: 'il0', action: 'create_catalog' }, { lineId: 'il1', action: 'create_catalog' }])
  })

  it('test_lien_existant_exige_un_article', () => {
    expect(canImportToCatalog([{ lineId: 'a', action: 'link_existing' }])).toBe(false)
    expect(canImportToCatalog([{ lineId: 'a', action: 'link_existing', existingProductId: 'p' }])).toBe(true)
    expect(canImportToCatalog([])).toBe(false)
  })

  it('test_charge_utile_import_catalogue', () => {
    expect(
      buildCatalogImportPayload('', [
        { lineId: 'a', action: 'link_existing', existingProductId: 'p9' },
        { lineId: 'b', action: 'skip', existingProductId: 'ignored' },
      ]),
    ).toEqual({
      client_id: null,
      line_actions: [
        { line_id: 'a', action: 'link_existing', existing_product_id: 'p9' },
        { line_id: 'b', action: 'skip', existing_product_id: undefined },
      ],
    })
  })

  it('test_meilleure_suggestion_par_ligne', () => {
    expect(
      bestSuggestions([
        { line_id: 'a', import_action: 'pending', suggestions: [{ product_id: 'p1', product_name: 'Proche', score: 0.5 }, { product_id: 'p2', product_name: 'Exact', score: 1 }] },
        { line_id: 'b', import_action: 'create_client', matched_product_id: 'p3' },
        { line_id: 'c', import_action: 'pending', suggestions: [] },
      ]),
    ).toEqual({ a: { productId: 'p2', productName: 'Exact' } })
    expect(bestSuggestions(undefined)).toEqual({})
  })
})
