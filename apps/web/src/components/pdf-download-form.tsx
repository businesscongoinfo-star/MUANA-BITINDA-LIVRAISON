"use client";

/**
 * Téléchargement du PDF du reçu.
 *
 * Le téléphone du client part dans le **corps** de la requête (POST), pas dans
 * l'URL : une URL traverse l'historique du navigateur, les journaux des
 * serveurs et le `Referer` envoyé aux tiers. Le numéro de téléphone est une
 * donnée personnelle, il n'a rien à y faire.
 *
 * L'impression directe (`window.print`) reste proposée à côté.
 */
export function PdfDownloadForm({
  shipmentId,
  tel,
}: {
  shipmentId: string;
  tel: string;
}) {
  return (
    <form
      action={`/client/recu/${shipmentId}/pdf`}
      method="post"
      target="_blank"
      className="contents"
    >
      <input type="hidden" name="tel" value={tel} />
      <button
        type="submit"
        className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold transition-colors hover:border-brand hover:text-brand-dark"
      >
        Télécharger le PDF
      </button>
    </form>
  );
}
