"use client";

import Link from "next/link";
import { useState } from "react";
import { confirmNewsletter } from "@/lib/api";
import { useDictionary } from "@/lib/i18n/client";

export function ConfirmForm({ id, code }: { id: string; code: string }) {
  const t = useDictionary().t.newsletter;
  const [state, setState] = useState<"idle" | "pending" | "done" | "failed">("idle");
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
    <button
      type="button"
      disabled={state === "pending"}
      className={button}
      onClick={async () => {
        setState("pending");
        try {
          await confirmNewsletter(id, code);
          setState("done");
        } catch {
          setState("failed");
        }
      }}
    >
      {t.confirmButton}
    </button>
  );
}
