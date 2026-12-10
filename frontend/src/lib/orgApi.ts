// Kerpta - Helpers API organisation (re-exporte orgClient + download)
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

import { orgClient } from './api';

const API_BASE = import.meta.env.VITE_API_URL ?? "/api/v1";

// Re-exports directs depuis orgClient pour compatibilite existante
export const orgGet = orgClient.get;
export const orgPost = orgClient.post;
export const orgPatch = orgClient.patch;
export const orgDelete = orgClient.delete;

function orgAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = localStorage.getItem("supabase_access_token");
  if (token) headers.Authorization = `Bearer ${token}`;
  const orgId = localStorage.getItem("kerpta_active_org");
  if (orgId) headers["X-Organization-Id"] = orgId;
  return headers;
}

/** Enregistre la reponse binaire sous le nom fourni par le serveur ou, a defaut, `defaultFilename`. */
async function saveResponse(response: Response, defaultFilename: string): Promise<void> {
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem("supabase_access_token");
      localStorage.removeItem("kerpta_user");
      window.location.href = "/login";
    }
    throw new Error(`Download error ${response.status}`);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition");
  let filename = defaultFilename;
  if (disposition) {
    const match = disposition.match(/filename="?([^";\n]+)"?/);
    if (match) filename = match[1];
  }
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

/** Lit un fichier binaire (apercu d'un PDF ou d'une image) avec authentification + org header. */
export async function orgBlob(url: string): Promise<Blob> {
  const response = await fetch(`${API_BASE}${url}`, { headers: orgAuthHeaders() });
  if (!response.ok) throw new Error(`File error ${response.status}`);
  return response.blob();
}

/** Telecharge un fichier binaire (PDF, ZIP...) avec authentification + org header. */
export async function orgDownload(url: string, defaultFilename: string): Promise<void> {
  const response = await fetch(`${API_BASE}${url}`, { headers: orgAuthHeaders() });
  await saveResponse(response, defaultFilename);
}

/**
 * Telecharge le fichier renvoye par un POST JSON (export groupe).
 * `pickFilename` choisit le nom par defaut selon le type de contenu (zip ou pdf).
 */
export async function orgPostDownload(
  url: string,
  body: unknown,
  pickFilename: (contentType: string) => string,
): Promise<void> {
  const response = await fetch(`${API_BASE}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...orgAuthHeaders() },
    body: JSON.stringify(body),
  });
  await saveResponse(response, pickFilename(response.headers.get("content-type") || ""));
}
