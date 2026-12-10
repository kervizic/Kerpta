// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Configuration IA de la plateforme (super-admin, spec 17) : types de l'API
// /api/admin/ai, fournisseurs, roles, fonctionnalites et charges utiles.

export interface AiProvider {
  id: string
  name: string
  type: string
  base_url: string | null
  is_active: boolean
  last_check_at: string | null
  last_check_ok: boolean | null
  model_count: number
}

export interface AiModel {
  id: string
  provider_id: string
  provider_name: string
  provider_type: string
  model_id: string
  display_name: string
  capabilities: string[] | null
  context_window: number | null
  is_active: boolean
}

export type AiRole = 'vl' | 'instruct' | 'thinking'

export interface AiConfig {
  ai_enabled: boolean
  ai_litellm_base_url: string | null
  has_master_key: boolean
  ai_paddlex_url: string | null
  ai_features: Record<string, boolean> | null
  ai_extraction_prompt: string | null
  roles: Record<AiRole, AiModel | null>
}

export interface AiUsage {
  total_tokens_in: number
  total_tokens_out: number
  total_calls: number
  calls_by_role: Record<string, number>
  daily_stats: { date: string; tokens_in: number; tokens_out: number; calls: number }[] | null
  top_organizations: { name: string; tokens: number }[] | null
}

export const AI_PROVIDER_TYPES = [
  { value: 'ollama', label: 'Ollama (local)' },
  { value: 'vllm', label: 'vLLM (local GPU)' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic (Claude)' },
  { value: 'mistral', label: 'Mistral' },
  { value: 'google', label: 'Google (Gemini)' },
  { value: 'openai_compatible', label: 'Compatible OpenAI' },
] as const

export function providerTypeLabel(type: string): string {
  return AI_PROVIDER_TYPES.find((t) => t.value === type)?.label ?? type
}

export const AI_ROLES: readonly { role: AiRole; label: string; description: string }[] = [
  { role: 'vl', label: 'VL (Vision)', description: 'OCR, lecture de documents' },
  { role: 'instruct', label: 'Instruct', description: 'Catégorisation, chat, rédaction' },
  { role: 'thinking', label: 'Thinking', description: 'Analyse financière complexe' },
]

export const AI_FEATURES: readonly { key: string; label: string; role: AiRole; description: string }[] = [
  { key: 'ocr', label: 'OCR factures', role: 'vl', description: 'Scan et extraction structurée' },
  { key: 'categorize', label: 'Catégorisation PCG', role: 'instruct', description: 'Suggestion de compte comptable' },
  { key: 'chat', label: 'Assistant chat', role: 'instruct', description: 'Chat contextuel dans la barre latérale' },
  { key: 'generate', label: 'Aide à la rédaction', role: 'instruct', description: 'Génération de PV, mails, descriptions' },
  { key: 'analysis', label: 'Analyse financière', role: 'thinking', description: 'Questions complexes sur le bilan' },
]

/** Champs du formulaire fournisseur selon le type (regles de l'ancien ecran). */
export function providerFields(type: string): { url: boolean; apiKey: boolean; apiKeyOptional: boolean } {
  return {
    url: !['openai', 'anthropic', 'mistral', 'google'].includes(type),
    apiKey: type !== 'ollama' && type !== 'vllm',
    apiKeyOptional: type === 'openai_compatible',
  }
}

export interface AiProviderForm {
  name: string
  type: string
  base_url: string
  /** Jamais relue : vide = cle inchangee cote serveur. */
  api_key: string
}

export function providerForm(p: AiProvider | null): AiProviderForm {
  return p ? { name: p.name, type: p.type, base_url: p.base_url ?? '', api_key: '' } : { name: '', type: 'ollama', base_url: '', api_key: '' }
}

/**
 * Charge utile fournisseur. En modification, une cle vide est omise : le
 * serveur (PUT /ai/providers/{id}) ecrirait sinon une cle vide a la place
 * de l'existante (l'ancien ecran l'effacait a chaque modification).
 */
export function providerPayload(form: AiProviderForm, editing: boolean) {
  return editing && !form.api_key ? { ...form, api_key: undefined } : form
}

/** Fonctionnalite active seulement si son role a un modele ; absente = active. */
export function featureState(config: AiConfig | null | undefined, feature: (typeof AI_FEATURES)[number]) {
  const roleAssigned = Boolean(config?.roles?.[feature.role]?.id)
  const enabled = (config?.ai_features ?? {})[feature.key] !== false && roleAssigned
  return { roleAssigned, enabled }
}

export function featuresPayload(config: AiConfig | null | undefined, key: string, enabled: boolean) {
  return { ai_features: { ...(config?.ai_features ?? {}), [key]: enabled } }
}

/** PUT /ai/roles : les trois roles, celui modifie remplace ("" = non configure). */
export function rolesPayload(config: AiConfig | null | undefined, role: AiRole, modelId: string): Record<AiRole, string | null> {
  const payload: Record<AiRole, string | null> = {
    vl: config?.roles?.vl?.id || null,
    instruct: config?.roles?.instruct?.id || null,
    thinking: config?.roles?.thinking?.id || null,
  }
  payload[role] = modelId || null
  return payload
}

export interface AiGeneralForm {
  litellmUrl: string
  /** Jamais relue : vide = cle maitresse inchangee. */
  litellmKey: string
  paddlexUrl: string
}

export function generalForm(config: AiConfig | null | undefined): AiGeneralForm {
  return { litellmUrl: config?.ai_litellm_base_url || 'http://litellm:4000', litellmKey: '', paddlexUrl: config?.ai_paddlex_url || '' }
}

/** PUT /ai/config (section General) : `ai_enabled` renvoye tel que lu, cle omise si vide. */
export function generalPayload(config: AiConfig | null | undefined, form: AiGeneralForm) {
  return {
    ai_enabled: config?.ai_enabled ?? false,
    ai_litellm_base_url: form.litellmUrl || null,
    ai_litellm_master_key: form.litellmKey || undefined,
    ai_paddlex_url: form.paddlexUrl || null,
  }
}

/** 12345 -> "12,3k" (milliers, une decimale). */
export function formatThousands(n: number): string {
  return `${(n / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`
}

/** Modeles regroupes par fournisseur (fournisseurs sans modele omis). */
export function modelsByProvider(providers: readonly AiProvider[], models: readonly AiModel[]) {
  return providers
    .map((p) => ({ provider: p, models: models.filter((m) => m.provider_id === p.id) }))
    .filter((g) => g.models.length > 0)
}
