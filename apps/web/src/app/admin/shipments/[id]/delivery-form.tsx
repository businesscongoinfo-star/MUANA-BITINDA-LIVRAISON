"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { button, fieldLabel, input } from "@/app/fournisseur/styles";
import { Notice } from "@/app/fournisseur/ui";
import { PhotoField } from "@/components/photo-field";
import { SignaturePad } from "@/components/signature";
import { ApiError, confirmPickup, type DeliveryProof } from "@/lib/api";
import { currentIdToken } from "@/lib/auth-token";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

const RELATIONS = ["RECIPIENT", "FAMILY", "COLLEAGUE", "OTHER"] as const;
const REASONS = ["UNABLE", "REFUSED", "DEVICE"] as const;

/** Remise du colis : nom, signature, photo. Seul geste qui rend « livré ». */
export function DeliveryForm({ id, recipientName }: { id: string; recipientName: string }) {
  const text = useAdminText();
  const router = useRouter();
  const [relation, setRelation] = useState<DeliveryProof["relation"]>("RECIPIENT");
  const [name, setName] = useState(recipientName);
  const [signature, setSignature] = useState("");
  const [unsigned, setUnsigned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = sending || refreshing;

  function chooseRelation(next: DeliveryProof["relation"]) {
    setRelation(next);
    // Le nom du destinataire ne doit pas rester quand c'est un autre qui signe.
    if (next !== "RECIPIENT" && name === recipientName) setName("");
    if (next === "RECIPIENT" && !name.trim()) setName(recipientName);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim() || undefined;
    const photoUrl = field("photoUrl");
    setError(null);
    if (!unsigned && !signature) return setError(text("proof/signature-manque"));
    if (unsigned && !photoUrl) return setError(text("proof/photo-manque"));

    setSending(true);
    try {
      const token = await currentIdToken();
      if (!token) {
        setError(text("shipments-[id]/session-expiree-reconnectez-vous-pour-continue"));
        return;
      }
      await confirmPickup(
        id,
        {
          pickedUpBy: name.trim(),
          relation,
          signature: unsigned ? undefined : signature,
          noSignatureReason: unsigned
            ? (field("reason") as DeliveryProof["noSignatureReason"])
            : undefined,
          pieceId: field("pieceId"),
          note: field("note"),
          photoUrl,
        },
        { token },
      );
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : text("proof/echec"));
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      id="remise"
      onSubmit={submit}
      className="scroll-mt-20 space-y-4 rounded-xl border border-line bg-surface p-5"
    >
      <div>
        <h2 className="text-base font-semibold normal-case">{text("proof/remettre")}</h2>
        <p className="mt-1 text-sm text-muted">{text("proof/intro")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={fieldLabel}>
          {text("proof/qui")}
          <select
            value={relation}
            onChange={(event) => chooseRelation(event.target.value as DeliveryProof["relation"])}
            className={input}
          >
            {RELATIONS.map((item) => (
              <option key={item} value={item}>
                {text(`proof/${item}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={fieldLabel}>
          {text("proof/nom")}
          <input
            required
            minLength={2}
            maxLength={160}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={input}
          />
        </label>
      </div>

      {!unsigned && (
        <div>
          <p className={`mb-1.5 ${fieldLabel}`}>{text("proof/signature")}</p>
          <SignaturePad
            value={signature}
            onChange={(path) => {
              setSignature(path);
              setError(null);
            }}
          />
        </div>
      )}
      <label className="flex min-h-8 items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={unsigned}
          onChange={(event) => {
            setUnsigned(event.target.checked);
            setError(null);
          }}
          className="size-5 accent-[var(--brand)]"
        />
        {text("proof/sans")}
      </label>
      {unsigned && (
        <label className={`block ${fieldLabel}`}>
          {text("proof/pourquoi")}
          <select name="reason" className={input}>
            {REASONS.map((item) => (
              <option key={item} value={item}>
                {text(`proof/${item}`)}
              </option>
            ))}
          </select>
        </label>
      )}

      <PhotoField
        folder="deliveries"
        entityId={id}
        label={text(unsigned ? "proof/photo-requise" : "proof/photo")}
        hint=""
        disabled={busy}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={fieldLabel}>
          {text("proof/piece")}
          <input name="pieceId" maxLength={40} autoComplete="off" className={input} />
        </label>
        <label className={fieldLabel}>
          {text("proof/note")}
          <input name="note" maxLength={500} autoComplete="off" className={input} />
        </label>
      </div>

      {error && <Notice tone="danger">{error}</Notice>}
      <button type="submit" disabled={busy} className={`w-full sm:w-auto ${button}`}>
        {text(busy ? "proof/envoi" : "proof/confirmer")}
      </button>
    </form>
  );
}
