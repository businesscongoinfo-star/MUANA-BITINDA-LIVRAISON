"use server";

import {
  ApiError,
  disableTwoFactor,
  enableTwoFactor,
  setupTwoFactor,
  verifyTwoFactor,
  type TwoFactorSetup,
} from "@/lib/api";
import { readSession } from "@/lib/server-api";

/** `error` est une clé de traduction : l'écran connaît la langue, pas l'action. */
export type TwoFactorError = "2fa/erreur-code" | "2fa/erreur-bloque" | "2fa/erreur-autre";
export type TwoFactorResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: TwoFactorError };

async function run<T>(call: () => Promise<T>): Promise<TwoFactorResult<T>> {
  try {
    return { ok: true, value: await call() };
  } catch (cause) {
    const code = cause instanceof ApiError ? cause.code : undefined;
    return {
      ok: false,
      error:
        code === "TWO_FACTOR_LOCKED"
          ? "2fa/erreur-bloque"
          : code === "TWO_FACTOR_INVALID" || (cause instanceof ApiError && cause.status === 400)
            ? "2fa/erreur-code"
            : "2fa/erreur-autre",
    };
  }
}

export async function startTwoFactor(): Promise<TwoFactorResult<TwoFactorSetup>> {
  return run(async () => setupTwoFactor(await readSession()));
}

export async function confirmTwoFactor(
  code: string,
): Promise<TwoFactorResult<{ recoveryCodes: string[] }>> {
  return run(async () => enableTwoFactor(code, await readSession()));
}

export async function submitTwoFactorCode(
  code: string,
): Promise<TwoFactorResult<{ recoveryLeft: number }>> {
  return run(async () => verifyTwoFactor(code, await readSession()));
}

export async function stopTwoFactor(
  code: string,
): Promise<TwoFactorResult<{ enabled: boolean }>> {
  return run(async () => disableTwoFactor(code, await readSession()));
}
