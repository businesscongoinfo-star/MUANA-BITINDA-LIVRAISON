"use client";

import { useRef, useState } from "react";
import { ApiError, getRecentUploads, type RecentUpload, type UploadedPhoto } from "@/lib/api";
import { UploadError, uploadPhotoResilient } from "@/lib/photo-upload";
import { currentIdToken } from "@/lib/auth-token";
import { compressImage, formatSize } from "@/lib/image-compress";

/**
 * Choix d'une photo de colis.
 *
 * Remplace le champ « Photo du colis (URL) » : l'agent n'a plus de lien à
 * coller. Deux boutons, deux gestes naturels sur téléphone ou tablette :
 *  - **Prendre une photo** ouvre l'appareil photo arrière ;
 *  - **Choisir dans la galerie** ouvre les fichiers / la pellicule.
 *
 * La photo est envoyée immédiatement à l'API, qui vérifie le type réel et la
 * taille, la stocke et renvoie une URL signée. Cette URL part ensuite avec le
 * formulaire dans un champ caché (`photoUrl`) : la soumission du colis reste
 * une action unique, sans second envoi au moment de valider.
 */

export type PhotoFieldProps = {
  /** Nom du champ caché envoyé avec le formulaire. */
  name?: string;
  /** Photo déjà enregistrée (modification d'un dossier). */
  initialUrl?: string | null;
  /** Dossier côté API : colis, incident, livraison, conteneur. */
  folder: "shipments" | "incidents" | "deliveries" | "containers" | "customers" | "shop";
  /**
   * Identifiant du dossier auquel rattacher la photo.
   *
   * Absent à la création d'un colis (il n'existe pas encore) : la photo est
   * alors rangée sous un identifiant de brouillon, puis rattachée au dossier
   * enregistré.
   */
  entityId?: string;
  /** Identifiant de brouillon, utilisé tant que le dossier n'existe pas. */
  draftId?: string;
  label?: string;
  hint?: string;
  disabled?: boolean;
  /** Appelé après un envoi réussi (aperçu, message…). */
  onUploaded?: (photo: UploadedPhoto) => void;
};

const MAX_BYTES = 6 * 1024 * 1024;

export function PhotoField({
  name = "photoUrl",
  initialUrl,
  folder,
  entityId,
  draftId,
  label = "Photo du colis",
  hint = "Prenez la photo maintenant ou choisissez-la dans votre galerie. JPEG, PNG ou WEBP, 6 Mo maximum.",
  disabled = false,
  onUploaded,
}: PhotoFieldProps) {
  const [url, setUrl] = useState<string | null>(initialUrl ?? null);
  const [preview, setPreview] = useState<string | null>(initialUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  // Filet de sécurité : les derniers envois de l'agent. Une photo peut avoir
  // été transmise alors que le formulaire n'est jamais validé (page quittée,
  // erreur de saisie) : elle reste récupérable ici au lieu d'être perdue.
  const [recents, setRecents] = useState<RecentUpload[]>([]);
  const [showRecents, setShowRecents] = useState(false);

  async function loadRecents() {
    const token = await currentIdToken();
    if (!token) return;
    const items = await getRecentUploads({ folder }, { token });
    setRecents(items);
    setShowRecents(true);
  }

  async function send(file: File) {
    setError(null);
    setNotice(null);

    if (!file.type.startsWith("image/")) {
      setError("Ce fichier n’est pas une image : choisissez une photo.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(
        `Photo trop lourde (${Math.round(file.size / 1024 / 1024)} Mo) : 6 Mo maximum.`,
      );
      return;
    }

    // Aperçu local immédiat : l'agent voit ce qu'il a choisi, même avant envoi.
    const localPreview = URL.createObjectURL(file);
    setPreview(localPreview);
    setBusy(true);

    try {
      // Une photo de téléphone pèse facilement 8 Mo : on la réduit **avant**
      // le réseau. C'est la cause la plus fréquente de l'échec d'envoi au
      // guichet, et le serveur n'a pas à recevoir des images inutilement
      // lourdes pour une preuve de dépôt.
      const { file: payload, compressed, originalSize } = await compressImage(file);
      const token = await currentIdToken();
      if (!token) {
        setError("Session expirée : reconnectez-vous avant d’envoyer la photo.");
        return;
      }

      // Envoi résilient : si l'API n'a pas encore le droit d'écrire dans le
      // bucket (503), la photo part directement vers Storage avec la session
      // de l'agent, au lieu de bloquer la preuve de dépôt au guichet.
      const uploaded = await uploadPhotoResilient(
        payload,
        { folder, entityId: entityId ?? draftId },
        { token },
      );
      setUrl(uploaded.url);
      setPreview(uploaded.url);
      setNotice(
        compressed
          ? `Photo enregistrée (${formatSize(uploaded.size)}, réduite depuis ${formatSize(originalSize)}).`
          : `Photo enregistrée (${formatSize(uploaded.size)}).`,
      );
      onUploaded?.(uploaded);
    } catch (cause) {
      setPreview(url);
      // `ApiError` et `UploadError` portent tous deux un message écrit pour
      // l'agent ; on ne le remplace jamais par un texte générique.
      setError(
        cause instanceof ApiError || cause instanceof UploadError
          ? cause.message
          : cause instanceof Error && cause.message
            ? cause.message
            : "Envoi de la photo impossible : vérifiez la connexion et réessayez.",
      );
    } finally {
      setBusy(false);
      URL.revokeObjectURL(localPreview);
      // Permet de re-choisir exactement le même fichier après une erreur.
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  }

  return (
    <div>
      {label && (
        <span className="mb-1 block text-xs font-medium text-foreground">{label}</span>
      )}

      {/* Champ réellement soumis avec le formulaire. */}
      <input type="hidden" name={name} value={url ?? ""} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => camera.current?.click()}
          className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium transition-colors hover:border-brand disabled:opacity-50"
        >
          Prendre une photo
        </button>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => gallery.current?.click()}
          className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium transition-colors hover:border-brand disabled:opacity-50"
        >
          Choisir dans la galerie
        </button>
        {busy && <span className="text-xs text-muted">Envoi de la photo…</span>}
        {url && !busy && (
          <button
            type="button"
            onClick={() => {
              setUrl(null);
              setPreview(null);
              setNotice(null);
            }}
            className="text-xs text-muted underline-offset-2 hover:text-red-700 hover:underline"
          >
            Retirer
          </button>
        )}
      </div>

      {/* Deux entrées distinctes : la caméra s'ouvre directement sur l'appareil
          photo du téléphone, la galerie sur les fichiers. */}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void send(file);
        }}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void send(file);
        }}
      />

      {hint && !error && <p className="mt-1 text-[13px] text-muted">{hint}</p>}

      {preview && (
        <div className="mt-2 flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Aperçu de la photo du colis"
            className="size-20 rounded-lg border border-line object-cover"
          />
          <p className="text-[13px] leading-relaxed text-muted">
            {busy
              ? "Enregistrement en cours…"
              : url
                ? "Photo enregistrée sur le serveur ; elle sera joint au dossier."
                : "Aperçu local."}
          </p>
        </div>
      )}

      {notice && <p className="mt-1 text-[13px] text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="mt-1 text-[13px] text-red-700">{error}</p>}

      {/* Récupération : une photo transmise reste rattachable même après un
          formulaire abandonné. Le bouton n'apparaît qu'après un échec ou sur
          demande — sinon il encombrerait chaque écran de dépôt. */}
      <div className="mt-2">
        {!showRecents ? (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => void loadRecents()}
            className="text-[13px] text-muted underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          >
            Retrouver une photo déjà envoyée
          </button>
        ) : (
          <div className="rounded-xl border border-line bg-background p-2">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium">
                Mes derniers envois ({recents.length})
              </p>
              <button
                type="button"
                onClick={() => setShowRecents(false)}
                className="text-[13px] text-muted hover:text-foreground"
              >
                Fermer
              </button>
            </div>
            {recents.length === 0 ? (
              <p className="mt-1 text-[13px] text-muted">
                Aucun envoi récent pour ce dossier.
              </p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {recents.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setUrl(item.url);
                        setPreview(item.url);
                        setNotice("Photo déjà envoyée : rattachée à ce dossier.");
                        setShowRecents(false);
                      }}
                      className={`block overflow-hidden rounded-lg border-2 ${
                        url === item.url ? "border-brand" : "border-line"
                      }`}
                      title={new Date(item.createdAt).toLocaleString("fr-FR")}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url}
                        alt="Photo envoyée précédemment"
                        className="size-16 object-cover"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
