"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { button, fieldLabel, input } from "@/app/fournisseur/styles";
import { Message } from "@/components/moto/bits";
import { isFirebaseConfigured } from "@/lib/firebase";
import { authErrorMessage, sendReset, signIn } from "@/lib/firebase-auth";
import { useMoto } from "@/lib/moto/client";
import { useSession } from "@/lib/session-context";

export function SpaceSignIn({ next }: { next: string }) {
  const { t, locale } = useMoto();
  const router = useRouter();
  const { user, loading } = useSession();
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  // Session retrouvée par le navigateur après coup : la page suivante se recharge signée.
  useEffect(() => {
    if (loading || !user) return;
    router.replace(next);
    router.refresh();
  }, [loading, user, next, router]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    setFeedback(null);
    if (!isFirebaseConfigured) return setFeedback({ tone: "danger", text: t("retry") });
    setBusy(true);
    try {
      if (reset) {
        await sendReset(email);
        setFeedback({ tone: "ok", text: t("reset-sent") });
        setReset(false);
      } else {
        await signIn(email, String(form.get("password")));
        router.replace(next);
        router.refresh();
      }
    } catch (cause) {
      setFeedback({ tone: "danger", text: authErrorMessage(cause, locale) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 max-w-xl space-y-4">
      <label className="block">
        <span className={fieldLabel}>{t("email")}</span>
        <input name="email" type="email" required autoComplete="email" className={input} />
      </label>
      {!reset && (
        <label className="block">
          <span className={fieldLabel}>{t("password")}</span>
          <input name="password" type="password" required autoComplete="current-password" className={input} />
        </label>
      )}
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      <button type="submit" disabled={busy} className={`${button} w-full`}>
        {t(reset ? "send-reset" : "sign-in")}
      </button>
      <button
        type="button"
        onClick={() => {
          setReset(!reset);
          setFeedback(null);
        }}
        className="min-h-11 text-sm font-medium text-brand-dark underline-offset-4 hover:underline"
      >
        {t(reset ? "back-sign-in" : "forgot")}
      </button>
    </form>
  );
}
