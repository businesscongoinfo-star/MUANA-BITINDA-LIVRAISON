"use client";

import { useState } from "react";
import { fieldLabel, input } from "@/app/fournisseur/styles";
import type { MobileOperator, PayoutStatus } from "@/lib/api";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";

export type PayoutMethod = "MOBILE" | "BANK";

const OPERATORS: { id: MobileOperator; label: string }[] = [
  { id: "MTN", label: "MTN MoMo" },
  { id: "AIRTEL", label: "Airtel Money" },
];

/** Numéro, opérateur et titulaire du compte Mobile Money qui reçoit l'argent. */
export function RecipientFields({
  method = "MOBILE",
  nameLabel,
  phone: initialPhone = "",
  name = "",
}: {
  method?: PayoutMethod;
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
  const holder = (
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
  );
  if (method === "BANK") {
    return (
      <>
        <label className="block">
          <span className={fieldLabel}>{text("portefeuille/banque-nom")}</span>
          <input name="bankName" required minLength={2} maxLength={80} className={input} />
        </label>
        <label className="block">
          <span className={fieldLabel}>{text("portefeuille/banque-compte")}</span>
          <input
            name="accountNumber"
            required
            minLength={5}
            maxLength={40}
            autoComplete="off"
            className={`${input} tabular-nums`}
          />
        </label>
        {holder}
      </>
    );
  }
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
      {holder}
    </>
  );
}

/** Mobile Money ou virement : le choix décide des coordonnées demandées. */
export function PayoutMethods({
  value,
  onChange,
  mobile,
}: {
  value: PayoutMethod;
  onChange: (next: PayoutMethod) => void;
  mobile: boolean;
}) {
  const text = useAdminText();
  return (
    <fieldset>
      <legend className={fieldLabel}>{text("portefeuille/methode")}</legend>
      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
        {(
          [
            ["MOBILE", text("portefeuille/mobile"), text("portefeuille/mobile-aide")],
            ["BANK", text("portefeuille/banque"), text("portefeuille/banque-aide")],
          ] as const
        ).map(([id, label, help]) => (
          <label
            key={id}
            className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 ${
              value === id ? "border-foreground" : "border-line"
            } ${id === "MOBILE" && !mobile ? "opacity-50" : "cursor-pointer"}`}
          >
            <input
              type="radio"
              name="method"
              value={id}
              checked={value === id}
              disabled={id === "MOBILE" && !mobile}
              onChange={() => onChange(id)}
              className="mt-1 size-4 accent-[var(--brand)]"
            />
            <span>
              <span className="block text-[15px] font-medium">{label}</span>
              <span className="block text-[13px] text-muted">{help}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Où part l'argent, en une ligne. */
export function payoutTarget(item: {
  method?: PayoutMethod;
  phone: string;
  bankName?: string | null;
  accountNumber?: string | null;
}): string {
  return item.method === "BANK"
    ? `${item.bankName}, ${item.accountNumber}`
    : phoneText(item.phone);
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
