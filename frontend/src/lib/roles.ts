// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

/** Registre unique des libelles de role (P5). */
export const ROLE_LABELS: Readonly<Record<string, string>> = {
  owner: 'Propriétaire',
  admin: 'Administrateur',
  accountant: 'Comptable',
  commercial: 'Commercial',
  employee: 'Employé',
  custom: 'Personnalisé',
  member: 'Membre',
}

/** '' si absent ; cle inconnue : premiere lettre en capitale. */
export function roleLabel(role: string | null | undefined): string {
  if (!role) return ''
  return ROLE_LABELS[role] ?? role.charAt(0).toUpperCase() + role.slice(1)
}
