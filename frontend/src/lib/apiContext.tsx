// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Acces API des hooks de donnees (src/hooks). Par defaut : les vrais appels
// orgGet / orgPost / orgPatch / orgDelete. La seule autre implementation est
// l'adaptateur factice de l'apercu public /kit?ecran=devis, monte uniquement
// par cette page : aucune route /app ne fournit d'autre adaptateur.

import { createContext, useContext, type ReactNode } from 'react'
import { adminClient, orgClient } from '@/lib/api'
import { orgBlob, orgDelete, orgDownload, orgGet, orgPatch, orgPost, orgPostDownload } from '@/lib/orgApi'

/** Client REST de l'API d'administration de la plateforme (/api/admin, super-admin). */
export interface RestClient {
  get: <T>(url: string, params?: Record<string, unknown>) => Promise<T>
  post: <T>(url: string, body?: unknown) => Promise<T>
  put: <T>(url: string, body?: unknown) => Promise<T>
  patch: <T>(url: string, body?: unknown) => Promise<T>
  delete: <T>(url: string) => Promise<T>
}

export interface ApiAdapter {
  get: <T>(url: string, params?: Record<string, unknown>) => Promise<T>
  post: <T>(url: string, body?: unknown) => Promise<T>
  patch: <T>(url: string, body?: unknown) => Promise<T>
  delete: <T>(url: string) => Promise<T>
  put: <T>(url: string, body?: unknown) => Promise<T>
  /** API d'administration de la plateforme (/api/admin). */
  admin: RestClient
  /** Telechargement d'un fichier (GET). */
  download: (url: string, defaultFilename: string) => Promise<void>
  /** Telechargement du fichier renvoye par un POST JSON. */
  postDownload: (url: string, body: unknown, pickFilename: (contentType: string) => string) => Promise<void>
  /** Ouverture d'une autre page de l'application (rechargement complet). */
  openPage: (url: string) => void
  /** Lecture d'un fichier binaire de l'API (apercu du fichier source d'un import). */
  blob: (url: string) => Promise<Blob>
  /** Lecture JSON d'un service public externe (Base adresse nationale), sans en-tetes Kerpta. */
  external: <T>(url: string) => Promise<T>
  /**
   * Apercu sans donnees reelles (/kit) : les anciens panneaux qui appellent
   * l'API directement (fiche client, fiche article) ne s'ouvrent pas.
   */
  preview?: boolean
}

export const orgApi: ApiAdapter = {
  get<T>(url: string, params?: Record<string, unknown>) {
    return orgGet<T>(url, params)
  },
  post<T>(url: string, body?: unknown) {
    return orgPost<T>(url, body)
  },
  patch<T>(url: string, body?: unknown) {
    return orgPatch<T>(url, body)
  },
  delete<T>(url: string) {
    return orgDelete<T>(url)
  },
  put: <T,>(url: string, body?: unknown) => orgClient.put<T>(url, body),
  admin: {
    get: <T,>(url: string, params?: Record<string, unknown>) => adminClient.get<T>(url, params),
    post: <T,>(url: string, body?: unknown) => adminClient.post<T>(url, body),
    put: <T,>(url: string, body?: unknown) => adminClient.put<T>(url, body),
    patch: <T,>(url: string, body?: unknown) => adminClient.patch<T>(url, body),
    delete: <T,>(url: string) => adminClient.delete<T>(url),
  },
  download: orgDownload,
  blob: orgBlob,
  postDownload: orgPostDownload,
  openPage: (url) => {
    window.location.href = url
  },
  external: async <T,>(url: string) => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`External error ${response.status}`)
    return (await response.json()) as T
  },
}

const ApiContext = createContext<ApiAdapter>(orgApi)

export function ApiProvider({ api, children }: { api: ApiAdapter; children: ReactNode }) {
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
}

export function useApi(): ApiAdapter {
  return useContext(ApiContext)
}
