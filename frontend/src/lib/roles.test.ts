// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { roleLabel } from './roles'

describe('roles', () => {
  it('test_libelles_des_roles_du_registre_unique', () => {
    expect(roleLabel('owner')).toBe('Propriétaire')
    expect(roleLabel('accountant')).toBe('Comptable')
    expect(roleLabel('commercial')).toBe('Commercial')
    expect(roleLabel('employee')).toBe('Employé')
    expect(roleLabel('custom')).toBe('Personnalisé')
  })

  it('test_role_inconnu_en_majuscule_initiale', () => {
    expect(roleLabel('auditeur')).toBe('Auditeur')
  })

  it('test_role_absent_libelle_vide', () => {
    expect(roleLabel('')).toBe('')
    expect(roleLabel(null)).toBe('')
    expect(roleLabel(undefined)).toBe('')
  })
})
