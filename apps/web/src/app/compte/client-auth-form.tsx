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
import {
  ApiError,
  registerCustomer,
  resendCustomerVerification,
  verifyCustomerEmail,
} from "@/lib/api";
import { CountrySelect } from "@/components/country-select";
import { dialCode, getCountry, type Locale } from "@mb/shared";
import { dictionary } from "@/lib/i18n";
import { useFeatures } from "@/lib/i18n/client";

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

type Mode = "signin" | "signup" | "reset" | "verify";

const inputClass =
  "mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25";

export function ClientAuthForm({
  next,
  initialMode = "signin",
  locale = "fr",
}: {
  next: string;
  /** `signup` quand on arrive d'un lien « Créer mon compte ». */
  initialMode?: Mode;
  /** Langue de la vitrine : tous les libellés viennent du dictionnaire. */
  locale?: Locale;
}) {
  const router = useRouter();
  const { clientAuth: t, closed } = dictionary(locale);
  const features = useFeatures();
  const [mode, setMode] = useState<Mode>(features.clientSignup ? initialMode : "signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Étape de vérification : e-mail en attente et code à saisir.
  const [pendingVerify, setPendingVerify] = useState("");
  const [code, setCode] = useState("");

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
      setError(t.firebaseMissing);
      return;
    }

    setBusy(true);
    try {
      if (mode === "verify") {
        try {
          await verifyCustomerEmail({ email: pendingVerify, code: code.trim() });
          router.replace(next);
          router.refresh();
        } catch (cause) {
          setError(cause instanceof ApiError ? cause.message : authErrorMessage(cause, locale));
        }
        return;
      }

      if (mode === "reset") {
        await sendReset(email);
        setNotice(t.resetSent);
        setMode("signin");
        return;
      }

      if (mode === "signup") {
        if (!fullName.trim()) {
          setError(t.needName);
          return;
        }
        if (!country) {
          setError(t.needCountry);
          return;
        }
        if (phone.replace(/\D/g, "").length < 6) {
          setError(t.needPhone);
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
              ? `${cause.message} ${t.accountCreatedSignIn}`
              : t.accountCreatedNoProfile,
          );
          setMode("signin");
          return;
        }
        // Compte créé : on attend la confirmation de l'adresse par code.
        setPendingVerify(email.trim());
        setCode("");
        setNotice(t.verifySent);
        setMode("verify");
        return;
      } else {
        await signIn(email, password);
      }

      router.replace(next);
      router.refresh();
    } catch (cause) {
      setError(authErrorMessage(cause, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!isFirebaseConfigured && (
        <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/15 p-3 text-[13px] leading-relaxed text-amber-200">
          {t.notConfigured}
        </p>
      )}

      {mode !== "verify" && (
      <div className="flex gap-1 rounded-xl bg-black/[0.04] p-1">
        {(features.clientSignup ? (["signin", "signup"] as const) : (["signin"] as const)).map((item) => (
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
            {item === "signin" ? t.signIn : t.signUp}
          </button>
        ))}
      </div>
      )}

      {!features.clientSignup && mode !== "verify" && (
        <p className="mt-3 text-sm leading-relaxed text-muted">{closed.clientSignup}</p>
      )}

      {notice && (
        <p className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/15 p-3 text-xs text-emerald-200">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/15 p-3 text-xs leading-relaxed text-rose-300">
          {error}
        </p>
      )}

      {mode === "verify" && (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div>
            <p className="text-sm font-semibold">{t.verifyTitle}</p>
            <p className="mt-1 text-xs text-muted">
              {t.verifyIntro.replace("{email}", pendingVerify)}
            </p>
          </div>
          <label className="block text-xs font-medium text-muted">
            {t.verifyCodeLabel} *
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              className={inputClass}
            />
          </label>
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="h-11 w-full rounded-xl bg-brand text-sm font-semibold transition-colors hover:bg-brand-dark disabled:opacity-50"
          >
            {busy ? t.busy : t.verifyAction}
          </button>
          <button
            type="button"
            onClick={() => {
              void resendCustomerVerification({ email: pendingVerify })
                .then(() => setNotice(t.verifyResendDone))
                .catch((cause) =>
                  setError(cause instanceof ApiError ? cause.message : t.verifyResend),
                );
            }}
            className="w-full text-center text-xs text-muted underline hover:text-foreground"
          >
            {t.verifyResend}
          </button>
        </form>
      )}

      {mode !== "verify" && (
      <form onSubmit={submit} className="mt-4 space-y-3">
        {mode === "signup" && (
          <>
            <label className="block text-xs font-medium text-muted">
              {t.fullName} *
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
              <span>{t.country} *</span>
              <CountrySelect
                name="country"
                value={country}
                onChange={(code) => {
                  setCountry(code);
                  // Le préfixe n'est proposé que si le champ est vide : on ne
                  // réécrit jamais un numéro déjà saisi.
                  if (!phone.trim()) setPhone(`${dialCode(code)} `);
                }}
                placeholder={t.countryPlaceholder}
                required
              />
              <span className="mt-1 block text-[13px] font-normal text-muted">
                {t.countryHint}
              </span>
            </div>

            <label className="block text-xs font-medium text-muted">
              {t.phone} *
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                type="tel"
                autoComplete="tel"
                required
                placeholder="+242 06 000 00 00"
                className={inputClass}
              />
              <span className="mt-1 block text-[13px] font-normal text-muted">
                {t.phoneHint}
              </span>
            </label>
          </>
        )}

        <label className="block text-xs font-medium text-muted">
          {t.email} *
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
            {t.password} *
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={8}
              placeholder={t.passwordPlaceholder}
              className={inputClass}
            />
          </label>
        )}

        {mode === "signup" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-muted">
              {t.city}
              <input
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder={
                  country === "CG" ? t.cityCongo : t.cityDefault
                }
                className={inputClass}
              />
              {country && (
                <span className="mt-1 block text-[13px] font-normal text-muted">
                  {getCountry(country)?.name} · {dialCode(country)}
                </span>
              )}
            </label>
            <label className="block text-xs font-medium text-muted">
              {t.profile}
              <select
                value={type}
                onChange={(event) =>
                  setType(event.target.value as "INDIVIDUAL" | "COMPANY")
                }
                className={inputClass}
              >
                <option value="INDIVIDUAL">{t.individual}</option>
                <option value="COMPANY">{t.company}</option>
              </select>
            </label>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-2 h-11 w-full rounded-xl bg-brand text-sm font-semibold transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          {busy
            ? t.busy
            : mode === "signup"
              ? t.signUp
              : mode === "reset"
                ? t.sendLink
                : t.signIn}
        </button>
      </form>
      )}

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
            {t.forgot}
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
            {t.haveAccount}
          </button>
        )}
        <Link href="/client" className="text-muted hover:text-foreground">
          {t.trackWithoutAccount}
        </Link>
      </div>
    </div>
  );
}
