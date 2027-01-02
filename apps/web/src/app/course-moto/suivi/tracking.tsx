"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Facts, Message, Trip } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { IconCheck, IconPhone } from "@/components/icons";
import { ApiError } from "@/lib/api";
import { telHref } from "@/lib/contact";
import { callMoto, useMoto } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { CustomerRide, RideStatus } from "@/lib/moto/types";
import { followRide, pushSupport } from "@/lib/push";

const STEPS: RideStatus[] = ["NEW", "ACCEPTED", "ASSIGNED", "PICKED_UP", "DELIVERED"];
const OVER: RideStatus[] = ["DELIVERED", "FAILED", "CANCELLED"];

/** Trois notes montantes, puis une vibration : la livraison est faite. */
function celebrate() {
  try {
    navigator.vibrate?.([120, 60, 120]);
    const audio = new AudioContext();
    [660, 880, 1175].forEach((frequency, index) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = audio.currentTime + index * 0.16;
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.32);
    });
    setTimeout(() => void audio.close(), 1200);
  } catch {
    // Son refusé par le navigateur : l'écran et le téléphone préviennent déjà.
  }
}

/**
 * Suivi en direct.
 *
 * La position du motard se relit toutes les dix secondes tant que la page est
 * visible. À la livraison, l'écran change de visage et se fait entendre.
 */
export function Tracking({ reference, accessKey, isNew }: { reference: string; accessKey: string; isNew: boolean }) {
  const { t, money, moment, time, km, locale } = useMoto();
  const [access, setAccess] = useState(reference && accessKey ? { reference, key: accessKey } : null);
  const [ride, setRide] = useState<CustomerRide | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const before = useRef<RideStatus | null>(null);

  const receive = useCallback(
    (next: CustomerRide) => {
      if (before.current && before.current !== "DELIVERED" && next.status === "DELIVERED") celebrate();
      before.current = next.status;
      document.title = `${t(`now-${next.status}` as MotoKey)} (${next.reference})`;
      setRide(next);
      setProblem(null);
      setStale(false);
    },
    [t],
  );

  const over = ride ? OVER.includes(ride.status) : false;
  const moving = ride?.status === "ASSIGNED" || ride?.status === "PICKED_UP";
  useEffect(() => {
    if (!access || over) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const next = await callMoto<CustomerRide>("track", access);
          if (left) return;
          receive(next);
        } catch (cause) {
          if (left) return;
          if (cause instanceof ApiError && cause.status === 404) {
            setProblem(t("track-none"));
            setAccess(null);
            return;
          }
          setStale(true);
        }
      }
      timer = setTimeout(read, moving ? 10_000 : 20_000);
    };
    void read();
    const wake = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", wake);
    return () => {
      left = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [access, over, moving, receive, t]);

  if (!ride) {
    return (
      <div className="mx-auto max-w-xl py-4">
        <h1 className="text-3xl normal-case">{t("track-title")}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{t("track-intro")}</p>
        <form
          className="mt-7 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setProblem(null);
            setAccess({
              reference: String(form.get("reference")).trim().toUpperCase(),
              key: String(form.get("digits")).trim(),
            });
          }}
        >
          <label className="block">
            <span className={fieldLabel}>{t("reference")}</span>
            <input name="reference" required minLength={6} maxLength={20} defaultValue={reference} placeholder="MT-ABC234" autoCapitalize="characters" spellCheck={false} className={input} />
          </label>
          <label className="block">
            <span className={fieldLabel}>{t("digits")}</span>
            <input name="digits" required pattern="\d{4}" maxLength={4} inputMode="numeric" autoComplete="off" className={`${input} tabular-nums`} />
            <span className="mt-1 block text-sm text-muted">{t("digits-hint")}</span>
          </label>
          {problem && <Message tone="danger">{problem}</Message>}
          {stale && <Message tone="warn">{t("offline")}</Message>}
          <button type="submit" disabled={Boolean(access) && !stale} className={`${button} w-full`}>
            {access && !stale ? t("searching") : t("track-button")}
          </button>
        </form>
        <p className="mt-6 text-[15px] text-muted">
          <Link href="/course-moto" className="font-medium text-brand-dark underline underline-offset-4">
            {t("order-new")}
          </Link>
        </p>
      </div>
    );
  }

  const cancel = async () => {
    setBusy(true);
    try {
      receive(await callMoto<CustomerRide>("track/cancel", access));
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : t("retry"));
    } finally {
      setBusy(false);
    }
  };

  const { live } = ride;
  const done = ride.status === "DELIVERED";
  const at = STEPS.indexOf(ride.status);
  const when = (status: RideStatus) => ride.timeline.findLast((step) => step.status === status)?.at;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
      <div className={`${card} overflow-hidden`}>
        <div
          aria-live="polite"
          className={`px-5 py-5 sm:px-7 sm:py-6 ${done ? "bg-[#0a4f35] text-white" : "bg-[#0a2a1f] text-white"}`}
        >
          <p className="text-sm text-white/80">{t("ride-number", { ref: ride.reference })}</p>
          <div className="mt-1 flex items-start gap-3">
            {done && (
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-brand text-[#08130c]">
                <IconCheck className="size-5" />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl normal-case sm:text-[2rem] sm:leading-tight">{t(`now-${ride.status}` as MotoKey)}</h1>
              <p className="mt-1 text-[15px] leading-relaxed text-white/85">
                {live?.minutes != null && live.km != null
                  ? t(ride.status === "PICKED_UP" ? "eta-dropoff" : "eta-pickup", { min: live.minutes, km: km(live.km) })
                  : done && ride.closedAt
                    ? ride.receivedBy
                      ? t("received-by", { name: ride.receivedBy, at: moment(ride.closedAt) })
                      : moment(ride.closedAt)
                    : (ride.reason ?? t(`about-${ride.status}` as MotoKey))}
              </p>
            </div>
          </div>
        </div>
        <RideMap
          label={t("map-track")}
          pickup={ride.pickup.lat !== null && ride.pickup.lng !== null ? { lat: ride.pickup.lat, lng: ride.pickup.lng } : null}
          dropoff={ride.dropoff.lat !== null && ride.dropoff.lng !== null ? { lat: ride.dropoff.lat, lng: ride.dropoff.lng } : null}
          path={live?.path.length ? live.path : ride.path}
          trail={ride.trail}
          rider={live}
          className="h-[46vh] min-h-72 lg:h-[30rem]"
        />
        {moving && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-sm text-muted">
            {live ? t(live.late ? "signal-lost" : "seen", { at: time(live.at) }) : t("no-position")}
          </p>
        )}
      </div>

      <div className="space-y-5">
        {isNew && ride.status === "NEW" && <Message tone="ok">{t("order-sent")}</Message>}
        {stale && <Message tone="warn">{t("offline")}</Message>}
        {problem && <Message tone="danger">{problem}</Message>}

        {ride.code && (
          <section className={`${card} p-5`}>
            <h2 className="text-base normal-case">{t("code-title")}</h2>
            <p className="mt-2 text-4xl font-bold tabular-nums tracking-[0.2em]">{ride.code}</p>
            <p className="mt-2 text-sm text-muted">{t("code-text")}</p>
          </section>
        )}

        {ride.rider && (
          <section className={`${card} flex items-center justify-between gap-4 p-5`}>
            <div className="min-w-0">
              <h2 className="text-base normal-case">{ride.rider.name}</h2>
              <p className="text-sm text-muted">{t("your-rider")}</p>
            </div>
            <a href={telHref(ride.rider.phone)} className={button}>
              <IconPhone className="size-5" />
              {t("call")}
            </a>
          </section>
        )}

        {!over && <RideAlerts access={access!} locale={locale} />}

        <section className={`${card} p-5`}>
          <h2 className="text-base normal-case">{t("steps")}</h2>
          <ol className="mt-4">
            {(at >= 0 ? STEPS : ride.timeline.map((step) => step.status)).map((status, index, all) => {
              const passed = at >= 0 ? index <= at : true;
              const stamp = when(status);
              return (
                <li key={`${status}-${index}`} aria-current={status === ride.status ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
                  {index < all.length - 1 && (
                    <span aria-hidden className={`absolute left-[9px] top-5 h-full w-0.5 ${index < at ? "bg-[#0f9d58]" : "bg-line"}`} />
                  )}
                  <span
                    aria-hidden
                    className={`relative mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${passed ? "bg-[#0f9d58] text-white" : "border-2 border-line bg-surface"}`}
                  >
                    {passed && <IconCheck className="size-3" />}
                  </span>
                  <span className={`flex min-w-0 flex-1 items-baseline justify-between gap-3 text-[15px] ${passed ? "" : "text-muted"} ${status === ride.status ? "font-semibold" : ""}`}>
                    {t(`step-${status}` as MotoKey)}
                    {passed && stamp && <span className="shrink-0 text-sm font-normal tabular-nums text-muted">{time(stamp)}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className={`${card} p-5`}>
          <h2 className="mb-4 text-base normal-case">{t("details-title")}</h2>
          <Trip from={ride.pickup} to={ride.dropoff} />
          <div className="mt-3 border-t border-line">
            <Facts
              rows={[
                [t("content"), ride.description],
                [t("seller"), ride.merchantName],
                [t("distance"), ride.distanceKm === null ? null : km(ride.distanceKm)],
                ride.toPay !== null
                  ? [t("to-pay"), ride.toPay > 0 ? money(ride.toPay, ride.currency) : t("nothing")]
                  : [t("price"), ride.price === null ? null : `${money(ride.price, ride.currency)}, ${t(`paid-${ride.payer}` as MotoKey)}`],
                [t("ordered"), moment(ride.createdAt)],
              ]}
            />
          </div>
          {ride.canCancel && <CancelRide busy={busy} onConfirm={cancel} />}
        </section>

        {over && (
          <Link href="/course-moto" className={`${button} w-full`}>
            {t("order-new")}
          </Link>
        )}
      </div>
    </div>
  );
}

function CancelRide({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const { t } = useMoto();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${ghost} mt-3 text-danger`}>
        {t("cancel")}
      </button>
    );
  }
  return (
    <div role="group" aria-label={t("cancel-sure")} className="mt-3 border-t border-line pt-4">
      <p className="text-[15px] font-medium">{t("cancel-sure")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onConfirm}
          className="inline-flex min-h-11 items-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {t("cancel-yes")}
        </button>
        <button type="button" onClick={() => setAsking(false)} className={ghost}>
          {t("keep")}
        </button>
      </div>
    </div>
  );
}

/** Alertes sur ce téléphone, sans compte ; iPhone : l'e-mail et le SMS suffisent. */
function RideAlerts({ access, locale }: { access: { reference: string; key: string }; locale: string }) {
  const { t } = useMoto();
  const [state, setState] = useState<"hidden" | "off" | "busy" | "on" | "denied" | "failed">("hidden");
  const name = `moto-${access.reference}`;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const support = pushSupport();
      if (support === "denied") setState("denied");
      else if (support === "ready") {
        const known = Notification.permission === "granted" && localStorage.getItem(name) === "1";
        setState(known ? "on" : "off");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [name]);
  if (state === "hidden" || state === "denied") return null;

  const enable = async () => {
    setState("busy");
    try {
      const answer = await followRide(access, locale);
      if (answer === "denied") return setState("denied");
      if (answer === "dismissed") return setState("off");
      localStorage.setItem(name, "1");
      setState("on");
    } catch {
      setState("failed");
    }
  };
  return (
    <section className={`${card} p-5`}>
      <h2 className="text-base normal-case">{t("alerts")}</h2>
      <p role="status" className={`mt-1 text-sm ${state === "failed" ? "text-danger" : "text-muted"}`}>
        {t(state === "on" ? "alerts-on" : state === "failed" ? "alerts-failed" : "alerts-text")}
      </p>
      {state !== "on" && (
        <button type="button" onClick={enable} disabled={state === "busy"} className={`${ghost} mt-3`}>
          {t("alerts-enable")}
        </button>
      )}
    </section>
  );
}
