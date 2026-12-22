import { currentLocale } from "@/lib/i18n/server";
import { adminText } from "@/lib/i18n/screens";
import Link from "next/link";
import { getClientMe } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { decodeSessionUser } from "@/lib/firebase-session";

/**
 * Les trois portes de la boutique, côte à côte.
 *
 *  - **client** : créer son compte (pour suivre ses commandes et écrire aux
 *    vendeurs) ou retrouver son historique s'il est déjà connecté ;
 *  - **vendeur / agent** : ouvrir l'espace boutique `/fournisseur` — la même
 *    porte sert au fournisseur qui gère sa boutique et à l'agent qui y travaille
 *    avec un code d'accès ;
 *  - **code d'accès** : rejoindre une équipe existante avec le code remis.
 *
 * Composant serveur : il lit la session une fois pour ne pas proposer « créer
 * un compte » à quelqu'un qui en a déjà un. Aucune donnée privée n'est
 * affichée — seulement le prénom, et un lien vers l'espace.
 */
export async function AccountEntryCard({
  compact = false,
}: {
  /** Version bandeau, sous le hero de la vitrine. */
  compact?: boolean;
}) {
  const text = adminText(await currentLocale());
  const session = await readSession();
  const user = decodeSessionUser(session.token);

  let firstName: string | null = null;
  if (user) {
    const account = await getClientMe(session).catch(() => null);
    const name = account?.fullName?.trim() || user.name?.trim() || "";
    firstName = name ? name.split(/\s+/)[0] : null;
  }

  const card =
    "flex flex-col rounded-xl border border-line bg-surface p-3 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-sm";

  return (
    <section
      aria-label="Se connecter ou créer un compte"
      className={`mt-4 grid gap-2 ${
        compact ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"
      }`}
    >
      {user ? (
        <div className="flex flex-col rounded-xl border border-brand/25 bg-brand/5 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-dark">
            Votre compte
          </p>
          <p className="mt-0.5 text-sm font-semibold">
            {firstName ? `Bonjour ${firstName}` : "Content de vous revoir"}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            Vos commandes boutique, vos colis et vos messages.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Link
              href="/compte/espace"
              className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold hover:bg-brand-dark"
            >
              Mon espace
            </Link>
            <Link
              href="/compte/espace/messages"
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold hover:border-brand/50"
            >
              Mes messages
            </Link>
          </div>
        </div>
      ) : (
        <div className={card}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
            Espace client
          </p>
          <p className="mt-0.5 text-sm font-semibold">{text("boutique/creer-mon-compte")}</p>
          <p className="mt-0.5 flex-1 text-[11px] leading-relaxed text-muted">
            Suivez vos commandes, retrouvez vos articles et discutez avec les
            boutiques.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Link
              href="/compte?inscription=1&next=/compte/espace"
              className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-semibold hover:bg-brand-dark"
            >
              Créer mon compte
            </Link>
            <Link
              href="/compte?next=/compte/espace"
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold hover:border-brand/50"
            >
              Se connecter
            </Link>
          </div>
        </div>
      )}

      <div className={card}>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
          Vendeurs et agents
        </p>
        <p className="mt-0.5 text-sm font-semibold">Mon espace boutique</p>
        <p className="mt-0.5 flex-1 text-[11px] leading-relaxed text-muted">
          Articles, commandes, stock et équipe : le tableau de bord de votre
          boutique.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Link
            href="/fournisseur"
            className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
          >
            Ouvrir mon espace
          </Link>
          <Link
            href="/login?espace=client&next=/fournisseur"
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold hover:border-brand/50"
          >
            Se connecter
          </Link>
        </div>
      </div>

      <div className={card}>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
          Nouveau vendeur
        </p>
        <p className="mt-0.5 text-sm font-semibold">{text("fournisseur/creer-titre")}</p>
        <p className="mt-0.5 flex-1 text-[11px] leading-relaxed text-muted">
          Publiez votre catalogue en quelques minutes ; nous gardons la
          commande, le paiement et la livraison.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Link
            href="/devenir-fournisseur"
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold hover:border-brand/50"
          >
            Devenir vendeur
          </Link>
          <Link
            href="/acces-boutique"
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold hover:border-brand/50"
          >
            J’ai un code d’accès
          </Link>
        </div>
      </div>
    </section>
  );
}
