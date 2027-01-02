"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, confirmNewsletter } from "@/lib/api";
import { useDictionary } from "@/lib/i18n/client";

export function ConfirmForm({ id, code }: { id: string; code: string }) {
  const t = useDictionary().t.newsletter;
  const [state, setState] = useState<"idle" | "pending" | "done" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const button =
    "inline-flex min-h-12 items-center rounded-lg bg-brand px-6 text-[15px] font-semibold hover:bg-brand-light disabled:opacity-60";

  if (state === "done" || state === "failed") {
    return (
      <div role="status">
        <h2 className="text-xl normal-case">{state === "done" ? t.confirmed : t.expired}</h2>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
          {state === "done" ? t.confirmedText : t.expiredText}
        </p>
        <Link href="/" className={`${button} mt-6`}>
          {t.home}
        </Link>
      </div>
    );
  }
  return (
    <>
    <button
      type="button"
      disabled={state === "pending"}
      className={button}
      onClick={async () => {
        setError(null);
        setState("pending");
        try {
          await confirmNewsletter(id, code);
          setState("done");
        } catch (cause) {
          // Un lien périmé est définitif ; une panne ou une attente, non.
          if (cause instanceof ApiError && cause.status < 500 && cause.status !== 429) {
            return setState("failed");
          }
          setState("idle");
          setError(cause instanceof ApiError && cause.status === 429 ? cause.message : t.failed);
        }
      }}
    >
      {t.confirmButton}
    </button>
    {error && (
      <p role="alert" className="mt-3 text-[15px] text-danger">
        {error}
      </p>
    )}
    </>
  );
}
