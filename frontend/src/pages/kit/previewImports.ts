// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Apercu /kit : routes de l'Import IA simulees en memoire (liste, detail,
// sauvegarde, validation, rejet, suppression, import catalogue, suggestions,
// fichier source). Aucune donnee reelle, aucun appel reseau.

import type { CatalogSuggestionEntry, ImportItem, ImportLine } from '@/lib/imports'
import { KIT_CLIENT_OPTIONS } from '../KitPageData'

type Params = Record<string, unknown> | undefined

function line(position: number, designation: string, reference: string | null, quantity: number, unit: string, price: number, vat: number, confidence: number): ImportLine {
  return {
    id: `il-${position}`,
    position,
    extracted_designation: designation,
    extracted_description: null,
    extracted_reference: reference,
    extracted_quantity: String(quantity),
    extracted_unit: unit,
    extracted_unit_price: String(price),
    extracted_vat_rate: String(vat),
    extracted_total_ht: String(Math.round(quantity * price * 100) / 100),
    match_confidence: String(confidence),
    match_status: 'pending',
    import_action: 'pending',
  }
}

const BASE: Omit<ImportItem, 'id' | 'source_filename' | 'status' | 'extraction_status' | 'created_at'> = {
  source_file_url: 's3://apercu/document.pdf',
  extracted_doc_type: 'bon_commande',
  extracted_emetteur_name: 'SARL Atelier Dupuis',
  extracted_emetteur_siret: '81234567800015',
  extracted_emetteur_siren: '812345678',
  extracted_emetteur_tva: 'FR52812345678',
  extracted_emetteur_address: '12 rue des Menuisiers, 35000 Rennes',
  extracted_destinataire_name: 'Atelier Martin Rénovation',
  extracted_destinataire_siret: null,
  extracted_destinataire_siren: null,
  extracted_destinataire_tva: null,
  extracted_destinataire_address: '3 place du Marché, 35400 Saint-Malo',
  extracted_doc_number: 'CMD-2026-118',
  extracted_doc_date: '2026-11-28',
  extracted_doc_due_date: null,
  extracted_reference: 'Chantier Rance',
  extracted_order_number: null,
  extracted_total_ht: '2577.56',
  extracted_total_tva: '369.67',
  extracted_total_ttc: '2947.23',
  extracted_iban: null,
  extracted_payment_mode: 'Virement à 30 jours',
  extracted_currency: 'EUR',
  extracted_json: { document: { numero: 'CMD-2026-118' }, lignes: 4 },
  prompt_sent: 'Extrais les données de ce document au format Factur-X (JSON).',
  confidence: '0.86',
  model_used: 'paddleocr-vl + qwen2.5-vl',
  tokens_in: 3120,
  tokens_out: 845,
  extraction_duration_ms: 9400,
  error_message: null,
  target_type: null,
  client_id: KIT_CLIENT_OPTIONS[1].value,
  lines: [
    line(0, "Main d'oeuvre qualifiée", 'MO-01', 12, 'h', 55, 20, 0.92),
    line(1, 'Peinture acrylique satinée 2 couches', 'PEI-12', 48.5, 'm2', 18.5, 10, 0.81),
    line(2, 'Isolation laine verre 200mm', null, 30, 'm2', 32.4, 5.5, 0.64),
    line(3, 'Evacuation gravats', null, 1, 'forfait', 180, 20, 0.42),
  ],
}

function makeImports(): ImportItem[] {
  const at = (d: number, h: number) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:14:00Z`
  return [
    { ...BASE, id: 'imp1', source_filename: 'commande-atelier-dupuis.pdf', status: 'pending', extraction_status: 'done', created_at: at(9, 9) },
    { ...BASE, id: 'imp2', source_filename: 'scan-bon-livraison.jpg', status: 'pending', extraction_status: 'extracting', created_at: at(10, 8), lines: [] },
    {
      ...BASE, id: 'imp3', source_filename: 'facture-point-p-novembre.pdf', status: 'validated', extraction_status: 'done', created_at: at(4, 14),
      extracted_doc_type: 'facture', extracted_destinataire_name: 'Point P Rennes', confidence: '0.95', extracted_total_ttc: '1240.80',
    },
    {
      ...BASE, id: 'imp4', source_filename: 'devis-concurrent.png', status: 'rejected', extraction_status: 'done', created_at: at(2, 11),
      extracted_doc_type: 'devis', extracted_destinataire_name: 'Garage du Centre', confidence: '0.38', extracted_total_ttc: '560.00',
    },
    {
      ...BASE, id: 'imp5', source_filename: 'photo-floue.jpg', status: 'pending', extraction_status: 'error', created_at: at(1, 16),
      error_message: 'Le modèle n’a pas pu lire le document (image trop floue).', confidence: null, extracted_doc_type: null,
      extracted_destinataire_name: null, extracted_total_ttc: null, lines: [],
    },
  ]
}

/** Fichier source simule : une page SVG lisible dans le cadre d'apercu. */
function fakeFile(name: string): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="595" height="842" viewBox="0 0 595 842">
<rect width="595" height="842" fill="white"/>
<text x="48" y="80" font-family="sans-serif" font-size="22" fill="black">BON DE COMMANDE CMD-2026-118</text>
<text x="48" y="112" font-family="sans-serif" font-size="13" fill="dimgray">SARL Atelier Dupuis, 12 rue des Menuisiers, 35000 Rennes</text>
<text x="48" y="170" font-family="sans-serif" font-size="13" fill="black">Main d'oeuvre qualifiée       12 h      55,00</text>
<text x="48" y="196" font-family="sans-serif" font-size="13" fill="black">Peinture acrylique satinée   48,5 m2   18,50</text>
<text x="48" y="222" font-family="sans-serif" font-size="13" fill="black">Isolation laine verre 200mm   30 m2     32,40</text>
<text x="48" y="248" font-family="sans-serif" font-size="13" fill="black">Evacuation gravats            1 forfait 180,00</text>
<text x="48" y="320" font-family="sans-serif" font-size="15" fill="black">Total TTC : 2 947,23 EUR</text>
<text x="48" y="800" font-family="sans-serif" font-size="11" fill="dimgray">Aperçu fictif : ${name}</text>
</svg>`
  return new Blob([svg], { type: 'image/svg+xml' })
}

export function createImportsPreview(notice: (title: string) => void) {
  const imports = new Map<string, ImportItem>(makeImports().map((i) => [i.id, i]))

  function list(params: Params) {
    const q = String(params?.search ?? '').toLowerCase()
    const status = String(params?.status ?? '')
    const rows = [...imports.values()]
      .filter((i) => !status || i.status === status)
      .filter((i) => !q || [i.source_filename, i.extracted_destinataire_name, i.extracted_emetteur_name, i.extracted_doc_number].some((v) => (v ?? '').toLowerCase().includes(q)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    const size = Number(params?.page_size ?? 25)
    const page = Number(params?.page ?? 1)
    return { items: rows.slice((page - 1) * size, page * size), total: rows.length }
  }

  /** undefined : route non geree ici. */
  function get(url: string, params: Params): unknown {
    if (url === '/imports') return list(params)
    const sugg = /^\/imports\/([^/]+)\/catalog-suggestions$/.exec(url)
    if (sugg) {
      const entries: CatalogSuggestionEntry[] = (imports.get(sugg[1])?.lines ?? []).map((l) => ({
        line_id: l.id as string,
        import_action: 'pending',
        matched_product_id: null,
        suggestions: l.extracted_reference ? [{ product_id: l.extracted_reference === 'MO-01' ? 'p1' : 'p3', product_name: l.extracted_reference === 'MO-01' ? "Main-d'œuvre qualifiée" : 'Peinture acrylique satinée', score: 1 }] : [],
      }))
      return entries
    }
    const one = /^\/imports\/([^/]+)$/.exec(url)
    if (one) return imports.get(one[1]) ?? Promise.reject(new Error('introuvable'))
    return undefined
  }

  function post(url: string): unknown {
    const action = /^\/imports\/([^/]+)\/(validate|reject|catalog)$/.exec(url)
    if (!action) return undefined
    const item = imports.get(action[1])
    if (!item) return Promise.reject(new Error('introuvable'))
    if (action[2] === 'validate') {
      imports.set(item.id, { ...item, status: 'validated' })
      notice('Document créé (simulation)')
    } else if (action[2] === 'reject') {
      imports.set(item.id, { ...item, status: 'rejected' })
    }
    return { status: 'ok' }
  }

  function patch(url: string): boolean {
    return /^\/imports\/[^/]+$/.test(url)
  }

  function remove(url: string): boolean {
    const one = /^\/imports\/([^/]+)$/.exec(url)
    if (!one) return false
    imports.delete(one[1])
    return true
  }

  function blob(url: string): Blob | undefined {
    const file = /^\/imports\/([^/]+)\/file$/.exec(url)
    return file ? fakeFile(imports.get(file[1])?.source_filename ?? 'document') : undefined
  }

  return { get, post, patch, remove, blob }
}
