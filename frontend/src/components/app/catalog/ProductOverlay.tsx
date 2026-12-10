// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Fiche article en overlay, sauvegarde automatique champ par champ
// (PATCH /catalog/products/{id} puis relecture) : designation, reference,
// prix HT ou TTC, prix d'achat, TVA, unite, compte comptable (proprietaire et
// comptable), description ; onglets variantes, achats, paliers ; archivage.
// Ouverte depuis le catalogue et depuis les documents (empilee).

import { useState } from 'react'
import { Archive, ArchiveRestore } from 'lucide-react'
import {
  Button,
  CommitInput,
  CommitMoneyInput,
  CommitTextarea,
  ConfirmDialog,
  ErrorState,
  Field,
  FieldGrid,
  Overlay,
  SaveIndicator,
  Section,
  SelectInput,
  Skeleton,
  ToneBadge,
  toast,
  useSaveStatus,
} from '@/components/blocks'
import { UnitCombobox } from '@/components/app/UnitCombobox'
import { useVatRates } from '@/hooks/useBilling'
import { useActiveOrgRole } from '@/hooks/useOrgScope'
import { useProduct, useProductMutations } from '@/hooks/useProducts'
import { httpError } from '@/lib/api'
import { canSeeAccountCode, htFromTTC, parseAmountInput, priceModeLabel, productTTC } from '@/lib/catalog'
import { formatRate, toAmount } from '@/lib/money'
import { ProductSubLists } from './ProductSubLists'

export interface ProductOverlayProps {
  productId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

const amountText = (v: number | string | null | undefined) => (v == null || v === '' ? '' : toAmount(v).toFixed(2))

export function ProductOverlay({ productId, open, onOpenChange }: ProductOverlayProps) {
  const product = useProduct(productId)
  const { update, archive, unarchive } = useProductMutations(productId)
  const save = useSaveStatus()
  const role = useActiveOrgRole()
  const vatOptions = useVatRates().map((r) => ({ value: String(r), label: formatRate(r) }))
  const [confirmArchive, setConfirmArchive] = useState(false)
  const p = product.data

  const saveField = (patch: Record<string, unknown>) => void save.track(update.mutateAsync(patch))
  /** Montant saisi : vide -> null, illisible -> rien n'est enregistre. */
  const saveAmount = (field: string, value: string) => {
    const n = parseAmountInput(value)
    if (n !== undefined) saveField({ [field]: n })
  }

  async function onArchive() {
    try {
      await archive.mutateAsync()
      setConfirmArchive(false)
      toast.success('Article archivé')
      onOpenChange(false)
    } catch (err) {
      toast.error('L’archivage a échoué', httpError(err, 'Réessayez.'))
    }
  }

  async function onUnarchive() {
    try {
      await unarchive.mutateAsync()
      toast.success('Article désarchivé')
    } catch (err) {
      toast.error('Le désarchivage a échoué', httpError(err, 'Réessayez.'))
    }
  }

  const options = p && !vatOptions.some((o) => o.value === String(toAmount(p.vat_rate)))
    ? [{ value: String(toAmount(p.vat_rate)), label: formatRate(toAmount(p.vat_rate)) }, ...vatOptions]
    : vatOptions

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={p?.name ?? 'Article'}
      description={p ? [p.reference, priceModeLabel(p.sale_price_mode, p.coefficient_name, p.coefficient_value)].filter(Boolean).join(' · ') : undefined}
      status={p?.archived_at ? <ToneBadge tone="neutral">Archivé</ToneBadge> : undefined}
      actions={<SaveIndicator status={save.status} />}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {p &&
            (p.archived_at ? (
              <Button variant="secondary" leadingIcon={ArchiveRestore} loading={unarchive.isPending} onClick={() => void onUnarchive()}>
                Désarchiver
              </Button>
            ) : (
              <Button variant="danger" leadingIcon={Archive} onClick={() => setConfirmArchive(true)}>
                Archiver
              </Button>
            ))}
        </>
      }
    >
      {!p ? (
        product.isError ? (
          <ErrorState title="Article introuvable" onRetry={() => void product.refetch()} />
        ) : (
          <Skeleton rows={8} />
        )
      ) : (
        <>
          <Section title="Informations">
            <FieldGrid>
              <Field label="Désignation" required>
                {/* Une designation vide n'est pas enregistree (le backend la refuse). */}
                <CommitInput value={p.name} onCommit={(v) => v.trim() && saveField({ name: v.trim() })} />
              </Field>
              <Field label="Référence">
                <CommitInput value={p.reference || ''} onCommit={(v) => saveField({ reference: v.trim() || null })} />
              </Field>
              <Field label="Prix HT">
                <CommitMoneyInput value={amountText(p.unit_price)} onCommit={(v) => saveAmount('unit_price', v)} />
              </Field>
              <Field label="Prix TTC" description="Le prix HT est recalculé avec le taux de TVA.">
                <CommitMoneyInput
                  value={amountText(productTTC(p))}
                  onCommit={(v) => saveField({ unit_price: htFromTTC(parseAmountInput(v) ?? 0, p.vat_rate) })}
                />
              </Field>
              <Field label="Prix d’achat HT">
                <CommitMoneyInput value={amountText(p.purchase_price)} onCommit={(v) => saveAmount('purchase_price', v)} />
              </Field>
              <Field label="TVA">
                <SelectInput options={options} value={String(toAmount(p.vat_rate))} onValueChange={(v) => saveField({ vat_rate: Number(v) })} />
              </Field>
              <Field label="Unité">
                <UnitCombobox value={p.unit || ''} onValueChange={(v) => v !== (p.unit || '') && saveField({ unit: v || null })} />
              </Field>
              {canSeeAccountCode(role) && (
                <Field label="Compte comptable">
                  <CommitInput value={p.account_code || ''} onCommit={(v) => saveField({ account_code: v.trim() || null })} />
                </Field>
              )}
            </FieldGrid>
          </Section>

          <Section title="Description">
            <Field label="Description" hideLabel>
              <CommitTextarea
                rows={3}
                placeholder="Description de l’article…"
                value={p.description || ''}
                onCommit={(v) => saveField({ description: v.trim() || null })}
              />
            </Field>
          </Section>

          <ProductSubLists productId={p.id} />
        </>
      )}

      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title="Archiver cet article ?"
        description="L’article ne sera plus visible dans le catalogue mais restera dans l’historique."
        confirmLabel="Archiver"
        destructive
        pending={archive.isPending}
        onConfirm={() => void onArchive()}
      />
    </Overlay>
  )
}
