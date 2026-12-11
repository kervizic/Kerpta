// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Profil de facturation (creation ou modification), ouvert depuis Reglages >
// Vente et depuis les documents (empile au-dessus) : compte bancaire,
// conditions de paiement, mentions legales (automatiques ou libres), note de
// reglement, profil par defaut.

import { useEffect, useState } from 'react'
import { Eye, EyeOff, Info } from 'lucide-react'
import { Button, Field, FieldGrid, MoneyInput, NO_VALUE, Notice, NumberInput, Section, SelectInput, Skeleton, SwitchInput, TextInput, TextLink, TextareaInput } from '@/components/blocks'
import { SettingsFormOverlay } from '@/components/app/settings'
import { useBankAccounts, useBillingProfileMutations, useOrgVatRegime, usePaymentMethods } from '@/hooks/useBilling'
import {
  PAYMENT_TERM_TYPES,
  billingProfileForm,
  billingProfilePayload,
  effectiveVatRegime,
  legalMentionsFor,
  toggleLegalAuto,
  vatRegimeLabel,
  type BillingProfileInput,
  type BillingProfileForm,
} from '@/lib/billing'
import { nonNegativeRateError } from '@/lib/validation'

export interface BillingProfileOverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null = nouveau profil. */
  profile: BillingProfileInput | null
}

export function BillingProfileOverlay({ open, onOpenChange, profile }: BillingProfileOverlayProps) {
  const accounts = useBankAccounts()
  const methods = usePaymentMethods()
  const org = useOrgVatRegime()
  const { save } = useBillingProfileMutations()
  const [form, setForm] = useState<BillingProfileForm>(() => billingProfileForm(profile))
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setForm(billingProfileForm(profile))
      setError(null)
    }
  }, [open, profile])

  const isNew = !profile?.id
  const regime = effectiveVatRegime(org.data?.vat_regime, org.data?.vat_exigibility)
  const set = <K extends keyof BillingProfileForm>(key: K, value: BillingProfileForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const loading = accounts.isLoading || methods.isLoading
  const penaltyError = nonNegativeRateError(form.latePenaltyRate) ?? undefined
  const discountError = nonNegativeRateError(form.discountRate) ?? undefined

  const submit = () =>
    save.mutate(
      { id: profile?.id ?? null, payload: billingProfilePayload(form, regime) },
      { onSuccess: () => onOpenChange(false), onError: () => setError("Le profil n'a pas pu être enregistré.") },
    )

  return (
    <SettingsFormOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={isNew ? 'Nouveau profil' : 'Modifier le profil'}
      creating={isNew}
      pending={save.isPending}
      invalid={!form.name.trim() || Boolean(penaltyError || discountError)}
      error={error}
      onSubmit={submit}
      size="lg"
    >
      {loading ? (
        <Skeleton rows={6} />
      ) : (
        <>
          <Section title="Profil">
            <FieldGrid>
              <Field label="Nom du profil" required>
                <TextInput value={form.name} onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field label="Compte bancaire">
                <SelectInput
                  options={[{ value: NO_VALUE, label: 'Aucun' }, ...(accounts.data ?? []).map((a) => ({ value: a.id, label: `${a.label} (${a.iban.slice(-4)})` }))]}
                  value={form.bankAccountId || NO_VALUE}
                  onValueChange={(v) => set('bankAccountId', v === NO_VALUE ? '' : v)}
                />
              </Field>
            </FieldGrid>
            <SwitchInput label="Profil par défaut" checked={form.isDefault} onCheckedChange={(v) => set('isDefault', v)} />
          </Section>
          <Section title="Conditions de paiement">
            <FieldGrid columns={3}>
              <Field label="Délai (jours)">
                <NumberInput value={form.paymentTerms} onChange={(e) => set('paymentTerms', e.target.value)} />
              </Field>
              <Field label="Type de délai">
                <SelectInput options={PAYMENT_TERM_TYPES} value={form.paymentTermType} onValueChange={(v) => set('paymentTermType', v)} />
              </Field>
              {form.paymentTermType === 'end_of_month_the' && (
                <Field label="Jour du mois">
                  <NumberInput min={1} max={31} value={form.paymentTermDay} onChange={(e) => set('paymentTermDay', e.target.value)} placeholder="Ex. 15" />
                </Field>
              )}
            </FieldGrid>
            <Field label="Mode de règlement">
              <SelectInput
                options={[{ value: NO_VALUE, label: 'Aucun' }, ...(methods.data ?? []).map((m) => ({ value: m.label, label: m.label }))]}
                value={form.paymentMethod || NO_VALUE}
                onValueChange={(v) => set('paymentMethod', v === NO_VALUE ? '' : v)}
              />
            </Field>
          </Section>
          <Section
            title="Mentions légales"
            actions={
              form.legalMentionsAuto ? (
                <Button variant="tertiary" size="compact" leadingIcon={preview ? EyeOff : Eye} onClick={() => setPreview((p) => !p)}>
                  {preview ? 'Masquer' : 'Aperçu'}
                </Button>
              ) : undefined
            }
          >
            <SwitchInput label="Mode automatique" checked={form.legalMentionsAuto} onCheckedChange={(v) => setForm((f) => toggleLegalAuto(f, v, regime))} />
            <Notice tone="neutral" icon={Info}>
              Régime de TVA : {vatRegimeLabel(org.data?.vat_regime, org.data?.vat_exigibility)}, modifiable dans{' '}
              <TextLink href="/app/org/settings">Ma structure</TextLink>
            </Notice>
            {form.legalMentionsAuto ? (
              <>
                <FieldGrid>
                  <Field label="Indemnité de recouvrement">
                    <MoneyInput value={form.recoveryFee} onValueChange={(v) => set('recoveryFee', v)} />
                  </Field>
                  <Field label="Pénalités de retard (% annuel)" description="Vide = 3 fois le taux légal" error={penaltyError}>
                    <MoneyInput suffix="%" value={form.latePenaltyRate} onValueChange={(v) => set('latePenaltyRate', v)} />
                  </Field>
                </FieldGrid>
                <SwitchInput label="Escompte pour paiement anticipé" checked={form.earlyPaymentDiscount} onCheckedChange={(v) => set('earlyPaymentDiscount', v)} />
                <Field label="Taux d'escompte (%)" error={discountError}>
                  <MoneyInput suffix="%" value={form.discountRate} disabled={!form.earlyPaymentDiscount} onValueChange={(v) => set('discountRate', v)} placeholder="Ex. 1,50" />
                </Field>
                {preview && (
                  <Notice title="Aperçu des mentions générées">
                    {legalMentionsFor(form, regime)
                      .split('\n')
                      .map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                  </Notice>
                )}
              </>
            ) : (
              <Field label="Mentions légales" description="Mode manuel : texte libre. Repassez en automatique pour le régénérer.">
                <TextareaInput rows={6} value={form.legalMentions} onChange={(e) => set('legalMentions', e.target.value)} placeholder="Saisissez vos mentions légales personnalisées..." />
              </Field>
            )}
          </Section>
          <Section title="Note de règlement">
            <Field label="Note de règlement" hideLabel description="Affacturage, coordonnées du factor...">
              <TextareaInput rows={5} value={form.paymentNote} onChange={(e) => set('paymentNote', e.target.value)} placeholder="Pour être libératoire, votre règlement doit être effectué à l'ordre de..." />
            </Field>
          </Section>
        </>
      )}
    </SettingsFormOverlay>
  )
}
