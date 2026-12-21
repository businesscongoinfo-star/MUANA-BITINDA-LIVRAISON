"use client";

import { useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { uploadProductImage } from "@/lib/shop-image-upload";

/**
 * Photos d'un article de boutique.
 *
 * L'équipe n'a pas d'adresse à coller : on ouvre le téléphone ou l'ordinateur.
 * Deux entrées, comme pour les colis : l'appareil photo (téléphone, tablette)
 * et le sélecteur de fichiers (galerie, dossier, glisser-déposer).
 *
 * La première photo est l'image principale du catalogue ; les suivantes
 * composent la galerie de la fiche. Chaque envoi passe par l'API, qui vérifie
 * le type réel et la taille, puis renvoie l'URL à enregistrer ; les URL
 * voyagent ensuite dans deux champs cachés (`imageUrl`, `images`).
 */

const MAX_BYTES = 6 * 1024 * 1024;
const MAX_IMAGES = 8;

export function ProductImages({
  initialMain,
  initialGallery,
  disabled = false,
}: {
  initialMain?: string | null;
  initialGallery?: string[] | null;
  disabled?: boolean;
}) {
  const [images, setImages] = useState<string[]>(() => {
    const rest = (initialGallery ?? []).filter(Boolean);
    return initialMain ? [initialMain, ...rest.filter((url) => url !== initialMain)] : rest;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [manual, setManual] = useState("");

  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  async function send(list: FileList | File[]) {
    setError(null);
    const chosen = Array.from(list);
    if (!chosen.length) return;

    if (images.length + chosen.length > MAX_IMAGES) {
      setError(
        `Huit photos au maximum par article (${images.length} déjà ajoutée${
          images.length > 1 ? "s" : ""
        }).`,
      );
      return;
    }

    setBusy(true);
    const uploaded: string[] = [];

    for (const file of chosen) {
      if (!file.type.startsWith("image/")) {
        setError(`« ${file.name} » n’est pas une image.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setError(`« ${file.name} » dépasse 6 Mo : compressez-la ou choisissez-en une autre.`);
        continue;
      }

      try {
        // L'envoi choisit lui-même le chemin (API, puis Storage direct si le
        // serveur n'a pas le stockage). Voir `lib/shop-image-upload.ts`.
        uploaded.push(await uploadProductImage(file));
      } catch (cause) {
        setError(
          cause instanceof ApiError
            ? cause.message
            : "Envoi impossible : vérifiez la connexion et réessayez.",
        );
      }
    }

    if (uploaded.length) {
      setImages((current) => [...current, ...uploaded].slice(0, MAX_IMAGES));
    }
    setBusy(false);
    if (camera.current) camera.current.value = "";
    if (files.current) files.current.value = "";
  }

  function move(from: number, to: number) {
    setImages((current) => {
      if (to < 0 || to >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  const main = images[0] ?? "";

  return (
    <div className="sm:col-span-2">
      <span className="block text-[11px] font-medium text-muted">Photos de l’article</span>

      {/* Les deux champs réellement enregistrés par l'action serveur. */}
      <input type="hidden" name="imageUrl" value={main} />
      <input type="hidden" name="images" value={JSON.stringify(images.slice(1))} />

      <div
        onDragOver={(event) => {
          if (disabled) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          if (disabled) return;
          event.preventDefault();
          setDragging(false);
          void send(event.dataTransfer.files);
        }}
        className={`mt-1 rounded-xl border-2 border-dashed p-3 transition-colors ${
          dragging ? "border-brand bg-brand-soft" : "border-line bg-surface"
        }`}
      >
        {images.length === 0 ? (
          <p className="text-center text-[11px] text-muted">
            Aucune photo. Ajoutez-en une depuis l’appareil ou un dossier.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {images.map((url, index) => (
              <li key={`${url}-${index}`} className="group relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={index === 0 ? "Photo principale de l’article" : `Photo ${index + 1}`}
                  className="size-20 rounded-lg border border-line object-cover"
                />
                {index === 0 && (
                  <span className="absolute left-0 top-0 rounded-br-lg rounded-tl-lg bg-brand px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    Principale
                  </span>
                )}
                <div className="mt-1 flex items-center justify-center gap-1">
                  <button
                    type="button"
                    aria-label="Déplacer à gauche"
                    onClick={() => move(index, index - 1)}
                    disabled={index === 0}
                    className="rounded border border-line px-1 text-[10px] text-muted disabled:opacity-30"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    aria-label="Déplacer à droite"
                    onClick={() => move(index, index + 1)}
                    disabled={index === images.length - 1}
                    className="rounded border border-line px-1 text-[10px] text-muted disabled:opacity-30"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    aria-label="Retirer la photo"
                    onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                    className="rounded border border-rose-500/30 px-1 text-[10px] text-rose-300"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => camera.current?.click()}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium hover:border-brand disabled:opacity-50"
          >
            📷 Prendre une photo
          </button>
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => files.current?.click()}
            className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium hover:border-brand disabled:opacity-50"
          >
            🖼️ Choisir dans la galerie
          </button>
          {busy && <span className="text-[11px] text-muted">Envoi en cours…</span>}
          <span className="text-[11px] text-muted">
            {images.length}/{MAX_IMAGES} · glisser-déposer accepté
          </span>
        </div>
      </div>

      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          if (event.target.files) void send(event.target.files);
        }}
      />
      <input
        ref={files}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files) void send(event.target.files);
        }}
      />

      {/* Repli : coller l'adresse d'une photo déjà en ligne. Utile quand le
          stockage n'est pas encore activé côté serveur, ou pour réutiliser
          une photo publiée sur les réseaux. */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          placeholder="https://… (adresse d’une photo en ligne)"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] outline-none focus:border-brand"
        />
        <button
          type="button"
          onClick={() => {
            const url = manual.trim();
            if (!/^https?:\/\//i.test(url) || images.includes(url)) return;
            setImages((current) => [...current, url].slice(0, MAX_IMAGES));
            setManual("");
          }}
          className="rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-medium hover:border-brand"
        >
          Ajouter l’adresse
        </button>
      </div>

      {error && <p className="mt-1 text-[11px] text-rose-300">{error}</p>}
      <p className="mt-1 text-[11px] text-muted">
        JPEG, PNG ou WEBP, 6 Mo maximum par photo. La première photo sert de vignette dans le
        catalogue.
      </p>
    </div>
  );
}
