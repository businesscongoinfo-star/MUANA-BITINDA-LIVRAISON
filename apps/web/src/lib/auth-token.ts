"use client";

import { currentIdToken as readToken } from "@/lib/firebase-auth";

/**
 * Jeton d'identification côté navigateur.
 *
 * Simple point d'entrée : les composants clients n'importent pas Firebase
 * directement, ce qui garde le SDK hors des modules serveur.
 */
export async function currentIdToken(): Promise<string | null> {
  try {
    return await readToken();
  } catch {
    return null;
  }
}
