import type { DeliveryProof } from "@/lib/api";
import type { Locale } from "@/lib/i18n";
import { adminText } from "@/lib/i18n/screens";

/** Preuve de livraison : la même carte pour l'équipe et pour le client. */
export function DeliveryProofCard({ proof, locale }: { proof: DeliveryProof; locale: Locale }) {
  const text = adminText(locale);
  const rows = [
    [text("proof/recu-par"), `${proof.receivedBy} (${text(`proof/${proof.relation}`).toLocaleLowerCase(locale)})`],
    [
      text("proof/remis-le"),
      new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" }).format(
        new Date(proof.deliveredAt),
      ),
    ],
    [text("proof/remis-par"), proof.handedByName],
    [text("proof/piece-courte"), proof.pieceId],
    [text("proof/note-courte"), proof.note],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{text("proof/titre")}</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <dl className="space-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-3">
          {proof.signature ? (
            <svg
              role="img"
              aria-label={`${text("proof/signature")} : ${proof.receivedBy}`}
              viewBox="0 0 999 400"
              className="block w-full rounded-lg border border-line bg-white"
            >
              <path
                d={proof.signature}
                fill="none"
                stroke="#111827"
                strokeWidth={6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <p className="rounded-lg bg-amber-500/12 px-3 py-2 text-sm text-warn">
              {text("proof/absente")}
              {proof.noSignatureReason && ` : ${text(`proof/${proof.noSignatureReason}`).toLocaleLowerCase(locale)}`}
            </p>
          )}
          {proof.photoUrl && (
            <a href={proof.photoUrl} target="_blank" rel="noreferrer" className="block w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={proof.photoUrl}
                alt={text("proof/photo-courte")}
                className="h-32 rounded-lg border border-line object-cover"
              />
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
