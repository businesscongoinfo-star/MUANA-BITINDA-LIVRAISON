"use client";

import { useEffect, useState } from "react";
import { button, card, ghost } from "@/app/fournisseur/styles";
import type { Dictionary, Locale } from "@/lib/i18n";
import {
  disablePush,
  enablePush,
  isPushActive,
  pushSupport,
  testPush,
  type PushSupport,
} from "@/lib/push";

type Labels = Dictionary["push"];
type View = "loading" | "on" | "off" | Exclude<PushSupport, "ready">;

/**
 * Activer ou couper les alertes de cet appareil.
 *
 * La question du navigateur n'est posée qu'au toucher du bouton : posée à
 * l'arrivée sur la page, elle est refusée, et un refus ne se rattrape plus.
 */
export function PushAlerts({
  labels: t,
  locale,
  intro,
  parcel,
}: {
  labels: Labels;
  locale: Locale;
  intro: "parcel" | "client" | "shop" | "staff";
  /** Numéro suivi sans compte ; absent, les alertes sont celles du compte. */
  parcel?: string;
}) {
  const [view, setView] = useState<View>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);
  const target = () => (parcel ? { parcel } : ("account" as const));

  useEffect(() => {
    let left = false;
    const read = async (): Promise<View> => {
      const support = pushSupport();
      if (support !== "ready") return support;
      const active = await isPushActive(parcel ? { parcel } : "account").catch(() => false);
      return active ? "on" : "off";
    };
    void read().then((next) => {
      if (!left) setView(next);
    });
    return () => {
      left = true;
    };
  }, [parcel]);

  async function run(work: () => Promise<void>, failure: string) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch {
      setMessage({ text: failure, failed: true });
    } finally {
      setBusy(false);
    }
  }

  const enable = () =>
    run(async () => {
      const result = await enablePush(target(), locale);
      if (result === "denied") setView("denied");
      if (result === "denied" || result === "dismissed") return;
      setView("on");
      setMessage({ text: t[result] });
    }, t.failed);

  const disable = () =>
    run(async () => {
      await disablePush(target());
      setView("off");
    }, t.retry);

  const test = () =>
    run(async () => {
      setMessage({ text: t[(await testPush()) === "sent" ? "sent" : "late"] });
    }, t.retry);

  const blocked = view === "denied" || view === "ios" || view === "unsupported";

  return (
    <section aria-label={t.title} className={`${card} p-5`}>
      <h2 className="text-base font-semibold normal-case">{t.title}</h2>
      <p className="mt-1 max-w-prose text-sm text-muted">{view === "on" ? t.on : t[intro]}</p>
      {blocked ? (
        <p className="mt-3 max-w-prose text-sm">{t[view]}</p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          {view === "on" ? (
            <>
              {!parcel && (
                <button type="button" className={ghost} disabled={busy} onClick={test}>
                  {t.test}
                </button>
              )}
              <button type="button" className={ghost} disabled={busy} onClick={disable}>
                {t.disable}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={button}
              disabled={busy || view === "loading"}
              onClick={enable}
            >
              {busy ? t.enabling : t.enable}
            </button>
          )}
        </div>
      )}
      <p
        role={message?.failed ? "alert" : "status"}
        className={`text-sm ${message ? "mt-3" : ""} ${message?.failed ? "text-danger" : "text-muted"}`}
      >
        {message?.text}
      </p>
    </section>
  );
}
