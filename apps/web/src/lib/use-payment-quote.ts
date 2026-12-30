"use client";

import { useEffect, useState } from "react";
import { COUNTRIES, type Locale } from "@mb/shared";
import { ApiError, getPaymentQuote, type PayCountry, type PaymentOffer, type PaymentQuote } from "./api";

export type QuoteState = { quote: PaymentQuote | null; error: string | null };

/**
 * Montant à payer depuis un pays, frais et change compris.
 *
 * Rend `null` tant que le serveur n'a pas répondu : le bouton de paiement
 * attend, pour que le client ne valide jamais un montant qu'il n'a pas vu.
 */
export function usePaymentQuote(
  cents: number,
  currency: string,
  country: string | null,
): QuoteState {
  const key = `${cents}-${currency}-${country}`;
  const [state, setState] = useState<{ key: string } & QuoteState>({
    key: "",
    quote: null,
    error: null,
  });
  useEffect(() => {
    if (!country || cents < 1) return;
    let cancelled = false;
    getPaymentQuote(cents, currency, country).then(
      (quote) => {
        if (!cancelled) setState({ key, quote, error: null });
      },
      (cause: unknown) => {
        const error = cause instanceof ApiError ? cause.message : "";
        if (!cancelled) setState({ key, quote: null, error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, cents, currency, country]);
  return state.key === key ? state : { quote: null, error: null };
}

/** Pays d'où l'on peut payer un montant dans cette devise. */
export function payableFrom(offer: PaymentOffer | null, currency: string): PayCountry[] {
  if (!offer) return [];
  const converts = new Set(offer.convertible);
  return offer.countries.filter(
    (item) =>
      item.currency === currency || (converts.has(item.currency) && converts.has(currency)),
  );
}

export function countryName(code: string, locale: Locale): string {
  const country = COUNTRIES.find((item) => item.code === code);
  return country ? (locale === "en" ? country.nameEn : country.name) : code;
}
