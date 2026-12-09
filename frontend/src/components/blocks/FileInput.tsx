// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Choix d'un fichier : zone de depot (clic, clavier ou glisser-deposer) et
// bouton simple. Un seul style de depot de fichier dans l'application.

import { useEffect, useRef, useState, type DragEvent } from 'react'
import { FileText, Upload, type LucideIcon } from 'lucide-react'
import { useShape } from '@/lib/shape-context'
import { cn } from '@/lib/utils'
import { Button, type ButtonVariant } from './Button'
import { WEIGHT } from './tokens'

/** Types acceptes par defaut : images et PDF. */
export const IMAGE_OR_PDF = 'image/*,application/pdf'

export interface FileDropProps {
  file: File | null
  onFile: (file: File) => void
  accept?: string
  /** Consigne a vide (ex. « Cliquez ou glissez un PDF ou une image »). */
  hint: string
  /** Precision sous la consigne (formats, taille). */
  detail?: string
  disabled?: boolean
}

export function FileDrop({ file, onFile, accept = IMAGE_OR_PDF, hint, detail, disabled }: FileDropProps) {
  const shape = useShape()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const preview = useImagePreview(file)

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const f = e.dataTransfer.files?.[0]
    if (f && !disabled) onFile(f)
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-label={file ? `Fichier choisi : ${file.name}. Changer de fichier` : hint}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          inputRef.current?.click()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center gap-1 border border-dashed px-4 py-8 text-center outline-none transition-colors',
        'focus-visible:ring-2 focus-visible:ring-ring hover:bg-hover',
        dragging ? 'border-primary bg-brand-bg' : 'border-border',
        disabled && 'pointer-events-none opacity-50',
        shape.container,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      {preview ? (
        <img src={preview} alt="Aperçu du fichier" className={cn('max-h-48 object-contain', shape.item)} />
      ) : file ? (
        <>
          <FileText className="size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <span className="text-body text-foreground" style={WEIGHT.semibold}>
            {file.name}
          </span>
          <span className="text-caption text-muted-foreground">{(file.size / 1024).toFixed(0)} Ko</span>
        </>
      ) : (
        <>
          <Upload className="size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
          <span className="text-body text-foreground">{hint}</span>
          {detail && <span className="text-caption text-muted-foreground">{detail}</span>}
        </>
      )}
    </div>
  )
}

/** Apercu des images (URL locale liberee au changement de fichier). */
function useImagePreview(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setUrl(null)
      return
    }
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return url
}

export interface FileButtonProps {
  label: string
  onFile: (file: File) => void
  accept?: string
  icon?: LucideIcon
  variant?: ButtonVariant
  loading?: boolean
  disabled?: boolean
}

/** Bouton qui ouvre le choix d'un fichier. */
export function FileButton({ label, onFile, accept = IMAGE_OR_PDF, icon, variant = 'secondary', loading, disabled }: FileButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      <Button variant={variant} leadingIcon={icon} loading={loading} disabled={disabled} onClick={() => inputRef.current?.click()}>
        {label}
      </Button>
    </>
  )
}
