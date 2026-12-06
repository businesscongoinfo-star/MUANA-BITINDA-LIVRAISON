"use client";

import { useActionState, useState } from "react";
import { dialCode, getCountry } from "@mb/shared";
import { CountrySelect } from "@/components/country-select";
import { flag } from "@/lib/flag";
import type { Agency, Courier, Customer } from "@/lib/api";
import { submitShipment, type FormState } from "./actions";

const initial: FormState = { error: null };

function Label({ children, htmlFor }: { children: string; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="text-xs font-medium text-muted">
      {children}
    </label>
  );
}

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

export function ShipmentForm({
  customers,
  agencies,
  couriers,
}: {
  customers: Customer[];
  agencies: Agency[];
  couriers: Courier[];
}) {
  const [state, action, pending] = useActionState(submitShipment, initial);
  const [senderId, setSenderId] = useState(customers[0]?.id ?? "");
  const [recipientId, setRecipientId] = useState(customers[1]?.id ?? "");
  const [price, setPrice] = useState("");
  const [weight, setWeight] = useState("");
  const [priority, setPriority] = useState("STANDARD");
  const [originCountry, setOriginCountry] = useState(
    agencies[0]?.country ?? "CD",
  );
  const [destinationCountry, setDestinationCountry] = useState(
    agencies[1]?.country ?? "CD",
  );
  const [originCity, setOriginCity] = useState(agencies[0]?.city ?? "");
  const [destinationCity, setDestinationCity] = useState(
    agencies[1]?.city ?? "",
  );

  const international = originCountry !== destinationCountry;

  const estimate = (() => {
    const kg = Number(weight.replace(",", ".")) || 0;
    const base = priority === "SAME_DAY" ? 20 : priority === "EXPRESS" ? 12 : 8;
    const internationalFactor = international ? 4.5 : 1;
    const total = base * internationalFactor + kg * (international ? 9 : 3);
    return Math.round(total * 100) / 100;
  })();

  return (
    <form action={action} className="space-y-5">
      {state.error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {state.error}
        </div>
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">1. Parties</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="senderId">Expéditeur</Label>
            <select
              id="senderId"
              name="senderId"
              value={senderId}
              onChange={(event) => setSenderId(event.target.value)}
              className={inputClass}
            >
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.fullName} — {customer.phone}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="recipientId">Destinataire</Label>
            <select
              id="recipientId"
              name="recipientId"
              value={recipientId}
              onChange={(event) => setRecipientId(event.target.value)}
              className={inputClass}
            >
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.fullName} — {customer.phone}
                </option>
              ))}
            </select>
          </div>
        </div>
        {senderId === recipientId && (
          <p className="mt-2 text-xs text-rose-700">
            L&apos;expéditeur et le destinataire doivent être différents.
          </p>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">2. Trajet international</h2>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
              international
                ? "bg-sky-50 text-sky-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {international ? "International" : "National"}
          </span>
        </div>

        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="originCountry">Pays de départ</Label>
            <CountrySelect
              name="originCountry"
              value={originCountry}
              label="Pays de départ"
              onChange={(code) => {
                setOriginCountry(code);
                const agency = agencies.find((a) => a.country === code);
                if (agency) setOriginCity(agency.city);
              }}
              required
            />
          </div>
          <div>
            <Label htmlFor="destinationCountry">Pays d&apos;arrivée</Label>
            <CountrySelect
              name="destinationCountry"
              value={destinationCountry}
              label="Pays d'arrivée"
              onChange={(code) => {
                setDestinationCountry(code);
                const agency = agencies.find((a) => a.country === code);
                if (agency) setDestinationCity(agency.city);
              }}
              required
            />
          </div>
          <div>
            <Label htmlFor="originCity">Ville / dépôt de départ</Label>
            <input
              id="originCity"
              name="originCity"
              value={originCity}
              onChange={(event) => setOriginCity(event.target.value)}
              placeholder="Kinshasa"
              className={inputClass}
            />
            <div className="mt-1 flex flex-wrap gap-1">
              {agencies
                .filter((agency) => agency.country === originCountry)
                .map((agency) => (
                  <button
                    key={agency.id}
                    type="button"
                    onClick={() => setOriginCity(agency.city)}
                    className="rounded bg-black/[0.04] px-1.5 py-0.5 text-[10px] text-muted hover:bg-brand/10 hover:text-brand-dark"
                  >
                    {agency.city}
                  </button>
                ))}
            </div>
          </div>
          <div>
            <Label htmlFor="destinationCity">
              Ville / dépôt d&apos;arrivée
            </Label>
            <input
              id="destinationCity"
              name="destinationCity"
              value={destinationCity}
              onChange={(event) => setDestinationCity(event.target.value)}
              placeholder="Paris"
              className={inputClass}
            />
            <div className="mt-1 flex flex-wrap gap-1">
              {agencies
                .filter((agency) => agency.country === destinationCountry)
                .map((agency) => (
                  <button
                    key={agency.id}
                    type="button"
                    onClick={() => setDestinationCity(agency.city)}
                    className="rounded bg-black/[0.04] px-1.5 py-0.5 text-[10px] text-muted hover:bg-brand/10 hover:text-brand-dark"
                  >
                    {agency.city}
                  </button>
                ))}
            </div>
          </div>
          <div>
            <Label htmlFor="originAgencyId">Agence de départ (optionnel)</Label>
            <select
              id="originAgencyId"
              name="originAgencyId"
              className={inputClass}
            >
              <option value="">— Hors réseau —</option>
              {agencies
                .filter((agency) => agency.country === originCountry)
                .map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {agency.code} — {agency.city}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <Label htmlFor="destinationAgencyId">
              Agence d&apos;arrivée (optionnel)
            </Label>
            <select
              id="destinationAgencyId"
              name="destinationAgencyId"
              className={inputClass}
            >
              <option value="">— Hors réseau —</option>
              {agencies
                .filter((agency) => agency.country === destinationCountry)
                .map((agency) => (
                  <option key={agency.id} value={agency.id}>
                    {agency.code} — {agency.city}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-lg bg-black/[0.02] px-3 py-2 text-xs">
          <span aria-hidden>{flag(originCountry)}</span>
          <span className="font-medium">{getCountry(originCountry)?.name}</span>
          <span className="text-muted">→</span>
          <span aria-hidden>{flag(destinationCountry)}</span>
          <span className="font-medium">
            {getCountry(destinationCountry)?.name}
          </span>
          {international && (
            <span className="ml-auto text-[11px] text-muted">
              Indicatifs : {dialCode(originCountry)} /{" "}
              {dialCode(destinationCountry)}
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="priority">Priorité</Label>
            <select
              id="priority"
              name="priority"
              className={inputClass}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
            >
              <option value="STANDARD">Standard</option>
              <option value="EXPRESS">Express</option>
              <option value="SAME_DAY">Jour même</option>
            </select>
          </div>
          <div>
            <Label htmlFor="courierId">Livreur (optionnel)</Label>
            <select id="courierId" name="courierId" className={inputClass}>
              <option value="">Non affecté</option>
              {couriers.map((courier) => (
                <option key={courier.id} value={courier.id}>
                  {courier.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="expectedAt">Livraison prévue</Label>
            <input
              id="expectedAt"
              name="expectedAt"
              type="datetime-local"
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">3. Colis</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Label htmlFor="description">Contenu</Label>
            <input
              id="description"
              name="description"
              placeholder="Ex. 2 cartons de pièces détachées"
              className={inputClass}
              required
            />
          </div>
          <div>
            <Label htmlFor="quantity">Quantité</Label>
            <input
              id="quantity"
              name="quantity"
              type="number"
              min={1}
              defaultValue={1}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="weightKg">Poids (kg)</Label>
            <input
              id="weightKg"
              name="weightKg"
              type="number"
              step="0.1"
              min={0}
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              placeholder="3.5"
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="declaredValue">Valeur déclarée</Label>
            <input
              id="declaredValue"
              name="declaredValue"
              type="number"
              step="0.01"
              min={0}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">4. Paiement</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="price">Prix</Label>
            <input
              id="price"
              name="price"
              type="number"
              step="0.01"
              min={0}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              placeholder={String(estimate)}
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => setPrice(String(estimate))}
              className="mt-1 text-[11px] font-medium text-brand hover:text-brand-dark"
            >
              Estimer : {estimate} $
            </button>
          </div>
          <div>
            <Label htmlFor="currency">Devise</Label>
            <select id="currency" name="currency" className={inputClass}>
              <option value="USD">USD</option>
              <option value="CDF">CDF</option>
            </select>
          </div>
          <div>
            <Label htmlFor="paymentStatus">Statut</Label>
            <select
              id="paymentStatus"
              name="paymentStatus"
              className={inputClass}
              defaultValue="UNPAID"
            >
              <option value="UNPAID">Non payé</option>
              <option value="PARTIALLY_PAID">Partiellement payé</option>
              <option value="PAID">Payé</option>
            </select>
          </div>
          <div>
            <Label htmlFor="paymentMethod">Moyen</Label>
            <select
              id="paymentMethod"
              name="paymentMethod"
              className={inputClass}
            >
              <option value="">—</option>
              <option value="CASH">Espèces</option>
              <option value="MOBILE_MONEY">Mobile money</option>
              <option value="BANK_TRANSFER">Virement</option>
              <option value="CARD">Carte</option>
            </select>
          </div>
        </div>
        <div className="mt-4">
          <Label htmlFor="notes">Notes internes</Label>
          <textarea
            id="notes"
            name="notes"
            rows={2}
            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
          />
        </div>
      </section>

      <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-brand/25 bg-brand/5 p-3.5">
        <input
          type="checkbox"
          name="notifyClient"
          defaultChecked
          className="mt-0.5 size-4 rounded border-line accent-[var(--brand)]"
        />
        <span className="text-xs leading-relaxed">
          <span className="block text-sm font-medium">
            Prévenir le client à l&apos;enregistrement
          </span>
          <span className="text-muted">
            Un e-mail avec le numéro de suivi et le reçu part au destinataire
            (SMS si activé). Laissez coché pour un envoi automatique.
          </span>
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending || customers.length < 2 || senderId === recipientId}
          className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : "Enregistrer l'expédition"}
        </button>
        <span className="text-xs text-muted">
          Un numéro de suivi <code className="font-mono">MB-…</code> est généré
          automatiquement.
        </span>
      </div>
    </form>
  );
}
