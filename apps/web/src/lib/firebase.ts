import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";

/**
 * Configuration de l'application Firebase côté navigateur.
 *
 * Les valeurs publiques (`apiKey`, `appId`) sont **conçues pour être exposées**
 * : elles identifient le projet, elles ne l'autorisent pas. La sécurité repose
 * sur Firebase Authentication + les règles Firestore.
 *
 * Par défaut : le projet `muana-bitinda-livraison` et son application web.
 * Toutes les valeurs restent surchargeables par variable d'environnement.
 */
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ??
    "muana-bitinda-livraison.firebaseapp.com",
  projectId:
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "muana-bitinda-livraison",
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ??
    "muana-bitinda-livraison.firebasestorage.app",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "562990213271",
  appId:
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID ??
    "1:562990213271:web:08fa6174ed6060f59661d2",
} as const;

/** Vrai quand la configuration est complète (clé API présente). */
export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey);

/** Instance Firebase unique côté navigateur (jamais côté serveur). */
export function getFirebaseApp(): FirebaseApp {
  if (!isFirebaseConfigured) {
    throw new Error(
      "Firebase n’est pas configuré : renseignez NEXT_PUBLIC_FIREBASE_API_KEY.",
    );
  }
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

let authInstance: Auth | undefined;

/** Service d'authentification (singleton navigateur). */
export function getFirebaseAuth(): Auth {
  // Mêmes emplacements de session que `getAuth`, sans la connexion par fenêtre
  // (Google, Facebook…) : le site ne l'utilise pas, et elle chargeait un script
  // de Google sur chaque téléphone.
  authInstance ??= initializeAuth(getFirebaseApp(), {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  });
  return authInstance;
}
