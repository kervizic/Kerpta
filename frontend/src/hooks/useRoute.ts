// Kerpta - Navigation programmatique via TanStack Router
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { router } from '@/router'

/** Navigation programmatique via TanStack Router ; ignoreBlocker : sans la garde de modification (N6). */
export function navigate(to: string, { ignoreBlocker }: { ignoreBlocker?: boolean } = {}): void {
  void router.navigate({ to, ignoreBlocker })
}
