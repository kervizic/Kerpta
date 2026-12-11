// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Coordonnees (email, telephone, site web, enregistres a la sortie du champ)
// et regimes fiscaux (TVA, comptabilite, exigibilite ; enregistres au choix).

import { Info } from 'lucide-react'
import { CommitInput, Disclosure, Field, FieldGrid, NO_VALUE, NOT_PROVIDED, Notice, Section, SelectInput, useCheckedCommit } from '@/components/blocks'
import { ACCOUNTING_REGIMES, VAT_EXIGIBILITIES, VAT_REGIMES, orNull } from '@/lib/organization'
import { emailError, websiteError } from '@/lib/validation'
import type { OrgSectionProps } from './types'

export function ContactSection({ org, save }: OrgSectionProps) {
  const email = useCheckedCommit(emailError, (v) => save({ email: orNull(v) }))
  const website = useCheckedCommit(websiteError, (v) => save({ website: orNull(v) }))
  return (
    <Section title="Coordonnées">
      <FieldGrid columns={3}>
        <Field label="Email de contact" error={email.error}>
          <CommitInput type="email" value={org.email ?? ''} placeholder="contact@monentreprise.fr" onCommit={email.onCommit} />
        </Field>
        <Field label="Téléphone">
          <CommitInput type="tel" value={org.phone ?? ''} placeholder="+33 1 23 45 67 89" onCommit={(v) => save({ phone: orNull(v) })} />
        </Field>
        <Field label="Site web" error={website.error}>
          <CommitInput type="url" value={org.website ?? ''} placeholder="https://www.monentreprise.fr" onCommit={website.onCommit} />
        </Field>
      </FieldGrid>
    </Section>
  )
}

export function TaxSection({ org, save }: OrgSectionProps) {
  const regime = org.vat_regime ?? ''
  return (
    <Section title="Régimes fiscaux">
      <div className="flex flex-col gap-4">
        <FieldGrid>
          <Field label="Régime de déclaration de TVA">
            <SelectInput
              options={[{ value: NO_VALUE, label: NOT_PROVIDED }, ...VAT_REGIMES]}
              value={regime || NO_VALUE}
              onValueChange={(v) => save({ vat_regime: v === NO_VALUE ? null : v })}
            />
          </Field>
          <Field label="Régime comptable">
            <SelectInput
              options={[{ value: NO_VALUE, label: NOT_PROVIDED }, ...ACCOUNTING_REGIMES]}
              value={org.accounting_regime || NO_VALUE}
              onValueChange={(v) => save({ accounting_regime: v === NO_VALUE ? null : v })}
            />
          </Field>
          {regime && regime !== 'none' && (
            <Field label="Exigibilité de la TVA" description="Choix fiscal de l'entreprise, indiqué sur vos factures.">
              <SelectInput
                options={VAT_EXIGIBILITIES}
                value={org.vat_exigibility || 'encaissements'}
                onValueChange={(v) => save({ vat_exigibility: v || 'encaissements' })}
              />
            </Field>
          )}
        </FieldGrid>
        {regime === 'none' && (
          <Notice icon={Info}>
            En franchise en base, la mention « TVA non applicable, art. 293 B du CGI » est ajoutée automatiquement à vos documents.
          </Notice>
        )}
        <Disclosure label="Comprendre les régimes">
          <Notice tone="neutral">
            <p>Déclaration de TVA : franchise en base (pas de TVA collectée ni déduite, micro-entrepreneurs sous les seuils) ; trimestriel (CA3 chaque trimestre) ; mensuel (CA3 chaque mois, TVA supérieure à 4 000 € par an) ; annuel (CA12 une fois par an, régime simplifié).</p>
            <p>Régime comptable : micro (comptabilité simplifiée, abattement forfaitaire sur le chiffre d'affaires) ; simplifié (bilan et compte de résultat simplifiés) ; réel normal (comptabilité complète, obligatoire au-delà de certains seuils).</p>
            <p>Exigibilité : sur les encaissements, la TVA est due à la réception du paiement (par défaut pour les prestations de services) ; sur les débits, elle est due dès l'émission de la facture (par défaut pour les ventes de biens).</p>
          </Notice>
        </Disclosure>
      </div>
    </Section>
  )
}
