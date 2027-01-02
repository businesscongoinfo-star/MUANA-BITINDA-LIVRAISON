"use client";

import { useState } from "react";
import { ApiError, subscribeNewsletter } from "@/lib/api";
import { useDictionary } from "@/lib/i18n/client";

/** Inscription à la newsletter : un e-mail de confirmation suit toujours. */
export function NewsletterSignup() {
  const t = useDictionary().t.newsletter;
  const [state, setState] = useState<"idle" | "pending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  if (state === "done") {
    return (
      <p role="status" className="text-[15px] font-medium text-white">
        {t.done}
      </p>
    );
  }

  return (
    <form
      action={async (form) => {
        setError(null);
        setState("pending");
        try {
          await subscribeNewsletter(String(form.get("email") ?? "").trim());
          setState("done");
        } catch (cause) {
          setState("idle");
          setError(
            cause instanceof ApiError && cause.status === 400
              ? t.invalid
              : cause instanceof ApiError && cause.status === 429
                ? cause.message
                : t.failed,
          );
        }
      }}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <input
          type="email"
          name="email"
          required
          maxLength={160}
          autoComplete="email"
          aria-label={t.label}
          placeholder={t.label}
          className="min-h-12 min-w-0 flex-1 rounded-lg border border-white/50 bg-transparent px-4 text-base text-white placeholder:text-white/75"
        />
        <button
          type="submit"
          disabled={state === "pending"}
          className="min-h-12 rounded-lg bg-brand px-6 text-[15px] font-semibold hover:bg-brand-light disabled:opacity-60"
        >
          {state === "pending" ? t.pending : t.submit}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-[#fda4af]">
          {error}
        </p>
      )}
    </form>
  );
}
