"use client";

import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured } from "./firebase";
import { SESSION_COOKIE } from "./session-cookie";

/**
 * Enveloppe de Firebase Authentication (e-mail / mot de passe).
 *
 * Le jeton d'identification (`idToken`) est stocké dans un cookie de session
 * (`mb_session`) pour que le serveur Next.js puisse le lire au rendu des pages
 * protégées, et il est aussi envoyé à l'API dans l'en-tête `Authorization`.
 */

export { SESSION_COOKIE };

const COOKIE_MAX_AGE = 60 * 60; // 1 h, durée de vie d'un jeton Firebase

export function setSessionCookie(idToken: string | null): void {
  if (typeof document === "undefined") return;

  if (!idToken) {
    document.cookie = `${SESSION_COOKIE}=; path=/; max-age=0; samesite=lax`;
    return;
  }

  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${SESSION_COOKIE}=${idToken}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${secure}`;
}

/** Traduit les codes d'erreur Firebase en messages français lisibles. */
export function authErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";

  const messages: Record<string, string> = {
    "auth/invalid-email": "Adresse e-mail invalide.",
    "auth/missing-password": "Saisissez votre mot de passe.",
    "auth/weak-password": "Mot de passe trop faible : 6 caractères minimum.",
    "auth/email-already-in-use": "Un compte utilise déjà cette adresse.",
    "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
    "auth/wrong-password": "E-mail ou mot de passe incorrect.",
    "auth/user-not-found": "Aucun compte avec cette adresse.",
    "auth/too-many-requests": "Trop de tentatives. Réessayez dans quelques minutes.",
    "auth/network-request-failed": "Connexion impossible. Vérifiez votre réseau.",
    "auth/operation-not-allowed":
      "La connexion e-mail / mot de passe n’est pas activée dans Firebase.",
    "auth/unauthorized-domain":
      "Ce domaine n’est pas autorisé dans la console Firebase.",
    "auth/configuration-not-found":
      "Firebase Authentication n’est pas encore activé pour ce projet.",
  };

  return (
    messages[code] ??
    "Connexion impossible. Vérifiez vos identifiants et la configuration Firebase."
  );
}

export type SessionUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
};

export async function signIn(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(
    getFirebaseAuth(),
    email.trim(),
    password,
  );
  setSessionCookie(await credential.user.getIdToken());
  return credential.user;
}

export async function signUp(
  email: string,
  password: string,
  fullName?: string,
): Promise<User> {
  const credential = await createUserWithEmailAndPassword(
    getFirebaseAuth(),
    email.trim(),
    password,
  );

  if (fullName?.trim()) {
    await updateProfile(credential.user, { displayName: fullName.trim() });
  }

  setSessionCookie(await credential.user.getIdToken());
  return credential.user;
}

export async function logOut(): Promise<void> {
  setSessionCookie(null);
  await signOut(getFirebaseAuth());
}

export async function sendReset(email: string): Promise<void> {
  await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
}

/**
 * Maintient le cookie de session à jour (le jeton expire au bout d'une heure).
 * Renvoie la fonction de désabonnement.
 */
export function watchSession(
  onChange: (user: SessionUser | null) => void,
): () => void {
  if (!isFirebaseConfigured) return () => {};

  return onIdTokenChanged(getFirebaseAuth(), async (user) => {
    if (!user) {
      setSessionCookie(null);
      onChange(null);
      return;
    }

    setSessionCookie(await user.getIdToken());
    onChange({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    });
  });
}

/** Jeton courant, pour authentifier les appels à l'API (client). */
export async function currentIdToken(): Promise<string | null> {
  const auth = getFirebaseAuth();
  await auth.authStateReady();
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}
