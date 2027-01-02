"use client";

import { useState } from "react";
import { ghost } from "@/app/fournisseur/styles";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

/** Bouton de suppression en deux temps, à poser dans un `<form>`. */
export function ConfirmSubmit({
  label,
  question,
  busy,
}: {
  label: string;
  question: string;
  busy?: boolean;
}) {
  const text = useAdminText();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${ghost} text-danger`}>
        {label}
      </button>
    );
  }
  return (
    <span role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
      <span className="text-sm">{question}</span>
      <button
        type="submit"
        autoFocus
        disabled={busy}
        className="inline-flex min-h-11 items-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {text("commun/confirmer")}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={ghost}>
        {text("commun/annuler")}
      </button>
    </span>
  );
}
