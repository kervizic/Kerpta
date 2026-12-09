// Kerpta — Application comptable web française
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

/**
 * Styles partagés pour les champs de formulaire.
 * Utiliser ces constantes partout pour garantir une hauteur uniforme.
 *
 * PONT TEMPORAIRE (refonte UI, docs/Agent/19 - Refonte UI.md) : les classes
 * s'appuient uniquement sur les tokens du theme (index.css). Ce fichier
 * disparait a l'etape 7, remplace par le kit de blocs.
 */

/** Champ de formulaire standard (header / sections) — hauteur fixe 38px */
export const INPUT = 'w-full h-[38px] px-3 py-2 text-sm text-foreground bg-card border border-input placeholder:text-muted-foreground rounded-lg focus:outline-hidden focus:ring-2 focus:ring-ring transition'

/** Select de formulaire standard — même hauteur et même fond que INPUT */
export const SELECT = INPUT

/** Champ de ligne de document (table inline : devis, factures) — hauteur fixe 30px */
export const LINE_INPUT = 'w-full h-[30px] px-2 py-1 text-xs text-foreground bg-card border border-input placeholder:text-muted-foreground rounded-sm focus:outline-hidden focus:ring-1 focus:ring-ring'

/** Select de ligne de document — même hauteur et même fond que LINE_INPUT */
export const LINE_SELECT = LINE_INPUT

/** Label de ligne de document (plus petit que LABEL, pour les editeurs inline) */
export const LINE_LABEL = 'text-[10px] text-muted-foreground mb-0.5 block'

// ─── Boutons ──────────────────────────────────────────────────────────────

/** Bouton principal (outlined kerpta) — utiliser pour toutes les actions principales */
export const BTN = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition disabled:opacity-50 border border-primary text-brand-fg bg-card hover:bg-brand-bg'

/** Bouton principal petit (xs) */
export const BTN_SM = 'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition disabled:opacity-50 border border-primary text-brand-fg bg-card hover:bg-brand-bg'

/** Bouton secondaire (neutre, pour annuler, fermer) */
export const BTN_SECONDARY = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition disabled:opacity-50 border border-input text-foreground bg-card hover:bg-accent hover:text-accent-foreground'

/** Bouton danger (rouge, pour supprimer) */
export const BTN_DANGER = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg transition disabled:opacity-50 border border-destructive text-danger-fg bg-card hover:bg-danger-bg'

/** Bouton danger petit */
export const BTN_DANGER_SM = 'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition disabled:opacity-50 border border-destructive text-danger-fg bg-card hover:bg-danger-bg'

/** Bouton texte kerpta (lien, action secondaire inline) */
export const BTN_LINK = 'text-[10px] text-brand-fg hover:underline underline-offset-2 transition inline-flex items-center gap-0.5'

/** Bouton texte gris (reinitialiser, annuler discret) */
export const BTN_LINK_GRAY = 'text-[10px] text-muted-foreground hover:text-foreground transition inline-flex items-center gap-1'

/** Bouton icone fermeture (X dans les modales, overlays) */
export const BTN_CLOSE = 'p-1.5 rounded-lg hover:bg-accent transition text-muted-foreground hover:text-foreground'

// ─── Overlays ─────────────────────────────────────────────────────────────

/** Backdrop d'overlay (fond semi-transparent) */
export const OVERLAY_BACKDROP = 'fixed inset-0 z-50 flex items-start justify-center bg-black/30 overflow-y-auto overscroll-contain'

/** Panel d'overlay (le contenu blanc/sombre) */
export const OVERLAY_PANEL = 'relative w-full mx-2 md:mx-6 max-w-5xl mt-2 md:mt-8 mb-2 md:mb-8 bg-card rounded-2xl shadow-xl dark:shadow-black/50 overflow-hidden'

/** Header sticky d'overlay */
export const OVERLAY_HEADER = 'sticky top-0 z-10 flex items-center justify-between px-4 md:px-6 py-3 bg-card border-b border-border'

// ─── Cards / Containers ──────────────────────────────────────────────────

/** Card blanche standard (liste, section) */
export const CARD = 'bg-card border border-border rounded-xl'

/** Section de formulaire avec titre */
export const SECTION = 'bg-card border border-border rounded-xl p-4 md:p-6'

/** Label de formulaire */
export const LABEL = 'block text-xs font-semibold text-muted-foreground mb-1'

// ─── Badges ───────────────────────────────────────────────────────────────

/** Textarea multi-lignes (notes, mentions legales, pied de page) */
export const TEXTAREA = 'w-full px-3 py-2 text-sm text-foreground bg-card border border-input placeholder:text-muted-foreground rounded-lg focus:outline-hidden focus:ring-2 focus:ring-ring transition resize-y'

/** Dropdown menu positionne (autocomplete, suggestions) */
export const DROPDOWN = 'absolute z-50 top-full left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-lg max-h-72 overflow-y-auto'

/** Badge compteur (notification, filtre actif) */
export const BADGE_COUNT = 'bg-primary text-primary-foreground text-[9px] font-bold rounded-full flex items-center justify-center'

// ─── Landing page ───────────────────────────────────────────────────────

/** Bouton CTA landing page (outlined kerpta avec shadow) */
export const BTN_LANDING = 'inline-flex items-center justify-center gap-2 rounded-xl border border-primary text-brand-fg font-semibold transition-all bg-card hover:bg-brand-bg shadow-lg shadow-primary/15 hover:shadow-primary/30'
