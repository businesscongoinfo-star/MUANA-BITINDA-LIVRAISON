"use client";

import { useEffect, useState } from "react";
import { watchSession, type SessionUser } from "@/lib/firebase-auth";
import { isFirebaseConfigured } from "@/lib/firebase";

/**
 * Contexte de session côté navigateur.
 *
 * `watchSession` suit Firebase (`onIdTokenChanged`) et rafraîchit le cookie
 * `mb_session` : l'état exposé ici sert à l'affichage (nom, e-mail), la vérité
 * reste le cookie pour le serveur et le jeton pour l'API.
 */
export type SessionState = {
  user: SessionUser | null;
  /** `true` tant que Firebase n'a pas répondu (évite un clignotement). */
  loading: boolean;
  /** `false` quand `NEXT_PUBLIC_FIREBASE_API_KEY` n'est pas renseignée. */
  configured: boolean;
};

export function useSession(): SessionState {
  // Sans configuration Firebase, il n'y a rien à écouter : l'état initial
  // décrit déjà la réalité (`loading: false`, aucune session).
  const [state, setState] = useState<Omit<SessionState, "configured">>({
    user: null,
    loading: isFirebaseConfigured,
  });

  useEffect(() => {
    if (!isFirebaseConfigured) return;

    // `watchSession` appelle immédiatement l'écouteur avec l'état courant,
    // puis à chaque rafraîchissement de jeton : aucun setState synchrone ici.
    return watchSession((user) => setState({ user, loading: false }));
  }, []);

  return { ...state, configured: isFirebaseConfigured };
}
