"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { flushPendingOrders, pendingOrders } from "@/lib/api";
import type { Dictionary } from "@/lib/i18n";
import { restoreToCart } from "@/lib/shop-cart";

type ShopText = Dictionary["shop"];

function subscribeNetwork(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function subscribeQueue(callback: () => void): () => void {
  window.addEventListener("mb:shop-queue", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("mb:shop-queue", callback);
    window.removeEventListener("storage", callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeNetwork, () => navigator.onLine, () => true);
}

/** Envoi déjà en cours : deux montages ne doivent pas rejouer la même file. */
let flushing: ReturnType<typeof flushPendingOrders> | null = null;

/**
 * Commandes passées hors connexion : envoi au retour du réseau, et compte rendu.
 *
 * Trois issues possibles, toutes dites : en attente, envoyée, ou refusée (un
 * article épuisé entre-temps). Une commande refusée rend ses articles au
 * panier, pour que le client puisse la refaire.
 */
export function QueueNotice({ t }: { t: ShopText }) {
  const online = useOnline();
  const waiting = useSyncExternalStore(
    subscribeQueue,
    () => pendingOrders().length,
    () => 0,
  );
  const [sent, setSent] = useState(0);
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const flush = async () => {
      if (!navigator.onLine || pendingOrders().length === 0) return;
      const run = (flushing ??= flushPendingOrders().finally(() => {
        flushing = null;
      }));
      const outcome = await run;
      if (cancelled) return;
      if (outcome.sent > 0) setSent(outcome.sent);
      if (outcome.refused.length > 0) {
        restoreToCart(outcome.refused.flatMap((item) => item.order.lines));
        setRefusal(outcome.refused[0].message);
      }
    };
    void flush();
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const messages: { key: string; tone: string; text: string }[] = [];
  if (refusal) {
    messages.push({ key: "refused", tone: "text-danger bg-rose-500/12", text: t.queueRefused.replace("{reason}", refusal) });
  }
  if (sent > 0) {
    messages.push({ key: "sent", tone: "text-ok bg-emerald-500/12", text: t.queueSent.replace("{count}", String(sent)) });
  }
  if (waiting > 0) {
    messages.push({ key: "waiting", tone: "text-warn bg-amber-500/12", text: t.queuePending.replace("{count}", String(waiting)) });
  } else if (!online) {
    messages.push({ key: "offline", tone: "text-warn bg-amber-500/12", text: `${t.offline}. ${t.cached}` });
  }
  if (messages.length === 0) return null;

  return (
    <div className="mb-4 space-y-2" role="status">
      {messages.map((message) => (
        <p key={message.key} className={`rounded-lg px-4 py-3 text-sm ${message.tone}`}>
          {message.text}
        </p>
      ))}
    </div>
  );
}
