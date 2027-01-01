"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { button, card, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { StatusBadge } from "@/components/status-badge";
import {
  ApiError,
  scanShipment,
  updateStatus,
  type ScannedShipment,
  type ShipmentStatus,
} from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { dictionary, fill } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/client";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { trackingNumberFrom } from "@/lib/scan";

/** Côté maximal du carré analysé : net à un mètre, rapide partout. */
const FRAME = 800;
const INTERVAL_MS = 120;

type CameraProblem = "scan/refusee" | "scan/absente";

/** Caméra arrière et lecture du QR code, arrêtées dès que la vue disparaît. */
function Camera({
  onCode,
  onProblem,
}: {
  onCode: (value: string) => void;
  onProblem: (key: CameraProblem) => void;
}) {
  const text = useAdminText();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function run() {
      try {
        // Chargé à l'ouverture : les autres écrans n'en paient pas le poids.
        const [{ default: jsQR }, opened] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          }),
        ]);
        stream = opened;
        const element = video.current;
        if (stopped || !element) return stream.getTracks().forEach((track) => track.stop());
        element.srcObject = stream;
        await element.play().catch(() => undefined);

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const read = () => {
          if (stopped) return;
          const { videoWidth, videoHeight } = element;
          if (context && videoWidth > 0) {
            // Le carré central, celui que l'agent voit : réduire toute l'image
            // large rendait illisible une étiquette un peu éloignée.
            const side = Math.min(videoWidth, videoHeight);
            const size = Math.min(FRAME, side);
            canvas.width = canvas.height = size;
            context.drawImage(
              element,
              (videoWidth - side) / 2,
              (videoHeight - side) / 2,
              side,
              side,
              0,
              0,
              size,
              size,
            );
            const { data } = context.getImageData(0, 0, size, size);
            const found = jsQR(data, size, size, { inversionAttempts: "dontInvert" });
            if (found?.data) onCode(found.data);
          }
          if (!stopped) timer = setTimeout(read, INTERVAL_MS);
        };
        read();
      } catch (cause) {
        if (stopped) return;
        const name = cause instanceof Error ? cause.name : "";
        onProblem(name === "NotAllowedError" || name === "SecurityError" ? "scan/refusee" : "scan/absente");
      }
    }
    void run();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onCode, onProblem]);

  return (
    <div className="relative overflow-hidden rounded-xl bg-black">
      <video
        ref={video}
        muted
        playsInline
        aria-label={text("scan/camera")}
        className="block aspect-square w-full object-cover"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/85"
      />
    </div>
  );
}

export function Scanner({ canUpdate }: { canUpdate: boolean }) {
  const text = useAdminText();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState("");
  const [parcel, setParcel] = useState<ScannedShipment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  /** Une demande à la fois : la caméra relit le même code dix fois par seconde. */
  const call = useCallback(
    async (job: (session: { token: string }) => Promise<ScannedShipment>) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        const token = await currentIdToken();
        if (!token) {
          setError(text("shipments-[id]/session-expiree-reconnectez-vous-pour-continue"));
          return;
        }
        setParcel(await job({ token }));
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : text("scan/echec"));
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [text],
  );

  const find = useCallback(
    (value: string) => {
      setParcel(null);
      void call((session) => scanShipment(value, session));
    },
    [call],
  );

  const onCode = useCallback(
    (value: string) => {
      const found = trackingNumberFrom(value);
      if (!found) return setError(text("scan/inconnu"));
      navigator.vibrate?.(80);
      setOpen(false);
      find(found);
    },
    [find, text],
  );
  const onProblem = useCallback(
    (key: CameraProblem) => {
      setOpen(false);
      setError(text(key));
    },
    [text],
  );

  function openCamera() {
    setParcel(null);
    setError(null);
    setNumber("");
    setOpen(true);
  }

  function search(event: FormEvent) {
    event.preventDefault();
    const typed = number.trim();
    if (!typed) return;
    setOpen(false);
    find(trackingNumberFrom(typed) ?? typed);
  }

  const advance = (status: ShipmentStatus) =>
    call(async (session) => {
      await updateStatus(parcel!.id, { status }, session);
      return scanShipment(parcel!.trackingNumber, session);
    });

  return (
    <div className="mt-5 space-y-4">
      {open && <Camera onCode={onCode} onProblem={onProblem} />}

      <div aria-live="polite" className="space-y-4 empty:hidden">
        {error && <Notice tone="danger">{error}</Notice>}
        {parcel && (
          <section className={`${card} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-lg font-semibold normal-case">{parcel.trackingNumber}</h2>
              <StatusBadge status={parcel.status} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <Detail label={text("scan/destinataire")} value={parcel.recipientName} />
              <Detail label={text("scan/cartons")} value={String(parcel.quantity)} />
              <Detail
                label={text("scan/trajet")}
                value={`${parcel.originCity ?? "—"} → ${parcel.destinationCity ?? "—"}`}
                wide
              />
            </dl>
            <div className="mt-4 grid gap-2">
              {canUpdate && parcel.deliverable && (
                <Link href={`/admin/shipments/${parcel.id}#remise`} className={button}>
                  {text("proof/remettre")}
                </Link>
              )}
              {canUpdate &&
                parcel.next.map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={busy}
                    onClick={() => void advance(status)}
                    className={ghost}
                  >
                    {fill(text("scan/passer"), { status: dictionary(locale).status[status] })}
                  </button>
                ))}
              <Link href={`/admin/shipments/${parcel.id}`} className={ghost}>
                {text("scan/fiche")}
              </Link>
            </div>
          </section>
        )}
      </div>

      <button
        type="button"
        onClick={open ? () => setOpen(false) : openCamera}
        className={`w-full ${open || parcel ? ghost : button}`}
      >
        {text(open ? "scan/arreter" : parcel ? "scan/suivant" : "scan/ouvrir")}
      </button>

      <form onSubmit={search} className="flex items-end gap-2">
        <label className={`min-w-0 flex-1 ${fieldLabel}`}>
          {text("scan/numero")}
          <input
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            placeholder="MB-2026-000042"
            maxLength={200}
            autoCapitalize="characters"
            autoComplete="off"
            enterKeyHint="search"
            className={`${input} font-mono`}
          />
        </label>
        <button type="submit" disabled={busy || !number.trim()} className={ghost}>
          {text("scan/chercher")}
        </button>
      </form>
    </div>
  );
}

function Detail({ label, value, wide }: { label: string; value: string | null; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="break-words font-medium">{value ?? "—"}</dd>
    </div>
  );
}
