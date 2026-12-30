"use client";

import { startTransition, useActionState, useState } from "react";
import { button, card, cardTitle, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import type { CountryFee, FxPatch, FxSettings } from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { localeTag, shopMoney } from "@/lib/shop-format";
import { countryName } from "@/lib/use-payment-quote";
import { saveFx } from "./actions";

/** Ligne en cours de saisie : des textes, pour laisser taper « 1, ». */
type Draft = { code: string; currency: string; active: boolean; fee: string; fixed: string; margin: string };

const toNumber = (value: string) => Number(value.replace(/\s/g, "").replace(",", ".")) || 0;
const percent = (bps: number) => String(bps / 100).replace(".", ",");
const bps = (value: string) => Math.round(toNumber(value) * 100);

const toFee = (row: Draft): CountryFee => ({
  code: row.code,
  currency: row.currency,
  active: row.active,
  feeBps: bps(row.fee),
  feeFixed: Math.round(toNumber(row.fixed)),
  conversionBps: bps(row.margin),
});

/** L'API refuse les champs en trop : la devise vient du pays, pas de l'écran. */
const forApi = (rows: Draft[]) =>
  rows.map((row): Omit<CountryFee, "currency"> => {
    const { code, active, feeBps, feeFixed, conversionBps } = toFee(row);
    return { code, active, feeBps, feeFixed, conversionBps };
  });

const compact = `${input} mt-0 tabular-nums`;

export function FxClient({ settings }: { settings: FxSettings }) {
  const text = useAdminText();
  const locale = useLocale();
  const [rows, setRows] = useState<Draft[]>(() =>
    settings.countries.map((item) => ({
      code: item.code,
      currency: item.currency,
      active: item.active,
      fee: percent(item.feeBps),
      fixed: String(item.feeFixed),
      margin: percent(item.conversionBps),
    })),
  );
  const [state, save, saving] = useActionState(saveFx, EMPTY_ACTION_STATE);
  const [rateState, saveRates, savingRates] = useActionState(saveFx, EMPTY_ACTION_STATE);
  const open = rows.filter((row) => row.active).length;

  const change = (code: string, patch: Partial<Draft>) =>
    setRows((list) => list.map((row) => (row.code === code ? { ...row, ...patch } : row)));

  return (
    <div className="mt-5 space-y-5">
      <section className={`${card} p-5`}>
        {/* Remonté quand les taux changent : les champs suivent, l'accusé reste. */}
        <Rates key={settings.ratesAt} settings={settings} save={saveRates} busy={savingRates} />
        <div className="mt-4 space-y-3 empty:hidden">
          {rateState.ok && <Notice tone="ok">{rateState.ok}</Notice>}
          {rateState.error && <Notice tone="danger">{rateState.error}</Notice>}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            startTransition(() => save({ countries: forApi(rows) }));
          }}
          className={card}
        >
          <div className="px-5 pt-5">
            <h2 className={cardTitle}>{text("change/pays")}</h2>
            <p className="mt-1 text-sm text-muted">
              {text("change/pays-aide")} {text("change/ouverts").replace("{n}", String(open))}
            </p>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {rows.map((row) => (
              <li
                key={row.code}
                className="grid grid-cols-3 items-end gap-3 px-5 py-3 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]"
              >
                <label className="col-span-3 flex min-h-11 cursor-pointer items-center gap-3 md:col-span-1">
                  <input
                    type="checkbox"
                    checked={row.active}
                    onChange={(event) => change(row.code, { active: event.target.checked })}
                    className="size-5 shrink-0 accent-[var(--brand)]"
                  />
                  <span className="text-[15px] font-medium">
                    {countryName(row.code, locale)}{" "}
                    <span className="font-normal text-muted">{row.currency}</span>
                  </span>
                </label>
                {(
                  [
                    ["fee", text("change/frais"), "%"],
                    ["fixed", text("change/fixe"), row.currency],
                    ["margin", text("change/marge"), "%"],
                  ] as const
                ).map(([key, label, unit]) => (
                  <label key={key} className="block min-w-0">
                    <span className="block text-[13px] leading-tight text-muted">
                      {label} ({unit})
                    </span>
                    <input
                      value={row[key]}
                      onChange={(event) => change(row.code, { [key]: event.target.value })}
                      inputMode="decimal"
                      maxLength={9}
                      disabled={!row.active}
                      className={`${compact} mt-1 disabled:opacity-45`}
                    />
                  </label>
                ))}
              </li>
            ))}
          </ul>
          <div className="space-y-3 border-t border-line p-5">
            {state.ok && <Notice tone="ok">{state.ok}</Notice>}
            {state.error && <Notice tone="danger">{state.error}</Notice>}
            <button type="submit" disabled={saving} className={button}>
              {saving ? text("change/envoi") : text("change/enregistrer")}
            </button>
          </div>
        </form>

        <Example rows={rows} rates={settings.rates} />
      </div>
    </div>
  );
}

function Rates({
  settings,
  save,
  busy,
}: {
  settings: FxSettings;
  save: (patch: FxPatch | null) => void;
  busy: boolean;
}) {
  const text = useAdminText();
  const locale = useLocale();
  const [auto, setAuto] = useState(settings.autoRates);
  const codes = [
    ...new Set(["XAF", "XOF", "NGN", "CDF", "EUR", ...settings.countries.map((c) => c.currency)]),
  ];
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      codes.map((code) => [
        code,
        settings.rates[code] ? String(settings.rates[code]).replace(".", ",") : "",
      ]),
    ),
  );
  const missing = codes.some((code) => !settings.rates[code]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const typed = Object.fromEntries(
          codes.filter((code) => rates[code].trim()).map((code) => [code, toNumber(rates[code])]),
        );
        startTransition(() => save(auto ? { autoRates: true } : { autoRates: false, rates: typed }));
      }}
    >
      <h2 className={cardTitle}>{text("change/taux")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        {settings.ratesAt
          ? `${text("change/releves")} ${new Date(settings.ratesAt).toLocaleString(localeTag(locale), {
              dateStyle: "medium",
              timeStyle: "short",
            })}.`
          : text("change/sans-taux")}
      </p>

      <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={auto}
          onChange={(event) => setAuto(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
        />
        <span>
          <span className="block text-[15px] font-medium">{text("change/auto")}</span>
          <span className="block text-sm text-muted">
            {text("change/auto-aide")}{" "}
            <a
              href="https://www.exchangerate-api.com"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              Rates By Exchange Rate API
            </a>
          </span>
        </span>
      </label>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {codes.map((code) => (
          <label key={code} className="block">
            <span className={fieldLabel}>1 USD = … {code}</span>
            <input
              value={rates[code]}
              onChange={(event) => setRates((all) => ({ ...all, [code]: event.target.value }))}
              inputMode="decimal"
              maxLength={14}
              readOnly={auto}
              className={`${input} tabular-nums read-only:bg-surface-2 read-only:text-muted`}
            />
          </label>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {missing && <Notice>{text("change/taux-manquants")}</Notice>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className={button}>
            {busy ? text("change/envoi") : text("change/enregistrer-taux")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => startTransition(() => save(null))}
            className={ghost}
          >
            {text("change/actualiser")}
          </button>
        </div>
      </div>
    </form>
  );
}

/** Ce que paiera un client, avec les frais tels qu'ils sont saisis à l'écran. */
function Example({ rows, rates }: { rows: Draft[]; rates: Record<string, number> }) {
  const text = useAdminText();
  const locale = useLocale();
  const [price, setPrice] = useState("15000");
  const [currency, setCurrency] = useState("NGN");
  const [code, setCode] = useState("CG");
  const rule = toFee(rows.find((row) => row.code === code) ?? rows[0]);
  const same = rule.currency === currency;
  const market = same ? 1 : rates[rule.currency] / rates[currency];
  const pure = toNumber(price) * market;
  const converted = pure * (same ? 1 : 1 + rule.conversionBps / 10_000);
  const total = converted * (1 + rule.feeBps / 10_000) + rule.feeFixed;
  const money = (value: number) => shopMoney(Math.ceil(value - 1e-6) * 100, rule.currency, locale);

  return (
    <section className={`${card} p-5 xl:sticky xl:top-5`}>
      <h2 className={cardTitle}>{text("change/exemple")}</h2>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className={fieldLabel}>{text("change/prix")}</span>
          <input
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            inputMode="decimal"
            maxLength={12}
            className={`${input} tabular-nums`}
          />
        </label>
        <label className="block">
          <span className={fieldLabel}>{text("change/devise")}</span>
          <select value={currency} onChange={(event) => setCurrency(event.target.value)} className={input}>
            {["NGN", "XAF", "XOF", "CDF", "USD", "EUR"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block">
          <span className={fieldLabel}>{text("change/depuis")}</span>
          <select value={code} onChange={(event) => setCode(event.target.value)} className={input}>
            {rows.map((row) => (
              <option key={row.code} value={row.code}>
                {countryName(row.code, locale)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {Number.isFinite(total) ? (
        <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[15px]">
          {(
            [
              [text("change/converti"), money(pure)],
              [text("change/votre-part"), money(total - pure)],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 font-semibold">
            <dt>{text("change/client-paie")}</dt>
            <dd className="text-xl font-bold tabular-nums">{money(total)}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-4 text-sm text-muted">{text("change/sans-taux")}</p>
      )}
      <p className="mt-3 text-[13px] text-muted">{text("change/part-aide")}</p>
    </section>
  );
}
