// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Page publique /kit : chaque bloc du kit dans tous ses etats, clair et
// sombre, avec des donnees fictives. Hors authentification, non liee dans la
// navigation, aucun appel API (spec 19, etape 2). Retiree a l'etape 7.

import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Bell, FileDown, Moon, Pencil, Plus, Sun, Trash2 } from 'lucide-react'
import {
  Button,
  ComboboxInput,
  DataList,
  DateInput,
  DateText,
  EmptyState,
  ErrorState,
  Field,
  FieldGrid,
  IconButton,
  LineEditor,
  Money,
  MoneyInput,
  NumberInput,
  Overlay,
  Page,
  Section,
  SelectInput,
  SettingsList,
  Skeleton,
  StatusBadge,
  SwitchInput,
  Tabs,
  TextareaInput,
  TextInput,
  ToneBadge,
  Toaster,
  Totals,
  toast,
  type DataColumn,
  type EditorLine,
} from '@/components/blocks'
import { calcTotals } from '@/lib/money'
import { STATUS_REGISTRY, type DocumentKind, type Tone } from '@/lib/status'
import { useThemeStore } from '@/stores/themeStore'
import { WEIGHT } from '@/components/blocks/tokens'
import { KitNewQuoteButton, KitQuotesScreen } from './KitPageQuotes'
import {
  KIT_BANK_ACCOUNTS,
  KIT_CLIENT_OPTIONS,
  KIT_INVOICES,
  KIT_PRODUCTS,
  KIT_UNITS,
  kitQuoteLines,
  type KitInvoice,
} from './KitPageData'

const DOC_KINDS: { kind: DocumentKind; label: string }[] = [
  { kind: 'quote', label: 'Devis' },
  { kind: 'invoice', label: 'Factures' },
  { kind: 'execution', label: 'Exécutions' },
  { kind: 'contract', label: 'Contrats' },
  { kind: 'import', label: 'Imports' },
]

const TONES: Tone[] = ['neutral', 'info', 'success', 'warning', 'danger', 'brand']

const INVOICE_COLUMNS: DataColumn<KitInvoice>[] = [
  { key: 'number', header: 'N°', cell: (f) => f.number, mobile: 'title' },
  { key: 'client', header: 'Client', cell: (f) => f.client, mobile: 'subtitle' },
  { key: 'due', header: 'Échéance', cell: (f) => <DateText value={f.due_date} /> },
  { key: 'total', header: 'Total TTC', align: 'right', cell: (f) => <Money value={f.total_ttc} />, mobile: 'amount' },
  { key: 'paid', header: 'Payé', align: 'right', cell: (f) => <Money value={f.amount_paid} />, mobile: 'hidden' },
  { key: 'status', header: 'Statut', cell: (f) => <StatusBadge kind="invoice" status={f.status} />, mobile: 'badge' },
]

/** Un bloc presente : titre, etats decrits, rendu. */
function Demo({ title, states, children }: { title: string; states?: string; children: ReactNode }) {
  return (
    <Section title={title} description={states}>
      <div className="flex flex-col gap-4">{children}</div>
    </Section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
      <span className="w-32 shrink-0 text-body text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-2 text-body">{children}</div>
    </div>
  )
}

// Apercu d'un ecran complet (coque + page) sur donnees fictives :
// /kit?ecran=devis|factures|suivi|contrats|clients|catalogue|imports|reglages-*|onboarding|tableau-de-bord
const KitScreenPreview = lazy(() => import('./kit/KitScreenPreview'))
const PREVIEW_SCREENS = [
  'devis', 'factures', 'suivi', 'contrats', 'clients', 'catalogue', 'imports',
  'reglages-structure', 'reglages-modules', 'reglages-stockage', 'reglages-cles-api', 'reglages-ia', 'reglages-vente', 'reglages-documents',
  'onboarding', 'tableau-de-bord',
] as const

// Apercu d'un ecran d'entree (vue seule) : /kit?ecran=connexion|retour-connexion|invitation&etat=...
const KitEntryPreview = lazy(() => import('./kit/KitEntryPreview'))
const ENTRY_SCREENS = ['connexion', 'retour-connexion', 'invitation'] as const

export default function KitPage() {
  const ecran = new URLSearchParams(window.location.search).get('ecran')
  const entry = ENTRY_SCREENS.find((s) => s === ecran)
  if (entry) {
    return (
      <Suspense fallback={null}>
        <KitEntryPreview screen={entry} />
      </Suspense>
    )
  }
  const screen = PREVIEW_SCREENS.find((s) => s === ecran)
  if (screen) {
    return (
      <Suspense fallback={null}>
        <KitScreenPreview screen={screen} />
      </Suspense>
    )
  }
  return <KitCatalog />
}

function KitCatalog() {
  const { theme, toggle } = useThemeStore()
  const openDevis = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('devis')
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Page
        title="Kit Kerpta"
        subtitle="Les blocs de l'interface, dans tous leurs états. Page de travail, hors navigation."
        actions={
          <Button variant="tertiary" leadingIcon={theme === 'dark' ? Sun : Moon} onClick={toggle}>
            {theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          </Button>
        }
      >
        <nav aria-label="Sommaire du kit" className="flex flex-wrap gap-x-4 gap-y-1 text-body text-muted-foreground">
          {['Boutons', 'Badges', 'Formats', 'Champs', 'Onglets', 'Listes', 'Overlays', 'Lignes', 'Réglages', 'États', 'Écran Devis'].map((s) => (
            <a key={s} href={`#${slug(s)}`} className="underline-offset-4 hover:text-foreground hover:underline">
              {s}
            </a>
          ))}
        </nav>

        <Anchor id="boutons" />
        <ButtonsDemo />
        <Anchor id="badges" />
        <BadgesDemo />
        <Anchor id="formats" />
        <FormatsDemo />
        <Anchor id="champs" />
        <FieldsDemo />
        <Anchor id="onglets" />
        <TabsDemo />
        <Anchor id="listes" />
        <ListsDemo />
        <Anchor id="overlays" />
        <OverlaysDemo />
        <Anchor id="lignes" />
        <LinesDemo />
        <Anchor id="reglages" />
        <SettingsDemo />
        <Anchor id="etats" />
        <StatesDemo />
        <Section description="Section sans titre ni actions : sa description s'affiche seule.">
          <p className="text-body text-muted-foreground">Contenu de la section.</p>
        </Section>
        <Anchor id="ecran-devis" />
        <Section
          title="Écran Devis assemblé"
          description="Démonstration du kit. Écrans réels (coque + page sur données fictives) : /kit?ecran=devis, factures, suivi, contrats, clients, catalogue, imports, puis onboarding (état choisi par &etat= : choix, creation, rejoindre) et tableau-de-bord (documents, vide, erreur). Écrans d'entrée (vue seule, état choisi par &etat=) : /kit?ecran=connexion (chargement, fournisseurs, aucun, erreur), retour-connexion (en-cours, erreur), invitation (chargement, apercu, nominative, invalide, acceptee). Cliquez une ligne pour ouvrir le devis, puis « Modifier l'article » pour empiler un second overlay."
          actions={<KitNewQuoteButton />}
        >
          <KitQuotesScreen openFirst={openDevis} />
        </Section>
      </Page>
      <Toaster />
    </div>
  )
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
}

function Anchor({ id }: { id: string }) {
  return <span id={id} className="-mb-6 block scroll-mt-4" aria-hidden />
}

// ── Boutons ──────────────────────────────────────────────────────────────────

function ButtonsDemo() {
  return (
    <Demo
      title="Boutons"
      states="Survol : fond plus soutenu et icône plus épaisse. Appui : la surface se resserre d'un pixel. Focus clavier : anneau orange. Désactivé : 50 % d'opacité. Chargement : la largeur ne bouge pas."
    >
      <Row label="Variantes">
        <Button variant="primary" leadingIcon={Plus}>Nouveau devis</Button>
        <Button variant="secondary">Secondaire</Button>
        <Button variant="tertiary">Tertiaire</Button>
        <Button variant="ghost">Discret</Button>
        <Button variant="danger" leadingIcon={Trash2}>Supprimer</Button>
      </Row>
      <Row label="Désactivé">
        <Button variant="primary" disabled>Envoyer</Button>
        <Button variant="tertiary" disabled>Tertiaire</Button>
        <Button variant="danger" disabled>Supprimer</Button>
      </Row>
      <Row label="Chargement">
        <Button variant="primary" loading>Enregistrer</Button>
        <Button variant="tertiary" loading>Exporter</Button>
      </Row>
      <Row label="Compact">
        <Button variant="primary" size="compact">Valider</Button>
        <Button variant="tertiary" size="compact">Annuler</Button>
      </Row>
      <Row label="Icône seule">
        <IconButton label="Télécharger le PDF" icon={FileDown} />
        <IconButton label="Modifier" icon={Pencil} />
        <IconButton label="Notifications" icon={Bell} variant="tertiary" />
        <IconButton label="Supprimer (désactivé)" icon={Trash2} disabled />
      </Row>
    </Demo>
  )
}

// ── Badges ───────────────────────────────────────────────────────────────────

function BadgesDemo() {
  return (
    <Demo title="Badges de statut" states="Un registre unique (lib/status.ts) : brouillon neutre, envoyé en info, validé en succès, partiel en avertissement, refusé en danger, annulé atténué.">
      {DOC_KINDS.map(({ kind, label }) => (
        <Row key={kind} label={label}>
          {Object.keys(STATUS_REGISTRY[kind]).map((s) => (
            <StatusBadge key={s} kind={kind} status={s} />
          ))}
        </Row>
      ))}
      <Row label="Tons">
        {TONES.map((t) => (
          <ToneBadge key={t} tone={t}>
            {t}
          </ToneBadge>
        ))}
        <ToneBadge tone="neutral" muted>
          atténué
        </ToneBadge>
      </Row>
    </Demo>
  )
}

// ── Formats ──────────────────────────────────────────────────────────────────

function FormatsDemo() {
  return (
    <Demo title="Montants et dates" states="Format fr-FR, chiffres tabulaires. Valeur absente : rien n’est affiché.">
      <Row label="Money">
        <Money value={1234.5} />
        <Money value={0} />
        <Money value={-250} />
        <Money value={1250000} />
        <Money value={null} />
      </Row>
      <Row label="DateText">
        <DateText value="2026-12-09" />
        <DateText value="2026-12-09" format="medium" />
        <DateText value="2026-12-09" format="long" />
        <DateText value={null} />
      </Row>
    </Demo>
  )
}

// ── Champs ───────────────────────────────────────────────────────────────────

function FieldsDemo() {
  const [text, setText] = useState('Boulangerie Martin')
  const [qty, setQty] = useState('3')
  const [amount, setAmount] = useState('1250.00')
  const [date, setDate] = useState('2026-12-09')
  const [vat, setVat] = useState('20')
  const [client, setClient] = useState(KIT_CLIENT_OPTIONS[1].value)
  const [notes, setNotes] = useState('')
  const [reminder, setReminder] = useState(true)
  return (
    <Demo title="Champs" states="Libellé, contrôle, aide ou erreur. Focus : bordure renforcée. Erreur : bordure et message en rouge, annoncé aux lecteurs d'écran.">
      <FieldGrid columns={3}>
        <Field label="Raison sociale" required description="Telle qu'inscrite au registre">
          <TextInput value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label="Quantité">
          <NumberInput value={qty} onChange={(e) => setQty(e.target.value)} min={0} step={1} />
        </Field>
        <Field label="Montant HT">
          <MoneyInput value={amount} onValueChange={setAmount} />
        </Field>
        <Field label="Date d'émission">
          <DateInput value={date} onValueChange={setDate} />
        </Field>
        <Field label="Taux de TVA">
          <SelectInput
            options={[20, 10, 5.5, 2.1, 0].map((r) => ({ value: String(r), label: `${String(r).replace('.', ',')} %` }))}
            value={vat}
            onValueChange={setVat}
          />
        </Field>
        <Field label="Client">
          <ComboboxInput options={KIT_CLIENT_OPTIONS} value={client} onValueChange={setClient} placeholder="Rechercher un client" clearable />
        </Field>
        <Field label="SIRET" error="Le SIRET doit comporter 14 chiffres.">
          <TextInput defaultValue="123 456 789" aria-invalid />
        </Field>
        <Field label="IBAN" description="Champ désactivé">
          <TextInput defaultValue="FR76 1680 6000 0112 3456 7890 123" disabled />
        </Field>
        <Field label="Échéance (désactivée)">
          <DateInput value="" onValueChange={() => undefined} disabled />
        </Field>
      </FieldGrid>
      <Field label="Conditions particulières" description="Imprimées en bas du document">
        <TextareaInput rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Acompte de 30 % à la commande..." />
      </Field>
      <div className="flex flex-wrap gap-6">
        <SwitchInput label="Relance automatique" checked={reminder} onCheckedChange={setReminder} />
        <SwitchInput label="Interrupteur désactivé" checked={false} onCheckedChange={() => undefined} disabled />
      </div>
    </Demo>
  )
}

// ── Onglets ──────────────────────────────────────────────────────────────────

function TabsDemo() {
  const [tab, setTab] = useState('variants')
  const labels: Record<string, string> = {
    variants: 'Prix spécifiques par client.',
    purchases: 'Liens fournisseurs et prix d\'achat.',
    tiers: 'Remises par quantité.',
  }
  return (
    <Demo title="Onglets" states="Segmentés : la pastille glisse vers l'onglet choisi ; flèches du clavier pour naviguer.">
      <Tabs
        label="Détail de l'article"
        value={tab}
        onValueChange={setTab}
        items={[
          { value: 'variants', label: 'Variantes' },
          { value: 'purchases', label: 'Achats' },
          { value: 'tiers', label: 'Paliers' },
        ]}
      />
      <p className="text-body text-muted-foreground">{labels[tab]}</p>
    </Demo>
  )
}

// ── Listes ───────────────────────────────────────────────────────────────────

function ListsDemo() {
  const [state, setState] = useState<'normal' | 'loading' | 'empty' | 'error'>('normal')
  return (
    <Demo
      title="DataList"
      states="Une définition de colonnes : tableau en desktop, cartes en mobile. Survol : la surbrillance glisse de ligne en ligne. Entrée ouvre la ligne au clavier. États chargement, vide et erreur intégrés."
    >
      <Tabs
        label="État de la liste"
        value={state}
        onValueChange={setState}
        items={[
          { value: 'normal', label: 'Normal' },
          { value: 'loading', label: 'Chargement' },
          { value: 'empty', label: 'Vide' },
          { value: 'error', label: 'Erreur' },
        ]}
      />
      <DataList
        label="Factures"
        columns={INVOICE_COLUMNS}
        rows={state === 'normal' ? KIT_INVOICES : []}
        rowKey={(f) => f.id}
        rowLabel={(f) => f.number}
        onRowClick={(f) => toast.info(`Ouverture de ${f.number}`)}
        loading={state === 'loading'}
        error={state === 'error' ? 'Le serveur ne répond pas (erreur 503).' : null}
        onRetry={() => setState('normal')}
        empty={{ title: 'Aucune facture', description: 'Les factures validées apparaîtront ici.', action: <Button variant="tertiary" leadingIcon={Plus}>Nouvelle facture</Button> }}
        pagination={{ page: 1, pageSize: 25, total: state === 'normal' ? KIT_INVOICES.length : 0, onPageChange: () => undefined }}
      />
    </Demo>
  )
}

// ── Overlays ─────────────────────────────────────────────────────────────────

function OverlaysDemo() {
  const [size, setSize] = useState<'sm' | 'md' | 'lg' | null>(null)
  return (
    <Demo title="Overlay et confirmation" states="Focus piégé dans le panneau, Échap ferme le plus haut, pied collant quand le contenu défile.">
      <Row label="Tailles">
        <Button variant="tertiary" onClick={() => setSize('sm')}>Petit</Button>
        <Button variant="tertiary" onClick={() => setSize('md')}>Moyen</Button>
        <Button variant="tertiary" onClick={() => setSize('lg')}>Large</Button>
      </Row>
      <p className="text-body text-muted-foreground">
        La confirmation destructive et l'empilement sont visibles dans l'écran Devis plus bas.
      </p>
      <Overlay
        open={size !== null}
        onOpenChange={(o) => !o && setSize(null)}
        size={size ?? 'md'}
        title="Nouveau client"
        description="Les champs marqués d'une étoile sont obligatoires."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSize(null)}>Annuler</Button>
            <Button variant="primary" onClick={() => { setSize(null); toast.success('Client créé') }}>Créer le client</Button>
          </>
        }
      >
        <FieldGrid>
          <Field label="Nom" required>
            <TextInput placeholder="Boulangerie Martin" />
          </Field>
          <Field label="Email">
            <TextInput type="email" placeholder="contact@exemple.fr" />
          </Field>
        </FieldGrid>
      </Overlay>
    </Demo>
  )
}

// ── Lignes ───────────────────────────────────────────────────────────────────

function LinesDemo() {
  const [lines, setLines] = useState<EditorLine[]>(kitQuoteLines)
  const [ttc, setTtc] = useState(false)
  const totals = calcTotals(lines, 'none', '')
  const readOnlyLines = kitQuoteLines().slice(0, 2)
  return (
    <Demo
      title="LineEditor et Totals"
      states="Saisie HT par défaut, saisie TTC en option (le prix unitaire HT est recalculé). Ligne à 0 % : rappel de la mention légale. Lecture seule : champs désactivés, sans actions."
    >
      <SwitchInput label="Colonne Total TTC (saisie en TTC)" checked={ttc} onCheckedChange={setTtc} />
      <LineEditor
        lines={lines}
        onChange={setLines}
        columns={{ total_ttc: ttc }}
        units={KIT_UNITS}
        products={KIT_PRODUCTS}
        onEditProduct={() => toast.info("Ouvrirait la fiche de l'article")}
        onRefreshProduct={() => toast.info('Ligne actualisée depuis le catalogue')}
      />
      <Totals totals={totals} showVatBreakdown />
      <div className="border-t border-border pt-4">
        <p className="mb-2 text-body text-muted-foreground">Lecture seule (facture validée)</p>
        <LineEditor lines={readOnlyLines} onChange={() => undefined} readOnly />
      </div>
    </Demo>
  )
}

// ── Reglages ─────────────────────────────────────────────────────────────────

function SettingsDemo() {
  const [units, setUnits] = useState(KIT_UNITS.slice(0, 4).map((u, i) => ({ id: String(i), label: u })))
  const [accounts, setAccounts] = useState(KIT_BANK_ACCOUNTS)
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <SettingsList
        title="Unités"
        description="Édition en ligne : Entrée enregistre, Échap annule."
        items={units}
        itemKey={(u) => u.id}
        itemLabel={(u) => u.label}
        emptyTitle="Aucune unité pour l'instant"
        onInlineSave={(item, label) =>
          setUnits((prev) => (item ? prev.map((u) => (u.id === item.id ? { ...u, label } : u)) : [...prev, { id: crypto.randomUUID(), label }]))
        }
        onDelete={(item) => setUnits((prev) => prev.filter((u) => u.id !== item.id))}
      />
      <SettingsList
        title="Comptes bancaires"
        description="Édition par formulaire, suppression confirmée."
        items={accounts}
        itemKey={(a) => a.id}
        itemLabel={(a) => a.label}
        itemMeta={(a) => `${a.bank} · ${a.iban}`}
        isDefault={(a) => a.is_default}
        onAdd={() => toast.info('Ouvrirait le formulaire de compte')}
        onEdit={(a) => toast.info(`Modifier ${a.label}`)}
        onDelete={(a) => setAccounts((prev) => prev.filter((x) => x.id !== a.id))}
      />
      <SettingsList title="Moyens de paiement (chargement)" items={[]} itemKey={() => ''} itemLabel={() => ''} loading />
      <SettingsList
        title="Taux de TVA (erreur)"
        items={[]}
        itemKey={() => ''}
        itemLabel={() => ''}
        error="Impossible de joindre le serveur."
        onRetry={() => toast.info('Nouvel essai')}
      />
    </div>
  )
}

// ── Etats ────────────────────────────────────────────────────────────────────

function StatesDemo() {
  return (
    <Demo title="États et notifications" states="Retours homogènes : vide, erreur, chargement, notifications éphémères.">
      <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-2">
          <EmptyState title="Aucun devis" description="Créez votre premier devis pour commencer." action={<Button variant="primary" size="compact" leadingIcon={Plus}>Nouveau devis</Button>} />
        </div>
        <div className="p-2">
          <ErrorState onRetry={() => toast.info('Nouvel essai')} />
        </div>
        <div className="p-4">
          <Skeleton rows={5} />
        </div>
      </div>
      <Row label="Notifications">
        <Button variant="tertiary" onClick={() => toast.success('Devis envoyé', 'DV-2026-0003 à Boulangerie Martin')}>Succès</Button>
        <Button variant="tertiary" onClick={() => toast.error("Échec de l'envoi", 'Adresse email du client manquante.')}>Erreur</Button>
        <Button variant="tertiary" onClick={() => toast.info('Synchronisation en cours')}>Information</Button>
        <Button variant="tertiary" onClick={() => toast.warning('Facture FA-2026-0006 en retard', 'Échéance dépassée de 12 jours.')}>Avertissement</Button>
      </Row>
      <p className="text-body text-muted-foreground" style={WEIGHT.normal}>
        <Money value={calcTotals(kitQuoteLines(), 'none', '').totalTTC} /> : total TTC du devis de démonstration.
      </p>
    </Demo>
  )
}
