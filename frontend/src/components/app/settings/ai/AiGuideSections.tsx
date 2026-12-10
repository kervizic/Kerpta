// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Sections « OCR - PaddleX Serving » (guide d'installation, commandes a copier)
// et « Extraction de documents » (prompt modifiable, retour au prompt du serveur).

import { useEffect, useState } from 'react'
import { BookOpen, RotateCcw } from 'lucide-react'
import { Button, CodeBlock, Disclosure, Field, Notice, Section, TextareaInput, toast } from '@/components/blocks'
import { useAiMutations } from '@/hooks/useAiConfig'
import type { AiConfig } from '@/lib/ai'

const STEPS = [
  { label: '1. Vérifier que Python 3.10+ est installé', command: 'python --version' },
  { label: '2. Installer PaddlePaddle, PaddleOCR et PaddleX', command: 'pip install paddlepaddle paddleocr[doc-parser] paddlex' },
  { label: '3. Installer le plugin Serving', command: 'paddlex --install serving' },
  { label: 'Démarrage du serveur', command: 'paddlex --serve --pipeline PaddleOCR-VL --device cpu --host 0.0.0.0 --port 12321' },
]

export function AiOcrGuideSection() {
  return (
    <Section
      title="OCR - PaddleX Serving"
      description="L'OCR utilise PaddleX Serving (PaddleOCR-VL) pour extraire le texte des factures et documents, sur une machine séparée (Windows ou Linux, 8 Go de RAM minimum recommandés)."
    >
      <Disclosure label="Guide d'installation" icon={BookOpen}>
        <div className="flex flex-col gap-4">
          <Notice tone="neutral" title="Architecture">
            Kerpta (VPS) envoie les documents par HTTP au serveur PaddleX (machine locale ou dédiée). PaddleX gère le
            découpage multi-pages, la détection de mise en page et l'extraction OCR par le modèle PaddleOCR-VL 1.5.
          </Notice>
          {STEPS.map((s) => (
            <CodeBlock key={s.command} label={s.label} copyable>
              {s.command}
            </CodeBlock>
          ))}
          <p>
            Utilisez « --device gpu » avec un GPU NVIDIA (CUDA) pour de meilleures performances. Le port par défaut est 12321.
          </p>
          <Notice tone="neutral" title="Configuration dans Kerpta">
            <ol className="list-decimal pl-5">
              <li>Dans « Général », renseignez « Adresse PaddleX » avec l'adresse de la machine (ex. http://192.168.1.100:12321).</li>
              <li>Cliquez « Enregistrer ».</li>
              <li>Activez « OCR factures » dans les fonctionnalités.</li>
            </ol>
          </Notice>
          <Notice tone="warning" title="Alternative sans PaddleX">
            Sans machine pour PaddleX, vous pouvez assigner un modèle VL (Vision-Language) standard au rôle VL. Le support
            de l'OCR par un modèle VL générique arrivera dans une prochaine version.
          </Notice>
        </div>
      </Disclosure>
    </Section>
  )
}

export function AiExtractionSection({ config }: { config: AiConfig | null }) {
  const { updateConfig } = useAiMutations()
  const saved = config?.ai_extraction_prompt || ''
  const [prompt, setPrompt] = useState(saved)
  useEffect(() => setPrompt(saved), [saved])

  const save = (value: string | null, success: string, failure: string) =>
    updateConfig.mutate({ ai_extraction_prompt: value }, { onSuccess: () => toast.success(success), onError: () => toast.error(failure) })

  return (
    <Section
      title="Extraction de documents"
      description="Prompt utilisé par l'IA pour extraire les données structurées (Factur-X) des documents PDF ou images. Laissez vide pour utiliser le prompt par défaut du serveur."
    >
      <div className="flex flex-col gap-4">
        <Field label="Prompt d'extraction">
          <TextareaInput rows={14} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Laissez vide pour utiliser le prompt par défaut..." />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="tertiary"
            leadingIcon={RotateCcw}
            onClick={() => {
              setPrompt('')
              save(null, 'Prompt par défaut restauré', 'Erreur lors de la restauration')
            }}
          >
            Restaurer le prompt par défaut
          </Button>
          <Button
            variant="primary"
            loading={updateConfig.isPending}
            onClick={() => save(prompt || null, "Prompt d'extraction enregistré", 'Erreur lors de la sauvegarde du prompt')}
          >
            Enregistrer
          </Button>
        </div>
      </div>
    </Section>
  )
}
