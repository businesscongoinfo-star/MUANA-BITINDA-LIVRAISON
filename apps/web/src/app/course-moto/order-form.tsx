"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { button, card, fieldLabel, input } from "@/app/fournisseur/styles";
import { AddressField, EMPTY_SPOT, nameOf, type Spot } from "@/components/moto/address-field";
import { Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { ApiError } from "@/lib/api";
import { callMoto, useMoto } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { OpenZone, Point, Quote, Size } from "@/lib/moto/types";

const SIZES: Size[] = ["SMALL", "MEDIUM", "LARGE"];

const straightKm = (a: Point, b: Point) => {
  const rad = (value: number) => (value * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
};

/**
 * Commande d'une course.
 *
 * Deux adresses suffisent pour voir le prix : il se calcule sur la distance par
 * la route, avec la grille de la ville, et se détaille sous la carte.
 */
export function OrderForm({
  zones,
  client,
}: {
  zones: OpenZone[];
  /** Coordonnées du client connecté, déjà connues. */
  client: { name: string; phone: string; email: string } | null;
}) {
  const { t, money, locale, km } = useMoto();
  const router = useRouter();
  const [zoneId, setZoneId] = useState(zones[0].id);
  const zone = zones.find((item) => item.id === zoneId) ?? zones[0];
  const [spots, setSpots] = useState({ pickup: EMPTY_SPOT, dropoff: EMPTY_SPOT });
  const [active, setActive] = useState<"pickup" | "dropoff">("pickup");
  const [size, setSize] = useState<Size>("SMALL");
  const [express, setExpress] = useState(false);
  const [me, setMe] = useState<"sender" | "recipient">("sender");
  const [payer, setPayer] = useState<"SENDER" | "RECIPIENT">("SENDER");
  const [later, setLater] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pricing, setPricing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [round, setRound] = useState(0);
  const alert = useRef<HTMLDivElement>(null);

  const place = (which: "pickup" | "dropoff", spot: Spot) => {
    setSpots((current) => ({ ...current, [which]: spot }));
    // La première adresse placée, la carte attend la seconde.
    if (spot.point && which === "pickup" && !spots.dropoff.point) setActive("dropoff");
  };

  const pin = async (which: "pickup" | "dropoff", point: Point) => {
    place(which, { ...spots[which], point });
    const address = await nameOf(point, locale);
    if (address) setSpots((current) => ({ ...current, [which]: { ...current[which], address } }));
  };

  const from = spots.pickup.point;
  const to = spots.dropoff.point;
  const outside = useMemo(() => {
    const far = (point: Point | null) => point && straightKm(zone.center, point) > zone.radiusKm;
    return far(from) ? "pickup" : far(to) ? "dropoff" : null;
  }, [from, to, zone]);

  // Prix : relu à chaque changement d'adresse, de taille ou d'urgence.
  const request = from && to && !outside ? JSON.stringify({ pickup: from, dropoff: to, size, express }) : "";
  useEffect(() => {
    if (!request) return;
    let left = false;
    const timer = setTimeout(async () => {
      setPricing(true);
      setProblem(null);
      try {
        const answer = await callMoto<Quote>("quote", JSON.parse(request));
        if (!left) setQuote(answer);
      } catch (cause) {
        if (left) return;
        setQuote(null);
        setProblem(cause instanceof ApiError && cause.status === 400 ? cause.message : t("quote-failed"));
      } finally {
        if (!left) setPricing(false);
      }
    }, 250);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [request, round, t]);
  const shown = request ? quote : null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fail = (text: string) => {
      setProblem(text);
      requestAnimationFrame(() => alert.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
    };
    if (!from || !to) return fail(t("place-both"));
    if (outside) return fail(t("outside", { city: zone.name, km: zone.radiusKm }));
    if (!shown) return fail(t("quote-failed"));

    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const mine = { contactName: read("name"), contactPhone: read("phone") };
    const other = { contactName: read("otherName"), contactPhone: read("otherPhone") };
    const stop = (which: "pickup" | "dropoff", contact: typeof mine) => ({
      address: spots[which].address.trim(),
      details: spots[which].details.trim() || null,
      ...spots[which].point!,
      ...contact,
    });
    const wanted = later && read("wantedAt") ? new Date(read("wantedAt")) : null;

    setSending(true);
    setProblem(null);
    try {
      const answer = await callMoto<{ trackingPath: string }>("orders", {
        name: mine.contactName,
        phone: mine.contactPhone,
        email: read("email") || null,
        pickup: stop("pickup", me === "sender" ? mine : other),
        dropoff: stop("dropoff", me === "sender" ? other : mine),
        description: read("description"),
        size,
        express,
        note: read("note") || null,
        wantedAt: wanted?.toISOString() ?? null,
        payer,
        expectedPrice: shown.price,
        locale,
      });
      router.push(`${answer.trackingPath}&nouvelle=1`);
    } catch (cause) {
      setSending(false);
      if (cause instanceof ApiError && cause.status === 409) {
        setRound((value) => value + 1);
        fail(t("price-changed"));
      } else fail(cause instanceof ApiError && cause.status < 500 ? cause.message : t("order-failed"));
    }
  }

  const choice = (on: boolean) =>
    `flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 text-[15px] has-focus-visible:ring-2 has-focus-visible:ring-brand ${
      on ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line bg-surface"
    }`;

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:items-start lg:gap-10">
      <section className="min-w-0">
          <h2 className="text-xl normal-case">{t("trip-title")}</h2>
          <p className="mt-1 text-[15px] text-muted">{t("trip-text")}</p>
          {zones.length > 1 && (
            <label className="mt-5 block">
              <span className={fieldLabel}>{t("city")}</span>
              <select
                value={zone.id}
                onChange={(event) => {
                  setZoneId(event.target.value);
                  setSpots({ pickup: EMPTY_SPOT, dropoff: EMPTY_SPOT });
                  setActive("pickup");
                }}
                className={input}
              >
                {zones.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="mt-5 space-y-6">
            {(["pickup", "dropoff"] as const).map((which) => (
              <AddressField
                key={`${zone.id}-${which}`}
                which={which}
                label={t(which)}
                zoneId={zone.id}
                value={spots[which]}
                active={active === which}
                locate
                onFocus={() => setActive(which)}
                onChange={(spot) => place(which, spot)}
              />
            ))}
          </div>
        </section>

      {/* Après les adresses sur téléphone ; à droite et toujours visible sur ordinateur. */}
      <aside className={`${card} min-w-0 overflow-hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1`}>
        <RideMap
          label={t("map-order")}
          center={zone.center}
          pickup={from}
          dropoff={to}
          path={shown?.path}
          onPick={(point) => void pin(active, point)}
          onMove={(which, point) => void pin(which, point)}
          className="h-72 sm:h-80"
        />
        <p className="border-b border-line px-5 py-3 text-sm text-muted">
          {t(active === "pickup" ? "map-pickup" : "map-dropoff")}
        </p>
        <div className="p-5">
          <div aria-live="polite" aria-busy={pricing}>
            {shown ? (
              <div className={pricing ? "opacity-60" : ""}>
                <p className="text-4xl font-bold tabular-nums tracking-tight">{money(shown.price, shown.currency)}</p>
                <p className="mt-1 text-[15px] text-muted">
                  {t("distance-time", { km: km(shown.distanceKm), min: shown.durationMin })}
                </p>
                {shown.breakdown.length > 1 && (
                  <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-[15px]">
                    {shown.breakdown.map((line) => (
                      <div key={line.kind} className="flex justify-between gap-4">
                        <dt className="text-muted">{t(`line-${line.kind}` as MotoKey)}</dt>
                        <dd className="tabular-nums">{money(line.amount, shown.currency)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {shown.distanceSource === "ESTIMATE" && <p className="mt-3 text-sm text-muted">{t("estimate")}</p>}
              </div>
            ) : (
              <>
                <p className="text-lg font-semibold">{pricing ? t("pricing") : t("price-empty")}</p>
                {!pricing && <p className="mt-1 text-[15px] text-muted">{t("price-empty-text")}</p>}
              </>
            )}
          </div>
        </div>
      </aside>

      <div className="min-w-0 space-y-9">
        <section>
          <h2 className="text-xl normal-case">{t("parcel-title")}</h2>
          <label className="mt-4 block">
            <span className={fieldLabel}>{t("description")}</span>
            <input name="description" required minLength={2} maxLength={300} placeholder={t("description-hint")} className={input} />
          </label>
          <fieldset className="mt-5">
            <legend className={fieldLabel}>{t("size")}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {SIZES.map((item) => {
                const fee = item === "SMALL" ? 0 : zone.sizeFees[item];
                return (
                  <label key={item} className={choice(size === item)}>
                    <input
                      type="radio"
                      name="size"
                      checked={size === item}
                      onChange={() => setSize(item)}
                      className="size-4 shrink-0 accent-[var(--brand)]"
                    />
                    <span>
                      {t(`size-${item}` as MotoKey)}
                      <span className="block text-sm font-normal text-muted">
                        {fee > 0 ? t("plus", { amount: money(fee, zone.currency) }) : t(`size-${item}-hint` as MotoKey)}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className={`mt-3 ${choice(express)}`}>
            <input
              type="checkbox"
              checked={express}
              onChange={(event) => setExpress(event.target.checked)}
              className="size-5 shrink-0 accent-[var(--brand)]"
            />
            <span>
              {t("express")}
              <span className="block text-sm font-normal text-muted">
                {t("express-hint")}
                {zone.expressFee > 0 && ` ${t("plus", { amount: money(zone.expressFee, zone.currency) })}`}
              </span>
            </span>
          </label>
          <label className={`mt-3 ${choice(later)}`}>
            <input
              type="checkbox"
              checked={later}
              onChange={(event) => setLater(event.target.checked)}
              className="size-5 shrink-0 accent-[var(--brand)]"
            />
            {t("later")}
          </label>
          {later && (
            <label className="mt-3 block">
              <span className={fieldLabel}>{t("wanted")}</span>
              <input type="datetime-local" name="wantedAt" required className={input} />
            </label>
          )}
        </section>

        <section>
          <h2 className="text-xl normal-case">{t("contact-title")}</h2>
          <fieldset className="mt-4">
            <legend className={fieldLabel}>{t("you-are")}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(["sender", "recipient"] as const).map((item) => (
                <label key={item} className={choice(me === item)}>
                  <input
                    type="radio"
                    name="me"
                    checked={me === item}
                    onChange={() => {
                      setMe(item);
                      setPayer(item === "sender" ? "SENDER" : "RECIPIENT");
                    }}
                    className="size-4 shrink-0 accent-[var(--brand)]"
                  />
                  {t(`you-${item}` as MotoKey)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={fieldLabel}>{t("your-name")}</span>
              <input name="name" required minLength={2} maxLength={120} autoComplete="name" defaultValue={client?.name} className={input} />
            </label>
            <label className="block">
              <span className={fieldLabel}>{t("your-phone")}</span>
              <input name="phone" type="tel" required minLength={6} maxLength={24} autoComplete="tel" defaultValue={client?.phone} className={input} />
            </label>
            <label className="block sm:col-span-2">
              <span className={fieldLabel}>{t("your-email")}</span>
              <input name="email" type="email" maxLength={160} autoComplete="email" defaultValue={client?.email} className={input} />
              <span className="mt-1 block text-sm text-muted">{t("your-email-hint")}</span>
            </label>
            <label className="block">
              <span className={fieldLabel}>{t(me === "sender" ? "recipient-name" : "sender-name")}</span>
              <input name="otherName" required minLength={2} maxLength={120} className={input} />
            </label>
            <label className="block">
              <span className={fieldLabel}>{t(me === "sender" ? "recipient-phone" : "sender-phone")}</span>
              <input name="otherPhone" type="tel" required minLength={6} maxLength={24} className={input} />
            </label>
          </div>
          <fieldset className="mt-5">
            <legend className={fieldLabel}>{t("who-pays")}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(["SENDER", "RECIPIENT"] as const).map((item) => (
                <label key={item} className={choice(payer === item)}>
                  <input
                    type="radio"
                    name="payer"
                    checked={payer === item}
                    onChange={() => setPayer(item)}
                    className="size-4 shrink-0 accent-[var(--brand)]"
                  />
                  {t(`pays-${item}` as MotoKey)}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-5 block">
            <span className={fieldLabel}>{t("note")}</span>
            <textarea name="note" rows={2} maxLength={600} className={input} />
          </label>
        </section>

        <div className="space-y-4">
          <div ref={alert} className="empty:hidden">
            {outside && <Message tone="warn">{t("outside", { city: zone.name, km: zone.radiusKm })}</Message>}
            {problem && !outside && <Message tone="danger">{problem}</Message>}
          </div>
          <button type="submit" disabled={sending || pricing} className={`${button} min-h-13 w-full px-7 text-base sm:w-auto`}>
            {sending
              ? t("ordering")
              : shown
                ? t("order-for", { price: money(shown.price, shown.currency) })
                : t("order")}
          </button>
          <p className="mt-3 text-sm text-muted">{t("order-note")}</p>
        </div>
      </div>
    </form>
  );
}
