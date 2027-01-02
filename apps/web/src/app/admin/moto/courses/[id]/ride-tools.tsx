"use client";

import { useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { AddressField, nameOf, type Spot } from "@/components/moto/address-field";
import { Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { Payer, Rider, TeamRide } from "@/lib/moto/types";

/** Confier la course : les motards disponibles d'abord. */
export function AssignRider({ ride, riders }: { ride: TeamRide; riders: Rider[] }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [chosen, setChosen] = useState(ride.riderId ?? "");
  if (!["NEW", "ACCEPTED", "ASSIGNED"].includes(ride.status)) return null;
  const list = riders.filter((rider) => rider.active).sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
  return (
    <section className={`${card} p-5`}>
      <h2 className="text-lg normal-case">{t("the-rider")}</h2>
      {list.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">{t("no-riders")}</p>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send(`team/rides/${ride.id}/assign`, { body: { riderId: chosen || null }, done: t(chosen ? "assigned-done" : "unassigned-done") });
          }}
        >
          <select aria-label={t("the-rider")} value={chosen} onChange={(event) => setChosen(event.target.value)} className={input}>
            <option value="">{t("no-rider")}</option>
            {list.map((rider) => (
              <option key={rider.id} value={rider.id}>
                {rider.name}{rider.available ? "" : ` (${t("paused")})`}
              </option>
            ))}
          </select>
          {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
          <button type="submit" disabled={busy || chosen === (ride.riderId ?? "")} className={button}>{t("assign")}</button>
        </form>
      )}
    </section>
  );
}

const MOVES: Partial<Record<TeamRide["status"], string[]>> = {
  TO_CONFIRM: ["CANCELLED"],
  NEW: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["CANCELLED"],
  ASSIGNED: ["PICKED_UP", "CANCELLED"],
  PICKED_UP: ["DELIVERED", "FAILED"],
  FAILED: ["REOPENED"],
  CANCELLED: ["REOPENED"],
};

/** Étape suivante, à la place du motard quand son téléphone ne suit pas. */
export function MoveRide({ ride }: { ride: TeamRide }) {
  const { t } = useMoto();
  const { busy, feedback, send } = useSend();
  const [form, setForm] = useState<string | null>(null);
  const moves = MOVES[ride.status] ?? [];
  if (moves.length === 0) return null;
  const move = (body: Record<string, unknown>) => send(`team/rides/${ride.id}/status`, { body });
  const primary = ["ACCEPTED", "PICKED_UP", "DELIVERED", "REOPENED"];
  return (
    <section className={`${card} p-5`}>
      <h2 className="text-lg normal-case">{t("next-step")}</h2>
      {ride.status === "NEW" && <p className="mt-1 text-sm text-muted">{t("accept-hint")}</p>}
      {form === null ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {moves.map((status) => (
            <button
              key={status}
              type="button"
              disabled={busy}
              onClick={() => (["DELIVERED", "FAILED", "CANCELLED"].includes(status) ? setForm(status) : void move({ status }))}
              className={primary.includes(status) ? button : `${ghost} text-danger`}
            >
              {t(`do-${status}` as MotoKey)}
            </button>
          ))}
        </div>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const read = (name: string) => String(data.get(name) ?? "").trim();
            const answer = await move(
              form === "DELIVERED"
                ? { status: form, receivedBy: read("receivedBy") || null, ...(ride.merchantId ? { goodsCollected: Number(read("goodsCollected")) } : {}) }
                : { status: form, reason: read("reason") },
            );
            if (answer) setForm(null);
          }}
        >
          {form === "DELIVERED" ? (
            <>
              <label className="block">
                <span className={fieldLabel}>{t("received-who")}</span>
                <input name="receivedBy" maxLength={120} defaultValue={ride.dropoff.contactName} className={input} />
              </label>
              {ride.merchantId && (
                <label className="block">
                  <span className={fieldLabel}>{t("goods-collected", { currency: ride.currency })}</span>
                  <input name="goodsCollected" type="number" min={0} step="any" required defaultValue={ride.goodsAmount} className={`${input} tabular-nums`} />
                </label>
              )}
            </>
          ) : (
            <label className="block">
              <span className={fieldLabel}>{t("reason")}</span>
              <input name="reason" required minLength={2} maxLength={400} className={input} />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={button}>{t(`do-${form}` as MotoKey)}</button>
            <button type="button" onClick={() => setForm(null)} className={ghost}>{t("back")}</button>
          </div>
        </form>
      )}
      {feedback && <div className="mt-3"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
    </section>
  );
}

/** Corriger l'adresse, la distance ou l'argent, avant la clôture. */
export function CorrectRide({ ride, superAdmin }: { ride: TeamRide; superAdmin: boolean }) {
  const { t, locale } = useMoto();
  const { busy, feedback, send } = useSend();
  const [open, setOpen] = useState(false);
  const [spot, setSpot] = useState<Spot>({
    address: ride.dropoff.address,
    details: ride.dropoff.details ?? "",
    point: ride.dropoff.lat !== null && ride.dropoff.lng !== null ? { lat: ride.dropoff.lat, lng: ride.dropoff.lng } : null,
  });
  const [moved, setMoved] = useState(false);
  const over = ride.status === "DELIVERED" || ride.status === "FAILED";
  const goods = over ? ride.goodsCollected : ride.goodsAmount;
  if (over && !superAdmin) return null;
  if (!open) {
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} className={`${ghost} mt-3`}>{t("correct")}</button>
        {feedback && <div className="mt-3"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
      </>
    );
  }
  const change = (next: Spot) => {
    setSpot(next);
    setMoved(true);
  };
  const field = (name: string, label: string, value: number | null, max = 100_000_000) => (
    <label className="block">
      <span className={fieldLabel}>{label}</span>
      <input name={name} type="number" inputMode="decimal" min={0} max={max} step="any" defaultValue={value ?? ""} className={`${input} tabular-nums`} />
    </label>
  );
  return (
    <form
      className="mt-4 space-y-4 border-t border-line pt-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        // Seuls les champs changés partent : un prix relu ne redevient pas un prix imposé.
        const changed = (name: string, before: number | null) => {
          const raw = String(data.get(name) ?? "").trim();
          return raw !== "" && Number(raw) !== before ? { [name]: Number(raw) } : {};
        };
        const payer = data.get("payer") as Payer | null;
        const answer = await send(`team/rides/${ride.id}`, {
          method: "PATCH",
          done: t("saved"),
          body: {
            ...(moved
              ? { dropoff: { address: spot.address.trim(), details: spot.details.trim() || null, ...(spot.point ?? {}), contactName: ride.dropoff.contactName, contactPhone: ride.dropoff.contactPhone } }
              : {}),
            ...changed("manualKm", ride.distanceKm),
            ...changed("goodsAmount", goods),
            ...changed("price", ride.price),
            ...changed("riderPercent", ride.riderPercent),
            ...(payer && payer !== ride.payer ? { payer } : {}),
          },
        });
        if (answer) setOpen(false);
      }}
    >
      {!over && (
        <>
          <AddressField which="dropoff" label={t("dropoff")} zoneId={ride.zoneId} value={spot} active onFocus={() => undefined} onChange={change} />
          <div className="overflow-hidden rounded-lg border border-line">
            <RideMap
              label={t("map-dropoff")}
              pickup={ride.pickup.lat !== null && ride.pickup.lng !== null ? { lat: ride.pickup.lat, lng: ride.pickup.lng } : null}
              dropoff={spot.point}
              onPick={async (point) => {
                change({ ...spot, point });
                const address = await nameOf(point, locale);
                if (address) setSpot((current) => ({ ...current, address }));
              }}
              className="h-56"
            />
          </div>
          {field("manualKm", t("manual-km"), ride.distanceKm, 500)}
        </>
      )}
      {ride.merchantId && field("goodsAmount", t(over ? "goods-collected" : "goods-amount", { currency: ride.currency }), goods)}
      <label className="block">
        <span className={fieldLabel}>{t("who-pays")}</span>
        <select name="payer" defaultValue={ride.payer} className={input}>
          {(ride.merchantId ? (["RECIPIENT", "MERCHANT"] as const) : (["SENDER", "RECIPIENT"] as const)).map((payer) => (
            <option key={payer} value={payer}>{t(`pays-${payer}` as MotoKey)}</option>
          ))}
        </select>
      </label>
      {superAdmin && (
        <div className="grid gap-4 sm:grid-cols-2">
          {field("price", t("imposed-price", { currency: ride.currency }), ride.price)}
          {field("riderPercent", t("rider-percent"), ride.riderPercent, 100)}
        </div>
      )}
      {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={button}>{t("save")}</button>
        <button type="button" onClick={() => setOpen(false)} className={ghost}>{t("back")}</button>
      </div>
    </form>
  );
}
