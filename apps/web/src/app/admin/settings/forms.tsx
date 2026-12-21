"use client";

import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { useActionState, useRef, useState } from "react";
import type { Profile } from "@/lib/api";
import {
  saveProfile,
  submitPassword,
  testEmail,
  type SettingsState,
} from "./actions";

const initial: SettingsState = { error: null, ok: null };

const inputClass =
  "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25";

function Feedback({ state }: { state: SettingsState }) {
  if (state.error) {
    return (
      <p className="rounded-lg border border-rose-500/30 bg-rose-500/15 p-2.5 text-xs text-rose-300">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p className="rounded-lg border border-brand/25 bg-brand/5 p-2.5 text-xs text-brand-dark">
        {state.ok}
      </p>
    );
  }
  return null;
}

/** Initiales de secours quand aucune photo n'est définie. */
function initials(name: string | null, email: string | null): string {
  const source = (name ?? email ?? "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "");
}

/**
 * Réduit l'image choisie à 256 px de côté et la convertit en `data:` URL.
 *
 * Sans ça, une photo de téléphone (3–8 Mo) dépasserait la limite acceptée par
 * l'API. Le canvas est disponible partout, sans dépendance.
 */
async function toAvatarDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas indisponible.");

  // Recadrage carré centré, puis réduction.
  const side = Math.min(bitmap.width, bitmap.height);
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );

  return canvas.toDataURL("image/jpeg", 0.85);
}

export function SettingsForms({ profile }: { profile: Profile }) {
  const text = useAdminText();
  const [profileState, saveProfileAction, savingProfile] = useActionState(
    saveProfile,
    initial,
  );
  const [passwordState, savePasswordAction, savingPassword] = useActionState(
    submitPassword,
    initial,
  );

  const [avatar, setAvatar] = useState(profile.avatarUrl ?? "");
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const displayName = profile.fullName ?? profile.email ?? text("settings/compte");

  return (
    <>
      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{text("settings/profil")}</h2>
        <p className="mt-1 text-xs text-muted">
          {text("settings/le-nom-apparait-dans-l-equipe-et-sur-les-rec")}
        </p>

        <form action={saveProfileAction} className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="relative">
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatar}
                  alt={text("settings/photo-de").replace("{name}", displayName)}
                  className="size-16 rounded-full border border-line object-cover"
                />
              ) : (
                <div className="flex size-16 items-center justify-center rounded-full bg-brand-soft text-lg font-semibold uppercase text-brand-dark">
                  {initials(profile.fullName, profile.email)}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  disabled={uploading}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium transition-colors hover:border-brand hover:text-brand-dark disabled:opacity-50"
                >
                  {uploading ? text("settings/preparation") : text("settings/changer-la-photo")}
                </button>
                {avatar && (
                  <button
                    type="button"
                    onClick={() => setAvatar("")}
                    className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:text-rose-300"
                  >{text("settings/retirer")}</button>
                )}
              </div>
              <p className="text-[11px] text-muted">
                {text("settings/jpeg-ou-png-recadree-en-carre-rien-ne-quitte")}
              </p>
              {avatarError && (
                <p className="text-[11px] text-rose-300">{avatarError}</p>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;

                if (file.size > 8_000_000) {
                  setAvatarError("Image trop lourde : 8 Mo maximum.");
                  return;
                }

                setUploading(true);
                setAvatarError(null);
                try {
                  setAvatar(await toAvatarDataUrl(file));
                } catch {
                  setAvatarError(text("settings/cette-image-n-a-pas-pu-etre-lue"));
                } finally {
                  setUploading(false);
                }
              }}
            />
          </div>

          <input type="hidden" name="avatarUrl" value={avatar} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fullName"
                className="text-xs font-medium text-muted"
              >{text("settings/nom-complet")}</label>
              <input
                id="fullName"
                name="fullName"
                defaultValue={profile.fullName ?? ""}
                required
                minLength={2}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="phone" className="text-xs font-medium text-muted">
                {text("settings/telephone")}
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                defaultValue={profile.phone ?? ""}
                placeholder="+242 06 000 00 00"
                className={inputClass}
              />
            </div>
          </div>

          <Feedback state={profileState} />

          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
          >
            {savingProfile ? text("settings/enregistrement") : text("settings/enregistrer-le-profil")}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{text("settings/mot-de-passe")}</h2>
        <p className="mt-1 text-xs text-muted">
          {text("settings/votre-mot-de-passe-actuel-est-demande-une-sess")}
        </p>

        <form action={savePasswordAction} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="currentPassword"
                className="text-xs font-medium text-muted"
              >{text("settings/mot-de-passe-actuel")}</label>
              <input
                id="currentPassword"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="newPassword"
                className="text-xs font-medium text-muted"
              >{text("settings/nouveau-mot-de-passe")}</label>
              <input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="confirmPassword"
                className="text-xs font-medium text-muted"
              >{text("settings/confirmer")}</label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                className={inputClass}
              />
            </div>
          </div>

          <Feedback state={passwordState} />

          <button
            type="submit"
            disabled={savingPassword}
            className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold transition-colors hover:border-brand hover:text-brand-dark disabled:opacity-50"
          >
            {savingPassword ? text("settings/mise-a-jour") : "Changer le mot de passe"}
          </button>
        </form>
      </section>
    </>
  );
}

/**
 * Vérification réelle de l'envoi d'e-mails.
 *
 * Sans ce bouton, « e-mails configurés » ne garantissait rien : une clé Resend
 * refusée ou un domaine non vérifié ne se voyait qu'au premier colis, côté
 * client. Ici le message d'erreur du fournisseur s'affiche tel quel.
 */
export function TestEmailPanel({
  enabled,
  defaultTo,
}: {
  enabled: boolean;
  defaultTo: string;
}) {
  const text = useAdminText();
  const [state, action, pending] = useActionState(testEmail, initial);

  return (
    <div className="mt-4 rounded-lg border border-dashed border-line p-4">
      <p className="text-xs font-semibold">Tester l&apos;envoi</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted">
        {enabled
          ? text("settings/un-message-de-verification-est-envoye-via-rese")
          : text("settings/aucun-transport-n-est-configure-ajoutez-resend")}
      </p>

      <form action={action} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          name="to"
          required
          defaultValue={defaultTo}
          placeholder="vous@exemple.com"
          aria-label={text("settings/adresse-de-test")}
          className="h-10 flex-1 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
        <button
          type="submit"
          disabled={pending || !enabled}
          className="h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? text("settings/envoi-encours") : text("settings/envoyer-un-test")}
        </button>
      </form>

      <Feedback state={state} />
    </div>
  );
}
