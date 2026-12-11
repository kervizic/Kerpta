// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Controles de saisie du kit, sur les composants @fluid. Places dans un
// <Field>, ils prennent son id ; ailleurs, passer id ou aria-label.

import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput as FluidComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { DatePicker } from '@/components/ui/date-picker'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { parseISODate, toISODate } from './Money'
import { useFieldId } from './Field'
import { FIELD_FOCUS_RING } from './tokens'

export interface Option {
  value: string
  label: string
}

type InputProps = ComponentPropsWithoutRef<typeof Input>

// ── Texte et nombre ──────────────────────────────────────────────────────────

export const TextInput = forwardRef<HTMLInputElement, InputProps>(({ id, className, ...props }, ref) => (
  <Input ref={ref} id={useFieldId(id)} className={cn(FIELD_FOCUS_RING, className)} {...props} />
))
TextInput.displayName = 'TextInput'

/** Nombre (quantite, pourcentage) : boutons - / + du champ @fluid. */
export const NumberInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type'>>(({ id, className, ...props }, ref) => (
  <Input ref={ref} id={useFieldId(id)} type="number" inputMode="decimal" className={cn(FIELD_FOCUS_RING, className)} {...props} />
))
NumberInput.displayName = 'NumberInput'

export interface MoneyInputProps extends Omit<InputProps, 'type' | 'value' | 'onChange'> {
  /** Valeur saisie, en chaine ("1234.50"). */
  value: string
  /** Recoit la saisie normalisee : virgule decimale convertie en point. */
  onValueChange: (value: string) => void
  /** Suffixe affiche (EUR par defaut, "%" pour un taux, null pour aucun). */
  suffix?: string | null
}

/** Montant : virgule decimale a l'ecran, point dans la valeur, aligne a droite, suffixe EUR. */
export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ id, value, onValueChange, suffix = '€', className, ...props }, ref) => (
    <div className="relative">
      <Input
        ref={ref}
        id={useFieldId(id)}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value.replace('.', ',')}
        onChange={(e) => onValueChange(e.target.value.replace(',', '.').replace(/[^0-9.-]/g, ''))}
        className={cn(FIELD_FOCUS_RING, 'text-right tabular-nums', suffix && 'pr-8', className)}
        {...props}
      />
      {suffix && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-body text-muted-foreground"
        >
          {suffix}
        </span>
      )}
    </div>
  ),
)
MoneyInput.displayName = 'MoneyInput'

export const TextareaInput = forwardRef<HTMLTextAreaElement, ComponentPropsWithoutRef<typeof Textarea>>(
  ({ id, className, ...props }, ref) => (
    <Textarea ref={ref} id={useFieldId(id)} className={cn(FIELD_FOCUS_RING, className)} {...props} />
  ),
)
TextareaInput.displayName = 'TextareaInput'

// ── Date ─────────────────────────────────────────────────────────────────────

export interface DateInputProps {
  /** Date ISO "YYYY-MM-DD" ("" = vide). */
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** Croix d'effacement (desactivee par defaut : une date obligatoire ne s'efface pas). */
  clearable?: boolean
  id?: string
  'aria-label'?: string
}

/** Date en francais (semaine du lundi), saisie au clavier ou au calendrier. */
export function DateInput({ value, onValueChange, placeholder = 'Choisir une date', id, clearable = false, ...props }: DateInputProps) {
  const date = value ? parseISODate(value) ?? undefined : undefined
  return (
    <DatePicker
      id={useFieldId(id)}
      locale="fr-FR"
      typeable
      placeholder={placeholder}
      calendarProps={{ weekStartsOn: 1 }}
      value={date}
      onValueChange={(d) => onValueChange(d ? toISODate(d) : '')}
      clearable={clearable}
      {...props}
    />
  )
}

// ── Listes ───────────────────────────────────────────────────────────────────

/** Valeur de l'option vide d'un SelectInput (Radix refuse ""). Seule definition. */
export const NO_VALUE = '__none__'

export interface SelectInputProps {
  options: readonly Option[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  error?: string
  id?: string
  'aria-label'?: string
}

export function SelectInput({ options, value, onValueChange, placeholder, disabled, error, id, ...aria }: SelectInputProps) {
  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger id={useFieldId(id)} placeholder={placeholder} error={error} {...aria} />
      <SelectContent>
        {options.map((o, i) => (
          <SelectItem key={o.value} index={i} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export interface ComboboxInputProps {
  options: readonly Option[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** Texte quand rien ne correspond. */
  emptyText?: string
  /** Ligne "creer" pour une saisie libre ; renvoyer l'option creee. */
  onCreate?: (query: string) => Option | void
  createLabel?: (query: string) => ReactNode
  /** Saisie en cours (recherche distante) ; le filtrage local reste actif. */
  onQueryChange?: (query: string) => void
  clearable?: boolean
  id?: string
  'aria-label'?: string
}

export function ComboboxInput({
  options,
  value,
  onValueChange,
  placeholder,
  disabled,
  emptyText = 'Aucun résultat',
  onCreate,
  createLabel = (q) => `Créer « ${q} »`,
  onQueryChange,
  clearable,
  id,
  ...aria
}: ComboboxInputProps) {
  return (
    <Combobox
      items={options}
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      onCreate={onCreate}
      createLabel={createLabel}
    >
      <FluidComboboxInput
        id={useFieldId(id)}
        placeholder={placeholder}
        clearable={clearable}
        onInput={onQueryChange ? (e) => onQueryChange(e.currentTarget.value) : undefined}
        {...aria}
      />
      <ComboboxContent>
        <ComboboxList>
          {(item) => {
            const o = item as Option
            return (
              <ComboboxItem key={o.value} value={o.value}>
                {o.label}
              </ComboboxItem>
            )
          }}
        </ComboboxList>
        <ComboboxEmpty>{emptyText}</ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  )
}

// ── Interrupteur ─────────────────────────────────────────────────────────────

export interface SwitchInputProps {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
}

export function SwitchInput({ label, checked, onCheckedChange, disabled }: SwitchInputProps) {
  return <Switch label={label} checked={checked} onToggle={() => onCheckedChange(!checked)} disabled={disabled} />
}
