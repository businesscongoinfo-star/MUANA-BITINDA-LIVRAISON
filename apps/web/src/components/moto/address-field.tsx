"use client";

import { useEffect, useId, useRef, useState } from "react";
import { fieldLabel, input } from "@/app/fournisseur/styles";
import { callMoto, useMoto } from "@/lib/moto/client";
import type { Place, Point } from "@/lib/moto/types";

export type Spot = { address: string; details: string; point: Point | null };
export const EMPTY_SPOT: Spot = { address: "", details: "", point: null };

/** Nom d'un point touché sur la carte ; vide quand la carte ne sait pas. */
export async function nameOf(point: Point, locale: string): Promise<string> {
  const { place } = await callMoto<{ place: Place | null }>(
    `place?lat=${point.lat}&lng=${point.lng}&lang=${locale}`,
  ).catch(() => ({ place: null }));
  return place ? [place.label, place.detail].filter(Boolean).join(", ") : "";
}

/**
 * Adresse avec propositions.
 *
 * Beaucoup d'adresses n'ont ni rue ni numéro : on peut en choisir une dans la
 * liste, toucher la carte, ou partager sa position. Le texte saisi reste
 * toujours celui que lira le motard.
 */
export function AddressField({
  label,
  which,
  zoneId,
  near,
  details = true,
  value,
  active,
  locate = false,
  required = true,
  onFocus,
  onChange,
}: {
  label: string;
  which: "pickup" | "dropoff";
  zoneId: string;
  /** Ville pas encore créée : on cherche autour de ce point. */
  near?: Point;
  /** Propose le repère pour le motard. */
  details?: boolean;
  value: Spot;
  /** La carte place cette adresse-ci. */
  active: boolean;
  /** Propose « Ma position ». */
  locate?: boolean;
  required?: boolean;
  onFocus: () => void;
  onChange: (spot: Spot) => void;
}) {
  const { t, locale } = useMoto();
  const id = useId();
  const [found, setFound] = useState<Place[] | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [note, setNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const typed = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const search = (text: string) => {
    typed.current = text;
    clearTimeout(timer.current);
    setNote(null);
    if (text.trim().length < 3) {
      setFound(null);
      return;
    }
    timer.current = setTimeout(async () => {
      const answer = await callMoto<{ places: Place[]; available: boolean }>(
        `places?zone=${encodeURIComponent(zoneId)}&q=${encodeURIComponent(text)}&lang=${locale}${near ? `&lat=${near.lat}&lng=${near.lng}` : ""}`,
      ).catch(() => ({ places: [], available: false }));
      // La réponse d'une frappe plus ancienne n'écrase pas la dernière.
      if (typed.current !== text) return;
      setFound(answer.places);
      setCursor(-1);
      if (answer.places.length === 0) setNote(t("address-none"));
    }, 350);
  };

  const choose = (place: Place) => {
    typed.current = "";
    setFound(null);
    setNote(null);
    onChange({
      ...value,
      address: [place.label, place.detail].filter(Boolean).join(", "),
      point: { lat: place.lat, lng: place.lng },
    });
  };

  const here = () => {
    onFocus();
    if (!navigator.geolocation) return setNote(t("locate-failed"));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const point = { lat: coords.latitude, lng: coords.longitude };
        const address = await nameOf(point, locale);
        setLocating(false);
        setNote(address ? null : t("address-describe"));
        setFound(null);
        onChange({ ...value, address: address || value.address, point });
      },
      () => {
        setLocating(false);
        setNote(t("locate-failed"));
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  };

  const open = Boolean(found?.length);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className={`${fieldLabel} flex items-center gap-2`}>
          <span
            aria-hidden
            className={`size-3.5 rounded-full border-[3px] ${which === "pickup" ? "border-[#0f9d58]" : "border-[#d23b32]"}`}
          />
          {label}
        </label>
        {locate && (
          <button
            type="button"
            onClick={here}
            disabled={locating}
            className="min-h-11 text-sm font-medium text-brand-dark underline-offset-4 hover:underline disabled:opacity-60"
          >
            {locating ? t("locating") : t("locate")}
          </button>
        )}
      </div>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={cursor >= 0 ? `${id}-${cursor}` : undefined}
          aria-describedby={`${id}-state`}
          required={required}
          minLength={3}
          maxLength={240}
          autoComplete="off"
          placeholder={t("address-hint")}
          value={value.address}
          onFocus={onFocus}
          onBlur={() => setTimeout(() => setFound(null), 180)}
          onChange={(event) => {
            onChange({ ...value, address: event.target.value });
            search(event.target.value);
          }}
          onKeyDown={(event) => {
            if (!found?.length) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              setCursor((cursor + step + found.length) % found.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(found[Math.max(0, cursor)]);
            } else if (event.key === "Escape") setFound(null);
          }}
          className={`${input} ${active ? "border-brand" : ""}`}
        />
        {open && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface shadow-xl shadow-black/20"
          >
            {found!.map((place, index) => (
              <li
                key={`${place.lat},${place.lng}`}
                id={`${id}-${index}`}
                role="option"
                aria-selected={cursor === index}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(place)}
                className={`cursor-pointer px-4 py-2.5 ${cursor === index ? "bg-surface-2" : "hover:bg-surface-2"}`}
              >
                <span className="block text-[15px] font-medium">{place.label}</span>
                {place.detail && <span className="block text-sm text-muted">{place.detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p id={`${id}-state`} aria-live="polite" className={`mt-1 min-h-5 text-sm ${value.point ? "text-ok" : "text-muted"}`}>
        {value.point ? t("address-placed") : (note ?? (value.address ? t("address-place") : ""))}
      </p>
      {details && <label className="mt-1 block">
        <span className="text-sm text-muted">{t("details")}</span>
        <input
          value={value.details}
          maxLength={240}
          placeholder={t("details-hint")}
          onChange={(event) => onChange({ ...value, details: event.target.value })}
          className={input}
        />
      </label>}
    </div>
  );
}
