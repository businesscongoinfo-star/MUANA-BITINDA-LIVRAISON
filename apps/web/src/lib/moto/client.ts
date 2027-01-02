"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { callApi } from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { useLocale } from "@/lib/i18n/client";
import { motoTools } from "./text";

/** Textes, montants et dates de la livraison, dans la langue du visiteur. */
export function useMoto() {
  const locale = useLocale();
  return useMemo(() => motoTools(locale), [locale]);
}

/** Appel signé par le compte connecté, depuis le navigateur. */
export async function callMoto<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const token = await currentIdToken();
  return callApi<T>(`/moto/${path}`, { token }, { body, method });
}

export type Feedback = { tone: "ok" | "danger"; text: string } | null;

/**
 * Envoi d'une action : un seul à la fois, son résultat en clair, et la page
 * relue ensuite pour que l'écran montre ce que l'API a vraiment enregistré.
 */
export function useSend() {
  const { t } = useMoto();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const send = useCallback(
    async <T,>(
      path: string,
      options: { body?: unknown; method?: string; done?: string; refresh?: boolean } = {},
    ): Promise<T | null> => {
      setBusy(true);
      setFeedback(null);
      try {
        const answer = await callMoto<T>(path, options.body ?? (options.method === "DELETE" ? undefined : {}), options.method);
        if (options.done) setFeedback({ tone: "ok", text: options.done });
        if (options.refresh !== false) router.refresh();
        return answer;
      } catch (cause) {
        setFeedback({ tone: "danger", text: cause instanceof Error && cause.message ? cause.message : t("retry") });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [router, t],
  );

  return { busy, feedback, setFeedback, send };
}
