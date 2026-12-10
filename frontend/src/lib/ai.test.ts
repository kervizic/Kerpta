// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { describe, expect, it } from 'vitest'
import { AI_FEATURES, featureState, featuresPayload, formatThousands, generalForm, generalPayload, modelsByProvider, providerFields, providerPayload, rolesPayload, type AiConfig, type AiModel, type AiProvider } from './ai'

const model = (id: string, provider_id = 'p1'): AiModel => ({ id, provider_id, provider_name: 'P', provider_type: 'ollama', model_id: id, display_name: id, capabilities: null, context_window: null, is_active: true })
const CONFIG: AiConfig = {
  ai_enabled: true, ai_litellm_base_url: null, has_master_key: true, ai_paddlex_url: 'http://ocr.exemple.test:12321',
  ai_features: { chat: false }, ai_extraction_prompt: null,
  roles: { vl: model('m-vl'), instruct: model('m-in'), thinking: null },
}

describe('configuration IA', () => {
  it('test_champs_fournisseur_selon_type', () => {
    expect(providerFields('ollama')).toEqual({ url: true, apiKey: false, apiKeyOptional: false })
    expect(providerFields('openai')).toEqual({ url: false, apiKey: true, apiKeyOptional: false })
    expect(providerFields('openai_compatible')).toEqual({ url: true, apiKey: true, apiKeyOptional: true })
  })

  it('test_cle_fournisseur_conservee_si_non_ressaisie', () => {
    const form = { name: 'P', type: 'openai', base_url: '', api_key: '' }
    expect(JSON.stringify(providerPayload(form, true))).not.toContain('api_key')
    expect(providerPayload(form, false)).toEqual(form)
    expect(providerPayload({ ...form, api_key: 'k' }, true).api_key).toBe('k')
  })

  it('test_fonctionnalite_inactive_sans_modele_de_role', () => {
    const f = (key: string) => featureState(CONFIG, AI_FEATURES.find((x) => x.key === key)!)
    expect(f('ocr')).toEqual({ roleAssigned: true, enabled: true })
    expect(f('chat')).toEqual({ roleAssigned: true, enabled: false })
    expect(f('analysis')).toEqual({ roleAssigned: false, enabled: false })
    expect(featuresPayload(CONFIG, 'ocr', false)).toEqual({ ai_features: { chat: false, ocr: false } })
  })

  it('test_roles_envoyes_ensemble', () => {
    expect(rolesPayload(CONFIG, 'thinking', 'm-th')).toEqual({ vl: 'm-vl', instruct: 'm-in', thinking: 'm-th' })
    expect(rolesPayload(CONFIG, 'vl', '')).toEqual({ vl: null, instruct: 'm-in', thinking: null })
  })

  it('test_cle_maitresse_jamais_relue_et_omise_si_vide', () => {
    const form = generalForm(CONFIG)
    expect(form).toEqual({ litellmUrl: 'http://litellm:4000', litellmKey: '', paddlexUrl: 'http://ocr.exemple.test:12321' })
    expect(generalPayload(CONFIG, form)).toEqual({ ai_enabled: true, ai_litellm_base_url: 'http://litellm:4000', ai_litellm_master_key: undefined, ai_paddlex_url: 'http://ocr.exemple.test:12321' })
  })

  it('test_formatage_et_regroupement', () => {
    expect(formatThousands(12345)).toBe('12,3k')
    const providers = [{ id: 'p1' }, { id: 'p2' }] as AiProvider[]
    expect(modelsByProvider(providers, [model('a'), model('b')]).map((g) => g.provider.id)).toEqual(['p1'])
  })
})
