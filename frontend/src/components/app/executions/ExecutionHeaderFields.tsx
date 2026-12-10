// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// En-tete d'un document d'execution : type (a la creation), client,
// reference client, periode ; n° de situation et contrat en lecture.

import { DescriptionList, Field, FieldGrid, SelectInput, TextInput } from '@/components/blocks'
import { ClientField } from '@/components/app/documents'
import { EXEC_TYPES, type ExecType, type ExecutionDetail, type ExecutionForm } from '@/lib/executions'

export interface ExecutionHeaderFieldsProps {
  form: ExecutionForm
  detail: ExecutionDetail | undefined
  readOnly: boolean
  creating: boolean
  onPatch: (changes: Partial<ExecutionForm>) => void
  onViewClient: (clientId: string) => void
  onNewClient: () => void
}

export function ExecutionHeaderFields({ form, detail, readOnly, creating, onPatch, onViewClient, onNewClient }: ExecutionHeaderFieldsProps) {
  return (
    <div className="flex flex-col gap-4">
      <FieldGrid>
        <Field label="Type de document">
          <SelectInput
            options={EXEC_TYPES}
            value={form.execType}
            disabled={!creating}
            onValueChange={(v) => onPatch({ execType: v as ExecType })}
          />
        </Field>
        <ClientField
          value={form.clientId}
          readOnly={readOnly}
          onSelect={(clientId) => onPatch({ clientId })}
          onView={onViewClient}
          onCreate={onNewClient}
        />
      </FieldGrid>
      <FieldGrid>
        <Field label="Référence client">
          <TextInput value={form.clientReference} disabled={readOnly} onChange={(e) => onPatch({ clientReference: e.target.value })} />
        </Field>
        <Field label="Période">
          <TextInput
            value={form.periodLabel}
            placeholder="ex. Janvier 2026"
            disabled={readOnly}
            onChange={(e) => onPatch({ periodLabel: e.target.value })}
          />
        </Field>
      </FieldGrid>
      {detail && (detail.situation_number || detail.contract_reference) && (
        <DescriptionList
          columns={2}
          items={[
            detail.situation_number ? { label: 'Situation n°', value: detail.situation_number } : null,
            detail.contract_reference ? { label: 'Contrat', value: detail.contract_reference } : null,
          ]}
        />
      )}
    </div>
  )
}
