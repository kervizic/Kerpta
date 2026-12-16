// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Mention de la barre du haut (docs/usine/fluidite/spec.md, B2.7, D14) : date de
// la donnee de l'ecran hors connexion, ou apres 2 s sans confirmation du serveur.

import { useEffect, useState } from 'react'
import { connectionMention, MENTION_DELAY_MS } from '@/lib/connection'
import { useConnectionStore, useOffline } from '@/stores/connectionStore'

export function ConnectionMention() {
  const offline = useOffline()
  const screen = useConnectionStore((s) => s.screen)
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    setWaited(false)
    if (!screen || screen.confirmed) return
    const timer = setTimeout(() => setWaited(true), MENTION_DELAY_MS)
    return () => clearTimeout(timer)
  }, [screen])
  const text = connectionMention({
    offline,
    updatedAt: screen?.updatedAt ?? null,
    confirmed: screen?.confirmed ?? true,
    waitedMs: waited ? MENTION_DELAY_MS : 0,
  })
  return text ? <span role="status" className="ml-auto truncate text-caption text-muted-foreground">{text}</span> : null
}
