"use client";

import { useRef, useState } from "react";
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
      setError(`Vous avez déjà ${max} photos. Retirez-en une pour en ajouter.`);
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
            ? "Connexion perdue pendant l’envoi. Vérifiez votre réseau et réessayez."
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
        <span className="text-[11px] font-medium text-muted">
          Photos de l’article
          <span className="ml-1 font-normal text-muted">
            ({photos.length}/{max})
          </span>
        </span>
        {photos.length > 1 && (
          <span className="text-[10px] text-muted">Touchez une photo pour la mettre en couverture</span>
        )}
      </div>

      {photos.length > 0 && (
        <ul className="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {photos.map((url, index) => (
            <li key={url} className="group relative">
              <button
                type="button"
                onClick={() => promote(index)}
                title={index === 0 ? "Photo de couverture" : "Mettre en couverture"}
                className={`block w-full overflow-hidden rounded-lg border ${
                  index === 0 ? "border-brand ring-1 ring-brand/40" : "border-line"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="aspect-square w-full object-cover" />
              </button>
              {index === 0 && (
                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-brand/85 py-0.5 text-center text-[9px] font-semibold">
                  couverture
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(index)}
                aria-label="Retirer cette photo"
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white shadow"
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
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50"
        >
          📷 Prendre une photo
        </button>
        <button
          type="button"
          onClick={() => gallery.current?.click()}
          disabled={busy > 0 || photos.length >= max}
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50"
        >
          🖼 Choisir dans la galerie
        </button>
        {busy > 0 && <span className="self-center text-[11px] text-muted">Envoi…</span>}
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

      {error && <p className="mt-1 text-[11px] text-rose-300">{error}</p>}
      <p className="mt-1 text-[10px] text-muted">
        La première photo sert de vignette dans la vitrine et dans les commandes.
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
  title = "Logo de la boutique",
  hint = "Une image carrée donne le meilleur rendu (menu, vitrine, facture).",
  previewClass = "h-16 w-16",
  placeholder = "⌂",
}: {
  initial?: string | null;
  name?: string;
  title?: string;
  hint?: string;
  previewClass?: string;
  placeholder?: string;
}) {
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
          alt={title}
          className={`${previewClass} shrink-0 rounded-xl border border-line bg-surface object-cover`}
        />
      ) : (
        <span
          className={`flex ${previewClass} shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-surface text-lg text-muted`}
        >
          {placeholder}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-muted">{title}</p>
        <p className="text-[10px] text-muted">{hint}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => camera.current?.click()}
            disabled={busy}
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50"
          >
            📷 Photographier
          </button>
          <button
            type="button"
            onClick={() => gallery.current?.click()}
            disabled={busy}
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium hover:border-brand/40 disabled:opacity-50"
          >
            🖼 Choisir une image
          </button>
          {url && (
            <button
              type="button"
              onClick={() => setUrl("")}
              className="text-[11px] font-medium text-rose-300 hover:underline"
            >
              Retirer
            </button>
          )}
          {busy && <span className="self-center text-[11px] text-muted">Envoi…</span>}
        </div>
        {error && <p className="mt-1 text-[11px] text-rose-300">{error}</p>}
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
  return (
    <ShopLogoField
      initial={initial}
      name="bannerUrl"
      title="Bannière de la boutique"
      hint="Photo de couverture large affichée en haut de la vitrine (format paysage)."
      previewClass="h-16 w-28"
      placeholder="🖼"
    />
  );
}
