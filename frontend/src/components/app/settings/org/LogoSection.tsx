// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Logo de l'organisation : apercu, nom et dimensions, choix d'un fichier
// (PNG, JPG, WebP, 5 Mo max) avec apercu avant enregistrement, suppression.

import { useEffect, useState } from 'react'
import { CircleAlert, ImagePlus, Trash2, Upload } from 'lucide-react'
import { Button, ConfirmDialog, FileButton, Notice, Section, toast } from '@/components/blocks'
import { useOrgLogo, useOrganizationMutations } from '@/hooks/useOrganization'
import { httpError } from '@/lib/api'
import { LOGO_ACCEPT, logoDetails, logoFileError, type OrgDetail } from '@/lib/organization'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'

export function LogoSection({ org }: { org: OrgDetail }) {
  const shape = useShape()
  const logo = useOrgLogo(org.has_logo)
  const { uploadLogo, deleteLogo } = useOrganizationMutations()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const current = logo.data ?? null

  useEffect(() => {
    if (!file) return setPreview(null)
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const choose = (f: File) => {
    const problem = logoFileError(f)
    setError(problem)
    setFile(problem ? null : f)
  }
  const upload = () =>
    file &&
    uploadLogo.mutate(file, {
      onSuccess: () => {
        setFile(null)
        toast.success('Logo enregistré')
      },
      onError: (err) => setError(httpError(err, "Erreur lors de l'envoi du logo")),
    })

  const src = preview ?? current?.logo_b64 ?? null
  return (
    <Section
      title="Logo"
      description="Apparaît en haut de vos devis et factures. Format PNG, JPG ou WebP, 5 Mo maximum. Le logo est redimensionné à 400 × 400 px maximum."
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className={cn('flex size-28 shrink-0 items-center justify-center overflow-hidden border border-border bg-background', !src && 'border-dashed', shape.container)}>
          {src ? (
            <img src={src} alt={preview ? 'Aperçu du nouveau logo' : 'Logo actuel'} className="max-h-full max-w-full object-contain p-2" />
          ) : (
            <ImagePlus className="size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          {preview ? (
            <p className="text-body text-muted-foreground">Aperçu : {file?.name}</p>
          ) : (
            logoDetails(current).map((line) => (
              <p key={line} className="text-body text-muted-foreground">
                {line}
              </p>
            ))
          )}
          <div className="flex flex-wrap gap-2">
            {preview ? (
              <>
                <Button variant="primary" leadingIcon={Upload} loading={uploadLogo.isPending} onClick={upload}>
                  Enregistrer ce logo
                </Button>
                <Button variant="tertiary" onClick={() => setFile(null)}>
                  Annuler
                </Button>
              </>
            ) : (
              <>
                <FileButton label={current ? 'Changer le logo' : 'Choisir un logo'} icon={Upload} accept={LOGO_ACCEPT} onFile={choose} />
                {current && (
                  <Button variant="tertiary" leadingIcon={Trash2} onClick={() => setConfirmDelete(true)}>
                    Supprimer
                  </Button>
                )}
              </>
            )}
          </div>
          {error && (
            <Notice tone="danger" icon={CircleAlert}>
              {error}
            </Notice>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Supprimer le logo ?"
        description="Il n'apparaîtra plus sur vos documents."
        confirmLabel="Supprimer"
        destructive
        pending={deleteLogo.isPending}
        onConfirm={() =>
          deleteLogo.mutate(undefined, {
            onSettled: () => setConfirmDelete(false),
            onError: (err) => setError(httpError(err, 'Erreur lors de la suppression du logo')),
          })
        }
      />
    </Section>
  )
}
