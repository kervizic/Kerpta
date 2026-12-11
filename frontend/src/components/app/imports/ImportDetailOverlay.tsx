// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Detail d'un import IA en overlay : fichier source (a cote des donnees en
// desktop), donnees detectees par l'IA, « Vos informations » et mapping des
// lignes en sauvegarde automatique (PATCH 800 ms apres la derniere saisie),
// import dans le catalogue, totaux, prompt et reponse IA (administrateur
// Kerpta) ; valider et creer le document, rejeter, supprimer.

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, Eye, EyeOff, Trash2, XCircle } from 'lucide-react'
import {
  Button,
  CodeBlock,
  ConfirmDialog,
  DateInput,
  DateText,
  DescriptionList,
  ErrorState,
  Field,
  FieldGrid,
  FilePreview,
  IconButton,
  Money,
  NOT_PROVIDED,
  Notice,
  Overlay,
  SaveIndicator,
  Section,
  SelectInput,
  Skeleton,
  StatusBadge,
  TextInput,
  ToneBadge,
  toast,
  useSaveStatus,
} from '@/components/blocks'
import { ClientField, DocumentFooter, useDocumentPanels } from '@/components/app/documents'
import { useImport, useImportFile, useImportMutations } from '@/hooks/useImports'
import { useApi } from '@/lib/apiContext'
import { httpError } from '@/lib/api'
import {
  DOC_TYPE_OPTIONS,
  confidenceInfo,
  docTypeLabel,
  flattenMappings,
  importToForm,
  mappedCount,
  num,
  showOrderNumber,
  type ImportForm,
  type ImportItem,
  type Mappings,
} from '@/lib/imports'
import { formatSiret } from '@/lib/clients'
import { dueDateError } from '@/lib/validation'
import { useAuthStore } from '@/stores/authStore'
import { CatalogImportSection } from './CatalogImportSection'
import { LineMapper } from './LineMapper'

/** Delai de la sauvegarde automatique apres la derniere modification. */
const AUTOSAVE_MS = 800

export interface ImportDetailOverlayProps {
  importId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

const money = (v: number | string | null | undefined) => (num(v) == null ? null : <Money value={num(v) as number} />)

/** Emetteur ou destinataire : nom, SIRET (ou SIREN), TVA, adresse. */
function party(d: ImportItem, who: 'emetteur' | 'destinataire') {
  const name = d[`extracted_${who}_name`]
  const id = d[`extracted_${who}_siret`] || d[`extracted_${who}_siren`]
  const tva = d[`extracted_${who}_tva`]
  const address = d[`extracted_${who}_address`]
  return (
    <span className="flex flex-col">
      <span>{name || NOT_PROVIDED}</span>
      {id && <span className="text-caption text-muted-foreground tabular-nums">{formatSiret(id)}</span>}
      {tva && <span className="text-caption text-muted-foreground">TVA : {tva}</span>}
      {address && <span className="text-caption text-muted-foreground">{address}</span>}
    </span>
  )
}

export function ImportDetailOverlay({ importId, open, onOpenChange }: ImportDetailOverlayProps) {
  const api = useApi()
  const detail = useImport(importId)
  const { save, validate, reject, remove } = useImportMutations(importId)
  const saveStatus = useSaveStatus()
  const isAdmin = useAuthStore((s) => s.isAdmin) === true
  const panels = useDocumentPanels()
  const [form, setForm] = useState<ImportForm | null>(null)
  const [mappings, setMappings] = useState<Mappings>({})
  const [showFile, setShowFile] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const dirty = useRef(false)
  const file = useImportFile(importId, showFile)

  const d = detail.data
  const lines = d?.lines ?? []
  const readOnly = d?.status === 'rejected'
  /** Sans ligne extraite, aucune ligne n'est transmise (comme l'ancien ecran). */
  const mapped = lines.length > 0 ? flattenMappings(lines, mappings) : null
  const dueError = form && !readOnly ? dueDateError(form.docDate, form.docDueDate) : null

  // Valeurs initiales : celles extraites par l'IA, une seule fois.
  useEffect(() => {
    if (d && !form) setForm(importToForm(d))
  }, [d, form])

  // Sauvegarde automatique apres une modification de l'utilisateur (pas au chargement).
  useEffect(() => {
    if (!dirty.current || !form || readOnly || dueError) return
    const t = setTimeout(() => void saveStatus.track(save.mutateAsync({ form, mapped })), AUTOSAVE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, mappings])

  const change = (patch: Partial<ImportForm>) => {
    dirty.current = true
    setForm((f) => (f ? { ...f, ...patch } : f))
  }
  const changeMappings = (next: Mappings) => {
    dirty.current = true
    setMappings(next)
  }

  async function run(key: string, action: () => Promise<unknown>, success: string, failure: string, close: boolean) {
    setPending(key)
    try {
      await action()
      toast.success(success)
      if (close) onOpenChange(false)
    } catch (err) {
      toast.error(failure, httpError(err, 'Réessayez.'))
    } finally {
      setPending(null)
    }
  }

  const conf = d ? confidenceInfo(d.confidence) : null
  const hasFile = Boolean(d?.source_file_url)

  const body = d && form && (
    <>
      {isAdmin && (
        <Section title="Extraction">
          <DescriptionList
            columns={4}
            items={[
              { label: 'Modèle', value: d.model_used },
              { label: 'Tokens en entrée', value: d.tokens_in?.toLocaleString('fr-FR') },
              { label: 'Tokens en sortie', value: d.tokens_out?.toLocaleString('fr-FR') },
              { label: 'Durée', value: d.extraction_duration_ms != null ? `${(d.extraction_duration_ms / 1000).toFixed(1).replace('.', ',')} s` : null },
            ]}
          />
        </Section>
      )}

      <Section title="Détecté par l’IA" description="Valeurs lues sur le document, pour comparaison.">
        <DescriptionList
          columns={2}
          items={[
            { label: 'Type de document', value: docTypeLabel(d.extracted_doc_type), wide: true },
            { label: 'Émetteur', value: party(d, 'emetteur') },
            { label: 'Destinataire', value: party(d, 'destinataire') },
            { label: 'Numéro', value: d.extracted_doc_number },
            { label: 'Date', value: d.extracted_doc_date ? <DateText value={d.extracted_doc_date} /> : null },
            { label: 'Échéance', value: d.extracted_doc_due_date ? <DateText value={d.extracted_doc_due_date} /> : null },
            { label: 'Référence', value: d.extracted_reference },
          ]}
        />
      </Section>

      <Section title="Vos informations">
        <FieldGrid>
          <Field label="Type de document">
            <SelectInput
              placeholder="Choisir"
              options={DOC_TYPE_OPTIONS}
              value={form.docType}
              disabled={readOnly}
              onValueChange={(docType) => change({ docType })}
            />
          </Field>
          <ClientField
            required={false}
            value={form.clientId}
            readOnly={readOnly}
            onSelect={(clientId) => change({ clientId })}
            onView={panels.viewClient}
          />
          <Field label="Numéro">
            <TextInput placeholder="N° du document" value={form.docNumber} disabled={readOnly} onChange={(e) => change({ docNumber: e.target.value })} />
          </Field>
          <Field label="Référence">
            <TextInput value={form.docRef} disabled={readOnly} onChange={(e) => change({ docRef: e.target.value })} />
          </Field>
          <Field label="Date d’émission">
            <DateInput value={form.docDate} disabled={readOnly} clearable onValueChange={(docDate) => change({ docDate })} />
          </Field>
          <Field label="Date d’échéance" error={dueError ?? undefined}>
            <DateInput value={form.docDueDate} disabled={readOnly} clearable onValueChange={(docDueDate) => change({ docDueDate })} />
          </Field>
          {showOrderNumber(form.docType) && (
            <Field label="N° de commande">
              <TextInput value={form.docOrderNumber} disabled={readOnly} onChange={(e) => change({ docOrderNumber: e.target.value })} />
            </Field>
          )}
        </FieldGrid>
      </Section>

      {lines.length > 0 && (
        <Section title={`Lignes (${lines.length})`} description="Choisissez pour chaque ligne extraite ce qui figurera dans le document créé.">
          <div className="flex flex-col gap-4">
            {d.status === 'pending' && mappedCount(lines, mappings) === 0 && (
              <Notice tone="warning">Aucune ligne mappée : validé maintenant, le document serait créé sans lignes.</Notice>
            )}
            <LineMapper importLines={lines} clientId={form.clientId || null} mappings={mappings} onChange={changeMappings} readOnly={readOnly} />
          </div>
        </Section>
      )}

      {lines.length > 0 && <CatalogImportSection importId={importId} lines={lines} initialClientId={d.client_id || ''} />}

      <Section title="Totaux">
        <DescriptionList
          columns={3}
          items={[
            { label: 'Total HT', value: money(d.extracted_total_ht) },
            { label: 'TVA', value: money(d.extracted_total_tva) },
            { label: 'Total TTC', value: money(d.extracted_total_ttc) },
            { label: 'IBAN', value: d.extracted_iban },
            { label: 'Mode de paiement', value: d.extracted_payment_mode },
          ]}
        />
      </Section>

      {isAdmin && d.prompt_sent && (
        <Section
          title="Prompt et réponse IA"
          actions={
            <Button variant="tertiary" size="compact" aria-expanded={showPrompt} onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? 'Masquer' : 'Afficher'}
            </Button>
          }
        >
          {showPrompt && (
            <div className="flex flex-col gap-3">
              <CodeBlock label="Prompt envoyé">{d.prompt_sent}</CodeBlock>
              <CodeBlock label="Réponse IA (JSON)">{JSON.stringify(d.extracted_json, null, 2)}</CodeBlock>
            </div>
          )}
        </Section>
      )}
    </>
  )

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      title={d?.source_filename || 'Import'}
      description={d ? docTypeLabel(form?.docType || d.extracted_doc_type) || undefined : undefined}
      status={
        d && (
          <span className="flex items-center gap-1.5">
            <StatusBadge kind="import" status={d.status} />
            {conf && d.confidence != null && <ToneBadge tone={conf.tone}>Confiance {conf.label}</ToneBadge>}
          </span>
        )
      }
      actions={
        <>
          <SaveIndicator status={saveStatus.status} />
          {hasFile && (
            <>
              <IconButton
                label={showFile ? 'Masquer le fichier source' : 'Voir le fichier source'}
                icon={showFile ? EyeOff : Eye}
                aria-pressed={showFile}
                onClick={() => setShowFile((v) => !v)}
              />
              <IconButton
                label="Télécharger le fichier source"
                icon={Download}
                onClick={() => void api.download(`/imports/${importId}/file`, d?.source_filename || 'document').catch(() => toast.error('Le téléchargement a échoué.'))}
              />
            </>
          )}
        </>
      }
      footer={
        d && (
          <DocumentFooter
            closeLabel="Fermer"
            onClose={() => onOpenChange(false)}
            pending={pending}
            actions={[
              { key: 'delete', label: 'Supprimer', icon: Trash2, variant: 'danger', onClick: () => setConfirmDelete(true) },
              d.status === 'pending' && {
                key: 'reject',
                label: 'Rejeter',
                icon: XCircle,
                variant: 'secondary',
                onClick: () => void run('reject', () => reject.mutateAsync(), 'Import rejeté', 'Le rejet a échoué', false),
              },
              d.status === 'pending' &&
                form && {
                  key: 'validate',
                  label: 'Valider et créer',
                  icon: CheckCircle2,
                  variant: 'primary',
                  disabled: !form.docType || Boolean(dueError),
                  onClick: () => void run('validate', () => validate.mutateAsync({ form, detail: d, mapped }), 'Document créé', 'La validation a échoué', true),
                },
            ]}
          />
        )
      }
    >
      {!d || !form ? (
        detail.isError ? <ErrorState title="Import introuvable" onRetry={() => void detail.refetch()} /> : <Skeleton rows={8} />
      ) : showFile ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="lg:sticky lg:top-0 lg:self-start">
            <FilePreview url={file.url} title={`Fichier source : ${d.source_filename || 'document'}`} loading={file.isLoading} error={file.isError} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">{body}</div>
        </div>
      ) : (
        body
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Supprimer cet import ?"
        description="L’import et son fichier source seront supprimés définitivement."
        confirmLabel="Supprimer"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          void run('delete', () => remove.mutateAsync(), 'Import supprimé', 'La suppression a échoué', true).then(() => setConfirmDelete(false))
        }
      />
      {panels.element}
    </Overlay>
  )
}
