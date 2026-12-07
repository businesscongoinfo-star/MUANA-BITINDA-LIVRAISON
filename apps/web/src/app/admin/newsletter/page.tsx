import Link from "next/link";
import { listCustomers } from "@/lib/api";
import { readSession } from "@/lib/server-api";
import { ApiErrorPanel, describeApiProblem, type AdminApiProblem } from "@/components/admin-api-error";
import { NewsletterForm } from "./newsletter-form";

export const instant = false;

/**
 * Newsletter client.
 *
 * L'envoi réel exige une confirmation explicite (voir `NewsletterForm`) et le
 * lien de désinscription est ajouté par l'API : un client ne doit jamais
 * pouvoir être inscrit de force à une campagne.
 */
export default async function AdminNewsletter() {
  const session = await readSession();

  let customers: Awaited<ReturnType<typeof listCustomers>>["data"] = [];
  let problem: AdminApiProblem | null = null;

  try {
    const result = await listCustomers({ pageSize: 100 }, session);
    // Une réponse sans `data` (API plus ancienne, panne partielle) faisait
    // planter la page entière : on isole le cas et on l'explique.
    customers = Array.isArray(result?.data)
      ? result.data.filter((customer) => Boolean(customer.email))
      : [];
    if (!Array.isArray(result?.data)) {
      problem = {
        status: 0,
        message:
          "L’API a répondu sans la liste des clients : actualisez la page. Si cela persiste, l’API déployée est plus ancienne que le site.",
        notes: [],
      };
    }
  } catch (cause) {
    problem = await describeApiProblem(cause);
  }

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Newsletter
          </h1>
          <p className="mt-1 text-sm text-muted">
            Informez vos clients d’un nouveau départ, d’un changement de tarif
            ou d’une fermeture exceptionnelle.
          </p>
        </div>
        <Link
          href="/admin/customers"
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-center text-sm font-semibold"
        >
          Fiches clients
        </Link>
      </div>

      {problem && <ApiErrorPanel problem={problem} />}

      {!problem && customers.length === 0 && (
        <div className="mt-5 rounded-xl border border-dashed border-line bg-surface p-8 text-center text-sm text-muted">
          Aucun client n’a encore d’adresse e-mail. Renseignez-la dans les
          fiches clients : seuls les clients avec un e-mail valide reçoivent la
          newsletter.
        </div>
      )}

      {!problem && customers.length > 0 && (
        <section className="mt-5 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Nouvelle campagne</h2>
          <p className="mt-1 text-xs text-muted">
            {customers.length} client(s) joignable(s) par e-mail. Les clients
            désinscrits et les adresses invalides sont écartés automatiquement.
          </p>
          <NewsletterForm customers={customers} />
        </section>
      )}
    </>
  );
}
