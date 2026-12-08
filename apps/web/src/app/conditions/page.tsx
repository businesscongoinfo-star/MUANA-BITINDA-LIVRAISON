import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { getSiteSettings } from "@/lib/api";

export const instant = false;

export const metadata: Metadata = {
  title: "Conditions d’utilisation",
  description:
    "Règles d’expédition, objets interdits, responsabilité, réclamations et utilisation de l’espace client.",
};

export default async function TermsPage() {
  const site = await getSiteSettings();

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand">
        Cadre du service
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        Conditions d’utilisation
      </h1>
      <p className="mt-2 text-sm text-muted">
        Version en vigueur : décembre 2026 · {site.brandName}
      </p>

      <div className="mt-6 space-y-5 text-sm leading-relaxed text-muted [&_h2]:mt-6 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:mt-1 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <section>
          <h2>1. Objet</h2>
          <p>
            {site.brandName} organise le transport de colis entre ses agences et
            leurs partenaires. En déposant un colis, l’expéditeur accepte les
            présentes conditions et déclare exactement son contenu.
          </p>
        </section>

        <section>
          <h2>2. Enregistrement et numéro de suivi</h2>
          <p>
            Chaque colis reçoit un numéro de suivi unique (format
            MB-AAAA-000000). Ce numéro est la référence de toute réclamation :
            il doit être conservé et communiqué au destinataire.
          </p>
        </section>

        <section>
          <h2>3. Objets interdits</h2>
          <ul>
            <li>Armes, munitions et objets explosifs ou inflammables.</li>
            <li>Stupéfiants et substances psychotropes.</li>
            <li>
              Espèces protégées, ivoire, produits issus d’espèces menacées.
            </li>
            <li>
              Marchandises contrefaites, denrées avariées, produits
              pharmaceutiques non autorisés.
            </li>
            <li>Tout objet interdit par la loi du pays de départ ou d’arrivée.</li>
          </ul>
          <p>
            Un colis contenant un objet interdit peut être retenu, refusé ou
            remis aux autorités, sans indemnisation.
          </p>
        </section>

        <section>
          <h2>4. Emballage et valeur déclarée</h2>
          <p>
            L’expéditeur garantit un emballage adapté au transport. Les objets
            fragiles et de valeur doivent être déclarés : au-delà du plafond
            indiqué au dépôt, une assurance complémentaire est requise.
          </p>
        </section>

        <section id="livraison">
          <h2>5. Délais et politique de livraison</h2>
          <p>
            Les délais communiqués sont des estimations raisonnables et
            dépendent des douanes, des vols et de la route. Un retard ne donne
            pas droit à remboursement du transport, sauf engagement écrit
            contraire.
          </p>
        </section>

        <section>
          <h2>6. Retrait et livraison à domicile</h2>
          <p>
            Le destinataire retire son colis en agence sur présentation d’une
            pièce d’identité et du numéro de suivi. Après le délai de garde
            annoncé, des frais de magasinage s’appliquent. La livraison à
            domicile s’organise à la demande, dans les zones desservies par
            l’agence ; elle est confirmée par l’agence avant l’enlèvement du
            colis.
          </p>
        </section>

        <section id="remboursement">
          <h2>6 bis. Politique de remboursement</h2>
          <p>
            Le transport est payé au dépôt, contre reçu. Une expédition annulée
            avant son départ du pays d’origine est remboursée intégralement, sur
            présentation du reçu. Après le départ, le transport n’est plus
            remboursable ; seul le coût réel de la prestation non exécutée peut
            être réexaminé, au cas par cas, sur demande écrite. Aucun
            remboursement n’est accordé pour un colis contenant un objet
            interdit (voir article 3).
          </p>
        </section>

        <section>
          <h2>7. Réclamations</h2>
          <p>
            Tout dommage ou manque doit être signalé au point de retrait avant
            de quitter l’agence, puis confirmé par écrit à{" "}
            <a className="text-brand hover:underline" href={`mailto:${site.supportEmail}`}>
              {site.supportEmail}
            </a>{" "}
            dans les sept jours. Le dossier est instruit sous 72 heures ouvrées.
          </p>
        </section>

        <section>
          <h2>8. Espace client et espace d’administration</h2>
          <p>
            L’accès à l’espace client se fait avec le numéro de téléphone
            enregistré : il ne doit pas être partagé. Les comptes de l’équipe
            sont nominatifs ; toute action est tracée. Un accès doit être
            signalé immédiatement en cas de perte de téléphone ou de départ d’un
            collaborateur.
          </p>
        </section>

        <section>
          <h2>9. Droit applicable</h2>
          <p>
            Les présentes conditions relèvent du droit congolais. En cas de
            différend, les parties privilégient une solution amiable avant toute
            action judiciaire.
          </p>
        </section>
      </div>
    </main>

      <SiteFooter />
    </>
  );
}
