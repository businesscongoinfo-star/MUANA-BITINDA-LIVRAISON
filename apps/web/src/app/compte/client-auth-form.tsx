"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  authErrorMessage,
  sendReset,
  signIn,
  signUp,
} from "@/lib/firebase-auth";
import { isFirebaseConfigured } from "@/lib/firebase";
import { ApiError, registerCustomer } from "@/lib/api";
import { CountrySelect } from "@/components/country-select";
import { dialCode, getCountry } from "@mb/shared";

/**
 * Connexion et inscription du **client**.
 *
 * Distinct de `/login` (personnel) : ici on ne parle ni de rôle, ni d'agence.
 * L'inscription crée deux choses, dans cet ordre :
 *   1. le compte d'authentification Firebase (e-mail + mot de passe) ;
 *   2. la fiche client côté API (`POST /public/register`), qui porte le nom, le
 *      téléphone et le pays — c'est elle qui rattache les colis existants.
 *
 * Si l'étape 2 échoue (e-mail déjà pris côté fiche, par exemple), le compte
 * Firebase vient d'être créé : on le signale et on propose la connexion, sans
 * laisser l'utilisateur devant un formulaire vide.
 */

type Mode = "signin" | "signup" | "reset";

const inputClass =
  "mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25";

export function ClientAuthForm({
  next,
  initialMode = "signin",
}: {
  next: string;
  /** `signup` quand on arrive d'un lien « Créer mon compte ». */
  initialMode?: Mode;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [type, setType] = useState<"INDIVIDUAL" | "COMPANY">("INDIVIDUAL");
  // Pays de rattachement : il détermine l'agence de proximité et le préfixe
  // téléphonique proposé. Vide au départ — aucune nationalité n'est supposée.
  const [country, setCountry] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!isFirebaseConfigured) {
      setError(
        "La connexion n’est pas encore activée sur ce site (configuration Firebase manquante). Contactez l’agence.",
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === "reset") {
        await sendReset(email);
        setNotice(
          "Si un compte existe pour cette adresse, un e-mail de réinitialisation vient d’être envoyé.",
        );
        setMode("signin");
        return;
      }

      if (mode === "signup") {
        if (!fullName.trim()) {
          setError("Indiquez votre nom complet.");
          return;
        }
        if (!country) {
          setError("Choisissez votre pays de rattachement.");
          return;
        }
        if (phone.replace(/\D/g, "").length < 6) {
          setError("Indiquez un numéro de téléphone valide.");
          return;
        }

        // Le compte Firebase d'abord : l'API s'appuie sur l'e-mail pour
        // rattacher la fiche, et le client se retrouve connecté à la fin.
        await signUp(email, password, fullName);
        try {
          await registerCustomer({
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: email.trim(),
            password,
            city: city.trim() || undefined,
            country,
            type,
          });
        } catch (cause) {
          setError(
            cause instanceof ApiError
              ? `${cause.message} Votre compte de connexion a bien été créé : vous pouvez vous connecter.`
              : "Votre compte de connexion a été créé, mais la fiche client n’a pas pu être enregistrée. Réessayez depuis votre espace.",
          );
          setMode("signin");
          return;
        }
      } else {
        await signIn(email, password);
      }

      router.replace(next);
      router.refresh();
    } catch (cause) {
      setError(authErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!isFirebaseConfigured && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
          Authentification non configurée sur cet environnement. Le suivi de
          colis reste disponible sans compte.
        </p>
      )}

      <div className="flex gap-1 rounded-xl bg-black/[0.04] p-1">
        {(["signin", "signup"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setMode(item);
              setError(null);
              setNotice(null);
            }}
            className={`h-9 flex-1 rounded-lg text-sm font-medium transition-colors ${
              mode === item
                ? "bg-surface text-foreground shadow-sm"
                : "text-muted hover:text-foreground"
            }`}
          >
            {item === "signin" ? "Se connecter" : "Créer un compte"}
          </button>
        ))}
      </div>

      {notice && (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          {notice}
        </p>
      )}
      {error && (
        <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-800">
          {error}
        </p>
      )}

      <form onSubmit={submit} className="mt-4 space-y-3">
        {mode === "signup" && (
          <>
            <label className="block text-xs font-medium text-muted">
              Nom complet *
              <input
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                required
                placeholder="Sarah Ilunga"
                className={inputClass}
              />
            </label>
            <div className="block text-xs font-medium text-muted">
              <span>Pays de rattachement *</span>
              <CountrySelect
                name="country"
                value={country}
                onChange={(code) => {
                  setCountry(code);
                  // Le préfixe n'est proposé que si le champ est vide : on ne
                  // réécrit jamais un numéro déjà saisi.
                  if (!phone.trim()) setPhone(`${dialCode(code)} `);
                }}
                placeholder="Choisir votre pays"
                required
              />
              <span className="mt-1 block text-[11px] font-normal text-muted">
                Il détermine l’agence qui suit vos colis.
              </span>
            </div>

            <label className="block text-xs font-medium text-muted">
              Téléphone *
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                type="tel"
                autoComplete="tel"
                required
                placeholder="+242 06 000 00 00"
                className={inputClass}
              />
              <span className="mt-1 block text-[11px] font-normal text-muted">
                C’est le numéro laissé au dépôt : il permet de retrouver vos
                colis au guichet.
              </span>
            </label>
          </>
        )}

        <label className="block text-xs font-medium text-muted">
          Adresse e-mail *
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            autoComplete="email"
            required
            placeholder="vous@exemple.com"
            className={inputClass}
          />
        </label>

        {mode !== "reset" && (
          <label className="block text-xs font-medium text-muted">
            Mot de passe *
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={8}
              placeholder="8 caractères minimum"
              className={inputClass}
            />
          </label>
        )}

        {mode === "signup" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-muted">
              Ville
              <input
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder={
                  country === "CG"
                    ? "Brazzaville ou Pointe-Noire"
                    : "Ville de résidence"
                }
                className={inputClass}
              />
              {country && (
                <span className="mt-1 block text-[11px] font-normal text-muted">
                  {getCountry(country)?.name} · {dialCode(country)}
                </span>
              )}
            </label>
            <label className="block text-xs font-medium text-muted">
              Profil
              <select
                value={type}
                onChange={(event) =>
                  setType(event.target.value as "INDIVIDUAL" | "COMPANY")
                }
                className={inputClass}
              >
                <option value="INDIVIDUAL">Particulier</option>
                <option value="COMPANY">Entreprise</option>
              </select>
            </label>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-2 h-11 w-full rounded-xl bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          {busy
            ? "Un instant…"
            : mode === "signup"
              ? "Créer mon compte"
              : mode === "reset"
                ? "Envoyer le lien"
                : "Se connecter"}
        </button>
      </form>

      <div className="mt-4 flex items-center justify-between text-xs">
        {mode === "signin" ? (
          <button
            type="button"
            onClick={() => {
              setMode("reset");
              setError(null);
            }}
            className="text-muted underline hover:text-foreground"
          >
            Mot de passe oublié
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            className="text-muted underline hover:text-foreground"
          >
            J’ai déjà un compte
          </button>
        )}
        <Link href="/client" className="text-muted hover:text-foreground">
          Suivre sans compte →
        </Link>
      </div>
    </div>
  );
}
