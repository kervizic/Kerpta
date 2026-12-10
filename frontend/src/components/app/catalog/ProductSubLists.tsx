// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Sous-listes d'un article (onglets de la fiche) : variantes client, liens
// d'achat fournisseur, paliers de remise par quantite. Ajout par un petit
// formulaire, suppression confirmee (SettingsList).

import { useState, type ReactNode } from 'react'
import {
  Button,
  Field,
  FieldGrid,
  MoneyInput,
  Notice,
  Overlay,
  SelectInput,
  SettingsList,
  SwitchInput,
  Tabs,
  TextInput,
  toast,
} from '@/components/blocks'
import { useClientOptions } from '@/hooks/useClients'
import { useCoefficients, usePurchaseLinks, useQuantityDiscounts, useVariants } from '@/hooks/useProducts'
import { httpError } from '@/lib/api'
import {
  discountLabel,
  emptyDiscount,
  emptyPurchaseLink,
  emptyVariant,
  isDiscountValid,
  priceModeLabel,
  purchaseSalePrice,
  type DiscountForm,
  type PurchaseLinkForm,
  type VariantForm,
  type VariantPriceMode,
} from '@/lib/catalog'
import { formatEuro, formatRate, toAmount } from '@/lib/money'

const ALL_CLIENTS = '__all__'

/** Formulaire d'ajout : petit overlay, erreur de l'API affichee en tete. */
function AddDialog({
  title,
  open,
  onOpenChange,
  canSubmit,
  onSubmit,
  children,
}: {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  canSubmit: boolean
  onSubmit: () => Promise<unknown>
  children: ReactNode
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    setPending(true)
    setError('')
    try {
      await onSubmit()
      onOpenChange(false)
    } catch (err) {
      setError(httpError(err, 'L’ajout a échoué.'))
    } finally {
      setPending(false)
    }
  }
  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button variant="primary" loading={pending} disabled={!canSubmit} onClick={() => void submit()}>
            Ajouter
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <Notice tone="danger">{error}</Notice>}
        {children}
      </div>
    </Overlay>
  )
}

/** Suppression d'un element : l'echec est signale (l'ancien ecran l'ignorait). */
function useRemove(remove: { mutateAsync: (id: string) => Promise<unknown> }) {
  return (id: string) => void remove.mutateAsync(id).catch((err) => toast.error('La suppression a échoué', httpError(err, 'Réessayez.')))
}

// ── Variantes client ─────────────────────────────────────────────────────────

const PRICE_MODES: { value: VariantPriceMode; label: string }[] = [
  { value: 'inherit', label: 'Hériter' },
  { value: 'fixed', label: 'Fixe' },
  { value: 'coefficient', label: 'Coefficient' },
]

function VariantsList({ productId }: { productId: string }) {
  const { list, create, remove } = useVariants(productId)
  const clients = useClientOptions()
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<VariantForm>(emptyVariant)
  const set = (patch: Partial<VariantForm>) => setForm((f) => ({ ...f, ...patch }))
  const onRemove = useRemove(remove)
  const variants = list.data ?? []

  return (
    <>
      <SettingsList
        title={`Variantes client (${variants.length})`}
        description="Référence, désignation ou prix propres à un client."
        items={variants}
        itemKey={(v) => v.id}
        itemLabel={(v) => v.client_name || 'Client'}
        itemMeta={(v) =>
          [
            v.override_reference,
            v.override_name,
            priceModeLabel(v.price_mode, v.coefficient_name, v.coefficient_value) +
              (v.price_mode === 'fixed' && v.unit_price != null ? ` ${formatEuro(toAmount(v.unit_price))}` : ''),
          ]
            .filter(Boolean)
            .join(' · ')
        }
        emptyTitle="Aucune variante client"
        loading={list.isLoading}
        error={list.isError ? 'Les variantes n’ont pas pu être chargées.' : null}
        onRetry={() => void list.refetch()}
        onAdd={() => {
          setForm(emptyVariant())
          setAdding(true)
        }}
        onDelete={(v) => onRemove(v.id)}
      />
      <AddDialog
        title="Nouvelle variante client"
        open={adding}
        onOpenChange={setAdding}
        canSubmit={Boolean(form.clientId)}
        onSubmit={() => create.mutateAsync(form)}
      >
        <Field label="Client" required>
          <SelectInput
            placeholder="Choisir un client"
            options={(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            value={form.clientId}
            onValueChange={(clientId) => set({ clientId })}
          />
        </Field>
        <Field label="Référence client">
          <TextInput value={form.overrideRef} onChange={(e) => set({ overrideRef: e.target.value })} />
        </Field>
        <Field label="Désignation client">
          <TextInput value={form.overrideName} onChange={(e) => set({ overrideName: e.target.value })} />
        </Field>
        <Field label="Prix">
          <Tabs label="Mode de prix" items={PRICE_MODES} value={form.priceMode} onValueChange={(priceMode) => set({ priceMode })} />
        </Field>
        {form.priceMode === 'fixed' && (
          <Field label="Prix unitaire HT">
            <MoneyInput value={form.unitPrice} onValueChange={(unitPrice) => set({ unitPrice })} />
          </Field>
        )}
      </AddDialog>
    </>
  )
}

// ── Liens d'achat ────────────────────────────────────────────────────────────

const SALE_MODES: { value: PurchaseLinkForm['salePriceMode']; label: string }[] = [
  { value: 'coefficient', label: 'Coefficient' },
  { value: 'fixed', label: 'Prix fixe' },
]

function PurchaseLinksList({ productId }: { productId: string }) {
  const { list, create, remove } = usePurchaseLinks(productId)
  const [adding, setAdding] = useState(false)
  const coefficients = useCoefficients(adding)
  const [form, setForm] = useState<PurchaseLinkForm>(emptyPurchaseLink)
  const set = (patch: Partial<PurchaseLinkForm>) => setForm((f) => ({ ...f, ...patch }))
  const onRemove = useRemove(remove)
  const links = list.data ?? []

  return (
    <>
      <SettingsList
        title={`Achats liés (${links.length})`}
        description="Prix d’achat fournisseur et règle du prix de vente."
        items={links}
        itemKey={(l) => l.id}
        itemLabel={(l) => l.supplier_name || l.supplier_reference || 'Achat sans fournisseur'}
        itemMeta={(l) => {
          const sale = purchaseSalePrice(l)
          return [
            l.supplier_name && l.supplier_reference ? `Réf. ${l.supplier_reference}` : null,
            l.purchase_price != null ? `Achat ${formatEuro(toAmount(l.purchase_price))} HT` : null,
            l.sale_price_mode === 'coefficient' ? priceModeLabel('coefficient', l.coefficient_name, l.coefficient_value) : 'Prix fixe',
            sale != null ? `Vente ${formatEuro(sale)} HT` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        }}
        isDefault={(l) => l.is_default}
        emptyTitle="Aucun lien d’achat fournisseur"
        loading={list.isLoading}
        error={list.isError ? 'Les achats liés n’ont pas pu être chargés.' : null}
        onRetry={() => void list.refetch()}
        onAdd={() => {
          setForm(emptyPurchaseLink())
          setAdding(true)
        }}
        onDelete={(l) => onRemove(l.id)}
      />
      <AddDialog title="Lier un achat" open={adding} onOpenChange={setAdding} canSubmit onSubmit={() => create.mutateAsync(form)}>
        <FieldGrid>
          <Field label="Référence fournisseur">
            <TextInput value={form.supplierRef} onChange={(e) => set({ supplierRef: e.target.value })} />
          </Field>
          <Field label="Prix d’achat HT">
            <MoneyInput value={form.purchasePrice} onValueChange={(purchasePrice) => set({ purchasePrice })} />
          </Field>
        </FieldGrid>
        <Field label="Prix de vente">
          <Tabs label="Règle du prix de vente" items={SALE_MODES} value={form.salePriceMode} onValueChange={(salePriceMode) => set({ salePriceMode })} />
        </Field>
        {form.salePriceMode === 'coefficient' ? (
          <Field label="Coefficient">
            <SelectInput
              placeholder="Choisir un coefficient"
              options={(coefficients.data ?? []).map((c) => ({ value: c.id, label: `${c.name} (×${String(toAmount(c.value)).replace('.', ',')})` }))}
              value={form.coefficientId}
              onValueChange={(coefficientId) => set({ coefficientId })}
            />
          </Field>
        ) : (
          <Field label="Prix de vente fixe HT">
            <MoneyInput value={form.fixedSalePrice} onValueChange={(fixedSalePrice) => set({ fixedSalePrice })} />
          </Field>
        )}
        <SwitchInput label="Achat par défaut" checked={form.isDefault} onCheckedChange={(isDefault) => set({ isDefault })} />
      </AddDialog>
    </>
  )
}

// ── Paliers de remise par quantite ───────────────────────────────────────────

function DiscountsList({ productId }: { productId: string }) {
  const { list, create, remove } = useQuantityDiscounts(productId)
  const clients = useClientOptions()
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState<DiscountForm>(emptyDiscount)
  const set = (patch: Partial<DiscountForm>) => setForm((f) => ({ ...f, ...patch }))
  const onRemove = useRemove(remove)
  const discounts = list.data ?? []

  return (
    <>
      <SettingsList
        title={`Paliers de remise (${discounts.length})`}
        description="Remise appliquée à partir d’une quantité."
        items={discounts}
        itemKey={(d) => d.id}
        itemLabel={discountLabel}
        itemMeta={(d) => d.client_name || 'Tous les clients'}
        emptyTitle="Aucun palier de remise par quantité"
        loading={list.isLoading}
        error={list.isError ? 'Les paliers n’ont pas pu être chargés.' : null}
        onRetry={() => void list.refetch()}
        onAdd={() => {
          setForm(emptyDiscount())
          setAdding(true)
        }}
        onDelete={(d) => onRemove(d.id)}
      />
      <AddDialog
        title="Ajouter un palier"
        open={adding}
        onOpenChange={setAdding}
        canSubmit={isDiscountValid(form)}
        onSubmit={() => create.mutateAsync(form)}
      >
        <FieldGrid>
          <Field label="Quantité minimum" required>
            <MoneyInput suffix={null} value={form.minQuantity} onValueChange={(minQuantity) => set({ minQuantity })} />
          </Field>
          <Field label="Remise" required description={`Entre ${formatRate(0.01)} et ${formatRate(100)}.`}>
            <MoneyInput suffix="%" value={form.discountPercent} onValueChange={(discountPercent) => set({ discountPercent })} />
          </Field>
        </FieldGrid>
        <Field label="Client">
          <SelectInput
            options={[{ value: ALL_CLIENTS, label: 'Tous les clients' }, ...(clients.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
            value={form.clientId || ALL_CLIENTS}
            onValueChange={(id) => set({ clientId: id === ALL_CLIENTS ? '' : id })}
          />
        </Field>
      </AddDialog>
    </>
  )
}

// ── Onglets ──────────────────────────────────────────────────────────────────

type SubTab = 'variants' | 'purchases' | 'discounts'

const SUB_TABS: { value: SubTab; label: string }[] = [
  { value: 'variants', label: 'Variantes' },
  { value: 'purchases', label: 'Achats' },
  { value: 'discounts', label: 'Paliers' },
]

export function ProductSubLists({ productId }: { productId: string }) {
  const [tab, setTab] = useState<SubTab>('variants')
  return (
    <div className="flex flex-col gap-4">
      <Tabs label="Détails de l’article" items={SUB_TABS} value={tab} onValueChange={setTab} />
      {tab === 'variants' && <VariantsList productId={productId} />}
      {tab === 'purchases' && <PurchaseLinksList productId={productId} />}
      {tab === 'discounts' && <DiscountsList productId={productId} />}
    </div>
  )
}
