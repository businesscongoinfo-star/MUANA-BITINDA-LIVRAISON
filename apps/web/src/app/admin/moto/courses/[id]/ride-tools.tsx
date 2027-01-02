"use client";

import { useState } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { AddressField, nameOf, type Spot } from "@/components/moto/address-field";
import { Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { MerchantSplit, PayerChoice, PriceView, useQuote } from "@/components/moto/price";
import { useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { Draft, Payer, Rider, TeamRide } from "@/lib/moto/types";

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

const spotOf = ({ dropoff, addressMissing }: TeamRide): Spot => ({
  address: addressMissing ? "" : dropoff.address,
  details: dropoff.details ?? "",
  point: dropoff.lat !== null && dropoff.lng !== null ? { lat: dropoff.lat, lng: dropoff.lng } : null,
});
const valuesOf = (ride: TeamRide) => ({
  manualKm: String(ride.distanceKm ?? ""),
  goodsAmount: String(["DELIVERED", "FAILED"].includes(ride.status) ? ride.goodsCollected : ride.goodsAmount),
  price: String(ride.price ?? ""),
  riderPercent: String(ride.riderPercent),
});

/**
 * Destination, distance, payeur et argent, jusqu'à la clôture.
 *
 * `first` : la demande d'un e-commerçant attend sa destination ; le formulaire
 * s'ouvre alors tout seul, en tête de fiche.
 */
export function CorrectRide({ ride, superAdmin, first = false }: { ride: TeamRide; superAdmin: boolean; first?: boolean }) {
  const { t, locale } = useMoto();
  const { busy, feedback, send } = useSend();
  const [open, setOpen] = useState(first);
  // La fiche se relit seule : on compare à ce qui était affiché à l'ouverture.
  const [base, setBase] = useState(ride);
  const [spot, setSpot] = useState<Spot>(() => spotOf(ride));
  const [moved, setMoved] = useState(false);
  const over = ride.status === "DELIVERED" || ride.status === "FAILED";
  const [values, setValues] = useState(() => valuesOf(ride));
  const [payer, setPayer] = useState<Payer>(ride.payer);
  // Seuls les champs changés partent : un prix relu ne redevient pas un prix imposé.
  const changed = (name: keyof typeof values) => {
    const raw = values[name].trim();
    return raw !== "" && raw !== valuesOf(base)[name] ? { [name]: Number(raw) } : {};
  };
  const start = () => {
    setBase(ride);
    setSpot(spotOf(ride));
    setValues(valuesOf(ride));
    setPayer(ride.payer);
    setMoved(false);
    setOpen(true);
  };
  const newKm = "manualKm" in changed("manualKm");
  const pickup = ride.pickup.lat !== null && ride.pickup.lng !== null ? { lat: ride.pickup.lat, lng: ride.pickup.lng } : null;
  const request = open && !over && ((moved && spot.point && pickup) || newKm)
    ? JSON.stringify({ zoneId: ride.zoneId, merchantId: ride.merchantId, pickup, dropoff: spot.point, size: ride.size, express: ride.express, manualKm: newKm ? Number(values.manualKm) : null })
    : "";
  const answer = useQuote<Draft>("team/quote", request);
  const newPrice = "price" in changed("price");
  const price = newPrice ? Number(values.price) : request ? (answer.quote?.price ?? null) : ride.price;
  const quote: Draft | null = newPrice
    ? { ...ride, price, breakdown: [], distanceKm: answer.quote?.distanceKm ?? ride.distanceKm, durationMin: answer.quote?.durationMin ?? ride.durationMin }
    : request ? answer.quote : ride.price === null ? null : ride;
  if (over && !superAdmin) return null;
  if (!open) {
    return (
      <>
        <button type="button" onClick={start} className={`${ghost} mt-3`}>{t("correct")}</button>
        {feedback && <div className="mt-3"><Message tone={feedback.tone}>{feedback.text}</Message></div>}
      </>
    );
  }
  const change = (next: Spot) => {
    setSpot(next);
    setMoved(true);
  };
  const field = (name: keyof typeof values, label: string, max = 100_000_000) => (
    <label className="block">
      <span className={fieldLabel}>{label}</span>
      <input type="number" inputMode="decimal" min={0} max={max} step="any" value={values[name]} onChange={(event) => setValues({ ...values, [name]: event.target.value })} className={`${input} tabular-nums`} />
    </label>
  );
  return (
    <form
      className={first ? "mt-4 space-y-4" : "mt-4 space-y-4 border-t border-line pt-4"}
      onSubmit={async (event) => {
        event.preventDefault();
        const saved = await send(`team/rides/${ride.id}`, {
          method: "PATCH",
          done: t("saved"),
          body: {
            ...(moved
              ? { dropoff: { address: spot.address.trim(), details: spot.details.trim() || null, ...(spot.point ?? {}), contactName: ride.dropoff.contactName, contactPhone: ride.dropoff.contactPhone } }
              : {}),
            ...changed("manualKm"),
            ...changed("goodsAmount"),
            ...changed("price"),
            ...changed("riderPercent"),
            ...(payer !== base.payer ? { payer } : {}),
          },
        });
        if (saved) setOpen(false);
      }}
    >
      {!over && (
        <>
          <AddressField which="dropoff" label={t("dropoff")} zoneId={ride.zoneId} value={spot} active onFocus={() => undefined} onChange={change} />
          <div className="overflow-hidden rounded-lg border border-line">
            <RideMap
              label={t("map-dropoff")}
              pickup={pickup}
              dropoff={spot.point}
              path={request ? answer.quote?.path : ride.path}
              onPick={async (point) => {
                change({ ...spot, point });
                const address = await nameOf(point, locale);
                if (address) setSpot((current) => ({ ...current, address }));
              }}
              className="h-56"
            />
          </div>
          {field("manualKm", t("manual-km"), 500)}
        </>
      )}
      {ride.merchantId && field("goodsAmount", t(over ? "goods-collected" : "goods-amount", { currency: ride.currency }))}
      <PayerChoice value={payer} options={ride.merchantId ? ["RECIPIENT", "MERCHANT"] : ["SENDER", "RECIPIENT"]} own={false} onChange={setPayer} />
      {superAdmin && (
        <div className="grid gap-4 sm:grid-cols-2">
          {field("price", t("imposed-price", { currency: ride.currency }))}
          {field("riderPercent", t("rider-percent"), 100)}
        </div>
      )}
      <div className="space-y-4 rounded-lg bg-surface-2 p-4">
        {!over && <PriceView quote={quote} pricing={answer.pricing} empty={{ title: t("price-empty"), text: t("draft-empty") }} />}
        {ride.merchantId && (
          <MerchantSplit goods={Number(values.goodsAmount) || 0} price={price} closingFee={ride.closingFee} payer={payer} currency={ride.currency} own={false} />
        )}
      </div>
      {(answer.problem ?? feedback?.text) && <Message tone={answer.problem ? "danger" : feedback!.tone}>{answer.problem ?? feedback!.text}</Message>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || answer.pricing} className={button}>{t("save")}</button>
        {!first && <button type="button" onClick={() => setOpen(false)} className={ghost}>{t("back")}</button>}
      </div>
    </form>
  );
}
