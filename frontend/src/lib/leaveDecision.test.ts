// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Garde de modification, partie decision (docs/usine/navigation/spec.md, CA2.8 et N6).

import { describe, expect, it } from 'vitest'
import { leaveDecision, type LeaveAnswer } from './navigation'

/** Tentative de quitter `from` vers `to` : adresse obtenue et nombre de questions posees. */
function attempt(dirty: boolean, answer: LeaveAnswer, from = '/app/devis/Q1', to = '/app/devis') {
  let questions = 0
  let decision = leaveDecision(dirty)
  if (decision === 'ask') {
    questions += 1
    decision = leaveDecision(dirty, answer)
  }
  return { address: decision === 'leave' ? to : from, questions }
}

describe('navigation - decision de la garde de modification (CA2.8)', () => {
  it('test_ecran_modifie_demande', () => {
    expect(leaveDecision(true)).toBe('ask')
  })

  it('test_rester_laisse_l_adresse', () => {
    expect(leaveDecision(true, 'rester')).toBe('stay')
    expect(attempt(true, 'rester')).toEqual({ address: '/app/devis/Q1', questions: 1 })
  })

  it('test_quitter_sans_enregistrer_poursuit', () => {
    expect(leaveDecision(true, 'quitter')).toBe('leave')
    expect(attempt(true, 'quitter')).toEqual({ address: '/app/devis', questions: 1 })
  })

  it('test_ecran_non_modifie_sans_question', () => {
    expect(leaveDecision(false)).toBe('leave')
    expect(leaveDecision(false, 'rester')).toBe('leave')
    expect(attempt(false, 'rester')).toEqual({ address: '/app/devis', questions: 0 })
  })
})
