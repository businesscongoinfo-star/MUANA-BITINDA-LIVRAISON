import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { getSiteSettings, postalAddress } from "@/lib/api";

export const instant = false;

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description:
    "Quelles données nous traitons pour acheminer un colis, pourquoi, combien de temps, et comment exercer vos droits.",
};

export default async function PrivacyPage() {
  const site = await getSiteSettings();

  return (
    <>
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand">
        Données personnelles
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        Politique de confidentialité
      </h1>
      <p className="mt-2 text-sm text-muted">
        Dernière mise à jour : décembre 2026
      </p>

      <div className="prose-sm mt-6 space-y-5 text-sm leading-relaxed text-muted [&_h2]:mt-6 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:mt-1 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <section>
          <h2>Qui traite vos données</h2>
          <p>
            {site.brandName}, {postalAddress(site)}. Le
            responsable du traitement est joignable à{" "}
            <a className="text-brand hover:underline" href={`mailto:${site.supportEmail}`}>
              {site.supportEmail}
            </a>
            .
          </p>
        </section>

        <section>
          <h2>Données que nous traitons</h2>
          <ul>
            <li>
              <strong>Identité et contact</strong> : nom, téléphone, e-mail,
              adresse, ville — de l’expéditeur comme du destinataire, pour
              acheminer et livrer le colis.
            </li>
            <li>
              <strong>Détail de l’envoi</strong> : description, poids,
              dimensions, valeur déclarée, prix, agence de départ et d’arrivée.
            </li>
            <li>
              <strong>Suivi</strong> : étapes du colis (date, statut, lieu) et
              notifications envoyées (canal, statut, adresse servie).
            </li>
            <li>
              <strong>Compte interne</strong> : nom, e-mail, rôle et photo de
              profil des membres de l’équipe, pour l’accès à l’espace
              d’administration.
            </li>
          </ul>
        </section>

        <section>
          <h2>Pourquoi et sur quelle base</h2>
          <p>
            Le traitement est nécessaire à l’exécution du service de transport
            (contrat), à la tenue de nos obligations comptables et douanières
            (obligation légale), et à la sécurité des accès (intérêt
            légitime). Les notifications de suivi sont envoyées dans le cadre du
            service ; vous pouvez demander à ne plus les recevoir, sauf celles
            indispensables à la livraison.
          </p>
        </section>

        <section>
          <h2>Qui peut voir quoi</h2>
          <ul>
            <li>
              Le <strong>client</strong> accède à ses propres colis dans l’espace
              client, après saisie de son numéro de téléphone.
            </li>
            <li>
              Les <strong>membres de l’équipe</strong> accèdent aux données
              nécessaires à leur rôle, limitées aux pays et agences qui leur
              sont assignés.
            </li>
            <li>
              Les <strong>prestataires techniques</strong> (hébergement, base de
              données, envoi d’e-mails, SMS) traitent les données pour notre
              compte, avec des engagements de confidentialité.
            </li>
          </ul>
        </section>

        <section>
          <h2>Durée de conservation</h2>
          <p>
            Les dossiers d’expédition sont conservés pendant la durée légale
            comptable (dix ans en règle générale), puis archivés ou supprimés.
            Les journaux techniques sont conservés au maximum douze mois.
          </p>
        </section>

        <section>
          <h2>Vos droits</h2>
          <p>
            Vous pouvez demander l’accès à vos données, leur rectification, leur
            effacement lorsque la loi le permet, ou vous opposer à leur usage
            commercial. Écrivez à{" "}
            <a className="text-brand hover:underline" href={`mailto:${site.supportEmail}`}>
              {site.supportEmail}
            </a>{" "}
            avec le numéro de suivi concerné : nous répondons sous trente jours.
            Vous pouvez également saisir l’autorité de protection des données de
            votre pays.
          </p>
        </section>

        <section>
          <h2>Sécurité</h2>
          <p>
            Les accès à l’espace d’administration sont nominatifs, protégés par
            mot de passe et par rôle ; les secrets d’infrastructure ne sont
            jamais exposés au navigateur. Les paiements ne sont pas stockés sur
            nos serveurs.
          </p>
        </section>
      </div>
    </main>

      <SiteFooter />
    </>
  );
}
