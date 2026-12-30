"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@mb/shared";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { getPaymentMethods, type PaymentOffer, type VendorSubscriptionView } from "@/lib/api";
import { adminText } from "@/lib/i18n/screens";
import { localeTag, shopMoney } from "@/lib/shop-format";
import { countryName, payableFrom, usePaymentQuote } from "@/lib/use-payment-quote";
import { paySubscription, paySubscriptionOnline, type OnlinePaymentState } from "../actions";
import { button, card, cardTitle, fieldLabel, ghost, input } from "../styles";
import { Notice } from "../ui";

const EMPTY_ONLINE: OnlinePaymentState = { error: null, ok: null, url: null };

/** Abonnement mensuel : échéance, paiement en ligne ou par référence. */
export function SubscriptionCard({
  locale,
  view,
}: {
  locale: Locale;
  view: VendorSubscriptionView;
}) {
  const text = adminText(locale);
  const [offer, setOffer] = useState<PaymentOffer | null>(null);
  const [state, pay, paying] = useActionState(paySubscription, EMPTY_ACTION_STATE);
  const { config, terms, status, pending } = view;

  useEffect(() => {
    let cancelled = false;
    getPaymentMethods().then(
      ({ monerails }) => {
        if (cancelled || !monerails.configured) return;
        setOffer({
          countries: monerails.countries ?? [],
          convertible: monerails.convertible ?? [],
        });
      },
      () => {
        // Sans passerelle : seul le dépôt d'une référence reste proposé.
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const day = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(localeTag(locale), {
      dateStyle: "long",
      timeZone: "UTC",
    });
  const countries = payableFrom(offer, config.currency);
  const owed = status === "due" || status === "pending";
  const [badge, tone] = terms.blocked
    ? [text("fournisseur/abonnement-ferme"), "bg-rose-500/15 text-danger"]
    : status === "pending"
      ? [text("fournisseur/abonnement-en-attente"), "bg-amber-500/15 text-warn"]
      : status === "current"
        ? [text("fournisseur/abonnement-a-jour"), "bg-emerald-500/15 text-ok"]
        : terms.trial
          ? [text("fournisseur/abonnement-essai"), "bg-sky-500/15 text-info"]
          : [text("fournisseur/abonnement-a-regler"), "bg-rose-500/15 text-danger"];

  return (
    <section id="abonnement" className={`${card} space-y-4 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={cardTitle}>{text("fournisseur/abonnement-titre")}</h2>
          <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">
            {shopMoney(config.amountCents, config.currency, locale)}
          </p>
          <p className="text-sm text-muted">{text("fournisseur/abonnement-montant")}</p>
        </div>
        <span className={`rounded-md px-2 py-1 text-xs font-semibold ${tone}`}>{badge}</span>
      </div>

      {status === "current" ? (
        <p className="text-sm">
          {text("fournisseur/abonnement-valide-jusqu")} <strong>{day(terms.dueOn)}</strong>
        </p>
      ) : terms.trial ? (
        <p className="text-sm">
          {text("fournisseur/abonnement-essai-texte")} <strong>{day(terms.dueOn)}</strong>
        </p>
      ) : terms.blocked ? (
        <Notice tone="danger">{text("fournisseur/abonnement-ferme-texte")}</Notice>
      ) : (
        config.enforce && (
          <Notice>
            {text("fournisseur/abonnement-ferme-le")} {day(terms.closesOn)}.
          </Notice>
        )
      )}

      {pending && (
        <div className="space-y-3 rounded-lg bg-surface-2 p-4 text-sm">
          {pending.url ? (
            <a href={pending.url} className={button}>
              {text("fournisseur/abonnement-continuer")}
            </a>
          ) : pending.collectionId ? (
            <p>{text("fournisseur/abonnement-attente-tel")}</p>
          ) : (
            <p>
              {text("fournisseur/abonnement-attente-ref")} <strong>{pending.reference}</strong>
            </p>
          )}
        </div>
      )}

      {owed && countries.length > 0 && (
        <OnlinePayment locale={locale} view={view} countries={countries} />
      )}

      {owed && (
        <details open={offer === null || countries.length === 0} className="border-t border-line pt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-medium">
            {text("fournisseur/abonnement-autre")}
          </summary>
          {config.instructions && (
            <p className="mt-1 whitespace-pre-line text-sm text-muted">{config.instructions}</p>
          )}
          <form action={pay} className="mt-3 flex flex-wrap items-end gap-3">
            <label className="min-w-52 flex-1">
              <span className={fieldLabel}>{text("fournisseur/abonnement-reference")}</span>
              <input
                name="reference"
                required
                minLength={2}
                maxLength={80}
                placeholder={text("fournisseur/abonnement-reference-ph")}
                className={input}
              />
            </label>
            <button type="submit" disabled={paying} className={ghost}>
              {paying ? "…" : text("fournisseur/abonnement-envoyer")}
            </button>
          </form>
          {state.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}
          {state.ok && <p role="status" className="mt-2 text-sm text-ok">{state.ok}</p>}
        </details>
      )}

      {view.history && view.history.length > 0 && (
        <div className="border-t border-line pt-3">
          <p className={fieldLabel}>{text("fournisseur/abonnement-historique")}</p>
          <ul className="mt-1 space-y-1">
            {view.history.slice(0, 3).map((entry) => (
              <li key={`${entry.at}-${entry.reference}`} className="break-words text-sm text-muted">
                {entry.reference}, {text("fournisseur/abonnement-valide-jusqu").toLowerCase()}{" "}
                {day(entry.paidUntil)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function OnlinePayment({
  locale,
  view,
  countries,
}: {
  locale: Locale;
  view: VendorSubscriptionView;
  countries: { code: string; currency: string }[];
}) {
  const text = adminText(locale);
  const router = useRouter();
  const [state, pay, paying] = useActionState(paySubscriptionOnline, EMPTY_ONLINE);
  const [country, setCountry] = useState(
    () => (countries.find((item) => item.code === "CG") ?? countries[0]).code,
  );
  const { quote, error } = usePaymentQuote(view.config.amountCents, view.config.currency, country);
  const hosted = country !== "CG";

  // Demande acceptée : page de paiement, ou relecture du statut « en attente ».
  useEffect(() => {
    if (state.url) window.location.assign(state.url);
    else if (state.ok) router.refresh();
  }, [state, router]);

  return (
    <form
      onSubmit={(event) => {
        // Envoi manuel : React viderait le numéro après une erreur.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => pay(data));
      }}
      className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2"
    >
      <label className="block">
        <span className={fieldLabel}>{text("fournisseur/abonnement-pays")}</span>
        <select
          name="country"
          value={country}
          onChange={(event) => setCountry(event.target.value)}
          className={input}
        >
          {countries.map((item) => (
            <option key={item.code} value={item.code}>
              {countryName(item.code, locale)}
            </option>
          ))}
        </select>
      </label>
      {hosted ? (
        <p className="self-end pb-3 text-sm text-muted">{text("fournisseur/abonnement-page")}</p>
      ) : (
        <label className="block">
          <span className={fieldLabel}>{text("fournisseur/abonnement-momo-ph")}</span>
          <input
            name="phone"
            required
            minLength={6}
            maxLength={24}
            inputMode="tel"
            autoComplete="tel"
            placeholder="06 123 45 67"
            className={input}
          />
        </label>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:col-span-2">
        <button type="submit" disabled={paying || !quote} className={button}>
          {paying ? "…" : text("fournisseur/abonnement-payer")}
        </button>
        {quote && (
          <p className="text-[15px]">
            {text("fournisseur/abonnement-vous-payez")}{" "}
            <strong className="tabular-nums">
              {shopMoney(quote.amount * 100, quote.currency, locale)}
            </strong>
          </p>
        )}
      </div>
      {(state.error || error) && (
        <p role="alert" className="text-sm text-danger sm:col-span-2">
          {state.error || error}
        </p>
      )}
      {state.ok && !state.url && (
        <p role="status" className="text-sm text-ok sm:col-span-2">
          {state.ok}
        </p>
      )}
    </form>
  );
}
