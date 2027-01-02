"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { button, card, fieldLabel, input } from "@/app/fournisseur/styles";
import { AddressField, EMPTY_SPOT, nameOf, type Spot } from "@/components/moto/address-field";
import { Message } from "@/components/moto/bits";
import { RideMap } from "@/components/moto/map";
import { callMoto, useMoto, useSend } from "@/lib/moto/client";
import type { MotoKey } from "@/lib/moto/text";
import type { Merchant, Payer, Point, Product, Size } from "@/lib/moto/types";

type City = { id: string; name: string; currency: string; center: Point };
type Props = { zones: City[] } & (
  | { mode: "merchant"; merchant: Pick<Merchant, "feePayer">; products: Product[] }
  | { mode: "team"; merchants: Merchant[]; superAdmin: boolean; merchantId?: string }
);

/**
 * Saisie d'une livraison, par l'équipe ou par l'e-commerçant lui-même.
 *
 * L'adresse peut rester hors de la carte : la course est alors enregistrée et
 * l'équipe indique la distance plus tard, comme au téléphone.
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
  const items = products.filter((row) => lines[row.id] > 0).map((row) => ({ productId: row.id, quantity: lines[row.id], name: row.name, price: row.price }));
  // Total proposé d'après les articles ; il reste modifiable (remise, acompte).
  const suggested = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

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
    const number = (name: string) => (read(name) ? Number(read(name)) : null);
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
        ...(merchant ? {} : { pickup: stop("pickup"), name: read("pickupName"), phone: read("pickupPhone") }),
        email: read("email") || null,
        dropoff: stop("dropoff"),
        description: read("description") || items.map((item) => `${item.quantity} ${item.name}`).join(", ").slice(0, 300),
        size: read("size") as Size,
        express: form.get("express") === "on",
        note: read("note") || null,
        wantedAt: wanted ? new Date(wanted).toISOString() : null,
        payer: read("payer") as Payer,
        ...(merchant ? { goodsAmount: number("goodsAmount") ?? 0, items: items.map(({ productId, quantity }) => ({ productId, quantity })) } : {}),
        ...(team ? { manualKm: number("manualKm"), price: number("price") } : {}),
      },
    });
    if (!ride) return;
    router.push(team ? `/admin/moto/courses/${ride.id}` : "/partenaire/livraisons");
    router.refresh();
  }

  const shownStops = merchant ? (["dropoff"] as const) : (["pickup", "dropoff"] as const);
  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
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

        {shownStops.map((which) => (
          <section key={which}>
            <h2 className="mb-3 text-lg normal-case">{t(which)}</h2>
            <AddressField
              which={which}
              label={t("address")}
              zoneId={zone.id}
              value={spots[which]}
              active={active === which}
              onFocus={() => setActive(which)}
              onChange={(spot) => place(which, spot)}
            />
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={fieldLabel}>{t(which === "pickup" ? "sender-name" : "recipient-name")}</span>
                <input name={`${which}Name`} required minLength={2} maxLength={120} autoComplete="off" className={input} />
              </label>
              <label className="block">
                <span className={fieldLabel}>{t(which === "pickup" ? "sender-phone" : "recipient-phone")}</span>
                <input name={`${which}Phone`} type="tel" required minLength={6} maxLength={24} autoComplete="off" className={input} />
              </label>
            </div>
          </section>
        ))}

        {merchant && (
          <section>
            <h2 className="text-lg normal-case">{t("goods")}</h2>
            {products.length > 0 && (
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
              <select name="size" className={input}>
                {(["SMALL", "MEDIUM", "LARGE"] as const).map((size) => (
                  <option key={size} value={size}>{t(`size-${size}` as MotoKey)}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={fieldLabel}>{t("who-pays")}</span>
              <select key={merchantId} name="payer" defaultValue={merchant ? merchant.feePayer : "SENDER"} className={input}>
                {(merchant ? (["RECIPIENT", "MERCHANT"] as const) : (["SENDER", "RECIPIENT"] as const)).map((payer) => (
                  <option key={payer} value={payer}>{t(`pays-${payer}` as MotoKey)}</option>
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
              <input type="checkbox" name="express" className="size-5 accent-[var(--brand)]" />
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
                <input name="manualKm" type="number" inputMode="decimal" min={0} max={500} step="any" className={`${input} tabular-nums`} />
              </label>
              {props.superAdmin && (
                <label className="block">
                  <span className={fieldLabel}>{t("imposed-price", { currency: zone.currency })}</span>
                  <input name="price" type="number" inputMode="decimal" min={0} step="any" className={`${input} tabular-nums`} />
                </label>
              )}
            </div>
          </section>
        )}
        {feedback && <Message tone={feedback.tone}>{feedback.text}</Message>}
        <button type="submit" disabled={busy} className={`${button} min-h-13 px-7 text-base max-sm:w-full`}>
          {t("save-delivery")}
        </button>
      </div>
      <aside className={`${card} overflow-hidden lg:sticky lg:top-24`}>
        <RideMap
          label={t("map-order")}
          center={zone.center}
          pickup={merchant ? null : spots.pickup.point}
          dropoff={spots.dropoff.point}
          onPick={(point) => void pin(active, point)}
          onMove={(which, point) => void pin(which, point)}
          className="h-72 lg:h-[30rem]"
        />
        <p className="px-5 py-3 text-sm text-muted">{t(active === "pickup" ? "map-pickup" : "map-dropoff")}</p>
      </aside>
    </form>
  );
}
