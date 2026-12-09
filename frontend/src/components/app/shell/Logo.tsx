// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Logotype KERPTA (police Sarpanch, reservee au logo).

export function Logo() {
  return (
    <a href="/" aria-label="Kerpta, accueil" className="inline-flex rounded-sm font-sarpanch text-display leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="text-muted-foreground">KER</span>
      <span className="text-primary">PTA</span>
    </a>
  )
}
