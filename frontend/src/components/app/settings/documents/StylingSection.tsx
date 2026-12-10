// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Style detaille du theme d'impression actif : tailles et graisses, couleurs,
// bordures, libelles, sections visibles des devis, espacements. Chaque valeur
// est enregistree aussitot (PATCH partiel), « Réinitialiser » remet la valeur
// par defaut. Les couleurs sont des donnees des PDF.

import { Info } from 'lucide-react'
import { ColorInput, CommitInput, Disclosure, Section, SelectInput, SettingRow, Skeleton, SwitchInput, SwitchList } from '@/components/blocks'
import { useDocumentStyling, useSaveDocumentStyling } from '@/hooks/useDocumentSettings'
import {
  BORDER_FIELDS,
  COLOR_PICKER_FALLBACK,
  BORDER_WIDTH_OPTIONS,
  COLOR_FIELDS,
  COLUMN_LABEL_FIELDS,
  FONT_SIZE_FIELDS,
  FONT_SIZE_OPTIONS,
  FONT_WEIGHT_OPTIONS,
  SECTION_FIELDS,
  SPACING_GROUPS,
  borderState,
  themeLabel,
  themePatch,
  type DocumentStyling,
  type ThemeVisuals,
} from '@/lib/documentSettings'
import type { Track } from './types'

const SIZES = FONT_SIZE_OPTIONS.map((s) => ({ value: String(s), label: `${s} pt` }))
const WEIGHTS = FONT_WEIGHT_OPTIONS.map((w) => ({ value: String(w.value), label: w.label }))
const LABEL_GROUPS = ['Dates et references', 'Colonnes du tableau', 'Sections du bas']

export function StylingSection({ theme, track }: { theme: string; track: Track }) {
  const query = useDocumentStyling()
  const save = useSaveDocumentStyling()
  const styling = query.data
  const patch = (p: Partial<Record<keyof DocumentStyling, unknown>>) => void track(save.mutateAsync(p))
  const visuals: Partial<ThemeVisuals> = styling?.themes?.[theme] ?? {}
  const setTheme = (group: keyof ThemeVisuals, key: string, value: string | number) => patch(themePatch(theme, group, key, value))

  return (
    <Section
      title={`Style du document : ${themeLabel(theme)}`}
      description="Tailles de texte, graisses, couleurs, bordures, libellés et sections visibles sur les PDF du style d'impression choisi."
    >
      {query.isLoading || !styling ? (
        <Skeleton rows={6} />
      ) : (
        <div className="flex flex-col gap-4">
          <Disclosure label="Tailles de texte et graisses">
            <div className="divide-y divide-border">
              {FONT_SIZE_FIELDS.map((f) => {
                const size = visuals.font_sizes?.[f.key]
                const weight = f.weightKey ? visuals.font_weights?.[f.weightKey] : undefined
                return (
                  <SettingRow
                    key={f.weightKey ?? f.key}
                    label={f.label}
                    modified={size !== undefined || weight !== undefined}
                    onReset={() => {
                      setTheme('font_sizes', f.key, 9)
                      if (f.weightKey) setTheme('font_weights', f.weightKey, 400)
                    }}
                  >
                    <SelectInput aria-label={`${f.label} : taille`} options={SIZES} value={String(size ?? 9)} onValueChange={(v) => setTheme('font_sizes', f.key, parseInt(v))} />
                    {f.weightKey && (
                      <SelectInput aria-label={`${f.label} : graisse`} options={WEIGHTS} value={String(weight ?? 400)} onValueChange={(v) => setTheme('font_weights', f.weightKey!, parseInt(v))} />
                    )}
                  </SettingRow>
                )
              })}
            </div>
          </Disclosure>
          <Disclosure label="Couleurs">
            <div className="divide-y divide-border">
              {COLOR_FIELDS.map((c) => {
                const value = visuals.colors?.[c.key] || ''
                return (
                  <SettingRow key={c.key} label={c.label} modified={Boolean(value)} onReset={() => setTheme('colors', c.key, '')}>
                    <ColorInput label={c.label} value={value} fallback={COLOR_PICKER_FALLBACK.text} placeholder="Défaut du thème" onCommit={(v) => setTheme('colors', c.key, v)} />
                  </SettingRow>
                )
              })}
            </div>
          </Disclosure>
          <Disclosure label="Bordures et traits">
            <div className="divide-y divide-border">
              {BORDER_FIELDS.map((f) => {
                const { def, value, modified } = borderState(f, theme, visuals.borders)
                const reset = () => setTheme('borders', f.key, def)
                return (
                  <SettingRow key={f.key} label={f.label} modified={modified} onReset={reset}>
                    {f.type === 'color' && (
                      <ColorInput label={f.label} value={String(value)} fallback={COLOR_PICKER_FALLBACK.border} placeholder="Aucun" onCommit={(v) => setTheme('borders', f.key, v)} />
                    )}
                    {f.type === 'width' && (
                      <SelectInput aria-label={f.label} options={BORDER_WIDTH_OPTIONS} value={String(value)} onValueChange={(v) => setTheme('borders', f.key, parseFloat(v))} />
                    )}
                    {f.type === 'toggle' && (
                      <SwitchInput label={value ? 'Oui' : 'Non'} checked={Boolean(value)} onCheckedChange={(on) => setTheme('borders', f.key, on ? 1 : 0)} />
                    )}
                  </SettingRow>
                )
              })}
            </div>
          </Disclosure>
          <Disclosure label="Libellés">
            <div className="flex flex-col gap-4">
              {LABEL_GROUPS.map((group) => (
                <Section key={group} title={group}>
                  <div className="divide-y divide-border">
                    {COLUMN_LABEL_FIELDS.filter((f) => f.group === group).map((f) => {
                      const current = styling.column_labels[f.key]
                      return (
                        <SettingRow
                          key={f.key}
                          label={f.defaultLabel}
                          modified={(current ?? '') !== '' && current !== f.defaultLabel}
                          onReset={() => patch({ column_labels: { [f.key]: f.defaultLabel } })}
                        >
                          <CommitInput
                            aria-label={f.defaultLabel}
                            value={current ?? f.defaultLabel}
                            placeholder={f.defaultLabel}
                            maxLength={30}
                            onCommit={(v) => patch({ column_labels: { [f.key]: v } })}
                          />
                        </SettingRow>
                      )
                    })}
                  </div>
                </Section>
              ))}
            </div>
          </Disclosure>
          <Disclosure label="Sections visibles (devis)">
            <SwitchList
              options={SECTION_FIELDS.map((s) => ({
                key: s.key,
                label: s.label,
                checked: styling.show_sections_quotes[s.key] !== false,
              }))}
              onToggle={(key, checked) => patch({ show_sections_quotes: { [key]: checked } })}
            />
            <p className="text-caption text-muted-foreground">Les factures affichent toujours toutes les sections (obligation légale).</p>
          </Disclosure>
          <Disclosure label="Espacement et marges">
            <div className="flex flex-col gap-4">
              {SPACING_GROUPS.map((g) => (
                <Section key={g.group} title={g.group} description={g.hint}>
                  <div className="divide-y divide-border">
                    {g.fields.map((f) => {
                      const value = styling.spacing[f.key]
                      return (
                        <SettingRow
                          key={f.key}
                          label={`${f.label} (${f.unit})`}
                          description={f.hint}
                          modified={value !== undefined && value !== f.def}
                          onReset={() => patch({ spacing: { [f.key]: f.def } })}
                        >
                          <CommitInput
                            type="number"
                            inputMode="numeric"
                            aria-label={f.label}
                            min={0}
                            max={300}
                            value={String(value ?? f.def)}
                            onCommit={(v) => patch({ spacing: { [f.key]: parseInt(v) || f.def } })}
                          />
                        </SettingRow>
                      )
                    })}
                  </div>
                </Section>
              ))}
              <p className="flex gap-2 text-caption text-muted-foreground">
                <Info className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                Norme AFNOR NF Z 10-011 : le bloc client est ancré à 40 mm du haut et 105 mm du bord gauche de la page (fenêtre
                d'enveloppe). Ces positions s'ajustent automatiquement quand vous modifiez les marges de la page.
              </p>
            </div>
          </Disclosure>
        </div>
      )}
    </Section>
  )
}
