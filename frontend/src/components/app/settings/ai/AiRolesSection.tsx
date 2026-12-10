// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Sections « Rôles » (modele actif par role, enregistre au choix) et
// « Fonctionnalités » (bascule enregistree au clic, inactive sans modele de role).

import { Field, Section, SelectInput, SwitchList, toast } from '@/components/blocks'
import { useAiMutations } from '@/hooks/useAiConfig'
import { AI_FEATURES, AI_ROLES, featureState, featuresPayload, rolesPayload, type AiConfig, type AiModel } from '@/lib/ai'

const NONE = '__none__'

export function AiRolesSection({ config, models }: { config: AiConfig | null; models: readonly AiModel[] }) {
  const { updateRoles, updateConfig } = useAiMutations()
  const options = [
    { value: NONE, label: 'Non configuré' },
    ...models.filter((m) => m.is_active).map((m) => ({ value: m.id, label: `${m.display_name} (${m.provider_name})` })),
  ]

  return (
    <>
      <Section title="Rôles" description="Modèle utilisé pour chaque rôle ; le choix est enregistré aussitôt.">
        <div className="flex flex-col gap-4">
          {AI_ROLES.map((r) => (
            <Field key={r.role} label={r.label} description={r.description}>
              <SelectInput
                options={options}
                value={config?.roles?.[r.role]?.id || NONE}
                disabled={updateRoles.isPending}
                onValueChange={(value) =>
                  updateRoles.mutate(rolesPayload(config, r.role, value === NONE ? '' : value), {
                    onSuccess: () => toast.success(`Rôle ${r.role.toUpperCase()} mis à jour`),
                    onError: () => toast.error('Erreur lors de la sauvegarde du rôle'),
                  })
                }
              />
            </Field>
          ))}
        </div>
      </Section>
      <Section title="Fonctionnalités" description="Une fonctionnalité demande un modèle pour son rôle.">
        <SwitchList
          options={AI_FEATURES.map((f) => {
            const { enabled, roleAssigned } = featureState(config, f)
            return {
              key: f.key,
              label: f.label,
              description: `${f.description} - requiert : ${f.role.toUpperCase()}`,
              checked: enabled,
              disabled: !roleAssigned,
            }
          })}
          disabled={updateConfig.isPending}
          onToggle={(key, enabled) =>
            updateConfig.mutate(featuresPayload(config, key, enabled), {
              onSuccess: () => toast.success(`${AI_FEATURES.find((f) => f.key === key)?.label ?? key} ${enabled ? 'activé' : 'désactivé'}`),
              onError: () => toast.error('Erreur lors de la sauvegarde'),
            })
          }
        />
      </Section>
    </>
  )
}
