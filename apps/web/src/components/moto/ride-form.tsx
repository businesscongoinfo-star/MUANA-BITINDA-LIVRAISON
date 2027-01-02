"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { button, card, fieldLabel, input } from "@/app/fournisseur/styles";
import { AddressField, EMPTY_SPOT, nameOf, type Spot } from "@/components/moto/address-field";
import { Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { MerchantSplit, PayerChoice, PriceView, useQuote } from "@/components/moto/price";
import { callMoto, useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { Draft, Merchant, Payer, Point, Product, Size } from "@/lib/moto/types";

type City = { id: string; name: string; currency: string; center: Point };
type Props = { zones: City[] } & (
  | { mode: "merchant"; merchant: Pick<Merchant, "feePayer" | "contactName" | "phone">; products: Product[] }
  | { mode: "team"; merchants: Merchant[]; superAdmin: boolean; merchantId?: string }
);

/**
 * Saisie d'une livraison, par l'équipe ou par l'e-commerçant lui-même.
 *
 * Le prix et la part de l'e-commerçant se calculent pendant la saisie. Sans
 * destination, la demande part quand même : l'équipe la met après avoir appelé.
 */
export function RideForm(props: Props) {
  const { t, locale } = useMoto();
  const router = useRouter();
  const { busy, feedback, send } = useSend();
  const team = props.mode === "team";
  const [merchantId, setMerchantId] = useState(team ? (props.merchantId ?? "") : "");
  const merchant = team ? props.merchants.find((row) => row.id === merchantId) : props.merchant;
  const [zoneId, setZoneId] = useState(
    () => (team && props.merchants.find((row) => row.id === props.merchantId)?.zoneId) || props.zones[0].id,
  );
  const zone = props.zones.find((row) => row.id === zoneId) ?? props.zones[0];
  const [spots, setSpots] = useState({ pickup: EMPTY_SPOT, dropoff: EMPTY_SPOT });
  const [active, setActive] = useState<"pickup" | "dropoff">(team && !merchantId ? "pickup" : "dropoff");
  const [loaded, setLoaded] = useState<{ id: string; rows: Product[] } | null>(null);
  const [lines, setLines] = useState<Record<string, number>>({});
  const [goods, setGoods] = useState<string | null>(null);
  const [collect, setCollect] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [chosenPayer, setChosenPayer] = useState<Payer | null>(null);
  const [size, setSize] = useState<Size>("SMALL");
  const [express, setExpress] = useState(false);
  const [manualKm, setManualKm] = useState("");
  const [imposed, setImposed] = useState("");

  useEffect(() => {
    if (!team || !merchantId) return;
    let left = false;
    void callMoto<Product[]>(`team/merchants/${merchantId}/products`).then(
      (rows) => !left && setLoaded({ id: merchantId, rows: rows.filter((row) => row.active) }),
      () => undefined,
    );
    return () => {
      left = true;
    };
  }, [team, merchantId]);
  const products = props.mode === "merchant" ? props.products : loaded?.id === merchantId ? loaded.rows : [];
  // Ce que le motard va chercher ailleurs n'est pas dans notre stock.
  const items = products.filter((row) => !(merchant && collect) && lines[row.id] > 0).map((row) => ({ productId: row.id, quantity: lines[row.id], name: row.name, price: row.price }));
  // Total proposé d'après les articles ; il reste modifiable (remise, acompte).
  const suggested = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const goodsAmount = Number(goods ?? suggested) || 0;
  const payer: Payer = chosenPayer ?? (merchant ? merchant.feePayer : "SENDER");
  const shownStops = ([!merchant || collect ? "pickup" : null, merchant && unknown ? null : "dropoff"] as const).filter((stop) => stop !== null);

  const from = shownStops.includes("pickup") ? spots.pickup.point : null;
  const to = shownStops.includes("dropoff") ? spots.dropoff.point : null;
  // Départ du dépôt : l'API le connaît. Ailleurs, il faut l'avoir placé.
  const startKnown = Boolean(merchant && !collect) || Boolean(from) || manualKm !== "";
  const request = startKnown
    ? JSON.stringify({ zoneId: zone.id, merchantId: team ? merchantId || null : null, pickup: from, dropoff: to, size, express, manualKm: manualKm === "" ? null : Number(manualKm) })
    : "";
  const answer = useQuote<Draft>(team ? "team/quote" : "merchant/quote", request);
  const quote = answer.quote && imposed !== "" ? { ...answer.quote, price: Number(imposed), breakdown: [] } : answer.quote;

  const place = (which: "pickup" | "dropoff", spot: Spot) => setSpots((current) => ({ ...current, [which]: spot }));
  const pin = async (which: "pickup" | "dropoff", point: Point) => {
    place(which, { ...spots[which], point });
    const address = await nameOf(point, locale);
    if (address) setSpots((current) => ({ ...current, [which]: { ...current[which], address } }));
  };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const stop = (which: "pickup" | "dropoff") => ({
      address: spots[which].address.trim(),
      details: spots[which].details.trim() || null,
      ...(spots[which].point ?? {}),
      contactName: read(`${which}Name`),
      contactPhone: read(`${which}Phone`),
    });
    const wanted = read("wantedAt");
    const ride = await send<{ id: string }>(team ? "team/rides" : "merchant/rides", {
      refresh: false,
      body: {
        zoneId: zone.id,
        merchantId: merchantId || null,
        ...(merchant ? (collect ? { pickup: stop("pickup") } : {}) : { pickup: stop("pickup"), name: read("pickupName"), phone: read("pickupPhone") }),
        email: read("email") || null,
        dropoff: merchant && unknown
          ? { address: t("address-missing"), contactName: read("dropoffName"), contactPhone: read("dropoffPhone") }
          : stop("dropoff"),
        ...(merchant && unknown ? { addressMissing: true } : {}),
        description: read("description") || items.map((item) => `${item.quantity} ${item.name}`).join(", ").slice(0, 300),
        size,
        express,
        note: read("note") || null,
        wantedAt: wanted ? new Date(wanted).toISOString() : null,
        payer,
        ...(merchant ? { goodsAmount, items: items.map(({ productId, quantity }) => ({ productId, quantity })) } : {}),
        ...(team ? { manualKm: manualKm === "" ? null : Number(manualKm), price: imposed === "" ? null : Number(imposed) } : {}),
      },
    });
    if (!ride) return;
    router.push(team ? `/admin/moto/courses/${ride.id}` : "/partenaire/livraisons");
    router.refresh();
  }

  const choice = (on: boolean) =>
    `flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-[15px] has-focus-visible:ring-2 has-focus-visible:ring-brand ${
      on ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line bg-surface"
    }`;
  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start lg:gap-x-8">
      <div className="min-w-0 space-y-8">
        {team && (
          <label className="block">
            <span className={fieldLabel}>{t("for-whom")}</span>
            <select
              value={merchantId}
              onChange={(event) => {
                const next = props.merchants.find((row) => row.id === event.target.value);
                setMerchantId(event.target.value);
                setLines({});
                setGoods(null);
                setCollect(false);
                setUnknown(false);
                setChosenPayer(null);
                setActive(next ? "dropoff" : "pickup");
                if (next?.zoneId) setZoneId(next.zoneId);
              }}
              className={input}
            >
              <option value="">{t("a-customer")}</option>
              {props.merchants.filter((row) => row.active).map((row) => (
                <option key={row.id} value={row.id}>{row.name}</option>
              ))}
            </select>
          </label>
        )}
        {props.zones.length > 1 && (
          <label className="block">
            <span className={fieldLabel}>{t("city")}</span>
            <select value={zone.id} onChange={(event) => setZoneId(event.target.value)} className={input}>
              {props.zones.map((row) => (
                <option key={row.id} value={row.id}>{row.name}</option>
              ))}
            </select>
          </label>
        )}

        {merchant && (
          <fieldset>
            <legend className="text-lg font-bold">{t("start-title")}</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {([false, true] as const).map((other) => (
                <label key={String(other)} className={choice(collect === other)}>
                  <input
                    type="radio"
                    name="start"
                    checked={collect === other}
                    onChange={() => {
                      setCollect(other);
                      setActive(other || unknown ? "pickup" : "dropoff");
                    }}
                    className="mt-1 size-4 shrink-0 accent-[var(--brand)]"
                  />
                  <span>
                    {t(other ? "start-other" : "start-depot")}
                    <span className="block text-sm font-normal text-muted">{t(other ? (team ? "start-other-hint-team" : "start-other-hint") : "start-depot-hint")}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {(!merchant || collect ? (["pickup", "dropoff"] as const) : (["dropoff"] as const)).map((which) => (
          <section key={`${merchantId}-${which}`}>
            <h2 className="mb-3 text-lg normal-case">{t(which === "dropoff" && merchant && unknown ? "the-recipient" : which)}</h2>
            {shownStops.includes(which) && (
              <AddressField
                which={which}
                label={t("address")}
                zoneId={zone.id}
                value={spots[which]}
                active={active === which}
                locate={!team && which === "pickup"}
                onFocus={() => setActive(which)}
                onChange={(spot) => place(which, spot)}
              />
            )}
            {which === "dropoff" && merchant && (
              <label className={`mt-3 ${choice(unknown)}`}>
                <input
                  type="checkbox"
                  checked={unknown}
                  onChange={(event) => {
                    setUnknown(event.target.checked);
                    setActive(event.target.checked && collect ? "pickup" : "dropoff");
                  }}
                  className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
                />
                <span>
                  {t("address-unknown")}
                  <span className="block text-sm font-normal text-muted">{t("address-unknown-hint")}</span>
                </span>
              </label>
            )}
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={fieldLabel}>{t(which === "pickup" ? "sender-name" : "recipient-name")}</span>
                <input name={`${which}Name`} required minLength={2} maxLength={120} autoComplete="off" defaultValue={which === "pickup" ? merchant?.contactName : undefined} className={input} />
              </label>
              <label className="block">
                <span className={fieldLabel}>{t(which === "pickup" ? "sender-phone" : "recipient-phone")}</span>
                <input name={`${which}Phone`} type="tel" required minLength={6} maxLength={24} autoComplete="off" defaultValue={which === "pickup" ? merchant?.phone : undefined} className={input} />
              </label>
            </div>
          </section>
        ))}
      </div>

      {/* Après les adresses sur téléphone ; à droite et toujours visible sur ordinateur. */}
      <aside className={`${card} min-w-0 overflow-hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1`}>
        {shownStops.length > 0 && (
          <>
            <RideMap
              label={t("map-order")}
              center={zone.center}
              pickup={from}
              dropoff={to}
              path={quote?.path}
              onPick={(point) => void pin(active, point)}
              onMove={(which, point) => void pin(which, point)}
              className="h-72 lg:h-96"
            />
            <p className="border-b border-line px-5 py-3 text-sm text-muted">{t(active === "pickup" ? "map-pickup" : "map-dropoff")}</p>
          </>
        )}
        <div className="space-y-4 p-5">
          <PriceView
            quote={quote}
            pricing={answer.pricing}
            empty={{ title: t("price-empty"), text: t(merchant && unknown ? "draft-missing" : merchant && !collect ? "draft-empty" : "price-empty-text") }}
          />
          {answer.problem && <Message tone="danger">{answer.problem}</Message>}
        </div>
      </aside>

      <div className="min-w-0 space-y-8">
        {merchant && (
          <section>
            <h2 className="text-lg normal-case">{t("goods")}</h2>
            {collect && products.length > 0 && <p className="mt-1 text-sm text-muted">{t("stock-from-depot")}</p>}
            {!collect && products.length > 0 && (
              <ul className={`${card} mt-3 max-h-96 divide-y divide-line overflow-y-auto`}>
                {products.map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
                    <label htmlFor={`q-${product.id}`} className="min-w-0 text-[15px]">
                      <span className="block truncate font-medium">{product.name}</span>
                      <span className="text-sm text-muted">{t("in-stock", { n: product.quantity })}</span>
                    </label>
                    <span className="w-20 shrink-0">
                      <input
                        id={`q-${product.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={product.quantity}
                        value={lines[product.id] || ""}
                        placeholder="0"
                        onChange={(event) => setLines({ ...lines, [product.id]: Math.max(0, Math.floor(Number(event.target.value))) })}
                        className={`${input} mt-0 text-right tabular-nums`}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <label className="mt-4 block">
              <span className={fieldLabel}>{t("goods-amount", { currency: zone.currency })}</span>
              <input
                name="goodsAmount"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={goods ?? (suggested || "")}
                onChange={(event) => setGoods(event.target.value)}
                className={`${input} tabular-nums`}
              />
              <span className="mt-1 block text-sm text-muted">{t("goods-amount-hint")}</span>
            </label>
          </section>
        )}

        <section>
          <h2 className="text-lg normal-case">{t("parcel-title")}</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className={fieldLabel}>{t("description")}</span>
              <input name="description" required={items.length === 0} minLength={2} maxLength={300} placeholder={items.length > 0 ? items.map((item) => `${item.quantity} ${item.name}`).join(", ") : t("description-hint")} className={input} />
            </label>
            <label className="block">
              <span className={fieldLabel}>{t("size")}</span>
              <select value={size} onChange={(event) => setSize(event.target.value as Size)} className={input}>
                {(["SMALL", "MEDIUM", "LARGE"] as const).map((size) => (
                  <option key={size} value={size}>{t(`size-${size}` as MotoKey)}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={fieldLabel}>{t("wanted")}</span>
              <input name="wantedAt" type="datetime-local" className={input} />
            </label>
            <label className="block">
              <span className={fieldLabel}>{t("customer-email")}</span>
              <input name="email" type="email" maxLength={160} autoComplete="off" className={input} />
            </label>
            <label className="block sm:col-span-2">
              <span className={fieldLabel}>{t("note")}</span>
              <textarea name="note" rows={2} maxLength={600} className={input} />
            </label>
            <label className="flex min-h-11 items-center gap-3 text-[15px] sm:col-span-2">
              <input type="checkbox" checked={express} onChange={(event) => setExpress(event.target.checked)} className="size-5 accent-[var(--brand)]" />
              {t("express")}
            </label>
          </div>
        </section>

        {team && (
          <section>
            <h2 className="text-lg normal-case">{t("price")}</h2>
            <p className="mt-1 text-sm text-muted">{t("price-auto")}</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={fieldLabel}>{t("manual-km")}</span>
                <input value={manualKm} onChange={(event) => setManualKm(event.target.value)} type="number" inputMode="decimal" min={0} max={500} step="any" className={`${input} tabular-nums`} />
              </label>
              {props.superAdmin && (
                <label className="block">
                  <span className={fieldLabel}>{t("imposed-price", { currency: zone.currency })}</span>
                  <input value={imposed} onChange={(event) => setImposed(event.target.value)} type="number" inputMode="decimal" min={0} step="any" className={`${input} tabular-nums`} />
                </label>
              )}
            </div>
          </section>
        )}
        <PayerChoice value={payer} options={merchant ? ["RECIPIENT", "MERCHANT"] : ["SENDER", "RECIPIENT"]} own={!team} onChange={setChosenPayer} />

        {merchant && (
          <section className={`${card} p-5`}>
            <h2 className="mb-3 text-lg normal-case">{t("split-title")}</h2>
            <MerchantSplit
              goods={goodsAmount}
              price={quote?.price ?? null}
              closingFee={quote?.closingFee ?? 0}
              payer={payer}
              currency={zone.currency}
              own={!team}
            />
          </section>
        )}
        {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
        <button type="submit" disabled={busy} className={`${button} min-h-13 px-7 text-base max-sm:w-full`}>
          {t(team ? "save-delivery" : "send-delivery")}
        </button>
      </div>
    </form>
  );
}
