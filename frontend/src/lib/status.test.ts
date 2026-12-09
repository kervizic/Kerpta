// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { STATUS_REGISTRY, getStatus, statusOptions, type DocumentKind } from './status'

describe('status - registre unique', () => {
  it('test_brouillon_toujours_neutre', () => {
    for (const kind of ['quote', 'invoice', 'execution', 'contract'] as DocumentKind[]) {
      expect(getStatus(kind, 'draft')).toEqual({ label: 'Brouillon', tone: 'neutral' })
    }
  })

  it('test_envoye_en_info', () => {
    expect(getStatus('quote', 'sent').tone).toBe('info')
    expect(getStatus('invoice', 'sent').tone).toBe('info')
  })

  it('test_valide_accepte_paye_actif_en_succes', () => {
    expect(getStatus('quote', 'accepted').tone).toBe('success')
    expect(getStatus('invoice', 'validated').tone).toBe('success')
    expect(getStatus('invoice', 'paid').tone).toBe('success')
    expect(getStatus('contract', 'active').tone).toBe('success')
    expect(getStatus('execution', 'validated').tone).toBe('success')
    expect(getStatus('import', 'validated').tone).toBe('success')
  })

  it('test_partiel_expire_en_attente_en_avertissement', () => {
    expect(getStatus('invoice', 'partial').tone).toBe('warning')
    expect(getStatus('quote', 'expired').tone).toBe('warning')
    expect(getStatus('import', 'pending').tone).toBe('warning')
  })

  it('test_refuse_en_retard_resilie_en_danger', () => {
    expect(getStatus('quote', 'refused').tone).toBe('danger')
    expect(getStatus('invoice', 'overdue').tone).toBe('danger')
    expect(getStatus('contract', 'terminated').tone).toBe('danger')
    expect(getStatus('import', 'rejected').tone).toBe('danger')
  })

  it('test_annule_neutre_attenue', () => {
    expect(getStatus('invoice', 'cancelled')).toEqual({ label: 'Annulée', tone: 'neutral', muted: true })
    expect(getStatus('contract', 'cancelled')).toEqual({ label: 'Annulé', tone: 'neutral', muted: true })
  })

  it('test_libelles_accentues', () => {
    expect(getStatus('execution', 'invoiced').label).toBe('Facturé')
    expect(getStatus('import', 'rejected').label).toBe('Rejeté')
  })

  it('test_statut_inconnu_reste_lisible', () => {
    expect(getStatus('quote', 'archived')).toEqual({ label: 'archived', tone: 'neutral' })
    expect(getStatus('quote', 'toString')).toEqual({ label: 'toString', tone: 'neutral' })
  })

  it('test_options_de_filtre', () => {
    expect(statusOptions('quote')).toEqual([
      { value: 'draft', label: 'Brouillon' },
      { value: 'sent', label: 'Envoyé' },
      { value: 'accepted', label: 'Accepté' },
      { value: 'refused', label: 'Refusé' },
      { value: 'expired', label: 'Expiré' },
    ])
  })

  it('test_chaque_type_de_document_a_un_registre', () => {
    expect(Object.keys(STATUS_REGISTRY).sort()).toEqual(['contract', 'execution', 'import', 'invoice', 'quote'])
  })
})
