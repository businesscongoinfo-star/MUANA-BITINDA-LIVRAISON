import "server-only";
import { redirect } from "next/navigation";
import { ApiError, callApi } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import type { Coverage, OpenZone, Spaces } from "./types";

/** Lecture côté serveur, avec la session du visiteur. */
export async function readMoto<T>(path: string): Promise<T> {
  return callApi<T>(`/moto/${path}`, await readSession());
}

/** Villes ouvertes ; une API muette n'en annonce aucune. */
export const openZones = () => readMoto<OpenZone[]>("zones").catch(() => [] as OpenZone[]);

/** Pays du service ; une API muette n'en annonce aucun. */
export const coverage = () => readMoto<Coverage[]>("coverage").catch(() => [] as Coverage[]);

export const SPACES_DOOR = "/espace-livraison";

/** Porte d'un espace : connexion d'abord, puis le bon espace, sinon l'explication. */
export async function enterSpace(kind: "rider" | "merchant", back: string): Promise<{ name: string }> {
  const { token } = await readSession();
  if (!token) redirect(`${SPACES_DOOR}?next=${encodeURIComponent(back)}`);
  let spaces: Spaces;
  try {
    spaces = await readMoto<Spaces>("me");
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) redirect(`${SPACES_DOOR}?next=${encodeURIComponent(back)}`);
    throw cause;
  }
  const space = spaces[kind];
  if (!space?.active) redirect(SPACES_DOOR);
  return space;
}
