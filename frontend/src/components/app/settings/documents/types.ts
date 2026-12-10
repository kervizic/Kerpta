// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

/** Suivi de sauvegarde partage par la page (indicateur dans l'en-tete). */
export type Track = <T>(promise: Promise<T>) => Promise<T | undefined>
