import type { ActionState } from "@/lib/action-state";

/** Résultat d'un formulaire, annoncé aux lecteurs d'écran. */
export function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="mt-3 text-sm text-danger">{state.error}</p>;
  if (state.ok) return <p role="status" className="mt-3 text-sm text-ok">{state.ok}</p>;
  return null;
}
