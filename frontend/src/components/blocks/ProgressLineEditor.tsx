// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Lignes d'une situation d'avancement : designation, total du contrat,
// % precedent, % cumule, TVA, montant a facturer (cumule - deja facture).
// Meme presentation que LineEditor : tableau en desktop, cartes en mobile.
// Ligne Remise du marche (is_discount) : seul le % cumule se saisit, pas de
// suppression ; les lignes ajoutees se placent avant les Remises.

import { Plus, Trash2 } from 'lucide-react'
import { SizeProvider } from '@/lib/size-context'
import { VAT_RATES, calcProgressLine, formatRate } from '@/lib/money'
import { emptyProgressLine, type ProgressFormLine } from '@/lib/executions'
import { Button, IconButton } from './Button'
import { MoneyInput, SelectInput, TextInput } from './controls'
import { Field } from './Field'
import { MobileField, Td, Th } from './LineEditor'
import { Money } from './Money'
import { WEIGHT } from './tokens'

export interface ProgressLineEditorProps {
  lines: readonly ProgressFormLine[]
  onChange: (lines: ProgressFormLine[]) => void
  readOnly?: boolean
  vatRates?: readonly number[]
  /** Erreurs du % cumule par ligne (cle = ProgressFormLine.key), affichees sous le champ. */
  errors?: Readonly<Record<string, string>>
}

export function ProgressLineEditor({ lines, onChange, readOnly = false, vatRates = VAT_RATES, errors }: ProgressLineEditorProps) {
  const update = (key: string, patch: Partial<ProgressFormLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const vatOptions = vatRates.map((r) => ({ value: String(r), label: formatRate(r) }))
  const amount = (l: ProgressFormLine) => calcProgressLine(l).amount
  const workLines = lines.filter((l) => !l.is_discount).length
  const addLine = () => {
    const firstDiscount = lines.findIndex((l) => l.is_discount)
    const at = firstDiscount < 0 ? lines.length : firstDiscount
    onChange([...lines.slice(0, at), emptyProgressLine(), ...lines.slice(at)])
  }

  const fields = (l: ProgressFormLine, i: number) => ({
    description: l.is_discount ? (
      <span className="inline-flex h-7 items-center text-foreground">{l.description}</span>
    ) : (
      <TextInput aria-label={`Désignation, ligne ${i + 1}`} value={l.description} disabled={readOnly} onChange={(e) => update(l.key, { description: e.target.value })} />
    ),
    total: l.is_discount ? (
      <span className="inline-flex h-7 items-center text-foreground">
        <Money value={parseFloat(l.total_contract) || 0} />
      </span>
    ) : (
      <MoneyInput aria-label={`Total du contrat, ligne ${i + 1}`} value={l.total_contract} disabled={readOnly} onValueChange={(v) => update(l.key, { total_contract: v })} />
    ),
    previous: <span className="inline-flex h-7 items-center tabular-nums text-muted-foreground">{formatRate(parseFloat(l.previous_pct) || 0)}</span>,
    current: (
      <Field label={`% cumulé, ligne ${i + 1}`} hideLabel error={errors?.[l.key]}>
        <MoneyInput
          suffix="%"
          value={l.current_pct}
          disabled={readOnly}
          aria-invalid={errors?.[l.key] ? true : undefined}
          onValueChange={(v) => update(l.key, { current_pct: v })}
        />
      </Field>
    ),
    vat: l.is_discount ? (
      <span className="inline-flex h-7 items-center tabular-nums text-foreground">{formatRate(parseFloat(l.vat_rate) || 0)}</span>
    ) : (
      <SelectInput aria-label={`TVA, ligne ${i + 1}`} options={vatOptions} value={String(parseFloat(l.vat_rate) || 0)} disabled={readOnly} onValueChange={(v) => update(l.key, { vat_rate: v })} />
    ),
    remove: !readOnly && !l.is_discount && (
      <IconButton label={`Supprimer la ligne ${i + 1}`} icon={Trash2} disabled={workLines <= 1} onClick={() => onChange(lines.filter((x) => x.key !== l.key))} />
    ),
  })

  return (
    <SizeProvider size="compact">
      <div className="flex flex-col gap-3">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full table-fixed border-collapse text-body" aria-label="Lignes de la situation">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <Th>Désignation</Th>
                <Th className="w-32 text-right">Total contrat</Th>
                <Th className="w-24 text-right">% précédent</Th>
                <Th className="w-24 text-right">% cumulé</Th>
                <Th className="w-24">TVA</Th>
                <Th className="w-28 text-right">À facturer</Th>
                {!readOnly && (
                  <Th className="w-12">
                    <span className="sr-only">Actions</span>
                  </Th>
                )}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const f = fields(l, i)
                return (
                  <tr key={l.key} className="border-b border-border align-top">
                    <Td>{f.description}</Td>
                    <Td className={l.is_discount ? 'text-right' : undefined}>{f.total}</Td>
                    <Td className="text-right">{f.previous}</Td>
                    <Td>{f.current}</Td>
                    <Td>{f.vat}</Td>
                    <Td className="text-right">
                      <span className="inline-flex h-7 items-center text-foreground" style={WEIGHT.semibold}>
                        <Money value={amount(l)} />
                      </span>
                    </Td>
                    {!readOnly && <Td>{f.remove}</Td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <ul className="flex flex-col divide-y divide-border border-y border-border md:hidden" aria-label="Lignes de la situation">
          {lines.map((l, i) => {
            const f = fields(l, i)
            return (
              <li key={l.key} className="flex flex-col gap-2 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body text-muted-foreground">Ligne {i + 1}</span>
                  {f.remove}
                </div>
                {f.description}
                <div className="grid grid-cols-2 gap-2">
                  <MobileField label="Total contrat">{f.total}</MobileField>
                  <MobileField label="% précédent">{f.previous}</MobileField>
                  <MobileField label="% cumulé">{f.current}</MobileField>
                  <MobileField label="TVA">{f.vat}</MobileField>
                </div>
                <div className="flex items-baseline justify-between border-t border-border pt-2">
                  <span className="text-body text-muted-foreground">À facturer</span>
                  <span className="text-body text-foreground" style={WEIGHT.semibold}>
                    <Money value={amount(l)} />
                  </span>
                </div>
              </li>
            )
          })}
        </ul>

        {!readOnly && (
          <Button variant="ghost" leadingIcon={Plus} className="self-start" onClick={addLine}>
            Ajouter une ligne
          </Button>
        )}
      </div>
    </SizeProvider>
  )
}
