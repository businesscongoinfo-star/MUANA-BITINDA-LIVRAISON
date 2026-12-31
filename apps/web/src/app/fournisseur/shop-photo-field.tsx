"use client";

import { useRef, useState } from "react";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { ghost } from "./styles";
import { compressImage } from "@/lib/image-compress";
import { uploadProductImage } from "@/lib/shop-image-upload";

/**
 * Photos d'un article de boutique.
 *
 * Le champ précédent demandait de **coller une adresse d'image** : personne ne
 * le fait depuis un téléphone, et un vendeur n'a pas d'hébergement. Ici, deux
 * gestes seulement — prendre une photo ou choisir dans la galerie — puis les
 * vignettes s'ordonnent : la première est la photo de couverture, celle que le
 * client voit dans la vitrine et dans la commande.
 *
 * Chaque image part **immédiatement** vers l'API (`/files/photo`, dossier
 * `shop`), qui vérifie le type réel et la taille. Les adresses reviennent dans
 * des champs cachés `images` : le formulaire reste une soumission unique, sans
 * second envoi au moment de valider.
 *
 * La photo est réduite dans l'appareil avant l'envoi (`compressImage`) : une
 * photo de téléphone pèse 4 à 12 Mo, et l'envoi expire sur un réseau de
 * guichet — le vendeur croit alors que son téléphone ne marche pas.
 */

const MAX_PHOTOS = 8;

export function ShopPhotoField({
  initial = [],
  max = MAX_PHOTOS,
}: {
  /** Photos déjà enregistrées : la première sert de couverture. */
  initial?: string[];
  max?: number;
}) {
  const text = useAdminText();
  const [photos, setPhotos] = useState<string[]>(initial.filter(Boolean).slice(0, max));
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  async function send(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const room = max - photos.length;
    const chosen = Array.from(files).slice(0, Math.max(0, room));
    if (chosen.length === 0) {
      setError(text("vendeur/photo-max").replace("{max}", String(max)));
      return;
    }

    setBusy(chosen.length);
    for (const file of chosen) {
      try {
        const { file: ready } = await compressImage(file);
        const url = await uploadProductImage(ready);
        // Mise à jour fonctionnelle : deux envois simultanés ne s'écrasent pas.
        setPhotos((current) => (current.length >= max ? current : [...current, url]));
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(
          /réseau|network|fetch/i.test(message)
            ? text("vendeur/photo-reseau")
            : message,
        );
      } finally {
        setBusy((value) => Math.max(0, value - 1));
      }
    }
    if (camera.current) camera.current.value = "";
    if (gallery.current) gallery.current.value = "";
  }

  /** Rend une photo de couverture, ou la déplace d'un cran. */
  function promote(index: number) {
    setPhotos((current) => {
      if (index <= 0 || index >= current.length) return current;
      const next = [...current];
      const [picked] = next.splice(index, 1);
      next.unshift(picked);
      return next;
    });
  }

  function remove(index: number) {
    setPhotos((current) => current.filter((_, position) => position !== index));
  }

  return (
    <div className="sm:col-span-2">
      {/* Le formulaire lit ces champs : aucune adresse ne vient d'un texte saisi. */}
      {photos.map((url) => (
        <input key={url} type="hidden" name="images" value={url} />
      ))}

      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted">
          {text("vendeur/photo-titre")}
          <span className="ml-1 font-normal text-muted">
            ({photos.length}/{max})
          </span>
        </span>
        {photos.length > 1 && (
          <span className="text-xs text-muted">{text("vendeur/photo-ordre")}</span>
        )}
      </div>

      {photos.length > 0 && (
        <ul className="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {photos.map((url, index) => (
            <li key={url} className="group relative">
              <button
                type="button"
                onClick={() => promote(index)}
                title={index === 0 ? text("vendeur/photo-couverture") : text("vendeur/photo-mettre")}
                className={`block w-full overflow-hidden rounded-lg border ${
                  index === 0 ? "border-brand ring-1 ring-brand/40" : "border-line"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="aspect-square w-full object-cover" />
              </button>
              {index === 0 && (
                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-brand/85 py-0.5 text-center text-[13px] font-semibold">
                  {text("vendeur/photo-couverture")}
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label={text("vendeur/photo-retirer")}
                className="absolute right-0 top-0 flex size-8 items-center justify-center rounded-bl-lg bg-slate-900/85 text-lg font-bold text-white shadow"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-1.5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => camera.current?.click()}
          disabled={busy > 0 || photos.length >= max}
          className={ghost}
        >
          {text("vendeur/photo-prendre")}
        </button>
        <button
          type="button"
          onClick={() => gallery.current?.click()}
          disabled={busy > 0 || photos.length >= max}
          className={ghost}
        >
          {text("vendeur/photo-galerie")}
        </button>
        {busy > 0 && <span className="self-center text-[13px] text-muted">{text("vendeur/msg-envoi")}</span>}
      </div>

      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        hidden
        onChange={(event) => void send(event.target.files)}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => void send(event.target.files)}
      />

      {error && <p role="alert" className="mt-1 text-[13px] text-danger">{error}</p>}
      <p className="mt-1 text-xs text-muted">
        {text("vendeur/photo-aide")}
      </p>
    </div>
  );
}

/**
 * Photo de la boutique (logo).
 *
 * Une seule image, carrée de préférence : elle apparaît dans le menu du
 * back-office, sur la vitrine et sur la facture. Même chemin d'envoi que les
 * articles — l'API range le fichier sous le compte du propriétaire.
 */
export function ShopLogoField({
  initial,
  name = "logoUrl",
  title,
  hint,
  previewClass = "h-16 w-16",
}: {
  initial?: string | null;
  name?: string;
  title?: string;
  hint?: string;
  previewClass?: string;
}) {
  const text = useAdminText();
  const heading = title ?? text("vendeur/photo-logo");
  const [url, setUrl] = useState<string>(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  async function send(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const { file: ready } = await compressImage(file);
      setUrl(await uploadProductImage(ready));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 p-3 sm:col-span-2">
      <input type="hidden" name={name} value={url} />
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={heading}
          className={`${previewClass} shrink-0 rounded-xl border border-line bg-surface object-cover`}
        />
      ) : (
        <span
          className={`flex ${previewClass} shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-surface text-lg text-muted`}
        >
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-muted">{heading}</p>
        <p className="text-xs text-muted">{hint ?? text("vendeur/photo-logo-aide")}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => camera.current?.click()}
            disabled={busy}
            className={ghost}
          >
            {text("vendeur/photo-prendre")}
          </button>
          <button
            type="button"
            onClick={() => gallery.current?.click()}
            disabled={busy}
            className={ghost}
          >
            {text("vendeur/photo-galerie")}
          </button>
          {url && (
            <button
              type="button"
              onClick={() => setUrl("")}
              className="text-[13px] font-medium text-danger hover:underline"
            >
              {text("vendeur/photo-enlever")}
            </button>
          )}
          {busy && <span className="self-center text-[13px] text-muted">{text("vendeur/msg-envoi")}</span>}
        </div>
        {error && <p role="alert" className="mt-1 text-[13px] text-danger">{error}</p>}
      </div>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => void send(event.target.files)}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => void send(event.target.files)}
      />
    </div>
  );
}

/** Bannière (photo de couverture) de la vitrine publique. */
export function ShopBannerField({ initial }: { initial?: string | null }) {
  const text = useAdminText();
  return (
    <ShopLogoField
      initial={initial}
      name="bannerUrl"
      title={text("vendeur/photo-banniere")}
      hint={text("vendeur/photo-banniere-aide")}
      previewClass="h-16 w-28"
    />
  );
}
