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
import { dictionary } from "@/lib/i18n";
import type { Locale } from "@mb/shared";
import { forgetAccountPush } from "./push";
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

/**
 * Traduit une erreur Firebase en phrase lisible.
 *
 * Les messages viennent du dictionnaire de la langue affichée : sans cela, un
 * visiteur anglophone recevait « E-mail ou mot de passe incorrect » au milieu
 * d'un formulaire traduit.
 */
export function authErrorMessage(error: unknown, locale: Locale = "fr"): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  const key = code.replace(/^auth\//, "");

  const messages = dictionary(locale).authErrors;
  const known = Object.prototype.hasOwnProperty.call(messages, key)
    ? messages[key as keyof typeof messages]
    : messages.fallback;
  return known;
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

  // Jeton renouvelé quand un nom vient d'être posé : le premier ne le porte pas.
  setSessionCookie(await credential.user.getIdToken(Boolean(fullName?.trim())));
  return credential.user;
}

export async function logOut(): Promise<void> {
  await forgetAccountPush();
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
