"use client";

import { useState } from "react";
import { fieldLabel, input } from "@/app/fournisseur/styles";
import type { MobileOperator, PayoutStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

const OPERATORS: { id: MobileOperator; label: string }[] = [
  { id: "MTN", label: "MTN MoMo" },
  { id: "AIRTEL", label: "Airtel Money" },
];

/** Numéro, opérateur et titulaire du compte Mobile Money qui reçoit l'argent. */
export function RecipientFields({
  nameLabel,
  phone: initialPhone = "",
  name = "",
}: {
  nameLabel: string;
  phone?: string;
  name?: string;
}) {
  const text = useAdminText();
  const [phone, setPhone] = useState(initialPhone);
  const [chosen, setChosen] = useState<MobileOperator | null>(null);
  // 05 = Airtel, 06 = MTN : proposé d'après le numéro, modifiable.
  const local = phone.replace(/\D/g, "").replace(/^(00)?242/, "");
  const operator = chosen ?? (/^0?5/.test(local) ? "AIRTEL" : "MTN");
  return (
    <>
      <label className="block">
        <span className={fieldLabel}>{text("portefeuille/numero")}</span>
        <input
          name="phone"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          required
          inputMode="tel"
          autoComplete="tel"
          maxLength={24}
          placeholder="06 123 45 67"
          className={input}
        />
      </label>
      <label className="block">
        <span className={fieldLabel}>{text("portefeuille/operateur")}</span>
        <select
          name="operator"
          value={operator}
          onChange={(event) => setChosen(event.target.value as MobileOperator)}
          className={input}
        >
          {OPERATORS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={fieldLabel}>{nameLabel}</span>
        <input
          name="recipientName"
          defaultValue={name}
          required
          minLength={2}
          maxLength={80}
          autoComplete="name"
          className={input}
        />
      </label>
    </>
  );
}

const TONES: Record<PayoutStatus, string> = {
  REQUESTED: "bg-amber-500/15 text-warn",
  SENDING: "bg-amber-500/15 text-warn",
  PROCESSING: "bg-sky-500/15 text-info",
  PAID: "bg-emerald-500/15 text-ok",
  FAILED: "bg-rose-500/15 text-danger",
  REFUSED: "bg-surface-2 text-muted",
};

export function PayoutPill({ status, vendor }: { status: PayoutStatus; vendor?: boolean }) {
  const text = useAdminText();
  // « À vérifier » est un travail pour la direction ; pour le vendeur, c'est en route.
  const shown = vendor && status === "SENDING" ? "PROCESSING" : status;
  return (
    <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold ${TONES[shown]}`}>
      {text(`decaissement/etat-${shown}`)}
    </span>
  );
}

/** « 242065552211 » → « +242 06 555 22 11 ». */
export function phoneText(phone: string): string {
  const match = /^242(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return match ? `+242 ${match.slice(1).join(" ")}` : `+${phone}`;
}
