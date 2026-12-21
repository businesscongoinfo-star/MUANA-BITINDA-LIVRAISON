"use client";

import { useActionState, useState } from "react";
import { EMPTY_ACTION_STATE } from "@/lib/action-state";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import type { ShopChannel, ShopChannelName } from "@/lib/api";
import { saveShopChannel, testShopChannel } from "./actions";

const input =
  "mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

/**
 * Plateformes publicitaires et de vente.
 *
 * Deux choses distinctes, volontairement :
 *  - le **flux produits** (`/boutique/flux.xml`) est déjà utilisable : on le
 *    colle dans Meta Commerce, Shopify, Chariow, YouCan ou Google Merchant ;
 *  - les **identifiants** (boutique, jeton) sont enregistrés pour une
 *    synchronisation ultérieure, qui reste à activer avec chaque plateforme.
 *
 * La vérification ne prétend pas joindre les plateformes : aucune n'accepte
 * un test sans identifiants réels. Elle contrôle ce qui est vérifiable ici et
 * le dit — un faux « tout est bon » ferait croire à une synchro inexistante.
 */
export function ShopChannelsPanel({
  channels,
  feedUrl,
}: {
  channels: ShopChannel[];
  feedUrl: string;
}) {
  const text = useAdminText();
  const [copied, setCopied] = useState(false);

  const byName = new Map(channels.map((channel) => [channel.channel, channel]));
  const platforms: { name: ShopChannelName; labelKey: string }[] = [
    { name: "facebook", labelKey: "boutique/plateformes-facebook" },
    { name: "instagram", labelKey: "boutique/plateformes-instagram" },
    { name: "whatsapp", labelKey: "boutique/plateformes-whatsapp" },
    { name: "shopify", labelKey: "boutique/plateformes-shopify" },
    { name: "chariow", labelKey: "boutique/plateformes-chariow" },
    { name: "youcan", labelKey: "boutique/plateformes-youcan" },
    { name: "google", labelKey: "boutique/plateformes-google" },
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Presse-papiers refusé (contexte non sécurisé) : l'adresse reste
      // affichée, sélectionnable à la main.
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold">{text("boutique/plateformes-titre")}</h2>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted">
          {text("boutique/plateformes-sous-titre")}
        </p>
      </div>

      <div className="rounded-xl border border-brand/30 bg-brand-soft p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-dark">
          {text("boutique/plateformes-flux")}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-line bg-surface px-2.5 py-2 font-mono text-[11px]">
            {feedUrl}
          </code>
          <button
            type="button"
            onClick={() => void copy()}
            className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark"
          >
            {copied ? text("boutique/plateformes-flux-copie") : text("boutique/plateformes-flux-copier")}
          </button>
          <a
            href={feedUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-[11px] font-medium hover:border-brand"
          >
            XML
          </a>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          {text("boutique/plateformes-flux-aide")}
        </p>
      </div>

      <ul className="grid gap-3 xl:grid-cols-2">
        {platforms.map((platform) => (
          <ChannelCard
            key={platform.name}
            name={platform.name}
            label={text(platform.labelKey)}
            channel={byName.get(platform.name) ?? null}
            feedUrl={feedUrl}
          />
        ))}
      </ul>
    </div>
  );
}

function ChannelCard({
  name,
  label,
  channel,
  feedUrl,
}: {
  name: ShopChannelName;
  label: string;
  channel: ShopChannel | null;
  feedUrl: string;
}) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveShopChannel, EMPTY_ACTION_STATE);
  const [testState, test, testing] = useActionState(testShopChannel, EMPTY_ACTION_STATE);

  const status = channel?.status ?? "DISCONNECTED";
  const badge =
    status === "READY"
      ? { text: text("boutique/plateformes-connecte"), className: "bg-emerald-500/15 text-emerald-300 ring-emerald-200" }
      : status === "ERROR"
        ? { text: text("boutique/plateformes-erreur"), className: "bg-rose-500/15 text-rose-300 ring-rose-200" }
        : { text: text("boutique/plateformes-deconnecte"), className: "bg-surface-2 text-muted ring-slate-200" };

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold">{label}</p>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${badge.className}`}>
          {badge.text}
        </span>
      </div>

      <form action={save} className="mt-3 grid gap-2 sm:grid-cols-2">
        <input type="hidden" name="channel" value={name} />
        <input type="hidden" name="feedUrl" value={channel?.feedUrl || feedUrl} />

        <label className="block">
          <span className="text-[10px] font-medium text-muted">
            {text("boutique/plateformes-boutique")}
          </span>
          <input name="shopId" defaultValue={channel?.shopId ?? ""} className={input} />
        </label>

        <label className="block">
          <span className="text-[10px] font-medium text-muted">
            {text("boutique/plateformes-compte")}
          </span>
          <input name="accountName" defaultValue={channel?.accountName ?? ""} className={input} />
        </label>

        <label className="block sm:col-span-2">
          <span className="text-[10px] font-medium text-muted">
            {text("boutique/plateformes-jeton")}
          </span>
          <input name="token" type="password" className={input} placeholder="••••" />
          <span className="mt-0.5 block text-[10px] text-muted">
            {channel?.hasToken
              ? text("boutique/plateformes-jeton-present")
              : text("boutique/plateformes-note")}
          </span>
        </label>

        <label className="block sm:col-span-2">
          <span className="text-[10px] font-medium text-muted">{text("boutique/plateformes-note")}</span>
          <input name="note" defaultValue={channel?.note ?? ""} className={input} />
        </label>

        <div className="sm:col-span-2 flex flex-wrap items-center gap-3 text-[11px]">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="enabled" defaultChecked={channel?.enabled ?? true} />
            {text("boutique/plateformes-activer")}
          </label>
          {channel?.hasToken && (
            <label className="flex items-center gap-1.5 text-rose-300">
              <input type="checkbox" name="clearToken" />
              ✕
            </label>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand px-3 py-2 text-[11px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            {text("boutique/plateformes-enregistrer")}
          </button>
          <button
            type="submit"
            formAction={test}
            disabled={testing || !channel}
            className="rounded-lg border border-line px-3 py-2 text-[11px] font-medium hover:border-brand disabled:opacity-50"
          >
            {text("boutique/plateformes-tester")}
          </button>
        </div>

        {(state.error || testState.error) && (
          <p className="sm:col-span-2 text-[11px] text-rose-300">
            {state.error ?? testState.error}
          </p>
        )}
      </form>

      <p className="mt-2 text-[10px] leading-relaxed text-muted">
        {channel?.lastCheckMessage
          ? `${
              channel.lastCheckAt
                ? new Date(channel.lastCheckAt).toLocaleString("fr-FR")
                : "—"
            } · ${channel.lastCheckMessage}`
          : text("boutique/plateformes-aucun-test")}
      </p>
    </li>
  );
}
