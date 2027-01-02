"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { button, fieldLabel, ghost, input } from "@/app/fournisseur/styles";
import type { ActionState } from "@/lib/action-state";
import type { SiteFeatures } from "@/lib/api";
import { logoUrl } from "@/lib/brand";
import { keepForm } from "@/lib/keep-form";
import { useAdminText } from "@/lib/i18n/screens/use-admin-text";
import { Feedback } from "../integrations/feedback";
import { publishLogo, saveIdentity, toggleModule } from "./actions";

const initial: ActionState = { error: null, ok: null };

export function IdentityForm({ name, shortName }: { name: string; shortName: string }) {
  const text = useAdminText();
  const [state, save, saving] = useActionState(saveIdentity, initial);
  return (
    <form action={save} onSubmit={keepForm(save)}>
      <label className="block">
        <span className={fieldLabel}>{text("plateforme/nom")}</span>
        <input name="brandName" required maxLength={80} defaultValue={name} className={input} />
      </label>
      <label className="mt-4 block">
        <span className={fieldLabel}>{text("plateforme/court")}</span>
        <input name="shortName" maxLength={24} defaultValue={shortName} className={input} />
        <span className="mt-1 block text-sm text-muted">{text("plateforme/court-aide")}</span>
      </label>
      <button type="submit" disabled={saving} className={`${button} mt-5`}>
        {saving ? "…" : text("plateforme/enregistrer-nom")}
      </button>
      <Feedback state={state} />
    </form>
  );
}

/** Côté du logo enregistré : assez pour l'icône du téléphone et l'impression. */
const SIDE = 512;
const MAX_BYTES = 400_000;

/** Ramène l'image dans un carré transparent, sans la déformer. */
async function toSquare(file: File): Promise<File> {
  const image = await createImageBitmap(file);
  for (const side of [SIDE, 384, 256]) {
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const scale = side / Math.max(image.width, image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    canvas
      .getContext("2d")!
      .drawImage(image, (side - width) / 2, (side - height) / 2, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (blob && blob.size <= MAX_BYTES) return new File([blob], "logo.png", { type: "image/png" });
  }
  throw new Error("image trop lourde");
}

export function LogoForm({ version }: { version: string }) {
  const text = useAdminText();
  const [state, publish, busy] = useActionState(publishLogo, initial);
  const [draft, setDraft] = useState<{ file: File; url: string } | null>(null);
  const [unreadable, setUnreadable] = useState(false);

  // L'aperçu local occupe de la mémoire tant qu'on ne le libère pas.
  useEffect(() => () => void (draft && URL.revokeObjectURL(draft.url)), [draft]);

  const choose = async (file?: File) => {
    if (!file) return;
    setUnreadable(false);
    try {
      const square = await toSquare(file);
      setDraft({ file: square, url: URL.createObjectURL(square) });
    } catch {
      setDraft(null);
      setUnreadable(true);
    }
  };

  const send = (intent: "publish" | "remove") => {
    const form = new FormData();
    form.set("intent", intent);
    if (intent === "publish" && draft) form.set("file", draft.file);
    startTransition(() => publish(form));
    setDraft(null);
  };

  const shown =
    draft?.url ?? logoUrl({ name: "", short: "", logoVersion: version }) ?? "/brand/logo.png";

  return (
    <div>
      <p className={fieldLabel}>{text("plateforme/logo")}</p>
      <div
        role="img"
        aria-label={text("plateforme/apercu")}
        className="mt-1.5 grid grid-cols-2 overflow-hidden rounded-lg border border-line"
      >
        {["#ffffff", "#0a2a1f"].map((background) => (
          <span key={background} className="grid h-32 place-items-center" style={{ background }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) */}
            <img src={shown} alt="" className="size-20 object-contain" />
          </span>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{text("plateforme/logo-aide")}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <label className={`${ghost} cursor-pointer focus-within:ring-2 focus-within:ring-brand`}>
          {text(draft ? "plateforme/logo-changer" : "plateforme/logo-choisir")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        {draft && (
          <button type="button" disabled={busy} onClick={() => send("publish")} className={button}>
            {text("plateforme/logo-enregistrer")}
          </button>
        )}
        {!draft && version && (
          <button type="button" disabled={busy} onClick={() => send("remove")} className={ghost}>
            {text("plateforme/logo-origine")}
          </button>
        )}
      </div>
      {unreadable ? (
        <p role="alert" className="mt-3 text-sm text-danger">{text("plateforme/logo-illisible")}</p>
      ) : (
        !draft && <Feedback state={state} />
      )}
    </div>
  );
}

const MODULES = ["shop", "vendorSignup", "moto", "clientSignup", "quotes", "support", "assistant"] as const;

export function ModuleSwitches({ features }: { features: SiteFeatures }) {
  return (
    <ul className="divide-y divide-line border-t border-line">
      {MODULES.map((module) => (
        <ModuleRow key={module} module={module} open={features[module]} />
      ))}
    </ul>
  );
}

function ModuleRow({ module, open }: { module: (typeof MODULES)[number]; open: boolean }) {
  const text = useAdminText();
  const [state, toggle, busy] = useActionState(toggleModule, initial);
  return (
    <li className="px-5 py-3.5 sm:px-6">
      <form action={toggle} className="flex items-center gap-4">
        <input type="hidden" name="feature" value={module} />
        <input type="hidden" name="open" value={open ? "0" : "1"} />
        <div className="min-w-0 flex-1" id={`module-${module}`}>
          <p className="text-[15px] font-medium">{text(`plateforme/module-${module}`)}</p>
          <p className="text-sm text-muted">{text(`plateforme/module-${module}-aide`)}</p>
        </div>
        <span className={`text-sm font-medium ${open ? "text-ok" : "text-muted"}`}>
          {text(open ? "plateforme/ouvert" : "plateforme/ferme")}
        </span>
        <button
          type="submit"
          role="switch"
          aria-checked={open}
          aria-labelledby={`module-${module}`}
          disabled={busy}
          className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors disabled:opacity-60 ${
            open ? "border-brand bg-brand" : "border-muted bg-surface-2"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-[22px] rounded-full transition-transform ${
              open ? "translate-x-5 bg-[#06281b]" : "bg-muted"
            }`}
          />
        </button>
      </form>
      <Feedback state={state} />
    </li>
  );
}
