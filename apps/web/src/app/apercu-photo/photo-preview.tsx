"use client";

import { useState } from "react";

/**
 * Banc d'essai du champ photo.
 *
 * Pourquoi cet écran : le quota Vercel empêchait de mettre en ligne la
 * correction, et l'envoi de photo ne peut se vérifier qu'en choisissant
 * vraiment un fichier. Ici, le geste est le même que dans le formulaire
 * d'expédition — photo prise ou choisie dans la galerie — mais l'appel part
 * vers la nouvelle route du site (`/api/uploads/photo`), sans exiger de
 * session : le but est de montrer que **le fichier arrive bien au stockage**
 * et qu'on obtient une URL lisible.
 *
 * Rien n'est enregistré en base : aucune expédition n'est créée.
 */

type Result = {
  url?: string;
  bucket?: string;
  path?: string;
  size?: number;
  contentType?: string;
  message?: string;
};

const MAX_BYTES = 6 * 1024 * 1024;

export function PhotoPreview() {
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "sending"; name: string } | { kind: "done"; result: Result } | { kind: "error"; message: string }
  >({ kind: "idle" });

  async function send(file: File) {
    if (file.size > MAX_BYTES) {
      setState({
        kind: "error",
        message: `Photo trop lourde (${Math.round(file.size / 1024)} Ko) : 6 Mo maximum.`,
      });
      return;
    }
    setState({ kind: "sending", name: file.name });
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", "shipments");
      form.append("entityId", "essai-apercu");
      const response = await fetch("/api/uploads/photo", {
        method: "POST",
        body: form,
        // 60 s : un envoi de photo sur mobile peut être lent, mais pas infini.
        signal: AbortSignal.timeout(60_000),
      });
      const body = (await response.json().catch(() => ({}))) as Result;
      if (!response.ok) {
        setState({
          kind: "error",
          message: body.message ?? `Envoi refusé (${response.status}).`,
        });
        return;
      }
      setState({ kind: "done", result: body });
    } catch (error) {
      setState({
        kind: "error",
        message: `Le navigateur n'a pas pu joindre le serveur : ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">
        Vérification de la photo de colis
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">
        Choisir une photo dans la galerie
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Le bouton envoie réellement le fichier au stockage et affiche l’URL obtenue.
        Aucune expédition n’est créée, aucune donnée client n’est touchée.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white">
          📷 Choisir dans la galerie
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void send(file);
            }}
          />
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-medium">
          🖼️ Prendre une photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void send(file);
            }}
          />
        </label>
      </div>

      <div className="mt-6 rounded-xl border border-line bg-surface p-4">
        {state.kind === "idle" && (
          <p className="text-sm text-muted">Aucune photo envoyée pour l’instant.</p>
        )}

        {state.kind === "sending" && (
          <p className="flex items-center gap-2 text-sm">
            ⏳ Envoi de « {state.name} »…
          </p>
        )}

        {state.kind === "error" && (
          <div className="text-sm">
            <p className="font-medium text-red-700">L’envoi a échoué</p>
            <p className="mt-1 text-red-700">{state.message}</p>
          </div>
        )}

        {state.kind === "done" && state.result.url && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-emerald-300">
              ✅ Photo enregistrée dans le stockage
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={state.result.url}
              alt="Photo envoyée"
              className="max-h-80 w-auto rounded-lg border border-line"
            />
            <dl className="grid gap-1 text-xs text-muted">
              <div className="flex gap-2">
                <dt className="font-medium">URL</dt>
                <dd className="break-all">{state.result.url}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-medium">Bucket</dt>
                <dd>{state.result.bucket}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-medium">Chemin</dt>
                <dd className="break-all">{state.result.path}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-medium">Taille</dt>
                <dd>{state.result.size ? `${Math.round(state.result.size / 1024)} Ko` : "—"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-medium">Type</dt>
                <dd>{state.result.contentType}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </main>
  );
}
