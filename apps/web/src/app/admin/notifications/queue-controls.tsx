"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  retryNotificationAction,
  runQueueAction,
  type ActionState,
} from "../incoming/actions";

const initial: ActionState = { error: null };

/**
 * Boutons de traitement manuel de la file.
 *
 * Le cron Vercel appelle la même route : ces boutons servent au superviseur
 * qui vient de configurer un transport et veut vérifier tout de suite.
 */
export function QueueControls() {
  const t = useAdminText();
  const router = useRouter();
  const [, startTransition] = useTransition();

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-sm font-semibold">{t("notifications/traitement-de-la-file")}</p>
      <p className="mt-1 text-xs text-muted">
        {t("notifications/traite-les-messages-echus")}
      </p>
      <form
        action={async () => {
          const result = await runQueueAction();
          startTransition(() => router.refresh());
          if (result.message) window.alert(result.message);
          if (result.error) window.alert(result.error);
        }}
      >
        <button
          type="submit"
          className="mt-3 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white"
        >
          {t("notifications/traiter-la-file-maintenant")}
        </button>
      </form>
    </div>
  );
}

export function RetryButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(retryNotificationAction, initial);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-line px-2 py-1 text-[10px] font-medium disabled:opacity-60"
      >
        {pending ? "…" : "Relancer"}
      </button>
      {state.error && (
        <p className="mt-1 text-[10px] text-red-600">{state.error}</p>
      )}
    </form>
  );
}
