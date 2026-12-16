// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Cache des requetes (docs/usine/fluidite/plan.md, contrat 1) : cle du detail
// d'un objet, objet lu dans les listes en cache de la meme societe, decision de
// preparation au survol. Fonctions pures.

import type { QueryKey } from '@tanstack/react-query'

export type CacheEntry = readonly [QueryKey, unknown]
export type DetailRoot = 'quotes' | 'invoices' | 'clients'
export const PREFETCH_FRESH_MS = 30_000

/** [root, org, 'detail', id] : la cle que lisent useQuote, useInvoice, useClient et la preparation au survol. */
export function detailKey(root: DetailRoot, org: string | null, id: string): QueryKey {
  return [root, org, 'detail', id]
}

/**
 * Objet `id` trouve dans une entree [root, org, ...] autre que 'detail' : `data.items`
 * (listes, tableau de bord) ou `data` tableau (options de clients). null si org null,
 * autre societe, ou absent.
 */
export function findListed<T extends { id: string }>(
  entries: readonly CacheEntry[],
  root: DetailRoot,
  org: string | null,
  id: string,
): T | null {
  if (!org) return null
  for (const [key, data] of entries) {
    if (key[0] !== root || key[1] !== org || key[2] === 'detail') continue
    const items: unknown = Array.isArray(data) ? data : (data as { items?: unknown } | undefined)?.items
    if (!Array.isArray(items)) continue
    const found = items.find((item: { id?: unknown } | null) => item?.id === id)
    if (found) return found as T
  }
  return null
}

/** Faux hors connexion ; faux si la donnee a moins de 30 s ; vrai sinon (absente comprise). */
export function shouldPrefetch({ offline, updatedAt, now }: { offline: boolean; updatedAt: number | undefined; now: number }): boolean {
  if (offline) return false
  return !updatedAt || now - updatedAt >= PREFETCH_FRESH_MS
}

/** Retire `ids` de `items`, `total` diminue du nombre reellement retire ; undefined -> undefined. */
export function withoutRows<T extends { items: { id: string }[]; total: number }>(data: T | undefined, ids: readonly string[]): T | undefined {
  if (!data) return data
  const items = data.items.filter((item) => !ids.includes(item.id))
  return { ...data, items, total: data.total - (data.items.length - items.length) }
}

/** Fusion superficielle d'un PATCH dans une fiche. */
export function withPatch<T extends object>(data: T | undefined, patch: Record<string, unknown>): T | undefined {
  return data && { ...data, ...patch }
}

/** Fusion superficielle d'un PATCH dans l'element `id` d'une liste (contacts). */
export function withItemPatch<T extends { id: string }>(items: T[] | undefined, id: string, patch: Record<string, unknown>): T[] | undefined {
  return items?.map((item) => (item.id === id ? { ...item, ...patch } : item))
}

/** Version recue du serveur dans cet onglet : pas une donnee de remplacement, et recue apres le demarrage de l'onglet. */
export function isConfirmed({ updatedAt, tabStartedAt, isPlaceholder }: { updatedAt: number; tabStartedAt: number; isPlaceholder: boolean }): boolean {
  return !isPlaceholder && updatedAt >= tabStartedAt
}
